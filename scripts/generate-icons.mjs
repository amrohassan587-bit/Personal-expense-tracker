// Generates the app icons (PNG) with a tiny dependency-free rasteriser.
// Run with: node scripts/generate-icons.mjs
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}

function encodePNG(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);
const BLUE_DARK = [0, 64, 221];
const BLUE_LIGHT = [10, 132, 255];
const ACCENT = [90, 200, 250];
const WHITE = [255, 255, 255];

function insideRoundedRect(x, y, radius) {
  const dx = Math.max(radius - x, 0, x - (1 - radius));
  const dy = Math.max(radius - y, 0, y - (1 - radius));
  return dx * dx + dy * dy <= radius * radius;
}

// The "L" mark plus accent dot, in 0..1 canvas coordinates.
function markColor(x, y) {
  const inStem = x >= 0.3 && x <= 0.42 && y >= 0.26 && y <= 0.75;
  const inFoot = x >= 0.3 && x <= 0.7 && y >= 0.63 && y <= 0.75;
  if (inStem || inFoot) return WHITE;
  const dx = x - 0.7;
  const dy = y - 0.365;
  if (dx * dx + dy * dy <= 0.085 * 0.085) return ACCENT;
  return null;
}

function render(size, { bleed }) {
  const pixels = Buffer.alloc(size * size * 4);
  const samples = 4;
  const shapeRadius = bleed ? 0 : 0.225;
  const markScale = bleed ? 0.74 : 1;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const x = (px + (sx + 0.5) / samples) / size;
          const y = (py + (sy + 0.5) / samples) / size;
          if (!insideRoundedRect(x, y, shapeRadius)) continue;
          const gradient = Math.min(1, Math.max(0, (x + y) / 2));
          let color = mix(BLUE_LIGHT, BLUE_DARK, gradient);
          const mx = 0.5 + (x - 0.5) / markScale;
          const my = 0.5 + (y - 0.5) / markScale;
          const mark = markColor(mx, my);
          if (mark) color = mark;
          r += color[0];
          g += color[1];
          b += color[2];
          a += 255;
        }
      }
      const count = samples * samples;
      const alpha = a / count;
      const i = (py * size + px) * 4;
      pixels[i] = alpha ? Math.round(r / (a / 255)) : 0;
      pixels[i + 1] = alpha ? Math.round(g / (a / 255)) : 0;
      pixels[i + 2] = alpha ? Math.round(b / (a / 255)) : 0;
      pixels[i + 3] = Math.round(alpha);
    }
  }
  return encodePNG(size, pixels);
}

mkdirSync("public", { recursive: true });
const targets = [
  ["public/icon-192.png", 192, { bleed: false }],
  ["public/icon-512.png", 512, { bleed: false }],
  ["public/icon-maskable-512.png", 512, { bleed: true }],
  ["public/apple-touch-icon.png", 180, { bleed: true }],
  ["public/favicon-32.png", 32, { bleed: false }],
];

for (const [path, size, options] of targets) {
  writeFileSync(path, render(size, options));
  console.log(`wrote ${path} (${size}x${size})`);
}
