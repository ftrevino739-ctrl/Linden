import { isIP } from 'node:net';

import { isIP } from 'node:net';

function ipv4Number(address) {
  return address.split('.').reduce((value, part) => (value * 256) + Number(part), 0);
}

function inIpv4Range(address, network, prefix) {
  const shift = 32 - prefix;
  return Math.floor(ipv4Number(address) / (2 ** shift)) ===
    Math.floor(ipv4Number(network) / (2 ** shift));
}

function ipv6Number(address) {
  let value = address.toLowerCase();
  if (value.includes('.')) {
    const split = value.lastIndexOf(':');
    const ipv4 = value.slice(split + 1).split('.').map(Number);
    const tail = [((ipv4[0] << 8) | ipv4[1]).toString(16), ((ipv4[2] << 8) | ipv4[3]).toString(16)];
    value = value.slice(0, split + 1) + tail.join(':');
  }
  const halves = value.split('::');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
  const words = halves.length === 1
    ? left
    : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  if (words.length !== 8) throw new Error('Invalid IPv6 address');
  return words.reduce((result, word) => (result << 16n) | BigInt('0x' + (word || '0')), 0n);
}

/** Conservative SSRF filter: only globally routable IPv4 and IPv6 are accepted. */
export function isPrivateAddress(address) {
  const version = isIP(address);
  if (version === 4) {
    const blocked = [
      ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10],
      ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
      ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
      ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
      ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]
    ];
    return blocked.some(([network, prefix]) => inIpv4Range(address, network, prefix));
  }
  if (version !== 6) return true;
  const value = ipv6Number(address);
  const globalStart = 0x20000000000000000000000000000000n; // 2000::/3
  const globalEnd = 0x40000000000000000000000000000000n;
  if (value < globalStart || value >= globalEnd) return true;
  const blocked = [
    ['2001:db8::', 32], ['2001:2::', 48], ['2001:10::', 28],
    ['2002::', 16]
  ];
  return blocked.some(([network, prefix]) => {
    const base = ipv6Number(network);
    const shift = 128n - BigInt(prefix);
    return (value >> shift) === (base >> shift);
  });
}

export function normalizeHostname(value) {
  return String(value || '').trim().toLowerCase().replace(/\.$/, '');
}

export function parseRedirectRules(text) {
  const rules = new Map();
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.split('#')[0].trim();
    if (!line) continue;
    const [sourceRaw, targetRaw, extra] = line.split(/\s+/);
    if (!sourceRaw || !targetRaw || extra) {
      throw new Error('Regla de redirección inválida: ' + raw);
    }
    const source = normalizeHostname(sourceRaw);
    const target = normalizeHostname(targetRaw);
    if (!/^[a-z0-9.-]+$/.test(source) || !/^[a-z0-9.-]+$/.test(target) ||
        source.startsWith('.') || target.startsWith('.') ||
        source.includes('..') || target.includes('..')) {
      throw new Error('Host inválido en regla de redirección: ' + raw);
    }
    if (!rules.has(source)) rules.set(source, new Set());
    rules.get(source).add(target);
  }
  return rules;
}

export function isRedirectHostAllowed(fromHost, toHost, rules = new Map()) {
  const from = normalizeHostname(fromHost);
  const to = normalizeHostname(toHost);
  if (!from || !to) return false;
  if (from === to) return true;
  return rules.get(from)?.has(to) === true;
}

/**
 * Resolve one redirect hop. Host changes are allowed only through an explicit
 * source -> destination rule. Every hop is checked independently.
 */
export function resolveSafeRedirect(currentValue, location, rules = new Map()) {
  const current = new URL(currentValue);
  const target = new URL(location, current);

  if (target.protocol !== 'https:' || target.username || target.password ||
      !target.hostname || (target.port && target.port !== '443')) {
    throw new Error('La redirección no apunta a una URL HTTPS pública válida.');
  }
  if (!isRedirectHostAllowed(current.hostname, target.hostname, rules)) {
    throw new Error('Se rechazó una redirección fuera del dominio autorizado.');
  }
  return target;
}

export function createPinnedLookup(address) {
  const family = isIP(address);
  if (!family || isPrivateAddress(address)) {
    throw new Error('No se puede fijar una dirección IP no pública.');
  }
  return (_hostname, options, callback) => {
    if (options?.all) callback(null, [{ address, family }]);
    else callback(null, address, family);
  };
}
