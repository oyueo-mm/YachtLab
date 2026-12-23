import { PlantMesh, along, mixRgb, rand, type Rgb, type V3 } from "./build";
import { field, type Species } from "./plants";
import type { Plant, World } from "./scene";
import { STIFF } from "./wilds";

const IRON = { paint: () => [0.05, 0.05, 0.055] as Rgb, gloss: 0.6 }, UP: V3 = [0, 0, 1], O: V3 = [0, 0, 0];
/** Ship's rope: three strands laid together, wet through. */
function rope(m: PlantMesh, P: V3[], R: number, turns: number, sides: number) {
  const n = P.length - 1; m.grid(P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, s: V3 = [-dy / l, dx / l, 0]; return Array.from({ length: sides + 1 }, (_, j) => { const t = (j / sides) * 6.28318, k = R * (0.86 + 0.16 * Math.abs(Math.cos(1.5 * (t + (i / n) * turns * 6.28318)))); return [p[0] + s[0] * Math.cos(t) * k, p[1] + s[1] * Math.cos(t) * k, p[2] + Math.sin(t) * k] as V3; }); }),
    { paint: (u, v) => { const s = Math.abs(Math.cos(1.5 * (v * 6.28318 + u * turns * 6.28318))); return mixRgb([0.07, 0.045, 0.025], [0.30, 0.21, 0.12], Math.pow(s, 0.7)); }, gloss: 0.25 }, undefined, 1);
}
/** A cast-iron bollard with a hawser coiled at its foot. */
const BOLLARD: Species = { id: "bollard", forms: 1, spread: 1.4, make: (seed, d) => {
  const sides = d < 0.7 ? 12 : 18, r = rand(seed), m = new PlantMesh(STIFF, r); m.lathe(O, UP, [[0.001, 0.86], [0.26, 0.85], [0.42, 0.78], [0.47, 0.7], [0.44, 0.62], [0.31, 0.54], [0.28, 0.4], [0.3, 0.16], [0.4, 0.06], [0.52, 0.04], [0.54, 0]], IRON, 40);
  const P: V3[] = []; for (let i = 0; i <= 250; i++) { const t = i / 250, a = t * 6.28318 * 4.6, q = 0.62 + 0.137 * (a / 6.28318), lift = t > 0.74 ? 0.13 : 0; P.push([Math.cos(a) * (lift ? q - 0.42 : q) * (1 + 0.02 * Math.sin(a * 1.3)), Math.sin(a) * (lift ? q - 0.42 : q), 0.075 + lift]); } rope(m, P.slice(0, 186), 0.074, 62, sides); rope(m, P.slice(186), 0.074, 20, sides);
  rope(m, Array.from({ length: 60 }, (_, i) => { const t = i / 59; return [1.05 + t * 2.4, -0.2 - 2.1 * t * t + 0.16 * Math.sin(t * 7), 0.075] as V3; }), 0.074, 24, sides); return m;
} };
/** A storm lantern set down on the stones: the only warm light. */
const LANTERN: Species = { id: "lantern", forms: 1, spread: 0.8, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), brass = { paint: () => [0.32, 0.17, 0.05] as Rgb, gloss: 0.8 };
  m.lathe(O, UP, [[0.44, 0], [0.45, 0.1], [0.38, 0.17], [0.27, 0.2]], brass, 36); m.lathe(O, UP, [[0.25, 0.18], [0.33, 0.35], [0.33, 0.6], [0.24, 0.8]], { paint: along([0, [0.9, 0.30, 0.05]], [0.5, [1, 0.55, 0.16]], [1, [0.9, 0.3, 0.05]]), thin: 1, gloss: 0.3 }, 30);
  m.lathe(O, UP, [[0.3, 0.78], [0.33, 0.84], [0.2, 0.92], [0.17, 1.02], [0.1, 1.06], [0.001, 1.07]], brass, 30);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28318; m.tube([[Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0.14], [Math.cos(a) * 0.385, Math.sin(a) * 0.385, 0.5], [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.84]], () => 0.018, brass, 6); }
  m.tube(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * 3.1416; return [Math.cos(a) * 0.42, -0.10 - Math.sin(a) * 0.34, 0.5 + Math.sin(a) * 0.3] as V3; }), () => 0.017, IRON, 6); return m;
} };
/** Leaves the wind tore off, plastered to the stone. */
const TORN: Species = { id: "torn", forms: 6, spread: 0.3, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), c: Rgb = [[0.20, 0.08, 0.02], [0.17, 0.035, 0.015], [0.13, 0.11, 0.03]][seed % 3] as Rgb, maple = seed % 2 > 0;
  const lobe = (az: number, L: number, W: number) => m.petal({ at: [0, 0, 0.03], az, len: L, wide: W, shape: (u) => Math.sin(Math.PI * Math.min(1, u * 0.94 + 0.06)) * (0.8 + 0.25 * Math.abs(Math.cos(u * 9))), rise: 0.12, droop: 0.25, cup: 0.18, nu: 10, nv: 6 }, { paint: (u, v) => { const vein = Math.exp(-Math.pow((v - 0.5) * 18, 2)); return mixRgb(mixRgb(c, [c[0] * 0.45, c[1] * 0.4, c[2]], field(u * 5, v * 5, 0.6, seed % 9)), [0.42, 0.28, 0.12], vein * 0.5); }, gloss: 0.6 });
  if (maple) for (const [a, L] of [[0, 0.36], [0.85, 0.3], [-0.85, 0.3], [1.8, 0.19], [-1.8, 0.19]] as const) lobe(a, L, 0.085); else lobe(0, 0.44, 0.13); m.tube([[0, 0, 0.03], [-0.1, 0.01, 0.035], [-0.2, 0.04, 0.03]], () => 0.009, { paint: () => c, gloss: 0.3 }, 4); return m;
} };
/** 폭풍: a harbour wall at night in the rain. Water stands in the hollows and mirrors torn cloud; one lantern keeps a corner warm. */
export const STORM_WORLD: World = {
  id: "board.storm.r3", place: 15, grow: [0, 0, 0], motes: { n: 130, c: [0.20, 0.23, 0.28] },
  ground: [[0.022, 0.026, 0.034], [0.085, 0.092, 0.108], [0.022, 0.040, 0.014]], sun: [0.62, 0.78, 1.05], sky: [0.16, 0.21, 0.30], bounce: [0.04, 0.05, 0.07], exposure: 0.85, wind: 0,
  plants: (w, h) => {
    const r = rand(61), out: Plant[] = [], wide = w > 1.6 * h, put = (sp: Species, x: number, y: number, s: number, turn: number) => { const k = 0.85 + 0.3 * r(); out.push({ sp, x, y, s, turn, seed: r(), tint: [k, k, k], stiff: 1 }); };
    put(LANTERN, w * (wide ? 0.925 : 0.87), h * (wide ? 0.80 : 0.90) , wide ? 1.05 : 0.8, 0.4); put(BOLLARD, w * (wide ? 0.065 : 0.1), h * (wide ? 0.27 : 0.12), wide ? 1.05 : 0.8, -0.1);
    for (let i = 0; i < (wide ? 22 : 11); i++) { const a = r() * 6.283, q = 0.72 + 0.4 * r(); put(TORN, w * (0.5 + 0.5 * q * Math.cos(a)), h * (0.5 + 0.5 * q * Math.sin(a)), 0.6 + 0.45 * r(), r() * 6.283); }
    return out;
  },
};
