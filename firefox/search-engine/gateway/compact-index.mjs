import fs from 'node:fs';

const indexPath = process.env.LINDEN_INDEX_PATH;
const queuePath = process.env.LINDEN_QUEUE_PATH;
const maxDocs = Math.max(20, Math.min(400, Number(process.env.LINDEN_INDEX_MAX_DOCS || 250)));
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
    content: clip(document.content, 12000),
    images: (Array.isArray(document.images) ? document.images : [])
      .filter(image => image?.imageUrl && String(image.imageUrl).startsWith('https://'))
      .slice(0, 4)
      .map(image => ({ imageUrl: image.imageUrl, alt: clip(image.alt, 140) })),
    crawledAt: document.crawledAt || raw.updatedAt || new Date().toISOString()
  };
  byUrl.set(compact.url, compact);
}

const documents = [...byUrl.values()]
  .sort((a, b) => String(b.crawledAt).localeCompare(String(a.crawledAt)))
  .slice(0, maxDocs);

const index = {
  version: 1,
  updatedAt: new Date().toISOString(),
  documents,
  crawl: raw.crawl || null
};
fs.writeFileSync(indexPath, JSON.stringify(index));

if (queuePath && fs.existsSync(queuePath)) {
  const queue = JSON.parse(fs.readFileSync(queuePath, 'utf8'));
  const trim = (list, max) => (Array.isArray(list) ? list.filter(item => item && !excludedHost(item.url || item)).slice(-max) : []);
  const compactQueue = {
    version: 1,
    updatedAt: new Date().toISOString(),
    queue: trim(queue.queue, 1500).slice(0, 1500),
    seen: trim(queue.seen, 4000),
    sitemapQueue: trim(queue.sitemapQueue, 40).slice(0, 40),
    sitemaps: queue.sitemaps && typeof queue.sitemaps === 'object' ? queue.sitemaps : {}
  };
  fs.writeFileSync(queuePath, JSON.stringify(compactQueue));
}

const hola = documents.filter(document => /hola/i.test(`${document.title} ${document.description} ${document.content}`));
console.log(JSON.stringify({
  documents: documents.length,
  bytes: fs.statSync(indexPath).size,
  hola: hola.length
}));
