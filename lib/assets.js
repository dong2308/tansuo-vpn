'use strict';
// UI files live on disk in development and inside the executable's SEA blob in
// the single-file build. Everything goes through this module so nothing else
// has to care which mode it is running in.
const fs = require('fs');
const path = require('path');
const { ROOT, sea } = require('./util');

const UI_FILES = new Set(['index.html', 'style.css', 'app.js', 'bg.jpg', 'icon-192.png']);

function raw(name) {
  if (sea) {
    try { return Buffer.from(sea.getRawAsset(name)); } catch { /* fall through */ }
  }
  return null;
}

function readBuffer(name) {
  const buf = raw(name);
  if (buf) return buf;
  try { return fs.readFileSync(path.join(ROOT, name)); } catch { return null; }
}

function readText(name, fallback = '') {
  const buf = readBuffer(name);
  return buf ? buf.toString('utf8') : fallback;
}

function uiFile(name) {
  const clean = String(name || '').replace(/^\/+/, '');
  return UI_FILES.has(clean) ? readBuffer('ui/' + clean) : null;
}

function hasEmbedded(name) { return !!raw(name); }

module.exports = { UI_FILES, uiFile, readBuffer, readText, hasEmbedded };
