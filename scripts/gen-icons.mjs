// Generates the PWA icons (pure Node, no dependencies). Run: npm run icons
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(OUT, { recursive: true });

// --- tiny PNG encoder -------------------------------------------------------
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
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter: none
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- drawing helpers --------------------------------------------------------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (edge, d) => clamp(0.5 + (edge - d)); // coverage for SDF (edge = half-size, d = distance)
function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const t = clamp((wx * vx + wy * vy) / (vx * vx + vy * vy));
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

function makeIcon(size, { maskable = false } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const S = size * (maskable ? 0.78 : 1);
  const ringR = S * 0.365;
  const ringW = Math.max(1.5, S * 0.022);
  const bodyR = S * 0.128;
  const spikeInner = S * 0.14;
  const spikeOuter = S * 0.208;
  const spikeW = S * 0.021;
  const spikes = 12;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      // background: deep dark with soft glows
      let r = 11;
      let g = 11;
      let b = 19;
      const glow1 = Math.max(0, 1 - Math.hypot(u - 0.82, v - 0.08) / 0.62);
      r += 120 * glow1 * glow1 * 0.42;
      g += 30 * glow1 * glow1 * 0.42;
      b += 38 * glow1 * glow1 * 0.42;
      const glow2 = Math.max(0, 1 - Math.hypot(u - 0.08, v - 0.96) / 0.6);
      r += 110 * glow2 * glow2 * 0.3;
      g += 80 * glow2 * glow2 * 0.3;
      b += 26 * glow2 * glow2 * 0.3;
      let a = 1;

      const dx = x - cx;
      const dy = y - cy;
      const dC = Math.hypot(dx, dy);

      // gold ring
      const ringCov = smooth(ringW / 2, Math.abs(dC - ringR));
      if (ringCov > 0) {
        r = r * (1 - ringCov) + 232 * ringCov;
        g = g * (1 - ringCov) + 184 * ringCov;
        b = b * (1 - ringCov) + 90 * ringCov;
      }

      // virus spikes
      for (let i = 0; i < spikes; i++) {
        const ang = (i / spikes) * Math.PI * 2 + Math.PI / spikes;
        const ax = cx + Math.cos(ang) * spikeInner;
        const ay = cy + Math.sin(ang) * spikeInner;
        const bx = cx + Math.cos(ang) * spikeOuter;
        const by = cy + Math.sin(ang) * spikeOuter;
        const cov = smooth(spikeW / 2, distToSegment(x, y, ax, ay, bx, by));
        if (cov > 0) {
          r = r * (1 - cov) + 236 * cov;
          g = g * (1 - cov) + 82 * cov;
          b = b * (1 - cov) + 86 * cov;
        }
      }

      // virus body with gentle radial gradient
      const bodyCov = smooth(0.8, dC - bodyR);
      if (bodyCov > 0) {
        const t = clamp(dC / bodyR);
        const br = 250 - 70 * t;
        const bg = 108 - 60 * t;
        const bb = 110 - 56 * t;
        r = r * (1 - bodyCov) + br * bodyCov;
        g = g * (1 - bodyCov) + bg * bodyCov;
        b = b * (1 - bodyCov) + bb * bodyCov;
      }

      // inner dark dots
      const dots = [
        [-0.045, -0.03, 0.026],
        [0.04, -0.015, 0.022],
        [-0.005, 0.05, 0.03],
      ];
      for (const [ox, oy, rr] of dots) {
        const dd = Math.hypot(dx - ox * S, dy - oy * S);
        const cov = smooth(0.7, dd - rr * S);
        if (cov > 0) {
          r = r * (1 - cov) + 38 * cov;
          g = g * (1 - cov) + 11 * cov;
          b = b * (1 - cov) + 15 * cov;
        }
      }

      const idx = (y * size + x) * 4;
      px[idx] = Math.round(clamp(r, 0, 255));
      px[idx + 1] = Math.round(clamp(g, 0, 255));
      px[idx + 2] = Math.round(clamp(b, 0, 255));
      px[idx + 3] = Math.round(a * 255);
    }
  }
  return encodePNG(size, size, px);
}

const outputs = [
  ['icon-192.png', 192, {}],
  ['icon-512.png', 512, {}],
  ['maskable-512.png', 512, { maskable: true }],
  ['apple-touch-icon.png', 180, {}],
  ['favicon-32.png', 32, {}],
];
for (const [name, size, opts] of outputs) {
  fs.writeFileSync(path.join(OUT, name), makeIcon(size, opts));
  console.log('wrote', name);
}
