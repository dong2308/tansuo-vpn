'use strict';
// Draws ui/bg.png from scratch: no external assets, no image model.
// Neon-lit pixel-art silhouette, sized for the tall app window.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const W = 360;
const H = 640;
const OUT = path.join(__dirname, '..', 'ui', 'bg.png');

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

// ---------- math ----------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

let seed = 987654321;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }

// Catmull-Rom through control points -> dense polygon
function curve(pts, closed, sub = 10) {
  const n = pts.length;
  const out = [];
  const get = (i) => closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)];
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let s = 0; s < sub; s++) {
      const t = s / sub, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

function bboxOf(poly) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of poly) {
    if (x < x0) x0 = x; if (y < y0) y0 = y;
    if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

function insidePoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1e-6), 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function edgeDist(poly, x, y) {
  let d = 1e9;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const v = segDist(x, y, poly[j][0], poly[j][1], poly[i][0], poly[i][1]);
    if (v < d) d = v;
  }
  return d;
}

// ---------- figure ----------
// Side profile, arched back, long gown with a high slit, hair falling behind.
const SKIN = 1, HAIR = 2, DRESS = 3;

const PARTS = [
  {
    // hair: crown + fall down the back of the neck
    mat: HAIR,
    pts: [
      [174, 88], [190, 80], [207, 84], [219, 97], [227, 118], [233, 144],
      [241, 176], [246, 208], [246, 236], [239, 262], [228, 284], [214, 296],
      [207, 288], [216, 268], [222, 246], [222, 222], [217, 198], [209, 180],
      [198, 169], [191, 154], [186, 134], [183, 112], [179, 99],
    ],
  },
  {
    // fabric trailing behind, drawn first
    mat: DRESS,
    pts: [
      [232, 350], [242, 360], [250, 396], [256, 432], [264, 470], [266, 500],
      [258, 522], [244, 518], [238, 494], [236, 462], [232, 424], [226, 388],
      [224, 362],
    ],
  },
  {
    // column gown with a high front slit
    mat: DRESS,
    pts: [
      [190, 232], [181, 240], [177, 252], [180, 272], [184, 296], [188, 320],
      [192, 348], [198, 382], [204, 420], [208, 462], [209, 500], [207, 526],
      [212, 534], [226, 538], [240, 534], [246, 516], [246, 486], [244, 448],
      [241, 408], [239, 368], [236, 336], [232, 310], [228, 286], [224, 262],
      [220, 240], [215, 220], [208, 202], [200, 194],
    ],
  },
  {
    // near arm, elbow back, hand on the hip
    mat: SKIN,
    pts: [
      [210, 200], [221, 204], [227, 218], [230, 240], [233, 260], [237, 276],
      [236, 290], [228, 298], [221, 292], [223, 278], [220, 258], [215, 238],
      [209, 218], [206, 204],
    ],
  },
  {
    // front leg emerging from the slit, drawn over the gown
    mat: SKIN,
    pts: [
      [186, 350], [201, 354], [202, 384], [198, 412], [199, 442], [197, 470],
      [192, 494], [186, 508], [174, 518], [159, 524], [163, 534], [176, 534],
      [184, 524], [190, 508], [193, 490], [196, 464], [197, 436], [196, 408],
      [195, 380], [194, 354],
    ],
  },
  {
    // heeled shoe
    mat: DRESS,
    pts: [
      [160, 522], [172, 516], [184, 516], [190, 522], [189, 530], [184, 536],
      [172, 538], [166, 534], [160, 530],
    ],
  },
  {
    // face, neck, bare shoulder, chest and bust
    mat: SKIN,
    pts: [
      [176, 96], [171, 107], [167, 117], [164, 126], [161, 131], [151, 139],
      [160, 145], [156, 149], [159, 154], [167, 159], [176, 166], [182, 178],
      [181, 190], [176, 204], [168, 220], [167, 230], [172, 236], [182, 236],
      [190, 224], [194, 210], [198, 196], [196, 186], [190, 176], [185, 164],
      [183, 148], [184, 128], [184, 110], [181, 100],
    ],
  },
  {
    // swept fringe
    mat: HAIR,
    pts: [
      [174, 92], [184, 83], [196, 85], [197, 96], [191, 107], [185, 117],
      [180, 110], [175, 101],
    ],
  },
];

const polys = PARTS.map(p => curve(p.pts, true, 12));

// coverage + material + signed distance maps
const matMap = new Uint8Array(W * H);
const distMap = new Float32Array(W * H).fill(1e6);
const covMap = new Float32Array(W * H);
const seamMap = new Float32Array(W * H).fill(1e6);
const SEAM_PARTS = new Set([3, 4]); // near arm + front leg

for (let pi = 0; pi < polys.length; pi++) {
  const poly = polys[pi];
  const [x0, y0, x1, y1] = bboxOf(poly);
  const pad = 20;
  const bx0 = Math.max(0, Math.floor(x0 - pad)), bx1 = Math.min(W - 1, Math.ceil(x1 + pad));
  const by0 = Math.max(0, Math.floor(y0 - pad)), by1 = Math.min(H - 1, Math.ceil(y1 + pad));
  const part = PARTS[pi];
  const isSeam = SEAM_PARTS.has(pi);

  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      // 2x2 supersampling for the coverage only
      let hits = 0;
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          if (insidePoly(poly, x + 0.25 + sx * 0.5, y + 0.25 + sy * 0.5)) hits++;
        }
      }
      const i = y * W + x;
      const de = edgeDist(poly, x + 0.5, y + 0.5);
      if (!hits) {
        if (isSeam && de < 4 && de < seamMap[i]) seamMap[i] = de;
        if (de < 18 && de < distMap[i]) distMap[i] = de;
        continue;
      }
      const cov = hits / 4;
      if (cov > covMap[i]) {
        covMap[i] = cov;
        matMap[i] = part.mat;
      }
      if (isSeam && de < 4 && de < seamMap[i]) seamMap[i] = de;
      const d = -de;
      if (d < distMap[i]) distMap[i] = d;
    }
  }
}

// ---------- background ----------
const TOP = [0.13, 0.05, 0.22];
const BOT = [0.015, 0.012, 0.04];

const bokeh = [];
for (let i = 0; i < 18; i++) {
  const x = rnd() * W;
  const y = (0.03 + rnd() * 0.62) * H;
  const r = 3 + rnd() * 11;
  const t = rnd();
  const col = t < 0.55 ? [1.0, 0.36, 0.72] : t < 0.85 ? [0.32, 0.86, 1.0] : [1.0, 0.94, 0.80];
  bokeh.push({ x, y, r, col, a: 0.05 + rnd() * 0.14 });
}

const skyline = [];
{
  let x = -10;
  while (x < W + 10) {
    const w = 9 + rnd() * 24;
    const h = 16 + rnd() * 62;
    skyline.push({ x, w, h });
    x += w + 2 + rnd() * 7;
  }
}

function bgAt(x, y) {
  const v = y / H;
  let c = mixc(TOP, BOT, smoothstep(0.02, 1.0, v));

  // magenta key bloom, upper right
  const dm = Math.hypot((x - 0.86 * W) / (0.50 * W), (y - 0.17 * H) / (0.30 * H));
  c = mixc(c, [0.92, 0.16, 0.58], 0.50 * Math.exp(-dm * dm * 1.6));
  // cyan counter bloom, lower left
  const dc = Math.hypot((x - 0.06 * W) / (0.42 * W), (y - 0.70 * H) / (0.30 * H));
  c = mixc(c, [0.06, 0.62, 0.86], 0.38 * Math.exp(-dc * dc * 2.0));
  // violet halo right behind the figure
  const dv = Math.hypot((x - 0.55 * W) / (0.24 * W), (y - 0.46 * H) / (0.30 * H));
  c = mixc(c, [0.40, 0.16, 0.72], 0.34 * Math.exp(-dv * dv * 2.6));
  // light pool on the floor
  const df = Math.hypot((x - 0.56 * W) / (0.30 * W), (y - 0.85 * H) / (0.05 * H));
  c = mixc(c, [0.62, 0.24, 0.62], 0.30 * Math.exp(-df * df * 2.2));
  // wide diagonal beam from the top right
  const beam = Math.exp(-Math.pow((x - 0.15 * W) * 0.9 + (y - 0.1 * H) - 40, 2) / 5200) * 0.05;
  c = mixc(c, [1.0, 0.55, 0.85], beam);

  for (const b of bokeh) {
    const d = Math.hypot(x - b.x, y - b.y);
    if (d < b.r + 2) {
      const ring = smoothstep(b.r * 0.62, b.r, d);
      c = mixc(c, b.col, b.a * (0.35 + 0.65 * ring) * (1 - smoothstep(b.r, b.r + 2, d)));
    }
  }

  // skyline
  const baseY = H - 1;
  for (const s of skyline) {
    if (x >= s.x && x <= s.x + s.w && y > baseY - s.h) {
      const t = (y - (baseY - s.h)) / s.h;
      c = mixc(c, [0.028, 0.024, 0.06], 0.5 + 0.35 * t);
      const wx = Math.floor((x - s.x) / 3), wy = Math.floor((y - (baseY - s.h)) / 4);
      if ((wx * 5 + wy * 11) % 13 === 0) c = mixc(c, [1.0, 0.72, 0.40], 0.30);
      break;
    }
  }
  return c;
}

// ---------- lights ----------
const L1 = [0.88, -0.47];  // magenta, from the right
const L2 = [-0.92, -0.39]; // cyan, from the left
const L1n = Math.hypot(...L1), L2n = Math.hypot(...L2);

const BASE = {
  [SKIN]: [0.24, 0.13, 0.18],
  [HAIR]: [0.05, 0.03, 0.07],
  [DRESS]: [0.055, 0.035, 0.075],
};

const img = Buffer.alloc(W * H * 4);

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const px = x + 0.5, py = y + 0.5;
    let c = bgAt(px, py);

    const d = distMap[i];
    if (d < 17) {
      const xm = Math.max(0, x - 1), xp = Math.min(W - 1, x + 1);
      const ym = Math.max(0, y - 1), yp = Math.min(H - 1, y + 1);
      const gx = distMap[y * W + xp] - distMap[y * W + xm];
      const gy = distMap[yp * W + x] - distMap[ym * W + x];
      const gl = Math.hypot(gx, gy) || 1;
      const nx = gx / gl, ny = gy / gl;

      if (covMap[i] > 0) {
        const mat = matMap[i] || DRESS;
        const edge = 1 - smoothstep(0, 7, -d);
        const key = Math.max(0, nx * (L1[0] / L1n) + ny * (L1[1] / L1n));
        const fill = Math.max(0, nx * (L2[0] / L2n) + ny * (L2[1] / L2n));

        let col = BASE[mat].slice();
        col = mixc(col, [0.46, 0.16, 0.32], 0.30 * key);
        col = mixc(col, [0.05, 0.28, 0.42], 0.26 * fill);
        col = mixc(col, [0.30, 0.12, 0.28], 0.10 * edge * key);

        // dark seam where the limb overlaps the gown, so the silhouette reads
        if (mat === DRESS && seamMap[i] < 3.4) {
          const k = 1 - seamMap[i] / 3.4;
          col = mixc(col, [0.015, 0.01, 0.03], 0.72 * k);
        }

        const rim1 = Math.pow(edge, 1.5) * Math.pow(key, 1.5);
        const rim2 = Math.pow(edge, 1.5) * Math.pow(fill, 1.5);
        col[0] += 1.05 * rim1 + 0.10 * rim2;
        col[1] += 0.40 * rim1 + 0.62 * rim2;
        col[2] += 0.68 * rim1 + 0.92 * rim2;

        c = mixc(c, col, covMap[i]);
      } else if (d >= 0) {
        // neon spill in the air around the silhouette
        const g = Math.exp(-d / 4.4) * 0.34;
        const side = smoothstep(-0.55, 0.55, nx);
        const tint = mixc([0.12, 0.70, 0.95], [1.0, 0.25, 0.68], side);
        c = mixc(c, tint, g);
      }
    }

    // scanlines
    if (y % 3 === 2) c = c.map(v => v * 0.94);
    // vignette
    const vx = (x / W - 0.5) * 1.34, vy = (y / H - 0.5) * 1.05;
    const vig = 1 - 0.46 * smoothstep(0.34, 0.90, Math.hypot(vx, vy));
    c = c.map(v => v * vig);

    // posterize with bayer dithering -> pixel-art palette
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(y % 4) * 4 + (x % 4)] / 16 - 0.5;
    const step = 11;
    const o = i * 4;
    img[o] = clamp(Math.round((c[0] * 255 + bayer * step) / step) * step, 0, 255);
    img[o + 1] = clamp(Math.round((c[1] * 255 + bayer * step) / step) * step, 0, 255);
    img[o + 2] = clamp(Math.round((c[2] * 255 + bayer * step) / step) * step, 0, 255);
    img[o + 3] = 255;
  }
}

fs.writeFileSync(OUT, encodePNG(W, H, img));
console.log('wrote', OUT, (fs.statSync(OUT).size / 1024).toFixed(0) + 'KB');
