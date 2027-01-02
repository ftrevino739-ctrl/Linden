import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const compactScript = path.join(root, 'firefox/search-engine/gateway/compact-index.mjs');

function runCompactor(inputCount, requestedLimit) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'linden-compact-'));
  try {
    const indexPath = path.join(directory, 'index.json');
    const documents = Array.from({ length: inputCount }, (_, i) => ({
      url: 'https://source-' + i + '.example.org/article/' + i,
      title: 'Searchable document ' + i,
      description: 'A useful independent article.',
      content: 'This is searchable body text for document number ' + i + '.',
      images: [],
      crawledAt: new Date().toISOString()
    }));
    fs.writeFileSync(indexPath, JSON.stringify({
      version: 1,
      contentExtractorVersion: 4,
      documents
    }));

    const result = spawnSync(process.execPath, [compactScript], {
      encoding: 'utf8',
      env: {
        ...process.env,
        LINDEN_INDEX_PATH: indexPath,
        LINDEN_INDEX_MAX_DOCS: String(requestedLimit)
      }
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test('index compaction allows more than the former 800-document ceiling', () => {
  const index = runCompactor(1050, 1050);
  assert.equal(index.documents.length, 1050);
  assert.equal(index.contentExtractorVersion, 4);
});

test('index compaction still enforces the new 1200-document hard ceiling', () => {
  const index = runCompactor(1300, 1300);
  assert.equal(index.documents.length, 1200);
});

test('index compaction preserves the full 5000-entry sitemap discovery queue', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'linden-sitemap-compact-'));
  try {
    const indexPath = path.join(directory, 'index.json');
    const queuePath = path.join(directory, 'crawl-queue.json');
    const sitemapQueue = Array.from({ length: 5100 }, (_, i) => ({
      url: 'https://sitemap-' + i + '.example.org/sitemap.xml',
      rootOrigin: 'https://sitemap-' + i + '.example.org',
      allowedOrigins: ['https://sitemap-' + i + '.example.org'],
      offset: 0,
      attempts: 0
    }));
    fs.writeFileSync(indexPath, JSON.stringify({
      version: 1,
      contentExtractorVersion: 4,
      documents: [{
        url: 'https://docs.example.org/article',
        title: 'Searchable sitemap queue test',
        description: 'A valid searchable document.',
        content: 'Preserve all pending sitemap discovery entries.',
        images: [],
        crawledAt: new Date().toISOString()
      }]
    }));
    fs.writeFileSync(queuePath, JSON.stringify({
      version: 1,
      queue: [],
      seen: [],
      sitemapQueue,
      sitemaps: {}
    }));

    const result = spawnSync(process.execPath, [compactScript], {
      encoding: 'utf8',
      env: {
        ...process.env,
        LINDEN_INDEX_PATH: indexPath,
        LINDEN_QUEUE_PATH: queuePath,
        LINDEN_INDEX_MAX_DOCS: '1200'
      }
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const persisted = JSON.parse(fs.readFileSync(queuePath, 'utf8'));
    assert.equal(persisted.sitemapQueue.length, 5000);
    assert.equal(persisted.sitemapQueue[0].url, sitemapQueue[0].url);
    assert.equal(persisted.sitemapQueue.at(-1).url, sitemapQueue[4999].url);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

