/**
 * Volcano board background — "obsidian cracks" (VOLCANO-DESIGN-3, 2026-12-01). Pure pixel math (no DOM), so it runs in a
 * worker, in idle time on the main thread, and in unit tests with the same result for the same seed.
 *
 * Two square bitmaps are produced ONCE per size and cached (volcano-bake.ts):
 *  - `rock`: opaque. Black obsidian / basalt broken into irregular plates (domain-warped Worley cells at two scales, with
 *    per-plate tone and tilt, a few glassy streaks, fine grain, a lighter chipped lip along each crack) with the cracks
 *    already in it, glowing dimly like cooled lava. This is the Lv.1 floor.
 *  - `hot`: transparent except along the cracks: the same crack field as a lava glow (white-yellow core → orange → red).
 *    CSS breathes its opacity over the rock (Lv.1+), and the Lv.2/3 canvas scene uses its alpha as the MASK for the heat
 *    that the dice stir up, so light only ever appears inside real cracks and lines up pixel for pixel.
 * Nothing repeats: one image is stretched with `cover` over the whole board, no tiles. Dice readability: the rock stays
 * very dark (see tests/volcano-bake.test.ts) and the cracks are thin.
 */
export type VolcanoBitmaps = { size: number; rock: Uint8ClampedArray; hot: Uint8ClampedArray };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function hash(ix: number, iy: number, seed: number) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x: number, y: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x: number, y: number, seed: number) => 0.55 * vnoise(x, y, seed) + 0.3 * vnoise(x * 2.1, y * 2.1, seed + 1) + 0.15 * vnoise(x * 4.3, y * 4.3, seed + 2);

type Cell = { d1: number; d2: number; id: number; cx: number; cy: number };
const cell: Cell = { d1: 0, d2: 0, id: 0, cx: 0, cy: 0 };
/** Worley cells on a jittered grid (jitter 0.9: irregular sizes, no visible grid). Writes into `cell`. */
function worley(x: number, y: number, scale: number, seed: number) {
  const px = x / scale, py = y / scale;
  const ix = Math.floor(px), iy = Math.floor(py);
  let d1 = 9, d2 = 9, id = 0, cx = 0, cy = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const gx = ix + i, gy = iy + j;
      const fx = gx + 0.5 + (hash(gx, gy, seed) - 0.5) * 0.9, fy = gy + 0.5 + (hash(gx, gy, seed + 77) - 0.5) * 0.9;
      const d = Math.hypot(fx - px, fy - py);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = (gx * 73856093) ^ (gy * 19349663);
        cx = fx;
        cy = fy;
      } else if (d < d2) d2 = d;
    }
  }
  cell.d1 = d1;
  cell.d2 = d2;
  cell.id = id;
  cell.cx = cx;
  cell.cy = cy;
}

/** Lava colour by heat 0..1: dark red → red-orange → orange → amber → white-yellow. */
function lava(t: number, out: number[]) {
  const stops: [number, number, number, number][] = [
    [0, 90, 14, 6],
    [0.25, 190, 38, 10],
    [0.5, 255, 98, 20],
    [0.75, 255, 172, 58],
    [1, 255, 214, 120],
  ];
  const k = clamp01(t) * 4;
  const i = Math.min(3, Math.floor(k));
  const f = k - i;
  const a = stops[i], b = stops[i + 1];
  out[0] = a[1] + (b[1] - a[1]) * f;
  out[1] = a[2] + (b[2] - a[2]) * f;
  out[2] = a[3] + (b[3] - a[3]) * f;
}

/** Render both bitmaps for a `size`×`size` board background. Deterministic for a seed. */
export function renderVolcano(size: number, seed = 7): VolcanoBitmaps {
  const S = size;
  const k = S / 512; // everything is authored for 512 px and scales with the bitmap
  const rock = new Uint8ClampedArray(S * S * 4);
  const hot = new Uint8ClampedArray(S * S * 4);
  const rgb = [0, 0, 0];
  const plate = 118 * k, fine = 46 * k;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // wobble: the plate edges are not straight
      const wx = x + (fbm(x / (95 * k), y / (95 * k), seed) - 0.5) * 46 * k + (vnoise(x / (21 * k), y / (21 * k), seed + 91) - 0.5) * 11 * k;
      const wy = y + (fbm(x / (95 * k) + 9.1, y / (95 * k) + 4.7, seed + 5) - 0.5) * 46 * k + (vnoise(x / (21 * k) + 7.7, y / (21 * k) + 2.2, seed + 97) - 0.5) * 11 * k;
      worley(wx, wy, plate, seed + 11);
      const e = (cell.d2 - cell.d1) * plate; // ≈ 2 × distance to the crack, in px
      const lx = (wx / plate - cell.cx), ly = (wy / plate - cell.cy);
      const pid = cell.id;
      // secondary hairlines: finer plates, only in patches, thinner and dimmer
      worley(wx + 31, wy - 17, fine, seed + 29);
      const e2 = (cell.d2 - cell.d1) * fine;
      const fid = cell.id;
      const patch = smooth(0.52, 0.66, fbm(x / (150 * k) + 3.3, y / (150 * k) - 1.9, seed + 41));
      // crack width varies along the line
      const wv = 0.55 + 1.15 * fbm(x / (38 * k), y / (38 * k), seed + 53);
      const core = 1 - smooth(0.0, 2.6 * k * wv, e);
      const halo = Math.exp(-e / (9 * k)) * 0.8;
      const hair = patch * (1 - smooth(0.0, 1.5 * k, e2)) * 0.62;
      // lava runs hot along some stretches and has cooled to a dull red along others
      const flow = 0.3 + 0.7 * smooth(0.28, 0.7, fbm(x / (88 * k) - 4.4, y / (88 * k) + 6.1, seed + 101));
      const heat = clamp01((Math.max(core, hair) + halo * 0.5) * flow);
      const glow = clamp01(Math.max(core * (0.55 + 0.45 * flow), hair * 0.9, halo * (0.5 + 0.4 * core) * (0.6 + 0.4 * flow)));

      // --- rock: dark glass plates ---
      const tone = 0.024 + 0.06 * hash(pid, 1, seed);
      const ang = hash(pid, 2, seed) * 6.2832;
      const tilt = (lx * Math.cos(ang) + ly * Math.sin(ang)) * 0.9; // plate facing the light or away
      let L = tone * (1 + 0.8 * tilt) * (0.9 + 0.22 * hash(fid, 5, seed));
      // glassy streak on some plates
      if (hash(pid, 3, seed) > 0.62) {
        const sx = (wx * Math.cos(ang) + wy * Math.sin(ang)) / (26 * k);
        const ridge = 1 - Math.abs(2 * vnoise(sx, (wy * Math.cos(ang) - wx * Math.sin(ang)) / (180 * k), seed + 61) - 1);
        L += Math.pow(ridge, 14) * 0.05;
      }
      L *= 0.82 + 0.36 * fbm(x / (210 * k) + 5.5, y / (210 * k), seed + 71); // slow variation
      L += (vnoise(x / (1.6 * k), y / (1.6 * k), seed + 83) - 0.5) * 0.022; // grain
      L += smooth(0.34 * 40 * k, 0.05 * 40 * k, e) * 0.028; // chipped lip beside a crack
      L = Math.max(0.012, L);
      let r = L * 1.0, g = L * 0.93, b = L * 1.1; // cool, glassy
      // dim, cooled glow already in the rock
      lava(heat, rgb);
      const dim = 0.42 * glow;
      r = r * (1 - dim) + (rgb[0] / 255) * dim;
      g = g * (1 - dim) + (rgb[1] / 255) * dim;
      b = b * (1 - dim) + (rgb[2] / 255) * dim;
      const o = (y * S + x) * 4;
      rock[o] = Math.min(255, r * 255);
      rock[o + 1] = Math.min(255, g * 255);
      rock[o + 2] = Math.min(255, b * 255);
      rock[o + 3] = 255;

      // --- hot: the lava itself, transparent away from the cracks ---
      lava(clamp01(0.08 + heat * 0.9), rgb);
      hot[o] = rgb[0];
      hot[o + 1] = rgb[1];
      hot[o + 2] = rgb[2];
      hot[o + 3] = Math.min(255, glow * 255);
    }
  }
  return { size: S, rock, hot };
}

/** Stats used by the readability test and the perf notes: crack coverage and how dark the rock between the cracks is. */
export function volcanoStats(b: VolcanoBitmaps) {
  let crack = 0, n = 0;
  const lum: number[] = [];
  for (let i = 0; i < b.size * b.size; i++) {
    n++;
    if (b.hot[i * 4 + 3] > 60) crack++;
    else lum.push((0.2126 * b.rock[i * 4] + 0.7152 * b.rock[i * 4 + 1] + 0.0722 * b.rock[i * 4 + 2]) / 255);
  }
  lum.sort((a, c) => a - c);
  return { crackShare: crack / n, rockMean: lum.reduce((a, c) => a + c, 0) / lum.length, rockP99: lum[Math.floor(lum.length * 0.99)] };
}
