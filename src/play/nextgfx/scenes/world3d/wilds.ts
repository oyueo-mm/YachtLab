import { PlantMesh, along, mixRgb, norm, rand, smooth, type Paint, type Rgb, type V3 } from "./build";
import { CLOVER, field, type Species } from "./plants";
import { scatter } from "./fields";
import type { Plant, World } from "./scene";

/** Stone, bark and coral do not bend: their plant height is set far above them. */
export const STIFF = 60;
const wander = (r: () => number, p: V3, d: V3, n: number, step: number, wob: number, lift = 0): V3[] => {
  const P: V3[] = [p]; let q = d;
  for (let i = 0; i < n; i++) { q = norm([q[0] + (r() - 0.5) * wob, q[1] + (r() - 0.5) * wob, q[2] + (r() - 0.5) * wob + lift]); const l = P[P.length - 1]; P.push([l[0] + q[0] * step, l[1] + q[1] * step, l[2] + q[2] * step]); }
  return P;
};
export const rough = (seed: number, k: number) => (d: V3) => 1 + k * ((field(d[0] * 1.2 + d[2], d[1] * 1.2 - d[2] * 0.7, 1.1, seed) - 0.5) * 1.7 + (field(d[0] * 2.8 + d[2], d[1] * 2.8 - d[2], 1, seed + 5) - 0.5) * 0.8);
export const rock = (id: string, c: Rgb): Species => ({ id, forms: 4, spread: 1, make: (seed, d) => { const r = rand(seed), m = new PlantMesh(STIFF, r); m.lump([1, 0.85, 0.62], rough(seed % 40, 0.42), { paint: () => c, gloss: 0 }, d < 0.7 ? 9 : 13); return m; } });

// ---- the forest floor
export const MOSS: Species = { id: "moss", forms: 5, spread: 0.3, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(1.1, r), c = along([0, [0.012, 0.035, 0.008]], [0.5, [0.055, 0.14, 0.018]], [1, [0.2, 0.33, 0.05]]), n = Math.round(46 * Math.max(0.6, d));
  m.lump([0.25, 0.25, 0.1], rough(seed % 30, 0.3), { paint: () => [0.03, 0.075, 0.014], gloss: 0.02 }, 4);
  for (let i = 0; i < n; i++) { const q = Math.sqrt((i + r()) / n), a = i * 2.4 + r(); m.blade([q * 0.26 * Math.cos(a), q * 0.26 * Math.sin(a), 0.1 * (1 - q * q) - 0.01], 0.1 + 0.07 * r(), 0.017, a + (r() - 0.5), 0.25 + q * 0.7 * r(), 0.5 * r(), { paint: c, thin: 0.4, gloss: 0.12 }, 2); }
  return m;
} };
const FERN: Species = { id: "fern", forms: 4, spread: 1.1, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(1.5, r), s = { paint: along([0, [0.02, 0.07, 0.012]], [0.35, [0.05, 0.19, 0.028]], [1, [0.19, 0.4, 0.06]]), thin: 0.5, gloss: 0.3 }, N = 8, K = d < 0.7 ? 15 : 20;
  for (let i = 0; i < N; i++) {
    const az = (i / N) * 6.283 + r() * 0.4, L = 0.95 + 0.45 * r(), P: V3[] = []; let x = 0, z = 0;
    for (let k = 0; k <= K; k++) { P.push([x * Math.cos(az), x * Math.sin(az), z]); const a = 0.35 + 1.3 * Math.pow(k / K, 1.2); x += (Math.sin(a) * L) / K; z += (Math.cos(a) * L) / K; }
    m.tube([P[0], P[K >> 2], P[K >> 1], P[(K * 3) >> 2], P[K]], (t) => 0.012 * (1 - 0.75 * t), s, 3);
    for (let k = 2; k < K; k++) {
      const u = k / K, len = 0.27 * Math.sin(Math.PI * Math.min(1, Math.pow(u, 0.7) * 0.93 + 0.07)) + 0.02, dir = norm([P[k + 1][0] - P[k - 1][0], P[k + 1][1] - P[k - 1][1], P[k + 1][2] - P[k - 1][2]]), side = norm([dir[1], -dir[0], 0]), up: V3 = [-dir[2] * dir[0], -dir[2] * dir[1], dir[0] * dir[0] + dir[1] * dir[1]], tone = 0.85 + 0.3 * r();
      for (const g of [-1, 1]) {
        // a leaflet: broad at the rib, drawn to a tip, hanging a little
        const f = (a: number, w: number): V3 => [0, 1, 2].map((c) => P[k][c] + (side[c] * g * 0.92 + dir[c] * 0.4) * a * len + dir[c] * w - up[c] * a * a * len * 0.35) as V3, w = (L / K) * 0.52;
        m.grid([[f(0, -w * 0.7), f(0, w * 0.7)], [f(0.45, -w), f(0.45, w)], [f(1, 0), f(1, 0.001)]], s, (a, b) => [0.25 + 0.75 * u * (0.6 + 0.2 * a), b], tone, true);
      }
    }
  }
  return m;
} };
const AUTUMN: [Rgb, Rgb][] = [[[0.13, 0.04, 0.012], [0.4, 0.14, 0.025]], [[0.2, 0.1, 0.02], [0.54, 0.33, 0.06]], [[0.07, 0.04, 0.02], [0.2, 0.11, 0.05]]];
const LITTER: Species = { id: "litter", forms: 9, spread: 0.3, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(4, r), [a, b] = AUTUMN[Math.floor(r() * 3)], t = r() * 0.7;
  m.petal({ at: [0, 0, 0.03], up: norm([(r() - 0.5) * 0.9, (r() - 0.5) * 0.9, 1]), az: 0, len: 0.3, wide: 0.1, shape: (u) => Math.pow(Math.sin(Math.PI * Math.min(0.99, u * 0.95 + 0.03)), 0.8), rise: 0.25 * r(), droop: 0.3 + 0.5 * r(), cup: 0.15 + 0.5 * r(), ruffle: 0.05, nu: 6, nv: 4 },
    { paint: (u, v) => mixRgb(mixRgb(a, b, 0.3 + 0.6 * u * (1 - t)), [0.05, 0.025, 0.01], Math.abs(v - 0.5) < 0.02 ? 0.6 : 0), thin: 0.3, gloss: 0.35 });
  m.tube([[-0.08, 0, 0.02], [0.03, 0, 0.035]], () => 0.006, { paint: () => a, gloss: 0.1 }, 3);
  return m;
} };
const shroom = (id: string, red: boolean): Species => ({ id, forms: 4, spread: 0.35, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(8, r), ivory = { paint: along([0, [0.32, 0.26, 0.17]], [1, [0.62, 0.55, 0.42]]), gloss: 0.12, thin: 0.15 };
  const cap: Paint = red ? along([0, [0.6, 0.03, 0.01]], [0.7, [0.52, 0.016, 0.008]], [1, [0.36, 0.012, 0.006]]) : along([0, [0.6, 0.3, 0.12]], [0.6, [0.4, 0.14, 0.04]], [1, [0.22, 0.07, 0.02]]);
  for (let i = 0; i < (red ? 2 : 4); i++) {
    const a = r() * 6.28, q = i ? 0.2 + 0.1 * r() : 0, h = (0.2 + 0.18 * r()) * (red ? 1.4 : 1), R = (0.1 + 0.05 * r()) * (red ? 1.6 : 1), x = q * Math.cos(a), y = q * Math.sin(a), up = norm([(r() - 0.5) * 0.5, -0.3, 1]), at: V3 = [x, y - 0.04, h];
    m.tube([[x, y, -0.02], [x + 0.01, y - 0.01, h * 0.5], at], (t) => R * (0.26 - 0.08 * t), ivory, 7);
    const X = norm([up[2], 0, -up[0]]), Y: V3 = [up[1] * X[2] - up[2] * X[1], up[2] * X[0] - up[0] * X[2], up[0] * X[1] - up[1] * X[0]];
    const on = (e: number, b: number, k = 1): V3 => { const p = R * Math.sin(e) * k, z = R * 0.74 * Math.cos(e) * k, c = Math.cos(b) * p, s = Math.sin(b) * p; return [at[0] + X[0] * c + Y[0] * s + up[0] * z, at[1] + X[1] * c + Y[1] * s + up[1] * z, at[2] + X[2] * c + Y[2] * s + up[2] * z]; };
    m.grid(Array.from({ length: 7 }, (_, k) => Array.from({ length: 13 }, (_, j) => on(((k + 0.02) / 6) * 1.8, (j / 12) * 6.2832))), { paint: cap, gloss: 0.6 });
    if (red) for (let k = 0; k < 18; k++) m.stud(on(Math.sqrt((k + 0.5) / 18) * 1.35, k * 2.4 + r() * 0.4), R * 0.1, R * 0.09, { paint: () => [0.78, 0.74, 0.62], gloss: 0.05 });
  }
  return m;
} });
/** The old tree's roots reach in from two corners; built for the board's width, one instance. */
const roots = (w: number, h: number): Species => ({ id: `roots${w.toFixed(1)}`, forms: 1, spread: 20, make: (_s, d) => {
  const r = rand(41), m = new PlantMesh(STIFF, r), skin = { paint: ((u, v) => mixRgb([0.05, 0.03, 0.018], [0.15, 0.1, 0.06], 0.5 + 0.5 * Math.sin(v * 44 + u * 9))) as Paint, gloss: 0 };
  const go = (p: V3, a: number, L: number, R: number, k: number) => {
    const N = Math.round((k ? 12 : 22) * Math.max(0.7, d)), P: V3[] = [p]; let turn = 0;
    for (let i = 0; i < N; i++) { turn = turn * 0.7 + (r() - 0.5) * 0.5; a += turn * 0.5; const q = P[i], t = (i + 1) / N; P.push([q[0] + (Math.cos(a) * L) / N, q[1] + (Math.sin(a) * L) / N, R * 0.4 * (1 - t) - 0.12 * t * t * t + 0.03 * Math.sin(t * 9 + k)]); }
    m.tube(P, (t) => R * (1 - 0.86 * Math.pow(t, 1.1)) * (1 + 0.15 * Math.sin(t * 21 + k)), skin, k ? 8 : 12);
    if (k < 2) for (const j of [0.25, 0.45, 0.66]) { const i = Math.floor(j * N), e = P[i + 1], q = P[i]; go(q, Math.atan2(e[1] - q[1], e[0] - q[0]) + (0.5 + 0.5 * r()) * (r() < 0.5 ? 1 : -1), L * 0.48, R * 0.5, k + 1); }
  };
  const k = Math.min(1, w / 14);
  go([-0.9, h * 0.98, 0], -0.42, 8 * k + 1, 0.42, 0); go([-0.9, h * 0.66, 0], -0.95, 5.5 * k + 1, 0.33, 0); go([w + 0.9, 0.1, 0], Math.PI - 0.42, 8 * k + 1, 0.4, 0); go([w + 0.8, h * 0.42, 0], Math.PI - 0.7, 4.5 * k + 1, 0.28, 0);
  return m;
} });
const STONE = rock("stone", [0.15, 0.14, 0.125]), BROWN = shroom("brown", false), RED = shroom("red", true);
export const FOREST_WORLD: World = {
  id: "board.forest.r3", creatures: "forest", place: 1, grow: [0.07, 0.15, 0.02], motes: { n: 34, c: [0.85, 0.95, 0.35] },
  ground: [[0.02, 0.013, 0.008], [0.055, 0.035, 0.018], [0.1, 0.07, 0.035]], sun: [3.7, 2.95, 1.9], sky: [0.26, 0.4, 0.42], bounce: [0.07, 0.09, 0.03], exposure: 0.66, wind: 0.45,
  plants: (w, h, density) => {
    const r = rand(23), out: Plant[] = [], thin = 1 / Math.sqrt(Math.max(0.4, density)), lush = (x: number, y: number) => field(x, y, 0.55, 3) + 0.25 * (field(x, y, 1.9, 6) - 0.5);
    const rim = (x: number, y: number) => Math.min(1.2, Math.max(0, Math.hypot((x - w / 2) / (w * 0.56), (y - h * 0.48) / (h * 0.56)) - 0.12));
    const add = (sp: Species, x: number, y: number, s: number, tint: Rgb, e: Partial<Plant> = {}) => out.push({ sp, x, y, s, turn: r() * 6.283, seed: r(), tint, ...e });
    const green = (x: number, y: number): Rgb => { const b = field(x, y, 0.3, 17), k = 0.8 + 0.4 * r(); return [k * (0.65 + 0.75 * b), k, k * (1.2 - 0.6 * b)]; };
    add(roots(w, h), 0, 0, 1, [1, 1, 1], { turn: 0, stiff: 1 });
    scatter(r, w, h, 0.25 * thin, (x, y) => { const c = lush(x, y); if (r() < smooth(0.28, 0.44, c)) add(MOSS, x, y, (0.75 + 0.5 * r() + 0.4 * smooth(0.45, 0.8, c)) * Math.sqrt(thin), green(x, y)); });
    scatter(r, w, h, 0.26, (x, y) => { const c = lush(x, y), k = 0.7 + 0.5 * r(); if (r() < 0.75 - 0.64 * smooth(0.3, 0.55, c)) add(LITTER, x, y, 0.65 + 0.55 * r(), [k, k, k], { z: 0.02 + 0.07 * r() + 0.1 * smooth(0.4, 0.8, c), stiff: 1 }); });
    scatter(r, w, h, 0.78, (x, y) => { const q = rim(x, y), c = field(x, y, 0.6, 19), k = r(); if (k < 0.72 * smooth(0.36, 0.64, q + 0.35 * (c - 0.5))) add(FERN, x, y, 0.62 + 0.5 * r(), green(x, y)); else if (k > 0.9) { const z = 0.13 + 0.24 * r(); add(STONE, x, y, z, [1, 1, 1], { z: z * 0.15, stiff: 1 }); } });
    scatter(r, w, h, 0.66, (x, y) => { if (r() < 0.12 + 0.1 * rim(x, y)) add(r() < 0.36 ? RED : BROWN, x, y, 0.72 + 0.45 * r(), [1, 1, 1], { z: 0.05, stiff: 1 }); });
    scatter(r, w, h, 0.36, (x, y) => { if (field(x, y, 0.6, 66) > 0.6 && r() < 0.7) add(CLOVER, x, y, 0.75 + 0.3 * r(), green(x, y), { z: 0.05 }); });
    return out;
  },
};

// ---- the deep reef
const grown = (a: Rgb, b: Rgb): Paint => along([0, a], [0.7, mixRgb(a, b, 0.55)], [1, b]);
export function coral(id: string, a: Rgb, b: Rgb, spread: number, thick: number): Species {
  return { id, forms: 3, spread: 0.8, make: (seed, d) => {
    const r = rand(seed), m = new PlantMesh(6, r), s = { paint: grown(a, b), thin: 1, gloss: 0.18 }, D = d < 0.7 ? 4 : 5;
    const go = (p: V3, q: V3, k: number) => {
      const bends = k < 2 ? 2 : 1, P = wander(r, p, q, bends, (0.34 * Math.pow(0.8, k)) / bends, 0.3, 0.05), R = thick * Math.pow(0.82, k), o = P[P.length - 2];
      m.tube(P, (t) => R * (1 - 0.18 * t), s, k < 2 ? 5 : 3, k / D, (k + 1) / D);
      const e = P[P.length - 1];
      if (k + 1 >= D) { m.stud(e, R * 0.86, R * 1.3, { ...s, paint: () => b }); return; }
      const f = norm([e[0] - o[0], e[1] - o[1], e[2] - o[2]]);
      for (let i = 0, n = 2 + (r() < 0.4 ? 1 : 0); i < n; i++) go(e, norm([f[0] + (r() - 0.5) * spread, f[1] + (r() - 0.5) * spread, f[2] + (r() - 0.5) * spread]), k + 1);
    };
    for (let i = 0; i < 4; i++) { const t = i * 1.57 + r(); go([0, 0, -0.03], norm([Math.cos(t) * 0.6, Math.sin(t) * 0.6, 0.8]), 0); }
    return m;
  } };
}
export const anemone = (id: string, a: Rgb, b: Rgb): Species => ({ id, forms: 3, spread: 0.5, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(0.62, r), s = { paint: grown(a, b), thin: 0.9, gloss: 0.4 }, n = Math.round(34 * Math.max(0.6, d));
  m.lump([0.24, 0.24, 0.13], () => 1, { paint: () => a, gloss: 0.1 }, 5);
  for (let i = 0; i < n; i++) { const q = Math.sqrt(i / n), t = i * 2.4, P = wander(r, [q * 0.22 * Math.cos(t), q * 0.22 * Math.sin(t), 0.11 * (1 - q)], norm([Math.cos(t) * q, Math.sin(t) * q, 1.15 - q * 0.7]), 3, 0.14, 0.5, -0.03); m.tube(P, (k) => 0.03 - 0.008 * k, s, 4); m.stud(P[3], 0.022, 0.03, { ...s, paint: () => b }); }
  return m;
} });
export const sponge = (id: string, a: Rgb, b: Rgb): Species => ({ id, forms: 3, spread: 0.5, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(9, r);
  for (let i = 0; i < 5; i++) {
    const t = i * 1.3 + r(), q = i ? 0.17 : 0, h = 0.4 + 0.45 * r(), R = 0.075 + 0.03 * r(), at = (z: number): V3 => [q * Math.cos(t) * (1 + z), q * Math.sin(t) * (1 + z), h * z];
    m.tube([at(0), at(0.35), at(0.7), at(1)], (k) => R * (0.85 + 0.4 * k), { paint: grown(a, b), thin: 0.35, gloss: 0.12 }, 10);
    m.tube([at(1), at(0.93), at(0.6)], (k) => R * (1.25 - 0.4 * Math.min(1, k * 3)), { paint: along([0, b], [0.4, a], [1, [a[0] * 0.2, a[1] * 0.2, a[2] * 0.2]]), gloss: 0.05 }, 10);
  }
  return m;
} });
export const fan = (id: string, a: Rgb, b: Rgb): Species => ({ id, forms: 3, spread: 0.9, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(1.35, r), s = { paint: grown(a, b), thin: 0.8, gloss: 0.12 }, D = d < 0.7 ? 6 : 7;
  const go = (p: V3, t: number, k: number) => {
    const L = 0.18 * Math.pow(0.93, k), q: V3 = [p[0] + Math.sin(t) * L, p[1] + (r() - 0.5) * 0.03, p[2] + Math.cos(t) * L];
    m.tube([p, q], () => 0.024 * Math.pow(0.8, k) + 0.005, s, 3, k / D, (k + 1) / D);
    if (k + 1 < D) for (const z of [-1, 1]) if (k < 4 || r() < 0.78) go(q, t + z * (0.18 + 0.22 * r()), k + 1);
  };
  for (const t of [-0.5, 0, 0.5]) go([0, 0, 0], t, 0);
  return m;
} });
export const brain = (id: string, c: Rgb): Species => ({ id, forms: 2, spread: 1, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), f = (d: V3) => Math.sin(d[0] * 17 + 5 * field(d[0], d[1], 3, seed % 9)) * Math.sin(d[1] * 15 + 5 * field(d[1], d[2], 3, 4));
  m.lump([1, 0.95, 0.72], (d) => 1 + 0.045 * smooth(-0.3, 0.3, f(d)), { paint: () => c, gloss: 0.1 }, 14);
  return m;
} });
export const GRASS: Species = { id: "seagrass", forms: 4, spread: 0.6, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(1.2, r), s = { paint: along([0, [0.01, 0.05, 0.04]], [0.5, [0.03, 0.15, 0.1]], [1, [0.14, 0.34, 0.15]]), thin: 0.1, gloss: 0.3 };
  for (let i = 0; i < 16; i++) m.blade([(r() - 0.5) * 0.3, (r() - 0.5) * 0.3, -0.02], 0.7 + 0.7 * r(), 0.034, r() * 6.28, 0.15 + 0.3 * r(), 0.2 + 0.8 * r(), s, 5);
  return m;
} };
const REEF = [coral("rose", [0.28, 0.04, 0.06], [0.88, 0.3, 0.24], 1.5, 0.042), coral("mauve", [0.2, 0.03, 0.2], [0.72, 0.24, 0.6], 0.95, 0.055), coral("violet", [0.07, 0.06, 0.28], [0.32, 0.28, 0.9], 1.5, 0.04), coral("gold", [0.26, 0.12, 0.03], [0.85, 0.52, 0.16], 1, 0.055), coral("jade", [0.02, 0.16, 0.18], [0.16, 0.76, 0.7], 1.5, 0.042)];
const SOFT = [anemone("an1", [0.05, 0.16, 0.12], [0.35, 0.9, 0.55]), anemone("an2", [0.22, 0.05, 0.2], [0.9, 0.42, 0.76])], TUBES = [sponge("sp1", [0.28, 0.08, 0.02], [0.75, 0.34, 0.08]), sponge("sp2", [0.16, 0.04, 0.2], [0.52, 0.18, 0.58])];
const FANS = [fan("fn1", [0.24, 0.015, 0.08], [0.75, 0.1, 0.25]), fan("fn2", [0.3, 0.09, 0.02], [0.88, 0.38, 0.07])], DOME = [brain("br1", [0.36, 0.28, 0.13]), brain("br2", [0.16, 0.3, 0.25])], REEFROCK = rock("reefrock", [0.1, 0.13, 0.15]);
export const DEEP_WORLD: World = {
  id: "board.deep_sea.r3", creatures: "deep", place: 2, grow: [0.13, 0.07, 0.15], motes: { n: 130, c: [0.35, 0.72, 0.8] },
  ground: [[0.07, 0.1, 0.11], [0.14, 0.18, 0.18], [0.24, 0.28, 0.25]], sun: [0.95, 1.5, 1.6], sky: [0.055, 0.17, 0.3], bounce: [0.02, 0.05, 0.08], exposure: 0.95, wind: 0.75,
  plants: (w, h, density) => {
    const r = rand(11), out: Plant[] = [], rim = (x: number, y: number) => Math.min(1.2, Math.max(0, Math.hypot((x - w / 2) / (w * 0.56), (y - h * 0.48) / (h * 0.56)) - 0.12));
    const add = (sp: Species, x: number, y: number, s: number, e: Partial<Plant> = {}) => { const k = 0.8 + 0.4 * r(); out.push({ sp, x, y, s, turn: r() * 6.283, seed: r(), tint: [k, k, k], stiff: 1, ...e }); };
    scatter(r, w, h, 0.85, (x, y) => { const q = rim(x, y), c = field(x, y, 0.45, 8); if (r() < smooth(0.4, 0.8, q + 0.5 * (c - 0.5))) { const s = 0.32 + 0.65 * r() * q + 0.22 * q; add(REEFROCK, x, y, s, { z: s * 0.1 }); } });
    scatter(r, w, h, 0.42 / Math.sqrt(Math.max(0.6, density)), (x, y) => {
      const q = rim(x, y) + 0.45 * (field(x, y, 0.6, 31) - 0.5), v = r();
      if (r() > smooth(0.33, 0.66, q) * 0.85) return;
      const z = 0.03 + 0.22 * q * r(), i = Math.max(0, Math.min(4, Math.floor(field(x, y, 0.42, 131) * 8 - 1.6)));
      if (v < 0.42) add(REEF[i], x, y, 0.62 + 0.45 * r(), { z });
      else if (v < 0.55) add(SOFT[i % 2], x, y, 0.8 + 0.5 * r(), { z, stiff: 0 });
      else if (v < 0.63) add(TUBES[i % 2], x, y, 0.7 + 0.5 * r(), { z });
      else if (v < 0.7) { const s = 0.22 + 0.22 * r(); add(DOME[i % 2], x, y, s, { z: z * 0.5 }); }
      else if (v < 0.8) add(FANS[i % 2], x, y, 0.75 + 0.4 * r(), { z, turn: (r() - 0.5) * 1.2, stiff: 0.4 });
      else add(GRASS, x, y, 0.75 + 0.4 * r(), { z: z * 0.4, stiff: 0 });
    });
    scatter(r, w, h, 0.55, (x, y) => { if (r() < 0.45) add(REEFROCK, x, y, 0.03 + 0.06 * r() * r()); });
    return out;
  },
};
