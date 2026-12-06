import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRedirectRules,
  isRedirectHostAllowed,
  resolveSafeRedirect,
  isPrivateAddress
} from '../search-engine/gateway/crawl-safety.mjs';

const rules = parseRedirectRules(`
# Explicit trusted aliases only
www.mozilla.org mozilla.org
www.mozilla.org www.firefox.com
mozilla.org www.mozilla.org
www.wikipedia.org wikipedia.org
www.wikipedia.org en.wikipedia.org
`);

test('same-host HTTPS redirects remain allowed without extra rules', () => {
  const target = resolveSafeRedirect(
    'https://developer.mozilla.org/en-US/',
    '/en-US/docs/Web',
    new Map()
  );
  assert.equal(target.href, 'https://developer.mozilla.org/en-US/docs/Web');
});

test('explicit host aliases allow legitimate redirects', () => {
  assert.equal(isRedirectHostAllowed('www.mozilla.org', 'mozilla.org', rules), true);
  assert.equal(isRedirectHostAllowed('www.mozilla.org', 'www.firefox.com', rules), true);
  assert.equal(isRedirectHostAllowed('www.firefox.com', 'www.mozilla.org', rules), false);
  const target = resolveSafeRedirect(
    'https://www.wikipedia.org/',
    'https://en.wikipedia.org/wiki/Main_Page',
    rules
  );
  assert.equal(target.hostname, 'en.wikipedia.org');
});

test('unlisted hosts and unlisted reverse directions are rejected', () => {
  assert.equal(isRedirectHostAllowed('www.mozilla.org', 'attacker.example', rules), false);
  assert.equal(isRedirectHostAllowed('en.wikipedia.org', 'www.wikipedia.org', rules), false);
  assert.throws(
    () => resolveSafeRedirect('https://www.mozilla.org/', 'https://attacker.example/', rules),
    /dominio autorizado/
  );
});

test('redirects cannot downgrade HTTPS or include credentials or nonstandard ports', () => {
  assert.throws(
    () => resolveSafeRedirect('https://example.org/', 'http://example.org/page', new Map()),
    /HTTPS/
  );
  assert.throws(
    () => resolveSafeRedirect('https://example.org/', 'https://user:pass@example.org/page', new Map()),
    /HTTPS/
  );
  assert.throws(
    () => resolveSafeRedirect('https://example.org/', 'https://example.org:8443/page', new Map()),
    /HTTPS/
  );
});

test('redirect rule parser rejects malformed or wildcard rules', () => {
  assert.throws(() => parseRedirectRules('*.example.org trusted.example.org'));
  assert.throws(() => parseRedirectRules('source.example.org target.example.org extra'));
});

test('crawler rejects non-public IPv4 ranges and special-use networks', () => {
  for (const address of ['0.1.2.3', '10.0.0.1', '100.64.0.1', '127.0.0.1', '169.254.1.1', '172.20.0.1', '192.0.2.1', '192.168.1.1', '198.18.0.1', '198.51.100.1', '203.0.113.1', '224.0.0.1', '240.0.0.1']) {
    assert.equal(isPrivateAddress(address), true, address);
  }
  assert.equal(isPrivateAddress('8.8.8.8'), false);
  assert.equal(isPrivateAddress('1.1.1.1'), false);
});

test('crawler rejects non-global, mapped, link-local and reserved IPv6 ranges', () => {
  for (const address of ['::', '::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', 'fc00::1', 'fd12::1', 'fe80::1', 'ff02::1', '2001:db8::1', '2001:2::1', '2001:10::1', '2002::1']) {
    assert.equal(isPrivateAddress(address), true, address);
  }
  assert.equal(isPrivateAddress('2606:4700:4700::1111'), false);
});

test('invalid address strings are rejected conservatively', () => {
  assert.equal(isPrivateAddress('not-an-ip'), true);
});

test('pinned lookup always returns the validated IP, never performs a second DNS lookup', async () => {
  const { createPinnedLookup } = await import('../search-engine/gateway/crawl-safety.mjs');
  const lookup = createPinnedLookup('93.184.216.34');
  const standard = await new Promise((resolve, reject) => lookup('rebound.example', {}, (error, address, family) => error ? reject(error) : resolve({address,family})));
  assert.deepEqual(standard, { address: '93.184.216.34', family: 4 });
  const all = await new Promise((resolve, reject) => lookup('rebound.example', {all:true}, (error, addresses) => error ? reject(error) : resolve(addresses)));
  assert.deepEqual(all, [{ address: '93.184.216.34', family: 4 }]);
  assert.throws(() => createPinnedLookup('127.0.0.1'), /no pública/);
  assert.throws(() => createPinnedLookup('not-an-ip'), /no pública/);
});

test('crawler HTTPS requests pin DNS results into the socket lookup option', async () => {
  const crawler = await (await import('node:fs/promises')).readFile(new URL('../search-engine/gateway/crawler.mjs', import.meta.url), 'utf8');
  assert.match(crawler, /lookup: createPinnedLookup\(address\)/);
  assert.match(crawler, /resolvePublicAddress\(current\)/);
  assert.doesNotMatch(crawler, /await assertPublicHttps\(current\)[\s\S]{0,300}fetch\(current/);
});
