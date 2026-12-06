import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCrawlState,
  enqueueCrawlUrl,
  enqueueSitemapUrl,
  isSitemapDue,
  markSitemapChecked,
  markCrawlVisited,
  normalizeCrawlUrl,
  parseSitemapBatch,
  parseSitemapLocations,
  takeNextCrawlItem,
  takeNextSitemapUrl
} from '../search-engine/gateway/crawl-discovery.mjs';

test('parses ordinary URL sitemaps and normalizes fragments', () => {
  const xml = `<?xml version="1.0"?>
  <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <url><loc>https://docs.example.org/a</loc></url>
    <url><loc>https://docs.example.org/b#section</loc></url>
    <url><loc>https://docs.example.org/a</loc></url>
  </urlset>`;
  assert.deepEqual(
    parseSitemapLocations(xml, 'https://docs.example.org/sitemap.xml'),
    ['https://docs.example.org/a', 'https://docs.example.org/b']
  );
});

test('large sitemaps can be read in ordered batches without losing later locations', () => {
  const xml = `<urlset>
    <url><loc>https://docs.example.org/a</loc></url>
    <url><loc>https://docs.example.org/b#part</loc></url>
    <url><loc>https://docs.example.org/a</loc></url>
    <url><loc>https://docs.example.org/c</loc></url>
    <url><loc>https://docs.example.org/d</loc></url>
  </urlset>`;
  const first = parseSitemapBatch(xml, 'https://docs.example.org/sitemap.xml', { limit: 2 });
  assert.deepEqual(first.locations, [
    'https://docs.example.org/a',
    'https://docs.example.org/b'
  ]);
  assert.equal(first.nextOffset, 2);
  assert.equal(first.exhausted, false);

  const second = parseSitemapBatch(xml, 'https://docs.example.org/sitemap.xml', {
    limit: 2,
    offset: first.nextOffset
  });
  assert.deepEqual(second.locations, [
    'https://docs.example.org/c',
    'https://docs.example.org/d'
  ]);
  assert.equal(second.nextOffset, 4);
  assert.equal(second.exhausted, true);
});

test('parses sitemap indexes and decodes XML entities', () => {
  const xml = `<sitemapindex>
    <sitemap><loc>https://docs.example.org/part-1.xml</loc></sitemap>
    <sitemap><loc>https://docs.example.org/part-2.xml?a=1&amp;b=2</loc></sitemap>
  </sitemapindex>`;
  assert.deepEqual(
    parseSitemapLocations(xml, 'https://docs.example.org/sitemap.xml'),
    [
      'https://docs.example.org/part-1.xml',
      'https://docs.example.org/part-2.xml?a=1&b=2'
    ]
  );
});

test('rejects non-HTTPS, credentials, nonstandard ports and malformed entries', () => {
  const xml = `<urlset>
    <url><loc>http://docs.example.org/no</loc></url>
    <url><loc>https://user:pass@docs.example.org/no</loc></url>
    <url><loc>https://docs.example.org:8443/no</loc></url>
    <url><loc>https://[invalid-host/</loc></url>
  </urlset>`;
  assert.deepEqual(parseSitemapLocations(xml, 'https://docs.example.org/sitemap.xml'), []);
  assert.equal(normalizeCrawlUrl('http://docs.example.org/'), '');
});

test('limits sitemap extraction and uses the sitemap URL as the relative base', () => {
  const xml = `<urlset><url><loc>/one</loc></url><url><loc>/two</loc></url></urlset>`;
  assert.deepEqual(
    parseSitemapLocations(xml, 'https://docs.example.org/maps/site.xml', 1),
    ['https://docs.example.org/one']
  );
});

test('persistent crawl queue deduplicates queued and visited URLs', () => {
  const state = createCrawlState();
  const first = { url: 'https://docs.example.org/page#top', origin: 'https://docs.example.org', depth: 0, source: 'seed' };
  assert.equal(enqueueCrawlUrl(state, first), true);
  assert.equal(enqueueCrawlUrl(state, first), false);
  const item = takeNextCrawlItem(state);
  assert.equal(item.url, 'https://docs.example.org/page');
  assert.equal(markCrawlVisited(state, item.url), true);
  assert.equal(enqueueCrawlUrl(state, first), false);
});

test('queue state survives JSON persistence and retains pending work', () => {
  const state = createCrawlState();
  enqueueCrawlUrl(state, {
    url: 'https://docs.example.org/pending',
    origin: 'https://docs.example.org',
    depth: 1,
    source: 'sitemap'
  });
  markCrawlVisited(state, 'https://docs.example.org/old');
  const restored = createCrawlState(JSON.parse(JSON.stringify(state)));
  assert.equal(restored.seen.includes('https://docs.example.org/old'), true);
  assert.equal(restored.queue.length, 1);
  assert.equal(takeNextCrawlItem(restored).source, 'sitemap');
});

test('queue only accepts URLs within their declared origin scope', () => {
  const state = createCrawlState();
  assert.equal(enqueueCrawlUrl(state, {
    url: 'https://other.example.org/page',
    origin: 'https://docs.example.org',
    depth: 0
  }), false);
  assert.equal(enqueueCrawlUrl(state, {
    url: 'https://docs.example.org/page',
    origin: 'https://docs.example.org',
    depth: 2
  }), false);
});


test('malformed persisted state resets safely', () => {
  const state = createCrawlState(null);
  assert.deepEqual(state.queue, []);
  assert.deepEqual(state.seen, []);
});


test('pending sitemap index work survives queue persistence', () => {
  const state = createCrawlState();
  const rootOrigin = 'https://docs.example.org';
  assert.equal(enqueueSitemapUrl(state, {
    url: 'https://docs.example.org/sitemap.xml',
    rootOrigin,
    allowedOrigins: [rootOrigin]
  }), true);
  const root = takeNextSitemapUrl(state, rootOrigin);
  assert.equal(root.url, 'https://docs.example.org/sitemap.xml');

  const child = {
    url: 'https://docs.example.org/part-2.xml',
    rootOrigin,
    allowedOrigins: [rootOrigin],
    offset: 2500
  };
  assert.equal(enqueueSitemapUrl(state, child), true);

  const restored = createCrawlState(JSON.parse(JSON.stringify(state)));
  assert.equal(restored.sitemapQueue.length, 1);
  const restoredChild = takeNextSitemapUrl(restored, rootOrigin);
  assert.equal(restoredChild.url, child.url);
  assert.equal(restoredChild.offset, 2500);
});

test('successfully checked sitemaps wait until their refresh interval expires', () => {
  const state = createCrawlState();
  const sitemap = 'https://docs.example.org/sitemap.xml';
  const checkedAt = 100000;

  assert.equal(markSitemapChecked(state, sitemap, checkedAt), true);
  assert.equal(isSitemapDue(state, sitemap, { now: checkedAt + 86399999 }), false);
  assert.equal(isSitemapDue(state, sitemap, { now: checkedAt + 86400000 }), true);
  assert.equal(enqueueSitemapUrl(state, {
    url: sitemap,
    rootOrigin: 'https://docs.example.org'
  }, { maxQueue: 1 }), true);
});

test('sitemap queue rejects out-of-scope URLs and duplicate pending entries', () => {
  const state = createCrawlState();
  const rootOrigin = 'https://docs.example.org';
  const entry = {
    url: 'https://docs.example.org/part-1.xml',
    rootOrigin,
    allowedOrigins: [rootOrigin]
  };

  assert.equal(enqueueSitemapUrl(state, entry), true);
  assert.equal(enqueueSitemapUrl(state, entry), false);
  assert.equal(enqueueSitemapUrl(state, {
    url: 'https://other.example.org/part-2.xml',
    rootOrigin,
    allowedOrigins: [rootOrigin]
  }), false);
});

test('sitemap queue has a fixed upper bound', () => {
  const state = createCrawlState();
  assert.equal(enqueueSitemapUrl(state, {
    url: 'https://docs.example.org/one.xml',
    rootOrigin: 'https://docs.example.org'
  }, { maxQueue: 1 }), true);
  assert.equal(enqueueSitemapUrl(state, {
    url: 'https://docs.example.org/two.xml',
    rootOrigin: 'https://docs.example.org'
  }, { maxQueue: 1 }), false);
});

test('malformed sitemap queue records are discarded during recovery', () => {
  const restored = createCrawlState({
    sitemapQueue: [
      null,
      { url: 'http://docs.example.org/insecure.xml', rootOrigin: 'https://docs.example.org' },
      { url: 'https://docs.example.org/valid.xml', rootOrigin: 'https://docs.example.org' }
    ],
    sitemaps: {
      'http://docs.example.org/old.xml': 123,
      'https://docs.example.org/checked.xml': 456
    }
  });

  assert.equal(restored.sitemapQueue.length, 1);
  assert.equal(restored.sitemaps['https://docs.example.org/checked.xml'], 456);
  assert.equal(restored.sitemaps['http://docs.example.org/old.xml'], undefined);
});
