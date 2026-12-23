import { PlantMesh, along, norm, rand, type Rgb, type V3 } from "./build";
import { BOUGH, SHARDS, SNOWROCK, rimOf } from "./extremes";
import { scatter } from "./fields";
import { field, type Species } from "./plants";
import type { Plant, World } from "./scene";
import { STIFF, rough } from "./wilds";

/** 오로라: a frozen tarn at night. The lights are not painted on the sky (nobody sees it from above) but mirrored in the ice, and they colour the snow. */
export const AURORA_WORLD: World = {
  id: "board.aurora.r3", place: 9, grow: [0.5, 0.6, 0.74], motes: { n: 50, c: [0.35, 0.5, 0.6] },
  ground: [[0.002, 0.008, 0.022], [0.006, 0.026, 0.05], [0.5, 0.6, 0.76]], sun: [0.22, 0.29, 0.46], sky: [0.035, 0.085, 0.13], bounce: [0.02, 0.06, 0.06], exposure: 1.05, wind: 0.3,
  plants: (w, h) => {
    const r = rand(97), out: Plant[] = [], rim = rimOf(w, h), add = (sp: Species, x: number, y: number, s: number, e: Partial<Plant> = {}) => { const k = 0.9 + 0.2 * r(); out.push({ sp, x, y, s, turn: r() * 6.283, seed: r(), tint: [k, k, k], stiff: 1, ...e }); };
    scatter(r, w, h, 0.66, (x, y) => { const q = rim(x, y), v = r(); if (q > 0.5 && field(x, y, 0.45, 12) > 0.6 && v < 0.4) add(SHARDS, x, y, 0.45 + 0.45 * r()); else if (q > 0.45 && v > 0.84) { const s = 0.18 + 0.36 * r(); add(SNOWROCK, x, y, s, { z: s * 0.12 }); } });
    // spruces crowd in from three sides
    for (const [cx, cy, a, n] of [[-0.35, h * 0.85, -0.45, 6], [w + 0.35, h * 0.9, 3.7, 6], [w * 0.62, -0.5, 1.75, 4], [-0.4, -0.2, 0.75, 4]] as const) for (let i = 0; i < n; i++) add(BOUGH, cx + (i - n / 2) * 0.6 * Math.sin(-a), cy + (i - n / 2) * 0.6 * Math.cos(a), 0.9 + 0.4 * r(), { turn: a + (r() - 0.5) * 0.8, z: 0.1 + 0.14 * r(), stiff: 0.3 });
    scatter(r, w, h, 0.4, (x, y) => { if (r() < 0.16 * rim(x, y)) add(r() < 0.3 ? SHARDS : SNOWROCK, x, y, 0.03 + 0.07 * r() * r()); });
    return out;
  },
};

/** A piece of a broken moon: pocked by impacts, no two alike. */
const ASTEROID: Species = { id: "asteroid", forms: 6, spread: 1, make: (seed, detail) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), f = rough(seed % 31, 0.5), pits = Array.from({ length: 16 }, () => { const z = 2 * r() - 0.6, t = r() * 6.28, q = Math.sqrt(Math.max(0, 1 - Math.min(1, z * z))); return { n: norm([q * Math.cos(t), q * Math.sin(t), z]), k: 0.1 + 0.26 * r() * r() }; });
  m.lump([1, 0.78, 0.8], (d) => { let e = 1; for (const { n, k } of pits) { const a = Math.acos(Math.max(-1, Math.min(1, d[0] * n[0] + d[1] * n[1] + d[2] * n[2]))) / k; if (a < 1.5) e += k * (a < 1 ? 0.34 * a * a - 0.28 : 0.12 * (1.5 - a)); } return f(d) * e; }, { paint: () => [0.075, 0.062, 0.066], gloss: 0 }, detail < 0.7 ? 14 : 20);
  return m;
} };
/** Crystals that grew in a vein of the rock and still hold light. */
const VEIN: Species = { id: "vein", forms: 4, spread: 0.6, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), s = { paint: along([0, [0.02, 0.05, 0.3]], [0.5, [0.05, 0.18, 0.7]], [1, [0.25, 0.55, 0.95]]), gloss: 0.7, thin: 0.35 };
  for (let i = 0; i < 7; i++) {
    const t = r() * 6.28, q = 0.16 * r(), L = 0.25 + 0.45 * r(), R = 0.03 + 0.035 * r(), ax = norm([Math.cos(t) * (0.3 + q * 3), Math.sin(t) * (0.3 + q * 3), 1]), X = norm([ax[2], 0, -ax[0]]), Y: V3 = [ax[1] * X[2] - ax[2] * X[1], ax[2] * X[0] - ax[0] * X[2], ax[0] * X[1] - ax[1] * X[0]];
    const p = (z: number, k: number, e: number): V3 => { const a = (e / 6) * 6.2832, c = Math.cos(a) * R * k, d = Math.sin(a) * R * k; return [q * Math.cos(t) + ax[0] * z + X[0] * c + Y[0] * d, q * Math.sin(t) + ax[1] * z + X[1] * c + Y[1] * d, ax[2] * z + X[2] * c + Y[2] * d]; };
    for (let e = 0; e < 6; e++) { m.grid([[p(-0.05, 1, e), p(-0.05, 1, e + 1)], [p(L * 0.78, 0.9, e), p(L * 0.78, 0.9, e + 1)]], s); m.grid([[p(L * 0.78, 0.9, e), p(L * 0.78, 0.9, e + 1)], [p(L, 0.03, e), p(L, 0.03, e + 1)]], s, (a, b) => [0.7 + a * 0.3, b]); }
  }
  return m;
} };
const ASH: Rgb = [0.12, 0.10, 0.11];
/** 우주: a clear floor over open space. A drift of broken moon hangs round the edge; past it lie the dust of the galaxy and a ringed world. */
export const SPACE_WORLD: World = {
  id: "board.space.r3", place: 10, grow: ASH, motes: { n: 26, c: [0.5, 0.6, 0.9] },
  ground: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], sun: [3, 2.75, 2.5], sky: [0.05, 0.05, 0.13], bounce: [0.09, 0.03, 0.15], exposure: 0.95, wind: 0,
  plants: (w, h) => {
    const r = rand(29), out: Plant[] = [], rim = rimOf(w, h), add = (sp: Species, x: number, y: number, s: number, e: Partial<Plant> = {}) => { const k = 0.8 + 0.4 * r(); out.push({ sp, x, y, s, turn: r() * 6.283, seed: r(), tint: [k, k, k], stiff: 1, ...e }); };
    const drift = (x: number, y: number) => rim(x, y) * (0.55 + 0.9 * field(x, y, 0.3, 21)) * (x > w * 0.62 && y > h * 0.4 ? 0.35 : 1);      // clear of the ringed world
    scatter(r, w, h, 0.95, (x, y) => { const q = drift(x, y); if (r() < 1.5 * (q - 0.5)) { const s = 0.22 + 0.62 * r() * q; add(ASTEROID, x, y, s, { z: 0.1 + 0.3 * r() }); if (r() < 0.5) add(VEIN, x + (r() - 0.5) * s * 0.5, y + (r() - 0.5) * s * 0.4, 0.5 + 0.4 * r(), { z: 0.1 + s * 0.72 }); } });
    scatter(r, w, h, 0.42, (x, y) => { const q = drift(x, y); if (r() < 0.75 * (q - 0.3)) add(ASTEROID, x, y, 0.03 + 0.11 * r() * r(), { z: 0.05 + 0.5 * r() }); });
    return out;
  },
};
