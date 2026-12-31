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
