import fs from 'node:fs';

const indexPath = process.env.LINDEN_INDEX_PATH;
const queuePath = process.env.LINDEN_QUEUE_PATH;
const maxDocs = Math.max(20, Math.min(1200, Number(process.env.LINDEN_INDEX_MAX_DOCS || 1000)));
const maxAgeDays = Math.max(7, Number(process.env.LINDEN_INDEX_MAX_AGE_DAYS || 120));
const excluded = new Set(
  String(process.env.LINDEN_EXCLUDED_HOSTS || 'wikipedia.org,fundeu.es')
    .split(',')
    .map(host => host.trim().toLowerCase().replace(/^\./, ''))
    .filter(Boolean)
);

function excludedHost(url) {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return [...excluded].some(host => hostname === host || hostname.endsWith('.' + host));
  } catch {
    return true;
  }
}

function clip(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max) : text;
}

const raw = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
const byUrl = new Map();
for (const document of raw.documents || []) {
  if (!document?.url || !document.title || !document.content) continue;
  if (!document.url.startsWith('https://') || excludedHost(document.url)) continue;
  const crawledAt = Date.parse(document.crawledAt || '');
  if (Number.isFinite(crawledAt) && crawledAt < cutoff) continue;
  const compact = {
    url: document.url,
    title: clip(document.title, 180),
    description: clip(document.description, 400),
    content: clip(document.content, 4500),
    images: (Array.isArray(document.images) ? document.images : [])
      .filter(image => image?.imageUrl && String(image.imageUrl).startsWith('https://'))
      .slice(0, 4)
      .map(image => ({ imageUrl: image.imageUrl, alt: clip(image.alt, 140) })),
    crawledAt: document.crawledAt || raw.updatedAt || new Date().toISOString()
  };
  if (document.language) compact.language = clip(document.language, 16);
  if (document.author) compact.author = clip(document.author, 80);
  if (document.publishedAt) compact.publishedAt = clip(document.publishedAt, 40);
  if (document.updated) compact.updated = clip(document.updated, 40);
  byUrl.set(compact.url, compact);
}

const documents = [...byUrl.values()]
  .sort((a, b) => String(b.crawledAt).localeCompare(String(a.crawledAt)))
  .slice(0, maxDocs);

const index = {
  version: 1,
  contentExtractorVersion: Math.max(0, Math.floor(Number(raw.contentExtractorVersion) || 0)),
  updatedAt: new Date().toISOString(),
  documents,
  crawl: raw.crawl || null
};
if (queuePath && fs.existsSync(queuePath)) {
  const queue = JSON.parse(fs.readFileSync(queuePath, 'utf8'));
  const trimFront = (list, max) => {
    if (!Array.isArray(list)) return [];
    const kept = [];
    for (const item of list) {
      if (!item || excludedHost(item.url || item)) continue;
      kept.push(item);
      if (kept.length >= max) break;
    }
    return kept;
  };
  const compactQueue = {
    version: 1,
    updatedAt: new Date().toISOString(),
    queue: trimFront(queue.queue, 4000),
    seen: (Array.isArray(queue.seen) ? queue.seen.filter(item => item && !excludedHost(item)).slice(-8000) : []),
    sitemapQueue: trimFront(queue.sitemapQueue, 5000),
    sitemaps: queue.sitemaps && typeof queue.sitemaps === 'object' ? queue.sitemaps : {}
  };
  if (index.crawl && typeof index.crawl === 'object') {
    index.crawl = {
      ...index.crawl,
      pending: compactQueue.queue.length,
      rememberedUrls: compactQueue.seen.length,
      pendingSitemaps: compactQueue.sitemapQueue.length
    };
  }
  fs.writeFileSync(queuePath, JSON.stringify(compactQueue));
}

fs.writeFileSync(indexPath, JSON.stringify(index));

const hola = documents.filter(document => /hola/i.test(`${document.title} ${document.description} ${document.content}`));
console.log(JSON.stringify({
  documents: documents.length,
  bytes: fs.statSync(indexPath).size,
  hola: hola.length
}));
