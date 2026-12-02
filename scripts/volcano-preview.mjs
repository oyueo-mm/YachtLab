#!/usr/bin/env node
/**
 * Writes the baked volcano bitmaps (src/play/volcano-render.ts) as PNG files for review:
 *   npx tsx scripts/volcano-preview.mjs [outDir] [size]
 * <outDir>/volcano-rock.png (the Lv.1 floor), volcano-hot.png (lava glow on black), volcano-combined.png (rock + hot at 70%).
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { renderVolcano, volcanoStats } from "../src/play/volcano-render.ts";

const out = process.argv[2] ?? "volcano-preview";
const size = Number(process.argv[3] ?? 512);
mkdirSync(out, { recursive: true });
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const t = Buffer.from(type);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([t, data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
};
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const t0 = performance.now();
const b = renderVolcano(size);
console.log(`render ${size}px: ${Math.round(performance.now() - t0)} ms`, volcanoStats(b));
writeFileSync(`${out}/volcano-rock.png`, png(size, size, b.rock));
const comb = new Uint8ClampedArray(b.rock);
for (let i = 0; i < size * size; i++) {
  const a = (b.hot[i * 4 + 3] / 255) * 0.7;
  for (let c = 0; c < 3; c++) comb[i * 4 + c] = b.rock[i * 4 + c] * (1 - a) + b.hot[i * 4 + c] * a;
}
writeFileSync(`${out}/volcano-combined.png`, png(size, size, comb));
const onBlack = new Uint8ClampedArray(b.hot);
for (let i = 0; i < size * size; i++) for (let c = 0; c < 3; c++) onBlack[i * 4 + c] = (b.hot[i * 4 + c] * b.hot[i * 4 + 3]) / 255, (onBlack[i * 4 + 3] = 255);
writeFileSync(`${out}/volcano-hot.png`, png(size, size, onBlack));
