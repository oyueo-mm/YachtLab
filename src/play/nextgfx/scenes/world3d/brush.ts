import { PlantMesh, along, rand, type Rgb, type V3 } from "./build";
import type { Species } from "./plants";
import type { Plant, World } from "./scene";
import { STIFF, rough } from "./wilds";

/** Ink as a skin: r is how wet the stroke is (0 bare paper, 1 black); the shader breaks it up as a drying brush does. */
const ink = (a: number, b = a) => ({ paint: along([0, [a, 0, 0] as Rgb], [1, [b, 0, 0] as Rgb]) });
/** An old pine leaning in over the picture: one crooked trunk stroke, flat pads of needles fanned out along its boughs. */
const PINE: Species = { id: "inkpine", forms: 2, spread: 2.6, make: (seed, d) => {
  const r = rand(seed), f = rand(seed + 7), m = new PlantMesh(2.6, f); // the needles draw their own lots, so that every tier gets the same tree
  const fan = (p: V3, a: number, L: number) => { const n = d < 0.7 ? 11 : 15; for (let i = 0; i < n; i++) m.blade(p, L * (0.75 + 0.4 * f()), 0.0085, a + (i / (n - 1) - 0.5) * 2.7, 1.35 + 0.15 * f(), 0.1, ink(0.98, 0.72), 2, 0); };
  const bough = (p: V3, a: number, L: number, R: number, k: number) => {
    const n = k ? 6 : 13, P: V3[] = [p]; let t = a;
    for (let i = 0; i < n; i++) { t += (r() - 0.5) * (k ? 0.7 : 0.95) + (k ? 0 : (a - t) * 0.35); const q = P[i]; P.push([q[0] + (Math.cos(t) * L) / n, q[1] + (Math.sin(t) * L) / n, 0.9 + 0.02 * k]); }
    m.tube(P, (u) => R * (1 - 0.82 * u) * (0.8 + 0.4 * r()), ink(0.95, 0.8), 6);
    if (k) for (let i = 1; i <= n; i++) for (let j = 0; j < (i % 2 ? 1 : 2); j++) fan([P[i][0] + (f() - 0.5) * 0.24, P[i][1] + 0.05 + (f() - 0.5) * 0.08, 0.95 + 0.02 * j], 1.57 + (f() - 0.5) * 0.7, 0.2 + 0.08 * f());
    if (k < 2) for (let i = k ? 3 : 2; i <= n; i += k ? 4 : 3) bough(P[i], (i % 4 < 2 ? 0.25 : -0.55) + (Math.cos(a) < 0 ? 3.14 : 0) + (r() - 0.5) * 0.5, L * (k ? 0.45 : 0.42) * (1.15 - (0.5 * i) / n), R * 0.4, k + 1);
  };
  bough([0, 0, 0.9], 0, 2.9, 0.11, 0);
  return m;
} };
/** Reeds: single strokes, pressed at the foot and flicked off at the tip. */
const REED: Species = { id: "reed", forms: 5, spread: 0.8, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(1.1, r);
  const side = r() < 0.5 ? 1 : -1; for (let i = 0; i < 9; i++) { const q = 0.2 * (r() - 0.5), wet = 0.35 + 0.6 * r(); m.blade([q, 0.05 * r(), 0], (0.4 + 1.0 * r() * r()) * 1.05, 0.010 + 0.016 * r() * r(), 1.57 + side * (r() - 0.28) * 1.5, 0.45 + 0.6 * r(), 0.9 * r(), ink(wet, wet * 0.12), 7, 0); }
  return m;
} };
/** A river stone: a wet shadow side, bare paper on top. */
const STONE: Species = { id: "inkstone", forms: 4, spread: 1, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r);
  m.lump([1, 0.55, 0.5], rough(seed % 19, 0.35), { paint: (u, v) => { const s = Math.max(0, 0.5 - 0.5 * Math.sin(v * 6.283)), e = Math.max(0, u - 0.32) * 1.7; return [Math.min(1, e * (0.35 + 0.9 * s) + 0.05), 0, 0]; } }, 12);
  return m;
} };
/** A fisherman's skiff, five strokes and a pole. */
const SKIFF: Species = { id: "skiff", forms: 1, spread: 1, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), arc = (y: number, dip: number, L: number): V3[] => Array.from({ length: 11 }, (_, i) => { const u = i / 10 - 0.5; return [u * L, y + dip * (4 * u * u - 1), 0.1] as V3; });
  { const lo = arc(0, 0.14, 1.5), hi = arc(0.05, 0.05, 1.38); m.grid(lo.map((q, i) => [q, [(q[0] + hi[i][0]) / 2, (q[1] + hi[i][1]) / 2, 0.11], [hi[i][0], hi[i][1], 0.1]] as V3[]), { paint: (_u, v) => [0.92 - 0.45 * v, 0, 0] }, undefined, 1); m.grid([[[-0.3, 0.0, 0.11], [-0.28, 0.17, 0.11], [-0.08, 0.25, 0.11], [0.12, 0.17, 0.11], [0.14, 0, 0.11]], [[-0.3, 0, 0.11], [-0.18, 0, 0.11], [-0.08, 0, 0.11], [0.02, 0, 0.11], [0.14, 0, 0.11]]] as V3[][], { paint: (_u, v) => [0.35 + 0.35 * v, 0, 0] }, undefined, 1); }
  m.tube(arc(0, 0.14, 1.5), (u) => 0.028 * Math.sin(Math.PI * Math.min(0.97, u + 0.03)) + 0.006, ink(0.95), 5); m.tube(arc(0.04, 0.05, 1.36), () => 0.008, ink(0.7), 4);
  m.tube([[-0.3, 0.0, 0.12], [-0.28, 0.17, 0.12], [-0.08, 0.25, 0.12], [0.12, 0.17, 0.12], [0.14, 0, 0.12]], () => 0.016, ink(0.75), 4); for (let i = 0; i < 5; i++) m.tube([[-0.24 + i * 0.075, 0.02, 0.12], [-0.22 + i * 0.07, 0.19, 0.12]], () => 0.005, ink(0.5), 3);
  m.tube([[0.4, 0.0, 0.13], [0.41, 0.2, 0.13]], (u) => 0.035 * (1 - 0.35 * u), ink(0.92), 5); m.tube([[0.33, 0.215, 0.14], [0.41, 0.27, 0.14], [0.49, 0.215, 0.14]], () => 0.018, ink(0.85), 4); m.tube([[0.3, -0.24, 0.14], [0.56, 0.5, 0.14]], () => 0.006, ink(0.85), 3);
  return m;
} };
/** 수묵 산수: the painter's own language kept, brush and paper and bare space. Mist holds the middle for the dice; the ink gathers at the edges. */
export const INK_WORLD: World = {
  id: "board.ink_landscape.r3", place: 11, grow: [0, 0, 0], motes: { n: 5, c: [1, 1, 1], petals: true },
  ground: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], sun: [1, 1, 1], sky: [1, 1, 1], bounce: [1, 1, 1], exposure: 1, wind: 0.35,
  plants: (w, h) => {
    const r = rand(53), out: Plant[] = [], add = (sp: Species, x: number, y: number, s: number, e: Partial<Plant> = {}) => out.push({ sp, x, y, s, turn: 0, seed: r(), tint: [1, 1, 1], stiff: 1, ...e });
    add(PINE, -0.35, h * 0.8, w > 1.6 * h ? 1.1 : 0.85, { turn: -0.12, stiff: 0.55 });
    add(SKIFF, w * 0.66, h * 0.13, 0.62);
    for (const [x, y, k] of [[0.36, 0.36, 0.2], [0.385, 0.27, 0.13], [0.345, 0.24, 0.09]] as const) add(STONE, w * x, y, k); // three stones in the shallows, off the dice's resting place
    for (const [cx, n] of [[0.1, 9], [0.94, 4]] as const) for (let i = 0; i < n; i++) { const x = w * cx + (r() - 0.5) * 1.5, y = 0.25 + r() * 0.55; if (r() < 0.45) add(STONE, x, y, 0.14 + 0.26 * r()); add(REED, x + 0.2, y - 0.1, 0.55 + 0.4 * r(), { stiff: 0 }); }
    return out;
  },
};
