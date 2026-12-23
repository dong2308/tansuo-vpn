'use strict';
// Pixel-art pass: raw BGRA from tools/raw-bg.ps1 -> median-cut palette -> PNG.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const W = Number(process.argv[2] || 200);
const H = Number(process.argv[3] || 333);
const COLORS = Number(process.argv[4] || 28);
const SRC = process.argv[5] || path.join(process.env.TEMP, 'bg-raw.bin');
const OUT = process.argv[6] || path.join(__dirname, '..', 'ui', 'bg.png');

// ---------- PNG ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePNG(w, h, rgba) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- read BGRA ----------
const raw = fs.readFileSync(SRC);
if (raw.length !== W * H * 4) throw new Error(`expected ${W * H * 4} bytes, got ${raw.length}`);

const px = new Array(W * H);
for (let i = 0; i < W * H; i++) {
  const o = i * 4;
  px[i] = [raw[o + 2], raw[o + 1], raw[o]]; // B,G,R -> R,G,B
}

// ---------- median cut ----------
function boxStats(box) {
  let mn = [255, 255, 255], mx = [0, 0, 0];
  for (const p of box) {
    for (let k = 0; k < 3; k++) {
      if (p[k] < mn[k]) mn[k] = p[k];
      if (p[k] > mx[k]) mx[k] = p[k];
    }
  }
  let ch = 0;
  for (let k = 1; k < 3; k++) if (mx[k] - mn[k] > mx[ch] - mn[ch]) ch = k;
  return { range: mx[ch] - mn[ch], ch };
}

let boxes = [px];
while (boxes.length < COLORS) {
  let bi = -1, best = 0, bestCh = 0;
  for (let i = 0; i < boxes.length; i++) {
    if (boxes[i].length < 12) continue;
    const s = boxStats(boxes[i]);
    if (s.range > best) { best = s.range; bi = i; bestCh = s.ch; }
  }
  if (bi < 0) break;
  const b = boxes[bi].slice().sort((a, c) => a[bestCh] - c[bestCh]);
  const mid = b.length >> 1;
  boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
}

const palette = boxes.filter(b => b.length).map(b => {
  let r = 0, g = 0, bl = 0;
  for (const p of b) { r += p[0]; g += p[1]; bl += p[2]; }
  return [Math.round(r / b.length), Math.round(g / b.length), Math.round(bl / b.length)];
});

// ---------- map with ordered dither ----------
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const STEP = 30;
const out = Buffer.alloc(W * H * 4);
let used = new Set();

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const p0 = px[i];
    const bias = (B4[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * STEP;
    const r = p0[0] + bias, g = p0[1] + bias, b = p0[2] + bias;
    let best = Infinity, pick = 0;
    for (let k = 0; k < palette.length; k++) {
      const p = palette[k];
      const dr = r - p[0], dg = g - p[1], db = b - p[2];
      // weight green a little higher, like human vision
      const v = dr * dr * 0.85 + dg * dg * 1.3 + db * db * 0.85;
      if (v < best) { best = v; pick = k; }
    }
    used.add(pick);
    const p = palette[pick];
    const o = i * 4;
    out[o] = p[0]; out[o + 1] = p[1]; out[o + 2] = p[2]; out[o + 3] = 255;
  }
}

fs.writeFileSync(OUT, encodePNG(W, H, out));
console.log(`wrote ${OUT} | ${W}x${H} | palette ${palette.length} (${used.size} used) | ${(fs.statSync(OUT).size / 1024).toFixed(0)}KB`);
