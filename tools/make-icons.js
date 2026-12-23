'use strict';
// App icons for the PWA / iOS home screen: a neon gradient tile with a bolt.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(w, h, rgba) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (stride + 1)] = 0; rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const BOLT = [[0.575, 0.10], [0.285, 0.545], [0.475, 0.545], [0.405, 0.90], [0.715, 0.435], [0.525, 0.435]];
function inPoly(pts, x, y) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function make(size) {
  const img = Buffer.alloc(size * size * 4);
  const r = size * 0.22;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size, ny = y / size;
      // rounded square mask
      const dx = Math.max(0, Math.abs(x - size / 2) - (size / 2 - r));
      const dy = Math.max(0, Math.abs(y - size / 2) - (size / 2 - r));
      const dist = Math.hypot(dx, dy) - r;
      const cov = 1 - sm(-1.2, 1.2, dist);
      let cr = 79 + 60 * nx, cg = 92 + 20 * ny, cb = 246 - 40 * nx;
      // diagonal light band
      const band = Math.exp(-Math.pow((nx + ny) - 0.95, 2) / 0.06) * 0.25;
      cr += 255 * band; cg += 255 * band; cb += 255 * band;
      if (inPoly(BOLT, nx, ny)) { cr = 255; cg = 255; cb = 255; }
      const o = (y * size + x) * 4;
      img[o] = cl(Math.round(cr), 0, 255); img[o + 1] = cl(Math.round(cg), 0, 255); img[o + 2] = cl(Math.round(cb), 0, 255);
      img[o + 3] = Math.round(cov * 255);
    }
  }
  return png(size, size, img);
}

for (const size of [180, 192, 512, 1024]) {
  const out = path.join(__dirname, '..', 'ui', 'icon-' + size + '.png');
  fs.writeFileSync(out, make(size));
  console.log('wrote', out, Math.round(fs.statSync(out).size / 1024) + 'KB');
}

const iosIcon = path.join(__dirname, '..', 'ios', 'TansuoVPN', 'Resources', 'Assets.xcassets', 'AppIcon.appiconset', 'icon-1024.png');
fs.mkdirSync(path.dirname(iosIcon), { recursive: true });
fs.writeFileSync(iosIcon, make(1024));
console.log('wrote', iosIcon);