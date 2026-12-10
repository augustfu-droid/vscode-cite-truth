'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const MEDIA_DIR = path.resolve(__dirname, '..', 'media');

function buildCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = buildCrcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(tag, data) {
  const tagBuf = Buffer.from(tag, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([tagBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, tagBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSeg(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - x1, py - y1);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - x2, py - y2);
  const t = c1 / c2;
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function renderIconPng(size = 128) {
  const rgba = Buffer.alloc(size * size * 4);
  const radius = size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = Math.max(radius - x, 0, x - (size - 1 - radius));
      const dy = Math.max(radius - y, 0, y - (size - 1 - radius));
      if (Math.hypot(dx, dy) > radius) {
        rgba[idx + 3] = 0;
        continue;
      }

      const nx = x / size;
      const ny = y / size;

      // Deep indigo background gradient
      let r = Math.round(17 + ny * 18);
      let g = Math.round(24 + ny * 20);
      let b = Math.round(52 + ny * 34);

      // Stylized academic document card
      const inDoc = nx >= 0.20 && nx <= 0.70 && ny >= 0.16 && ny <= 0.80;
      if (inDoc) {
        r = 238; g = 242; b = 255;
        // 3 citation lines inside document
        const line1 = nx >= 0.27 && nx <= 0.61 && ny >= 0.28 && ny <= 0.34;
        const line2 = nx >= 0.27 && nx <= 0.56 && ny >= 0.42 && ny <= 0.48;
        const line3 = nx >= 0.27 && nx <= 0.48 && ny >= 0.56 && ny <= 0.62;
        if (line1 || line2 || line3) {
          r = 79; g = 70; b = 229;
        }
      }

      // Emerald verified badge circle at bottom-right (0.68, 0.68)
      const bdist = Math.hypot(nx - 0.68, ny - 0.68);
      if (bdist <= 0.20) {
        r = 16; g = 185; b = 129;
        const d1 = distToSeg(nx, ny, 0.58, 0.68, 0.65, 0.75);
        const d2 = distToSeg(nx, ny, 0.65, 0.75, 0.78, 0.61);
        if (Math.min(d1, d2) <= 0.032) {
          r = 255; g = 255; b = 255;
        }
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }

  return encodePng(size, size, rgba);
}

fs.mkdirSync(MEDIA_DIR, { recursive: true });
const outPath = path.join(MEDIA_DIR, 'icon.png');
fs.writeFileSync(outPath, renderIconPng(128));
console.log(`Generated ${outPath}`);
