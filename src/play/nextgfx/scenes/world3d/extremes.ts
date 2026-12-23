import { PlantMesh, along, mixRgb, norm, rand, smooth, type Rgb, type V3 } from "./build";
import { scatter } from "./fields";
import { field, type Species } from "./plants";
import type { Plant, World } from "./scene";
import { STIFF, rock, rough } from "./wilds";

export const rimOf = (w: number, h: number) => (x: number, y: number) => Math.max(0, Math.hypot((x - w / 2) / (w * 0.56), (y - h * 0.48) / (h * 0.56)) - 0.12);

// ---- ice
/** Blades of ice pushed up where two floes met: six-sided, pointed, cloudy at the foot. */
export const SHARDS: Species = { id: "shards", forms: 5, spread: 0.7, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), s = { paint: along([0, [0.55, 0.72, 0.82]], [0.35, [0.2, 0.46, 0.62]], [1, [0.6, 0.84, 0.92]]), gloss: 1, thin: 0.35 };
  for (let i = 0; i < 9; i++) {
    const t = r() * 6.28, q = 0.3 * r(), L = (0.35 + 0.65 * r()) * (1 - q), R = 0.05 + 0.055 * r(), ax = norm([Math.cos(t) * (0.35 + q * 1.6), Math.sin(t) * (0.35 + q * 1.6), 1]), X = norm([ax[2], 0, -ax[0]]), Y: V3 = [ax[1] * X[2] - ax[2] * X[1], ax[2] * X[0] - ax[0] * X[2], ax[0] * X[1] - ax[1] * X[0]], n = 5 + (i % 2);
    const p = (z: number, k: number, e: number): V3 => { const a = (e / n) * 6.2832, c = Math.cos(a) * R * k, d = Math.sin(a) * R * k * 0.7; return [q * Math.cos(t) + ax[0] * z + X[0] * c + Y[0] * d, q * Math.sin(t) + ax[1] * z + X[1] * c + Y[1] * d, ax[2] * z + X[2] * c + Y[2] * d]; };
    for (let e = 0; e < n; e++) { const v = 0.72 + 0.1 * Math.sin(e * 2.3 + i); m.grid([[p(-0.08, 1.1, e), p(-0.08, 1.1, e + 1)], [p(L * v, 0.86, e), p(L * v, 0.86, e + 1)]], s); m.grid([[p(L * v, 0.86, e), p(L * v, 0.86, e + 1)], [p(L, 0.02, e), p(L, 0.02, e + 1)]], s, (a, b) => [0.7 + a * 0.3, b]); }
  }
  return m;
} };
/** A spruce bough bent under snow: needles in rows along every twig, white where the snow lies. */
export const BOUGH: Species = { id: "bough", forms: 4, spread: 1.6, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(1.1, r), bark = { paint: () => [0.07, 0.045, 0.03] as Rgb, gloss: 0.1 }, K = d < 0.7 ? 11 : 16;
  const twig = (p: V3, a: number, L: number, n: number, k: number) => {
    const P: V3[] = Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [p[0] + Math.cos(a) * L * u, p[1] + Math.sin(a) * L * u, p[2] + 0.16 * u * L - 0.3 * u * u * L] as V3; });
    m.tube([P[0], P[n >> 1], P[n]], (t) => (k ? 0.012 : 0.028) * (1 - 0.7 * t), bark, 4);
    for (let i = 1; i <= n; i++) for (const g of [-1, 1]) for (let j = 0; j < 2; j++) {
      const snow = field(P[i][0] * 2 + seed % 7, P[i][1] * 2, 1, 3) > 0.46, c: Rgb = snow ? [0.78, 0.85, 0.92] : mixRgb([0.03, 0.1, 0.06], [0.09, 0.2, 0.1], r());
      m.blade(P[i], 0.15 + 0.05 * r(), snow ? 0.02 : 0.011, a + g * (0.75 + 0.25 * j) + (r() - 0.5) * 0.3, 1.05 + 0.35 * r(), 0.25, { paint: along([0, [0.03, 0.08, 0.05]], [0.4, c], [1, c]), thin: 0.15, gloss: 0.2 }, 2);
    }
    if (!k) for (let i = 2; i < n - 1; i++) twig(P[i], a + (i % 2 ? 1 : -1) * (0.72 + 0.2 * r()), L * 0.46 * (1.08 - i / n), Math.max(4, Math.round(K * 0.55 * (1.1 - i / n))), 1);
  };
  twig([0, 0, 0.25], 0, 1.9, K, 0);
  return m;
} };
export const SNOWROCK = rock("snowrock", [0.1, 0.115, 0.135]);
/** 얼음: a frozen lake at first light. Clear, dark ice in the middle for the dice; snow, boughs and pushed-up shards round it. */
export const ICE_WORLD: World = {
  id: "board.ice.r3", place: 5, grow: [0.8, 0.87, 0.95], motes: { n: 60, c: [0.6, 0.68, 0.78] },
  ground: [[0.004, 0.03, 0.065], [0.02, 0.12, 0.19], [0.8, 0.86, 0.94]], sun: [1.75, 1.4, 1.1], sky: [0.2, 0.34, 0.62], bounce: [0.12, 0.17, 0.26], exposure: 0.52, wind: 0.35,
  plants: (w, h) => {
    const r = rand(43), out: Plant[] = [], rim = rimOf(w, h), add = (sp: Species, x: number, y: number, s: number, e: Partial<Plant> = {}) => { const k = 0.92 + 0.16 * r(); out.push({ sp, x, y, s, turn: r() * 6.283, seed: r(), tint: [k, k, k], stiff: 1, ...e }); };
    scatter(r, w, h, 0.62, (x, y) => { const q = rim(x, y), c = field(x, y, 0.45, 91), v = r(); if (q > 0.45 && c > 0.56 && v < 0.5) add(SHARDS, x, y, 0.55 + 0.6 * r()); else if (q > 0.4 && v > 0.88) { const s = 0.16 + 0.3 * r(); add(SNOWROCK, x, y, s, { z: s * 0.12 }); } });
    // boughs reach in from two corners
    for (const [cx, cy, a] of [[-0.35, h + 0.1, -0.75], [w + 0.35, -0.5, 2.35]] as const) for (let i = 0; i < 6; i++) add(BOUGH, cx + (i - 2.5) * 0.62 * Math.sin(-a), cy + (i - 2.5) * 0.62 * Math.cos(a), 0.95 + 0.35 * r(), { turn: a + (r() - 0.5) * 0.7, z: 0.1 + 0.12 * r(), stiff: 0.3 });
    scatter(r, w, h, 0.4, (x, y) => { if (r() < 0.10 + 0.2 * rim(x, y)) add(r() < 0.5 ? SHARDS : SNOWROCK, x, y, 0.03 + 0.07 * r() * r()); });
    return out;
  },
};

// ---- the desert
const SPINE: Rgb = [0.82, 0.7, 0.46];
/** A barrel cactus: ribs, a line of spines on each, a ring of flowers round the crown. */
const BARREL: Species = { id: "barrel", forms: 4, spread: 0.6, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), N = 13 + (seed % 3) * 2, hue: Rgb = [0.09 + 0.05 * r(), 0.22, 0.09], rib = (a: number) => Math.abs(Math.cos((a * N) / 2));
  const at = (e: number, a: number, k = 1): V3 => { const R = 0.36 * Math.sin(e) ** 0.8 * (0.8 + 0.2 * rib(a)) * k; return [R * Math.cos(a), R * Math.sin(a), 0.3 + 0.34 * Math.cos(e) * k]; };
  m.grid(Array.from({ length: 10 }, (_, i) => Array.from({ length: N * 4 + 1 }, (_, j) => at(((i + 0.02) / 9) * 2.5, (j / (N * 4)) * 6.2832))), { paint: (u, v) => mixRgb([hue[0] * 0.35, hue[1] * 0.35, hue[2] * 0.35], hue, rib(v * 6.2832) ** 1.5 * (0.7 + 0.3 * u)), gloss: 0.3 }, undefined, 1);
  for (let k = 0; k < N; k++) for (let i = 1; i < 9; i++) { const e = 0.22 + i * 0.235, a = (k / N) * 6.2832, p = at(e, a, 1); for (let j = 0; j < (d < 0.7 ? 3 : 5); j++) m.blade(p, 0.09 + 0.04 * r(), 0.0045, a + (r() - 0.5) * 2.2, Math.min(1.5, e * 0.8 + (r() - 0.5) * 0.9), 0.2, { paint: () => SPINE, gloss: 0.4 }, 1); }
  if (r() < 0.7) for (let k = 0; k < 6; k++) { const a = k * 1.05 + r() * 0.3, c: V3 = [0.13 * Math.cos(a), 0.13 * Math.sin(a), 0.63]; for (let j = 0; j < 8; j++) m.petal({ at: c, az: j * 0.785, len: 0.085, wide: 0.024, shape: (u) => Math.sin(Math.PI * Math.min(0.98, u * 0.8 + 0.12)), rise: 0.95, droop: 0.5, cup: 0.3, nu: 3, nv: 2 }, { paint: along([0, [0.95, 0.62, 0.12]], [1, k % 2 ? [0.95, 0.3, 0.16] : [0.98, 0.45, 0.1]]), thin: 0.5, gloss: 0.2 }); }
  return m;
} };
/** Prickly pear: flat pads growing out of one another. */
const PEAR: Species = { id: "pear", forms: 4, spread: 0.9, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r);
  const pad = (p: V3, up: V3, turn: number, L: number, k: number) => {
    const X = norm([Math.cos(turn) - up[0] * (Math.cos(turn) * up[0] + Math.sin(turn) * up[1]), Math.sin(turn) - up[1] * (Math.cos(turn) * up[0] + Math.sin(turn) * up[1]), -up[2] * (Math.cos(turn) * up[0] + Math.sin(turn) * up[1])]), Y: V3 = [up[1] * X[2] - up[2] * X[1], up[2] * X[0] - up[0] * X[2], up[0] * X[1] - up[1] * X[0]];
    const on = (u: number, a: number): V3 => { const w = L * 0.36 * Math.sin(Math.PI * Math.min(0.995, u * 0.93 + 0.05)) ** 0.65, c = Math.cos(a) * w, s = Math.sin(a) * L * 0.075 * Math.sin(Math.PI * Math.min(0.99, u * 0.9 + 0.08)) ** 0.5; return [p[0] + up[0] * L * u + X[0] * c + Y[0] * s, p[1] + up[1] * L * u + X[1] * c + Y[1] * s, p[2] + up[2] * L * u + X[2] * c + Y[2] * s]; };
    m.grid(Array.from({ length: 9 }, (_, i) => Array.from({ length: 13 }, (_, j) => on(i / 8, (j / 12) * 6.2832))), { paint: (u, v) => mixRgb([0.1, 0.22, 0.12], [0.24, 0.36, 0.18], u * 0.7 + 0.3 * Math.abs(Math.cos(v * 6.28))), gloss: 0.25 }, undefined);
    for (let i = 1; i < 7; i++) for (const a of [1.57, 1.1, 2.05, -1.57, -1.1, -2.05]) { const q = on(i / 7.2 + 0.03 * r(), a), o = a > 0 ? 1 : -1; for (let j = 0; j < 2; j++) m.blade(q, 0.07, 0.004, Math.atan2(Y[1] * o, Y[0] * o) + (r() - 0.5) * 1.6, 0.8 + 0.5 * r(), 0, { paint: () => SPINE, gloss: 0.3 }, 1); }
    if (k < 2) for (let i = 0, n = 2 + (r() < 0.4 ? 1 : 0); i < n; i++) { const a = (i - (n - 1) / 2) * 1.0 + (r() - 0.5) * 0.4, q = on(0.93 - 0.1 * Math.abs(a), a > 0 ? 0 : 3.14), b: V3 = Math.abs(a) < 0.3 ? on(0.99, 0) : q; pad(b, norm([up[0] * Math.cos(a) + X[0] * Math.sin(a) + (r() - 0.5) * 0.3, up[1] * Math.cos(a) + X[1] * Math.sin(a) + (r() - 0.5) * 0.3, up[2] * Math.cos(a) + X[2] * Math.sin(a) + 0.1]), turn + (r() - 0.5) * 1.1, L * (0.78 + 0.12 * r()), k + 1); }
    else for (let i = 0; i < 3; i++) if (r() < 0.6) { const q = on(0.96, i * 1.57); m.ball(q, 0.045, { paint: along([0, [0.7, 0.12, 0.2]], [1, [0.45, 0.05, 0.12]]), gloss: 0.4 }, 4, [0.8, 0.8, 1.3]); }
  };
  for (let i = 0; i < 2; i++) { const a = r() * 6.28; pad([0.12 * Math.cos(a), 0.12 * Math.sin(a), -0.03], norm([Math.cos(a) * 0.55, Math.sin(a) * 0.55 - 0.2, 0.8]), a + 1.57 + (r() - 0.5), 0.52, 0); }
  return m;
} };
const AGAVE: Species = { id: "agave", forms: 3, spread: 0.8, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(3, r), s = { paint: (u: number, v: number) => mixRgb(mixRgb([0.13, 0.24, 0.2], [0.34, 0.47, 0.4], u), [0.72, 0.62, 0.36], Math.max(smooth(0.92, 1, u), smooth(0.4, 0.5, Math.abs(v - 0.5)) * 0.65)), gloss: 0.3, thin: 0.12 };
  for (let i = 0; i < 30; i++) { const q = i / 30; m.blade([0, 0, 0.02], 0.72 * (0.62 + 0.38 * (1 - q)) * (0.9 + 0.2 * r()), 0.085, i * 2.39996, 1.32 - 1.05 * q, -0.35 + 0.2 * r(), s, 6, 0.55, 5); }
  return m;
} };
const STRAW: Species = { id: "straw", forms: 5, spread: 0.6, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(0.95, r), s = { paint: along([0, [0.2, 0.13, 0.05]], [0.4, [0.5, 0.37, 0.16]], [1, [0.82, 0.68, 0.38]]), thin: 0.5, gloss: 0.15 };
  for (let i = 0; i < 46; i++) { const a = r() * 6.28, q = 0.09 * r(); m.blade([q * Math.cos(a), q * Math.sin(a), 0], 0.5 + 0.6 * r(), 0.0085, a, 0.1 + 0.65 * r(), 0.5 + 0.7 * r(), s, 4); }
  return m;
} };
/** Sandstone laid down in bands and worn by the wind. */
const MESA: Species = { id: "mesa", forms: 5, spread: 1, make: (seed) => {
  // a boulder that broke along planes: flat faces with worn edges, banded by the shader
  const r = rand(seed), m = new PlantMesh(STIFF, r), f = rough(seed % 23, 0.12), P = Array.from({ length: 13 }, (_, i) => { const a = i * 2.4 + r(), z = i < 3 ? 0.75 + 0.25 * r() : -0.2 + 0.9 * r(), q = Math.sqrt(1 - z * z); return { n: [q * Math.cos(a), q * Math.sin(a), z] as V3, h: 0.72 + 0.3 * r() }; });
  m.lump([1, 0.82, 0.72], (d) => { let k = 0; for (const { n, h } of P) k += Math.pow(Math.max(0, d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / h, 16); return Math.min(1.25, Math.pow(k + 0.02, -1 / 16)) * f(d); }, { paint: () => [0.6, 0.31, 0.16], gloss: 0 }, 20);
  return m;
} };
/** 사막: late sun over ripples and long dunes. Cacti, agave and worn sandstone keep to the corners; the sand between them is where the dice roll. */
export const DESERT_WORLD: World = {
  id: "board.desert.r3", place: 6, grow: [0.62, 0.36, 0.17], motes: { n: 30, c: [0.6, 0.45, 0.25] },
  ground: [[0.42, 0.21, 0.085], [0.74, 0.46, 0.21], [0.88, 0.66, 0.38]], sun: [2.75, 2.1, 1.3], sky: [0.26, 0.34, 0.52], bounce: [0.46, 0.27, 0.13], exposure: 0.6, wind: 0.7,
  plants: (w, h) => {
    const r = rand(61), out: Plant[] = [], rim = rimOf(w, h), add = (sp: Species, x: number, y: number, s: number, e: Partial<Plant> = {}) => { const k = 0.88 + 0.24 * r(); out.push({ sp, x, y, s, turn: r() * 6.283, seed: r(), tint: [k, k, k], stiff: 1, ...e }); };
    scatter(r, w, h, 1.05, (x, y) => { const q = rim(x, y), c = field(x, y, 0.4, 15); if (r() < 1.3 * smooth(0.62, 1, q + 0.8 * (c - 0.5))) { const s = 0.28 + 0.65 * r() * q; add(MESA, x, y, s, { z: -s * 0.06 }); } });
    scatter(r, w, h, 0.6, (x, y) => {
      const q = rim(x, y), c = field(x, y, 0.45, 77), v = r(); if (q < 0.42 || r() > 0.62 * smooth(0.5, 0.68, c + 0.2 * (q - 0.6))) return;
      if (v < 0.22) add(BARREL, x, y, 0.6 + 0.5 * r()); else if (v < 0.38) add(PEAR, x, y, 0.8 + 0.35 * r()); else if (v < 0.6) add(AGAVE, x, y, 0.7 + 0.4 * r()); else add(STRAW, x, y, 0.65 + 0.45 * r(), { stiff: 0 });
    });
    scatter(r, w, h, 0.42, (x, y) => { const v = r(); if (v < 0.13) add(MESA, x, y, 0.025 + 0.07 * r() * r()); else if (v < 0.13 + 0.05 * rim(x, y)) add(STRAW, x, y, 0.35 + 0.3 * r(), { stiff: 0 }); });
    return out;
  },
};
