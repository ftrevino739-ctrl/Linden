export const MAX_SITEMAP_QUEUE = 5000;
const MAX_SITEMAP_HISTORY = 5000;
const SITEMAP_REFRESH_MS = 24 * 60 * 60 * 1000;

function decodeXml(value) {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, value) => String.fromCodePoint(Math.min(Number(value), 0x10ffff)))
    .replace(/&#x([\da-f]+);/gi, (_, value) => String.fromCodePoint(Math.min(parseInt(value, 16), 0x10ffff)));
}

export function normalizeCrawlUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password ||
        !url.hostname || (url.port && url.port !== '443')) return '';
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_|fbclid$|gclid$|mc_cid$|mc_eid$)/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return '';
  }
}

function normalizeOrigin(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password ||
        (url.port && url.port !== '443')) return '';
    return url.origin;
  } catch {
    return '';
  }
}

export function parseSitemapBatch(xml, baseUrl, { limit = 5000, offset = 0 } = {}) {
  const base = new URL(baseUrl);
  const maxResults = Math.max(1, Math.min(5000, Math.floor(Number(limit) || 5000)));
  const startOffset = Math.max(0, Math.min(50000, Math.floor(Number(offset) || 0)));
  const locations = [];
  const seen = new Set();
  const pattern = /<loc\b[^>]*>([\s\S]*?)<\/loc\s*>/gi;
  let validIndex = 0;

  for (const match of String(xml || '').matchAll(pattern)) {
    const raw = decodeXml(match[1]).trim();
    if (!raw) continue;
    let resolved;
    try {
      resolved = normalizeCrawlUrl(new URL(raw, base).href);
    } catch {
      continue;
    }
    if (!resolved || seen.has(resolved)) continue;
    seen.add(resolved);

    if (validIndex < startOffset) {
      validIndex++;
      continue;
    }
    if (locations.length >= maxResults) {
      return {
        locations,
        nextOffset: validIndex,
        exhausted: false
      };
    }

    locations.push(resolved);
    validIndex++;
  }

  return {
    locations,
    nextOffset: validIndex,
    exhausted: true
  };
}

export function parseSitemapLocations(xml, baseUrl, limit = 5000) {
  return parseSitemapBatch(xml, baseUrl, { limit }).locations;
}

function sitemapKey(rootOrigin, url) {
  return rootOrigin + '\u0000' + url;
}

export function isSitemapDue(state, value, {
  now = Date.now(),
  refreshMs = SITEMAP_REFRESH_MS
} = {}) {
  const url = normalizeCrawlUrl(value);
  if (!url) return false;
  const checkedAt = Number(state.sitemaps[url]);
  return !Number.isFinite(checkedAt) || now - checkedAt >= refreshMs;
}

export function markSitemapChecked(state, value, checkedAt = Date.now()) {
  const url = normalizeCrawlUrl(value);
  const timestamp = Number(checkedAt);
  if (!url || !Number.isFinite(timestamp)) return false;

  state.sitemaps[url] = timestamp;
  const entries = Object.entries(state.sitemaps);
  if (entries.length > MAX_SITEMAP_HISTORY) {
    entries.sort((left, right) => left[1] - right[1]);
    for (const [oldUrl] of entries.slice(0, entries.length - MAX_SITEMAP_HISTORY)) {
      delete state.sitemaps[oldUrl];
    }
  }
  return true;
}

export function enqueueSitemapUrl(state, item, { maxQueue = MAX_SITEMAP_QUEUE } = {}) {
  const url = normalizeCrawlUrl(item?.url);
  const rootOrigin = normalizeOrigin(item?.rootOrigin);
  if (!url || !rootOrigin || !isSitemapDue(state, url)) return false;

  const allowedOrigins = [...new Set(
    (Array.isArray(item?.allowedOrigins) ? item.allowedOrigins : [rootOrigin])
      .map(normalizeOrigin)
      .filter(Boolean)
  )];
  if (!allowedOrigins.includes(new URL(url).origin)) return false;

  const key = sitemapKey(rootOrigin, url);
  if (state._sitemapQueued.has(key) || state.sitemapQueue.length >= maxQueue) return false;

  state.sitemapQueue.push({
    url,
    rootOrigin,
    allowedOrigins,
    offset: Math.max(0, Math.min(50000, Math.floor(Number(item?.offset) || 0))),
    attempts: Math.max(0, Math.floor(Number(item?.attempts) || 0))
  });
  state._sitemapQueued.add(key);
  return true;
}

export function takeNextSitemapUrl(state, rootOrigin) {
  const normalizedRoot = normalizeOrigin(rootOrigin);
  if (!normalizedRoot) return null;
  const index = state.sitemapQueue.findIndex(item => item.rootOrigin === normalizedRoot);
  if (index < 0) return null;

  const [item] = state.sitemapQueue.splice(index, 1);
  state._sitemapQueued.delete(sitemapKey(item.rootOrigin, item.url));
  return item;
}

function makeState(saved = {}) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = {};
  const seen = Array.isArray(saved.seen)
    ? [...new Set(saved.seen.map(normalizeCrawlUrl).filter(Boolean))].slice(-50000)
    : [];
  const sitemaps = {};
  if (saved.sitemaps && typeof saved.sitemaps === 'object' && !Array.isArray(saved.sitemaps)) {
    const checked = Object.entries(saved.sitemaps)
      .map(([url, timestamp]) => [normalizeCrawlUrl(url), Number(timestamp)])
      .filter(([url, timestamp]) => url && Number.isFinite(timestamp))
      .sort((left, right) => left[1] - right[1])
      .slice(-MAX_SITEMAP_HISTORY);
    for (const [url, timestamp] of checked) sitemaps[url] = timestamp;
  }

  const state = {
    version: 1,
    seen,
    queue: [],
    sitemapQueue: [],
    sitemaps,
    updatedAt: saved.updatedAt || null
  };
  Object.defineProperty(state, '_seen', { value: new Set(seen), enumerable: false });
  Object.defineProperty(state, '_queued', { value: new Set(), enumerable: false });
  Object.defineProperty(state, '_sitemapQueued', { value: new Set(), enumerable: false });

  if (Array.isArray(saved.queue)) {
    for (const item of saved.queue) enqueueCrawlUrl(state, item);
  }
  if (Array.isArray(saved.sitemapQueue)) {
    for (const item of saved.sitemapQueue) enqueueSitemapUrl(state, item);
  }
  return state;
}

export function createCrawlState(saved = {}) {
  return makeState(saved);
}

export function enqueueCrawlUrl(state, item, { maxQueue = 50000, maxDepth = 1 } = {}) {
  const url = normalizeCrawlUrl(item?.url);
  if (!url) return false;
  let origin;
  try {
    origin = new URL(item.origin).origin;
  } catch {
    return false;
  }
  if (new URL(url).origin !== origin) return false;
  const depth = Math.max(0, Math.floor(Number(item.depth) || 0));
  if (depth > maxDepth || state._seen.has(url) || state._queued.has(url) ||
      state.queue.length >= maxQueue) return false;
  state.queue.push({
    url,
    origin,
    depth,
    source: String(item.source || 'discovered').slice(0, 40),
    attempts: Math.max(0, Math.floor(Number(item.attempts) || 0))
  });
  state._queued.add(url);
  return true;
}

export function enqueueIndexRefresh(state, documents, { maxQueue = 50000 } = {}) {
  if (!state || !Array.isArray(state.queue) || !Array.isArray(state.seen) ||
      !(state._seen instanceof Set)) return 0;

  const refreshUrls = new Set();
  for (const document of Array.isArray(documents) ? documents : []) {
    const url = normalizeCrawlUrl(document?.url);
    if (!url) continue;

    if (state._seen.has(url)) {
      state._seen.delete(url);
      state.seen = state.seen.filter(value => value !== url);
    }

    const queued = state.queue.find(item => item.url === url);
    if (queued) {
      queued.source = 'refresh';
      refreshUrls.add(url);
      continue;
    }

    let origin;
    try {
      origin = new URL(url).origin;
    } catch {
      continue;
    }

    if (enqueueCrawlUrl(state, {
      url,
      origin,
      depth: 0,
      source: 'refresh'
    }, { maxQueue, maxDepth: 0 })) {
      refreshUrls.add(url);
    }
  }

  if (refreshUrls.size) {
    state.queue = [
      ...state.queue.filter(item => refreshUrls.has(item.url)),
      ...state.queue.filter(item => !refreshUrls.has(item.url))
    ];
  }
  return refreshUrls.size;
}

export function markIndexedPagesVisited(state, documents) {
  if (!state || !Array.isArray(state.queue) || !Array.isArray(state.seen) ||
      !(state._seen instanceof Set)) return { marked: 0, pendingRefresh: 0 };

  const pendingRefresh = new Set(
    state.queue.filter(item => item.source === 'refresh').map(item => item.url)
  );
  let marked = 0;

  for (const document of Array.isArray(documents) ? documents : []) {
    const url = normalizeCrawlUrl(document?.url);
    if (!url) continue;
    if (pendingRefresh.has(url)) {
      if (state._seen.has(url)) {
        state._seen.delete(url);
        state.seen = state.seen.filter(value => value !== url);
      }
      continue;
    }
    if (markCrawlVisited(state, url)) marked += 1;
  }

  return { marked, pendingRefresh: pendingRefresh.size };
}

export function takeNextCrawlItem(state) {
  const item = state.queue.shift() || null;
  if (item) state._queued.delete(item.url);
  return item;
}

export function markCrawlVisited(state, value) {
  const url = normalizeCrawlUrl(value);
  if (!url) return false;
  if (state._queued.has(url)) {
    state._queued.delete(url);
    state.queue = state.queue.filter(item => item.url !== url);
  }
  if (state._seen.has(url)) return false;
  state._seen.add(url);
  state.seen.push(url);
  if (state.seen.length > 50000) {
    const removed = state.seen.splice(0, state.seen.length - 50000);
    for (const old of removed) state._seen.delete(old);
  }
  return true;
}
