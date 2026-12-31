import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { createPinnedLookup, isPrivateAddress, parseRedirectRules, resolveSafeRedirect } from './crawl-safety.mjs';
import { stripNonContentContainers } from './html-content.mjs';
import { createCrawlState, enqueueCrawlUrl, enqueueSitemapUrl, isSitemapDue, markCrawlVisited, markSitemapChecked, MAX_SITEMAP_QUEUE, normalizeCrawlUrl, enqueueIndexRefresh, parseSitemapBatch, takeNextCrawlItem, takeNextSitemapUrl } from './crawl-discovery.mjs';

const INDEX_PATH = process.env.LINDEN_INDEX_PATH || '/data/index.json';
const SEEDS_PATH = process.env.LINDEN_SEEDS_PATH || '/app/seeds.txt';
const REDIRECTS_PATH = process.env.LINDEN_REDIRECTS_PATH || '/app/redirect-hosts.txt';
const QUEUE_PATH = process.env.LINDEN_QUEUE_PATH || '/data/crawl-queue.json';
const USER_AGENT = 'LindenBot/0.1';
const CONTENT_EXTRACTOR_VERSION = 2;
const MAX_PAGES = Math.max(1, Math.min(100, Number(process.env.LINDEN_CRAWL_MAX_PAGES || 40)));
const MAX_PER_HOST = Math.max(1, Math.min(20, Number(process.env.LINDEN_CRAWL_MAX_PER_HOST || 8)));
const BUDGET_MS = Math.max(30_000, Math.min(20 * 60_000, Number(process.env.LINDEN_CRAWL_BUDGET_MS || 8 * 60_000)));
const MAX_BYTES = 1_500_000;
const MAX_TEXT = 14000;
const MAX_IMAGES = 8;
const DELAY_MS = 1200;
const EXCLUDED_HOSTS = new Set(
  String(process.env.LINDEN_EXCLUDED_HOSTS || 'wikipedia.org')
    .split(',')
    .map(host => host.trim().toLowerCase().replace(/^\./g, '').replace(/\.$/g, ''))
    .filter(Boolean)
);
function isBlockedDiscoveryHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  const blocked = ['google.', 'bing.com', 'duckduckgo.com', 'search.brave.com', 'mojeek.com', 'qwant.com', 'searx', 'wikipedia.org', 'facebook.com', 'instagram.com', 'tiktok.com', 'twitter.com', 'x.com', 'doubleclick.net', 'googlesyndication.com'];
  return blocked.some(name => name.endsWith('.') ? host.includes(name) : host === name || host.endsWith('.' + name));
}

function isExcludedUrl(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase().replace(/\.$/, '');
    return [...EXCLUDED_HOSTS].some(host => hostname === host || hostname.endsWith('.' + host));
  } catch {
    return true;
  }
}
const SKIP_EXT = /\.(?:pdf|zip|rar|7z|mp4|webm|mp3|jpg|jpeg|png|gif|svg|webp|woff2?|ttf|ico|exe)(?:$|\?)/i;
const SKIP_PATH = /\/(?:login|signin|logout|register|cart|checkout|search|share|wp-admin)(?:\/|$)/i;
const robotsCache = new Map();
const lastRequestByHost = new Map();

function cleanText(value) {
  return String(value || '')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff)))
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function attr(tag, name) {
  const safeName = name.replace(/[^a-z0-9:_-]/gi, '');
  const match = tag.match(new RegExp('\\b' + safeName + '\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))', 'i'));
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : '';
}

const DNS_LOOKUP_TIMEOUT_MS = 5000;

async function lookupWithTimeout(hostname) {
  let timer;
  try {
    return await Promise.race([
      lookup(hostname, { all: true, verbatim: true }),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('La resolución DNS superó el límite de 5 segundos.')),
          DNS_LOOKUP_TIMEOUT_MS
        );
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function resolvePublicAddress(url) {
  if (url.protocol !== 'https:' || url.username || url.password ||
      !url.hostname || (url.port && url.port !== '443')) {
    throw new Error('El crawler solo admite URL HTTPS públicas.');
  }
  const hostname = url.hostname.replace(/^\\[|\\]$/g, '');
  const literal = isIP(hostname);
  const addresses = literal
    ? [{ address: hostname }]
    : await lookupWithTimeout(hostname);
  if (!addresses.length || addresses.some(item => isPrivateAddress(item.address))) {
    throw new Error('El destino no es una dirección pública permitida.');
  }
  return addresses[0].address;
}

function requestPinned(url, address, { maxBytes, timeout }) {
  return new Promise((resolve, reject) => {
    const request = https.request(url, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.7,*/*;q=0.2'
      },
      lookup: createPinnedLookup(address),
      servername: isIP(url.hostname.replace(/^\\[|\\]$/g, '')) ? undefined : url.hostname,
      rejectUnauthorized: true,
      signal: AbortSignal.timeout(timeout)
    }, response => {
      const chunks = [];
      let size = 0;
      const length = Number(response.headers['content-length'] || 0);
      if (length > maxBytes) {
        response.destroy();
        reject(new Error('La página supera el límite de tamaño.'));
        return;
      }
      response.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) {
          response.destroy(new Error('La página supera el límite de tamaño.'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => resolve({
        status: response.statusCode || 0,
        headers: response.headers,
        text: Buffer.concat(chunks).toString('utf8')
      }));
      response.on('error', reject);
    });
    request.on('error', reject);
    request.end();
  });
}

async function fetchLimited(input, {
  maxBytes = MAX_BYTES,
  timeout = 15000,
  redirectRules = new Map(),
  onRedirect = null
} = {}) {
  let current = new URL(input);
  if (isExcludedUrl(current.href)) throw new Error('El dominio está excluido del índice de Linden.');
  for (let redirects = 0; redirects <= 4; redirects++) {
    const pinnedAddress = await resolvePublicAddress(current);
    const response = await requestPinned(current, pinnedAddress, { maxBytes, timeout });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.location;
      if (!location) throw new Error('Redirección sin destino.');
      const target = resolveSafeRedirect(current, location, redirectRules);
      if (isExcludedUrl(target.href)) throw new Error('La redirección apunta a un dominio excluido del índice de Linden.');
      if (onRedirect) await onRedirect(target);
      current = target;
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      throw new Error('HTTP ' + response.status);
    }
    return {
      url: current.href,
      status: response.status,
      contentType: String(response.headers['content-type'] || ''),
      text: response.text
    };
  }
  throw new Error('Demasiadas redirecciones.');
}

function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let group = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.split('#')[0].trim();
    if (!line || !line.includes(':')) continue;
    const colon = line.indexOf(':');
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'sitemap') {
      if (value) sitemaps.push(value);
    } else if (key === 'user-agent') {
      if (!group || group.hasRules) {
        group = { agents: [], rules: [] };
        groups.push(group);
      }
      group.agents.push(value.toLowerCase());
    } else if (group && ['allow', 'disallow', 'crawl-delay'].includes(key)) {
      group.hasRules = true;
      group.rules.push({ key, value });
    }
  }
  const exact = groups.filter(g => g.agents.includes('lindenbot'));
  const wildcard = groups.filter(g => g.agents.includes('*'));
  const selected = exact.length ? exact : wildcard;
  return {
    rules: selected.flatMap(g => g.rules.filter(r => r.key === 'allow' || r.key === 'disallow')),
    delay: Math.max(DELAY_MS, ...selected.flatMap(g => g.rules.filter(r => r.key === 'crawl-delay').map(r => Number(r.value) * 1000 || 0))),
    sitemaps: [...new Set(sitemaps)]
  };
}

async function getRobots(origin, redirectRules = new Map()) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);
  let policy = { rules: [], delay: DELAY_MS, sitemaps: [] };
  try {
    const response = await fetchLimited(new URL('/robots.txt', origin).href, { maxBytes: 250000, timeout: 8000, redirectRules });
    if (response.contentType.includes('text') || response.text.trim()) policy = parseRobots(response.text);
  } catch (error) {
    if (!String(error).includes('HTTP 404') && !String(error).includes('HTTP 410')) {
      console.warn('No se pudo leer robots.txt; se omite el dominio:', origin, String(error));
      policy = { rules: [{ key: 'disallow', value: '/' }], delay: DELAY_MS, sitemaps: [] };
    }
  }
  robotsCache.set(origin, policy);
  return policy;
}

function allowedByRobots(url, policy) {
  const pathName = url.pathname + url.search;
  const matches = policy.rules
    .filter(rule => rule.value && pathName.startsWith(rule.value.replace(/\*$/, '')))
    .sort((a, b) => b.value.length - a.value.length);
  if (!matches.length) return true;
  return matches[0].key === 'allow';
}

async function waitForHost(host, delay) {
  const previous = lastRequestByHost.get(host) || 0;
  const wait = Math.max(0, delay - (Date.now() - previous));
  if (wait) await new Promise(resolve => setTimeout(resolve, wait));
  lastRequestByHost.set(host, Date.now());
}

function isoDate(value) {
  const text = cleanText(value).slice(0, 40);
  if (!text) return '';
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : '';
}

function firstDate(values) {
  for (const value of values) {
    const iso = isoDate(value);
    if (iso) return iso;
  }
  return '';
}

function extractPage(html, pageUrl) {
  const title = cleanText(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]) || pageUrl;
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
  const metaValue = (key) => {
    const tag = metas.find(m => attr(m, 'name').toLowerCase() === key.toLowerCase() ||
      attr(m, 'property').toLowerCase() === key.toLowerCase());
    return tag ? attr(tag, 'content') : '';
  };
  const description = cleanText(metaValue('description') || metaValue('og:description')).slice(0, 600);
  const robots = (metaValue('robots') + ' ' + metaValue('googlebot')).toLowerCase();
  const noindex = /\bnoindex\b/.test(robots);
  const canonicalTag = html.match(/<link\b[^>]*rel\s*=\s*["']?canonical["']?[^>]*>/i)?.[0] || '';
  const canonicalHref = attr(canonicalTag, 'href');
  const canonical = canonicalHref ? new URL(canonicalHref, pageUrl).href : pageUrl;
  const htmlTag = html.match(/<html\b[^>]*>/i)?.[0] || '';
  const language = cleanText(attr(htmlTag, 'lang')).slice(0, 16);
  const time = html.match(/<time\b[^>]*\bdatetime\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
  const publishedAt = firstDate([
    metaValue('article:published_time'),
    metaValue('og:published_time'),
    metaValue('date'),
    metaValue('datePublished'),
    html.match(/"datePublished"\s*:\s*"([^"]+)"/i)?.[1],
    time?.[1] || time?.[2]
  ]);
  const updated = firstDate([
    metaValue('article:modified_time'),
    metaValue('og:updated_time'),
    metaValue('dateModified'),
    html.match(/"dateModified"\s*:\s*"([^"]+)"/i)?.[1]
  ]);
  const author = cleanText(metaValue('author') || metaValue('article:author')).slice(0, 80);
  const stripped = stripNonContentContainers(html
    .replace(/<(script|style|noscript|svg|canvas|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' '));
  const content = cleanText(stripped).slice(0, MAX_TEXT);
  const images = [];
  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    const raw = attr(tag, 'src') || attr(tag, 'data-src');
    const alt = cleanText(attr(tag, 'alt'));
    if (!raw || raw.startsWith('data:')) continue;
    try {
      const imageUrl = new URL(raw, pageUrl);
      if (imageUrl.protocol !== 'https:' || imageUrl.hostname !== new URL(pageUrl).hostname) continue;
      images.push({ imageUrl: imageUrl.href, alt: (alt || title).slice(0, 160) });
      if (images.length >= MAX_IMAGES) break;
    } catch {}
  }
  const links = [];
  for (const match of html.matchAll(/<a\b[^>]*>/gi)) {
    const raw = attr(match[0], 'href');
    if (!raw || raw.startsWith('#') || /^(?:mailto:|javascript:|tel:|data:)/i.test(raw)) continue;
    try {
      const target = new URL(raw, pageUrl);
      if (target.protocol !== 'https:' || isExcludedUrl(target.href) || isBlockedDiscoveryHost(target.hostname)) continue;
      target.hash = '';
      if (SKIP_EXT.test(target.pathname) || SKIP_PATH.test(target.pathname)) continue;
      links.push(target.href);
    } catch {}
  }
  return { title, description, content, canonical, noindex, images, language, publishedAt, updated, author, links: [...new Set(links)] };
}

async function loadIndex() {
  try {
    const value = JSON.parse(await fs.readFile(INDEX_PATH, 'utf8'));
    return Array.isArray(value.documents) ? value : { version: 1, documents: [] };
  } catch {
    return { version: 1, updatedAt: null, documents: [] };
  }
}

async function saveIndex(index) {
  await fs.mkdir(path.dirname(INDEX_PATH), { recursive: true });
  const temp = INDEX_PATH + '.tmp';
  await fs.writeFile(temp, JSON.stringify(index), 'utf8');
  await fs.rename(temp, INDEX_PATH);
}

async function readRedirectRules() {
  try {
    return parseRedirectRules(await fs.readFile(REDIRECTS_PATH, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return new Map();
    throw error;
  }
}

async function loadQueueState(index) {
  let saved = {};
  try {
    saved = JSON.parse(await fs.readFile(QUEUE_PATH, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.warn('No se pudo leer la cola persistente; se reconstruirá desde el índice:', String(error));
    }
  }
  if (Array.isArray(saved.queue)) saved.queue = saved.queue.filter(item => !isExcludedUrl(item?.url));
  if (Array.isArray(saved.seen)) saved.seen = saved.seen.filter(url => !isExcludedUrl(url));
  if (Array.isArray(saved.sitemapQueue)) saved.sitemapQueue = saved.sitemapQueue.filter(item => !isExcludedUrl(item?.url));
  if (saved.sitemaps && typeof saved.sitemaps === 'object') saved.sitemaps = Object.fromEntries(Object.entries(saved.sitemaps).filter(([url]) => !isExcludedUrl(url)));
  const state = createCrawlState(saved);
  const previousExtractorVersion = Number(index.contentExtractorVersion || 0);
  if (previousExtractorVersion < CONTENT_EXTRACTOR_VERSION) {
    const queuedForRefresh = enqueueIndexRefresh(state, index.documents);
    index.contentExtractorVersion = CONTENT_EXTRACTOR_VERSION;
    console.log('Refreshing existing indexed pages for content extractor version', CONTENT_EXTRACTOR_VERSION, {
      queued: queuedForRefresh,
      documents: (index.documents || []).length
    });
  } else {
    for (const doc of index.documents || []) {
      if (doc.url) markCrawlVisited(state, doc.url);
    }
  }
  return state;
}

async function saveQueueState(state) {
  await fs.mkdir(path.dirname(QUEUE_PATH), { recursive: true });
  state.updatedAt = new Date().toISOString();
  const temp = QUEUE_PATH + '.tmp';
  await fs.writeFile(temp, JSON.stringify({
    version: 1,
    updatedAt: state.updatedAt,
    queue: state.queue,
    seen: state.seen,
    sitemapQueue: state.sitemapQueue,
    sitemaps: state.sitemaps
  }), 'utf8');
  await fs.rename(temp, QUEUE_PATH);
}

export async function discoverSitemaps(
  origin,
  policy,
  redirectRules,
  queueState,
  scopes,
  {
    fetchPage = fetchLimited,
    loadRobotsPolicy = getRobots,
    delayForHost = waitForHost,
    persistQueue = saveQueueState
  } = {}
) {
  const candidates = [
    ...policy.sitemaps,
    new URL('/sitemap.xml', origin).href,
    new URL('/sitemap_index.xml', origin).href
  ];

  for (const candidate of new Set(candidates)) {
    const sitemapUrl = normalizeCrawlUrl(candidate);
    if (!sitemapUrl || isExcludedUrl(sitemapUrl)) continue;
    enqueueSitemapUrl(queueState, {
      url: sitemapUrl,
      rootOrigin: origin,
      allowedOrigins: [origin]
    });
  }

  const attempted = new Set();
  let filesAttempted = 0;
  let filesRead = 0;
  let pagesDiscovered = 0;
  const maxFiles = 12;
  const maxPages = 10000;

  while (filesAttempted < maxFiles && pagesDiscovered < maxPages) {
    const task = takeNextSitemapUrl(queueState, origin);
    if (!task) break;

    const sitemapUrl = task.url;
    if (attempted.has(sitemapUrl)) {
      enqueueSitemapUrl(queueState, task);
      break;
    }
    attempted.add(sitemapUrl);

    if (!isSitemapDue(queueState, sitemapUrl)) continue;

    const allowedSitemapOrigins = new Set(task.allowedOrigins);
    const candidateOrigin = new URL(sitemapUrl).origin;
    if (!allowedSitemapOrigins.has(candidateOrigin) || isExcludedUrl(sitemapUrl)) continue;

    filesAttempted++;
    const parsed = new URL(sitemapUrl);
    const sitemapPolicy = await loadRobotsPolicy(parsed.origin, redirectRules);
    if (!allowedByRobots(parsed, sitemapPolicy)) {
      markSitemapChecked(queueState, sitemapUrl);
      continue;
    }

    try {
      await delayForHost(parsed.hostname, sitemapPolicy.delay);
      const response = await fetchPage(sitemapUrl, {
        maxBytes: 5_000_000,
        timeout: 12000,
        redirectRules,
        onRedirect: async (target) => {
          const targetPolicy = await loadRobotsPolicy(target.origin, redirectRules);
          if (!allowedByRobots(target, targetPolicy)) {
            throw new Error('El sitemap de destino está bloqueado por robots.txt.');
          }
        }
      });
      filesRead++;

      if (!/<(?:urlset|sitemapindex)\b/i.test(response.text)) {
        markSitemapChecked(queueState, sitemapUrl);
        continue;
      }

      const finalOrigin = new URL(response.url).origin;
      const nextAllowedOrigins = [...new Set([...task.allowedOrigins, finalOrigin])];
      scopes.set(new URL(response.url).hostname.toLowerCase(), finalOrigin);
      const finalPolicy = await loadRobotsPolicy(finalOrigin, redirectRules);
      const batch = parseSitemapBatch(response.text, response.url, {
        limit: 5000,
        offset: task.offset
      });
      const isIndex = /<sitemapindex\b/i.test(response.text);
      let fullyProcessed = true;
      let consumed = 0;

      for (const location of batch.locations) {
        const target = new URL(location);
        if (target.origin !== finalOrigin) {
          consumed++;
          continue;
        }

        if (isIndex) {
          if (queueState.sitemapQueue.length >= MAX_SITEMAP_QUEUE - 1) {
            fullyProcessed = false;
            break;
          }
          enqueueSitemapUrl(queueState, {
            url: target.href,
            rootOrigin: origin,
            allowedOrigins: nextAllowedOrigins
          });
          consumed++;
          continue;
        }

        if (!allowedByRobots(target, finalPolicy)) {
          consumed++;
          continue;
        }
        if (pagesDiscovered >= maxPages || queueState.queue.length >= 50000) {
          fullyProcessed = false;
          break;
        }
        if (enqueueCrawlUrl(queueState, {
          url: target.href,
          origin: finalOrigin,
          depth: 0,
          source: 'sitemap'
        })) {
          pagesDiscovered++;
        }
        consumed++;
      }

      if (fullyProcessed && batch.exhausted) {
        markSitemapChecked(queueState, sitemapUrl);
      } else {
        enqueueSitemapUrl(queueState, {
          ...task,
          offset: task.offset + consumed
        });
      }
    } catch (error) {
      console.warn('No se pudo leer sitemap:', sitemapUrl, String(error));
      if (task.attempts < 2) {
        enqueueSitemapUrl(queueState, { ...task, attempts: task.attempts + 1 });
      } else {
        markSitemapChecked(queueState, sitemapUrl);
      }
    }
  }

  await persistQueue(queueState);

  console.log('Sitemap discovery:', JSON.stringify({
    origin,
    filesAttempted,
    filesRead,
    pagesDiscovered,
    pendingSitemaps: queueState.sitemapQueue.length
  }));
}

async function readSeeds() {
  const text = await fs.readFile(SEEDS_PATH, 'utf8');
  return text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
}

async function crawl() {
  const seeds = await readSeeds();
  const redirectRules = await readRedirectRules();
  const index = await loadIndex();
  index.documents = index.documents.filter(document => !isExcludedUrl(document.url));
  const queueState = await loadQueueState(index);
  const scopes = new Map();
  const seedOrigins = new Set();

  for (const seed of seeds) {
    try {
      const url = new URL(seed);
      await resolvePublicAddress(url);
      scopes.set(url.hostname.toLowerCase(), url.origin);
      seedOrigins.add(url.origin);
      enqueueCrawlUrl(queueState, {
        url: url.href,
        origin: url.origin,
        depth: 0,
        source: 'seed'
      });
    } catch (error) {
      console.warn('Semilla omitida:', seed, String(error));
    }
  }

  // New seeds come first, followed by one-time refresh work for existing
  // indexed pages, then the saved discovery queue.
  queueState.queue = [
    ...queueState.queue.filter(item => item.source === 'seed'),
    ...queueState.queue.filter(item => item.source === 'refresh'),
    ...queueState.queue.filter(item => item.source !== 'seed' && item.source !== 'refresh')
  ];

  // Discover new URLs from robots.txt Sitemap directives and conventional
  // sitemap locations even when the seed page itself is already indexed.
  for (const origin of seedOrigins) {
    const policy = await getRobots(origin, redirectRules);
    await discoverSitemaps(origin, policy, redirectRules, queueState, scopes);
  }

  const byUrl = new Map(index.documents.map(doc => [doc.url, doc]));
  let visited = 0, indexed = 0, denied = 0, failed = 0, deferred = 0;
  const retryLater = [];
  const fetchedByHost = new Map();
  const startedAt = Date.now();

  while (queueState.queue.length && visited < MAX_PAGES && Date.now() - startedAt < BUDGET_MS) {
    const item = takeNextCrawlItem(queueState);
    if (!item) break;
    if (queueState.seen.includes(item.url)) continue;

    let url;
    try { url = new URL(item.url); } catch { continue; }
    const hostKey = url.hostname.toLowerCase();
    if ((fetchedByHost.get(hostKey) || 0) >= MAX_PER_HOST) {
      queueState.queue.push(item);
      deferred++;
      if (deferred > queueState.queue.length + 8) break;
      continue;
    }
    deferred = 0;
    visited++;
    fetchedByHost.set(hostKey, (fetchedByHost.get(hostKey) || 0) + 1);

    if (SKIP_EXT.test(url.pathname) || SKIP_PATH.test(url.pathname)) {
      markCrawlVisited(queueState, item.url);
      continue;
    }

    const policy = await getRobots(item.origin, redirectRules);
    if (!allowedByRobots(url, policy)) {
      denied++;
      markCrawlVisited(queueState, item.url);
      continue;
    }

    try {
      await waitForHost(url.hostname, policy.delay);
      const page = await fetchLimited(url.href, {
        maxBytes: MAX_BYTES,
        redirectRules,
        onRedirect: async (target) => {
          const targetPolicy = await getRobots(target.origin, redirectRules);
          if (!allowedByRobots(target, targetPolicy)) {
            throw new Error('La ruta de destino está bloqueada por robots.txt.');
          }
        }
      });

      markCrawlVisited(queueState, item.url);
      markCrawlVisited(queueState, page.url);
      if (!/text\/html|application\/xhtml\+xml/i.test(page.contentType)) continue;

      const pageOrigin = new URL(page.url).origin;
      scopes.set(new URL(page.url).hostname.toLowerCase(), pageOrigin);
      const pagePolicy = await getRobots(pageOrigin, redirectRules);
      if (!seedOrigins.has(pageOrigin)) {
        seedOrigins.add(pageOrigin);
        await discoverSitemaps(pageOrigin, pagePolicy, redirectRules, queueState, scopes);
      }

      const data = extractPage(page.text, page.url);
      if (!data.noindex && data.content.length > 80) {
        const canonical = new URL(data.canonical);
        if (canonical.protocol === 'https:' &&
            canonical.hostname.toLowerCase() === new URL(page.url).hostname.toLowerCase()) {
          byUrl.set(canonical.href, {
            url: canonical.href,
            title: data.title,
            description: data.description,
            content: data.content,
            images: data.images,
            language: data.language || undefined,
            author: data.author || undefined,
            publishedAt: data.publishedAt || undefined,
            updated: data.updated || undefined,
            crawledAt: new Date().toISOString()
          });
          if (canonical.pathname === '/' || canonical.pathname === '') continue;
          indexed++;
        }
      }

      if (item.depth < 2) {
        let external = 0;
        for (const link of data.links) {
          const target = new URL(link);
          const scope = scopes.get(target.hostname.toLowerCase());
          const sameHost = scope && target.origin === scope;
          if (!sameHost) {
            if (item.depth > 0 || external >= 2 || isBlockedDiscoveryHost(target.hostname)) continue;
            external++;
          }
          enqueueCrawlUrl(queueState, {
            url: target.href,
            origin: target.origin,
            depth: item.depth + 1,
            source: sameHost ? 'link' : 'external'
          });
        }
      }
      console.log((data.noindex ? 'NOINDEX ' : 'INDEXED ') + page.url);
    } catch (error) {
      failed++;
      console.warn('No se pudo rastrear:', url.href, String(error));
      if (item.attempts < 1) retryLater.push({ ...item, attempts: item.attempts + 1 });
      else markCrawlVisited(queueState, item.url);
    }
  }

  // Failed network fetches remain pending for the next crawler run instead of
  // being silently discarded or retried repeatedly in the same run.
  for (const item of retryLater) enqueueCrawlUrl(queueState, item, { maxQueue: 50000, maxDepth: 1 });

  index.documents = [...byUrl.values()].slice(-10000);
  index.updatedAt = new Date().toISOString();
  index.crawl = {
    visited,
    indexed,
    denied,
    failed,
    maxPages: MAX_PAGES,
    pending: queueState.queue.length
  };
  await saveIndex(index);
  await saveQueueState(queueState);

  console.log(JSON.stringify({
    visited,
    indexed,
    deniedByRobots: denied,
    failed,
    pendingQueue: queueState.queue.length,
    rememberedUrls: queueState.seen.length,
    totalDocuments: index.documents.length,
    indexPath: INDEX_PATH,
    queuePath: QUEUE_PATH
  }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  crawl().catch(error => {
    console.error('Linden crawler falló:', error);
    process.exitCode = 1;
  });
}
