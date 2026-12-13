import { blankRgba, dropIslands } from "./pixels";
import type { Rgba } from "./types";

/**
 * ART-PIPELINE-1: background removal that does not depend on the model obeying the key colour. First real generation (12-13) showed the image models
 * answer "flat magenta background" with brown, pink or scene-coloured backgrounds, so the key-colour cut-out removed nothing. This removes whatever
 * background touches the picture's border: a flood fill that moves between neighbouring pixels while the colour changes gently (a smooth or noisy
 * background) and stays near the border's typical colour. The object's outline is a sharper jump and stops it. Semi-transparent or glowing edges are
 * feathered by one blur step. Measured on the pictures themselves; no model, no network.
 */
const dist = (d: Uint8Array, a: number, b: number) => Math.hypot(d[a * 4] - d[b * 4], d[a * 4 + 1] - d[b * 4 + 1], d[a * 4 + 2] - d[b * 4 + 2]);

/** Separable box blur of the colour channels only (alpha untouched), through a running sum. */
function blurRgb(img: Rgba, r: number): Uint8Array {
  const { w, h } = img, tmp = new Float32Array(w * h * 3), out = new Uint8Array(img.data);
  for (let y = 0; y < h; y++) for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += img.data[(y * w + Math.min(w - 1, Math.max(0, x))) * 4 + c];
    for (let x = 0; x < w; x++) {
      tmp[(y * w + x) * 3 + c] = sum / (2 * r + 1);
      sum += img.data[(y * w + Math.min(w - 1, x + r + 1)) * 4 + c] - img.data[(y * w + Math.max(0, x - r)) * 4 + c];
    }
  }
  for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[(Math.min(h - 1, Math.max(0, y)) * w + x) * 3 + c];
    for (let y = 0; y < h; y++) {
      out[(y * w + x) * 4 + c] = Math.round(sum / (2 * r + 1));
      sum += tmp[(Math.min(h - 1, y + r + 1) * w + x) * 3 + c] - tmp[(Math.max(0, y - r) * w + x) * 3 + c];
    }
  }
  return out;
}

export type FloodOptions = { step?: number; reach?: number; feather?: number; smooth?: number };

/** Share of border pixels that are still opaque (a picture that already has a cut-out has none). */
export function borderOpaque(img: Rgba): number {
  let n = 0, o = 0;
  const at = (x: number, y: number) => { n++; if (img.data[(y * img.w + x) * 4 + 3] > 128) o++; };
  for (let x = 0; x < img.w; x++) { at(x, 0); at(x, img.h - 1); }
  for (let y = 1; y < img.h - 1; y++) { at(0, y); at(img.w - 1, y); }
  return n ? o / n : 0;
}

export function floodBackground(img: Rgba, o: FloodOptions = {}): Rgba {
  const step = o.step ?? 12, reach = o.reach ?? 130, { w, h } = img, n = w * h;
  // judge the colours on a slightly blurred copy: grain and mottled backgrounds then change gently, object outlines still jump
  const data = (o.smooth ?? 2) > 0 ? blurRgb(img, o.smooth ?? 2) : img.data;
  // typical border colour: per-channel median of the border ring
  const ring: number[] = [];
  for (let x = 0; x < w; x++) { ring.push(x, (h - 1) * w + x); }
  for (let y = 1; y < h - 1; y++) { ring.push(y * w, y * w + w - 1); }
  const med = [0, 1, 2].map((c) => { const v = ring.map((i) => data[i * 4 + c]).sort((a, b) => a - b); return v[v.length >> 1]; });
  const near = (i: number) => Math.hypot(data[i * 4] - med[0], data[i * 4 + 1] - med[1], data[i * 4 + 2] - med[2]) < reach;
  const bg = new Uint8Array(n);
  const stack: number[] = [];
  for (const i of ring) if (!bg[i] && img.data[i * 4 + 3] > 8 && near(i)) { bg[i] = 1; stack.push(i); }
  while (stack.length) {
    const i = stack.pop()!, x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = yy * w + xx;
      if (bg[j] || img.data[j * 4 + 3] <= 8 || !near(j) || dist(data, i, j) > step) continue;
      bg[j] = 1; stack.push(j);
    }
  }
  // alpha: 0 on background, 1 elsewhere, then a short feather on the boundary so the cut is not a staircase
  const alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) alpha[i] = bg[i] ? 0 : 1;
  const r = o.feather ?? 1;
  const soft = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (alpha[i] === 0 && !bg[i]) continue;
    let s = 0, c = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; s += alpha[yy * w + xx]; c++; }
    soft[i] = alpha[i] === 1 ? Math.min(1, (s / c) * 1.6) : s / c * 0.6;
  }
  const out = blankRgba(w, h);
  for (let i = 0; i < n; i++) { out.data[i * 4] = img.data[i * 4]; out.data[i * 4 + 1] = img.data[i * 4 + 1]; out.data[i * 4 + 2] = img.data[i * 4 + 2]; out.data[i * 4 + 3] = Math.round(Math.min(img.data[i * 4 + 3] / 255, soft[i]) * 255); }
  return dropIslands(out, Math.max(24, Math.round(n * 0.0004)));
}

const coverage = (img: Rgba) => { let c = 0; for (let i = 0; i < img.w * img.h; i++) if (img.data[i * 4 + 3] > 8) c++; return c / (img.w * img.h); };

/**
 * Two passes: a strict one that keeps thin objects (seaweed blades, tentacles) and, only when it left most of the picture standing (a mottled or grainy
 * background it could not cross), a smoothed one that crosses the grain. The smoothed result is used only when it leaves a plausible object.
 */
export function cutBackground(img: Rgba): Rgba {
  const strict = floodBackground(img, { step: 14, reach: 95, smooth: 0 });
  const c = coverage(strict);
  if (c <= 0.5) return strict;
  const noisy = floodBackground(img, { step: 12, reach: 130, smooth: 2 });
  const cn = coverage(noisy);
  return cn >= 0.01 && cn < c ? noisy : strict;
}
