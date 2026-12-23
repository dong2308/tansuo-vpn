'use strict';
const fs = require('fs');
const path = require('path');

const SEA = (() => {
  try { const s = require('node:sea'); return s.isSea() ? s : null; } catch { return null; }
})();

// Inside a single-file build there is no source directory to read from: keep
// every writable file next to the executable so the app stays portable.
const ROOT = SEA ? path.dirname(process.execPath) : path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data');

function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}

function writeJson(p, obj) {
  ensureDir(path.dirname(p));
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, p);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const idx = i++;
      if (idx >= items.length) return;
      try { out[idx] = await fn(items[idx], idx); } catch (e) { out[idx] = undefined; }
    }
  });
  await Promise.all(workers);
  return out;
}

module.exports = { ROOT, DATA, isSea: !!SEA, sea: SEA, ensureDir, readJson, writeJson, sleep, mapLimit };
