import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCrawlState,
  enqueueIndexRefresh,
  markCrawlVisited,
  markIndexedPagesVisited,
  takeNextCrawlItem
} from '../search-engine/gateway/crawl-discovery.mjs';

test('requeues indexed pages that were already marked visited and prioritizes them', () => {
  const first = 'https://docs.example.org/already-indexed';
  const second = 'https://docs.example.org/also-indexed';
  const discovered = 'https://docs.example.org/new-discovery';
  const state = createCrawlState({
    seen: [first, second, 'https://docs.example.org/old-visited'],
    queue: [{
      url: discovered,
      origin: 'https://docs.example.org',
      depth: 0,
      source: 'sitemap'
    }]
  });

  const queued = enqueueIndexRefresh(state, [
    { url: first },
    { url: second },
    { url: first + '#fragment' },
    { url: 'http://docs.example.org/insecure' }
  ]);

  assert.equal(queued, 2);
  assert.equal(state.seen.includes(first), false);
  assert.equal(state.seen.includes(second), false);
  assert.equal(state._seen.has(first), false);
  assert.deepEqual(state.queue.slice(0, 2).map(item => item.url), [first, second]);
  assert.ok(state.queue.slice(0, 2).every(item => item.source === 'refresh'));
  assert.equal(state.queue[2].url, discovered);

  const page = takeNextCrawlItem(state);
  assert.equal(page.url, first);
  assert.equal(page.source, 'refresh');
  assert.equal(markCrawlVisited(state, first), true);
});

test('promotes already queued indexed pages instead of adding duplicates', () => {
  const indexed = 'https://docs.example.org/pending-indexed';
  const ordinary = 'https://docs.example.org/ordinary-pending';
  const state = createCrawlState({
    queue: [
      { url: ordinary, origin: 'https://docs.example.org', depth: 0, source: 'sitemap' },
      { url: indexed, origin: 'https://docs.example.org', depth: 0, source: 'link' }
    ]
  });

  assert.equal(enqueueIndexRefresh(state, [{ url: indexed }]), 1);
  assert.equal(state.queue.length, 2);
  assert.equal(state.queue[0].url, indexed);
  assert.equal(state.queue[0].source, 'refresh');
  assert.equal(state.queue[1].url, ordinary);
});

test('ignores invalid and non-HTTPS documents during index refresh', () => {
  const state = createCrawlState();
  const queued = enqueueIndexRefresh(state, [
    { url: 'http://docs.example.org/insecure' },
    { url: 'javascript:alert(1)' },
    { url: 'not-a-url' },
    null
  ]);
  assert.equal(queued, 0);
  assert.deepEqual(state.queue, []);
});

test('preserves outstanding refresh pages across crawler restarts', () => {
  const pending = 'https://docs.example.org/pending-refresh';
  const finished = 'https://docs.example.org/already-refreshed';
  const state = createCrawlState({
    seen: [finished],
    queue: [{
      url: pending,
      origin: 'https://docs.example.org',
      depth: 0,
      source: 'refresh'
    }]
  });

  const result = markIndexedPagesVisited(state, [
    { url: pending },
    { url: finished }
  ]);

  assert.deepEqual(result, { marked: 0, pendingRefresh: 1 });
  assert.equal(state.queue.length, 1);
  assert.equal(state.queue[0].url, pending);
  assert.equal(state.seen.includes(pending), false);
  assert.equal(state.seen.includes(finished), true);
  assert.equal(takeNextCrawlItem(state).source, 'refresh');
});
