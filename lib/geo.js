'use strict';
// Node names lie constantly, so the last resort is the IP itself. Results are
// cached on disk and only a small number of new addresses are queried per
// update to stay inside the public batch API limits.
const path = require('path');
const { DATA, readJson, writeJson } = require('./util');

const CACHE_FILE = path.join(DATA, 'geo.json');
let cache = readJson(CACHE_FILE, {});
let dirty = false;

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function isIpv4(s) { return IPV4.test(String(s || '')); }

async function queryBatch(ips) {
  const r = await fetch('http://ip-api.com/batch?fields=query,countryCode', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(ips.map(ip => ({ query: ip }))),
    signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) throw new Error('geo HTTP ' + r.status);
  return r.json();
}

// Prefix the Chinese flag on nodes whose server IP resolves to mainland China
// but whose name says nothing about the region.
async function markDomestic(nodes, max = 300) {
  const seen = new Set();
  const pending = [];
  for (const n of nodes) {
    const ip = String(n.server || '');
    if (!isIpv4(ip) || seen.has(ip)) continue;
    seen.add(ip);
    if (cache[ip] === undefined && pending.length < max) pending.push(ip);
  }
  let updated = 0;
  for (let i = 0; i < pending.length; i += 100) {
    try {
      const arr = await queryBatch(pending.slice(i, i + 100));
      for (const x of arr) {
        if (!x || !x.query) continue;
        cache[x.query] = x.countryCode || '';
        dirty = true;
      }
    } catch (e) { /* network hiccup: keep the old cache */ }
  }
  if (dirty) {
    try {
      const keys = Object.keys(cache);
      if (keys.length > 20000) for (const k of keys.slice(0, keys.length - 20000)) delete cache[k];
      writeJson(CACHE_FILE, cache);
      dirty = false;
    } catch { /* noop */ }
  }

  for (const n of nodes) {
    if (cache[n.server] !== 'CN') continue;
    if (/🇨🇳/.test(n.name)) continue;
    n.name = ('🇨🇳 ' + n.name).slice(0, 90);
    updated++;
  }
  return updated;
}

module.exports = { markDomestic, isIpv4 };