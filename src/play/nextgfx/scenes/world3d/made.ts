import { PlantMesh, rand, type Rgb, type V3 } from "./build";
import { TILT } from "../../creatures/live/shader";
import { cutStone, metal } from "./hoard";
import type { Species } from "./plants";
import type { Plant, World } from "./scene";
import { STIFF } from "./wilds";

const BRASS: Rgb = [0.66, 0.38, 0.12], GOLD: Rgb = [0.86, 0.54, 0.16], SILVER: Rgb = [0.74, 0.74, 0.74], BRONZE: Rgb = [0.36, 0.17, 0.065], UP: V3 = [0, 0, 1], O: V3 = [0, 0, 0];
/** Twisted cord, one unit long, laid end to end along a hem. */
const cord = (id: string, c: Rgb, shine = 0.25): Species => ({ id, forms: 1, spread: 0.6, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), n = d < 0.7 ? 28 : 48, k = d < 0.7 ? 9 : 14, P: V3[][] = [];
  for (let i = 0; i <= n; i++) P.push(Array.from({ length: k + 1 }, (_, j) => { const t = (j / k) * 6.28318, R = 0.055 * (0.82 + 0.24 * Math.abs(Math.cos(1.5 * t + (i / n) * 28.274))); return [i / n - 0.5, Math.cos(t) * R, 0.045 + Math.sin(t) * R] as V3; }));
  m.grid(P, { paint: (u, v) => { const s = Math.abs(Math.cos(1.5 * v * 6.28318 + u * 28.274)), q = 0.35 + 0.65 * s; return [c[0] * q, c[1] * q, c[2] * q]; }, gloss: shine }, undefined, 1); return m;
} });
/** Cast corner mount: a quarter plate with a scrolled edge, a screw and a raised shell. */
export const mount = (id: string, c: Rgb): Species => ({ id, forms: 1, spread: 1, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), P: V3[][] = [], n = d < 0.7 ? 28 : 40, edge = (a: number) => 0.92 - 0.30 * Math.sin(a * 2) + 0.05 * Math.cos(a * 12);
  for (let i = 0; i <= 14; i++) P.push(Array.from({ length: n + 1 }, (_, j) => { const a = (j / n) * 1.5708, q = i / 14, R = edge(a) * q; return [Math.cos(a) * R, Math.sin(a) * R, 0.055 + 0.03 * Math.pow(Math.sin(q * 3.1), 2) * (0.6 + 0.4 * Math.cos(a * 24)) - (i === 14 ? 0.055 : 0)] as V3; }));
  m.grid(P, metal(c), undefined, 1); for (const [x, y] of [[0.2, 0.2], [0.68, 0.13], [0.13, 0.68]] as const) { m.lathe([x, y, 0.07], UP, [[0.001, 0.05], [0.04, 0.045], [0.062, 0.02], [0.065, 0]], metal(c), 14); m.tube([[x - 0.04, y - 0.02, 0.118], [x + 0.04, y + 0.02, 0.118]], () => 0.006, { paint: () => [0.03, 0.02, 0.01], gloss: 0 }, 4); }
  return m;
} });
/** Domed upholstery nail. */
const nail = (id: string, c: Rgb, R = 0.075): Species => ({ id, forms: 1, spread: 0.2, make: (seed, d) => { const m = new PlantMesh(STIFF, rand(seed)); m.lathe(O, UP, [[0.001, 0.75], [0.35, 0.7], [0.65, 0.54], [0.88, 0.28], [1, 0.05], [1, 0]].map(([r, z]) => [r * R, z * R] as [number, number]), metal(c), d < 0.7 ? 12 : 18); return m; } });
/** A covered button, drawn deep into the quilting. */
const BUTTON: Species = { id: "button", forms: 1, spread: 0.2, make: (seed, d) => { const m = new PlantMesh(STIFF, rand(seed)); m.lathe(O, UP, [[0.001, 0.05], [0.05, 0.047], [0.08, 0.03], [0.092, 0.008], [0.09, 0]], { paint: () => [0.03, 0.028, 0.03], gloss: 0.6 }, d < 0.7 ? 12 : 20); return m; } };
/** A dovetail key let into two boards. */
const KEY: Species = { id: "key", forms: 1, spread: 0.4, make: (seed, d) => { const m = new PlantMesh(STIFF, rand(seed)), P: V3[][] = [], n = d < 0.7 ? 8 : 14; for (let i = 0; i <= n; i++) { const t = (i / n) * 2 - 1, w = 0.055 + 0.075 * Math.abs(t); P.push([[-w, t * 0.26, 0], [-w + 0.008, t * 0.252, 0.012], [w - 0.008, t * 0.252, 0.012], [w, t * 0.26, 0]]); } m.grid(P.map((q) => [[q[0][0] - 0.013, q[0][1] * 1.05, 0.002], [q[3][0] + 0.013, q[3][1] * 1.05, 0.002]] as V3[]), { paint: () => [0.012, 0.005, 0.002], gloss: 0 }, undefined, 1); m.grid(P.map((q) => q.map((v, i) => [v[0], v[1], i === 1 || i === 2 ? 0.03 : 0.004] as V3)), { paint: (u, v) => { const k = 0.72 + 0.22 * Math.sin(v * 31 + 2.4 * Math.sin(u * 5)) + 0.16 * Math.sin(v * 83 + u * 3); return v < 0.34 || v > 0.66 ? [0.20 * k, 0.095 * k, 0.045 * k] : [0.115 * k, 0.050 * k, 0.022 * k]; }, gloss: 0.3 }, undefined, 1); return m; } };
/** Laurel: a spray of leaves and berries, laid head to tail into a wreath. */
const LAUREL: Species = { id: "laurel", forms: 1, spread: 0.6, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r); m.tube([[-0.4, 0, 0.03], [0, 0.015, 0.05], [0.4, 0, 0.03]], () => 0.018, metal(GOLD), 7);
  for (let i = 0; i < 5; i++) for (const g of [-1, 1]) m.petal({ at: [-0.34 + i * 0.16, 0, 0.04], az: g * 0.62, len: 0.34, wide: 0.07, shape: (u) => Math.sin(Math.PI * Math.min(1, u * 0.96 + 0.04)), rise: 0.35, droop: 0.55, cup: -0.35, nu: d < 0.7 ? 6 : 8, nv: 4 }, metal(GOLD));
  for (const [x, y] of [[-0.18, 0.15], [0.12, -0.16], [0.3, 0.14]] as const) m.ball([x, y, 0.07], 0.035, metal(GOLD), 7); return m;
} };
/** Silver vine: a scroll that rolls up on itself, throwing off leaves and tendrils. */
const VINE: Species = { id: "vine", forms: 1, spread: 1.6, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), S = metal(SILVER), leaf = (p: V3, az: number, L: number) => m.petal({ at: p, az, len: L, wide: L * 0.36, shape: (u) => Math.sin(Math.PI * Math.min(1, u * 0.95 + 0.05)) * (0.78 + 0.3 * Math.abs(Math.cos(u * 8))), rise: 0.35, droop: 0.6, cup: -0.3, nu: 9, nv: 5 }, S);
  const curl = (at: V3, a0: number, R: number, turns: number, w: number) => { const P: V3[] = []; for (let i = 0; i <= 44; i++) { const t = i / 44, a = a0 + w * t * turns * 6.283, q = R * (1 - 0.88 * t); P.push([at[0] + Math.cos(a) * q, at[1] + Math.sin(a) * q, 0.045]); } m.tube(P, (t) => 0.034 * (1 - 0.55 * t), S, d < 0.7 ? 6 : 8); m.ball(P[44], 0.055, S, 8); for (const i of [6, 13, 21]) { const a = a0 + w * (i / 44) * turns * 6.283; leaf(P[i], a + w * 0.5, 0.26 - i * 0.004); } return P[0]; };
  const a = curl([0.52, 0.52, 0], -2.2, 0.42, 1.35, 1), b = curl([1.5, 0.34, 0], 2.7, 0.30, 1.3, -1), c = curl([0.34, 1.5, 0], -1.1, 0.30, 1.3, 1), e = curl([2.32, 0.24, 0], 3.3, 0.19, 1.2, 1); void a;
  m.tube([[0.27, 0.18, 0.045], [0.75, 0.10, 0.05], b], (t) => 0.036 - 0.006 * t, S, 8); m.tube([[0.27, 0.18, 0.045], [0.12, 0.72, 0.05], c], (t) => 0.036 - 0.006 * t, S, 8); m.tube([[1.0, 0.13, 0.045], [1.75, 0.02, 0.05], e], (t) => 0.028 - 0.008 * t, S, 7);
  for (const [x, y, z, L] of [[0.85, 0.12, 0.9, 0.24], [0.12, 0.85, 0.7, 0.24], [1.9, 0.08, 0.6, 0.2], [0.24, 0.2, 3.9, 0.2]] as const) leaf([x, y, 0.05], z, L); return m;
} };
/** The same vine for the opposite corners. */
const VINER: Species = { id: "viner", forms: 1, spread: 1.6, make: (seed, d) => { const m = VINE.make(seed, d); for (let i = 0; i < m.pos.length; i += 3) m.pos[i] *= -1; for (let i = 0; i < m.nrm.length; i += 4) m.nrm[i] *= -1; return m; } };
const BEAD = nail("bead", SILVER, 0.05);
/** Bronze boss: the "nipple" studs of an old bell, in a ring of cord. */
const BOSS: Species = { id: "boss", forms: 1, spread: 0.4, make: (seed, d) => { const r = rand(seed), m = new PlantMesh(STIFF, r), B = metal(BRONZE); m.lathe(O, UP, [[0.001, 0.2], [0.05, 0.19], [0.085, 0.15], [0.1, 0.1], [0.15, 0.06], [0.165, 0.03], [0.2, 0.045], [0.23, 0.035], [0.24, 0]], B, d < 0.7 ? 18 : 26, (a, i) => (i === 6 || i === 7 ? 1 + 0.025 * Math.cos(a * 18) : 1)); return m; } };
const ROSETTE: Species = { id: "rosette", forms: 1, spread: 0.6, make: (seed) => { const r = rand(seed), m = new PlantMesh(STIFF, r), G = metal(GOLD); for (let k = 0; k < 2; k++) for (let i = 0; i < 8; i++) m.petal({ at: [0, 0, 0.04 + 0.03 * k], az: (i + k * 0.5) * 0.7854, len: 0.36 - 0.12 * k, wide: 0.12, shape: (u) => Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1)), rise: 0.35, droop: 0.6, cup: 0.35, nu: 7, nv: 4 }, G); cutStone(m, [0, 0, 0.1], UP, 0.1, [0.75, 0.02, 0.05]); return m; } };

export type Put = (sp: Species, x: number, y: number, s: number, turn?: number, e?: Partial<Plant>) => void;
export const build = (fill: (put: Put, w: number, h: number) => void): World["plants"] => (w, h) => { const out: Plant[] = [], r = rand(5); fill((sp, x, y, s, turn = 0, e = {}) => { out.push({ sp, x, y, s, turn, seed: r(), tint: [1, 1, 1], stiff: 1, ...e }); }, w, h); return out; };
/** Something repeated along all four sides, `off` inside the edge. */
export const hem = (put: Put, sp: Species, w: number, h: number, off: number, step: number, s = 1, stretch = false) => {
  const run = (L: number, at: (t: number) => [number, number], turn: number) => { const n = Math.max(1, Math.round((L - 2 * off) / step)), g = (L - 2 * off) / n; for (let i = 0; i < n + (stretch ? 0 : 1); i++) { const [x, y] = at(off + g * (i + (stretch ? 0.5 : 0))); put(sp, x, y, stretch ? (g / step) * s : s, turn); } };
  run(w, (t) => [t, off], 0); run(w, (t) => [t, h - off], 3.14159); run(h, (t) => [off, t], 1.5708); run(h, (t) => [w - off, t], -1.5708);
};
export const corners = (put: Put, sp: Species, w: number, h: number, off: number, s: number) => { put(sp, off, off, s, 0); put(sp, w - off, off, s, 1.5708); put(sp, w - off, h - off, s, 3.14159); put(sp, off, h - off, s, -1.5708); };
const ROOM = { sun: [2.0, 1.75, 1.4] as Rgb, sky: [0.40, 0.42, 0.46] as Rgb, bounce: [0.24, 0.19, 0.14] as Rgb, grow: [0, 0, 0] as Rgb, wind: 0, motes: { n: 8, c: [0.2, 0.17, 0.12] as Rgb } };
export const board = (id: string, place: World["place"], ground: World["ground"], exposure: number, plants: World["plants"], more: Partial<World> = {}): World => ({ id: `board.${id}.r3`, place, ground, exposure, plants, ...ROOM, ...more });

const felt = (id: string, dark: Rgb, light: Rgb, exposure = 0.62): World => board(id, 16, [dark, light, [0.4, 0.4, 0.4]], exposure, build((put, w, h) => { hem(put, cord(`cord_${id}`, [light[0] * 0.9, light[1] * 0.9, light[2] * 0.9]), w, h, 0.17, 1, 1, true); corners(put, mount("mount", BRASS), w, h, -0.03, 0.62); }));
export const MADE_WORLDS: World[] = [
  felt("felt", [0.004, 0.055, 0.026], [0.030, 0.165, 0.088]), felt("felt_blue", [0.006, 0.026, 0.085], [0.028, 0.10, 0.29]), felt("felt_purple", [0.034, 0.010, 0.075], [0.13, 0.055, 0.26]), felt("felt_red", [0.085, 0.006, 0.010], [0.30, 0.030, 0.038]), felt("felt_sand", [0.20, 0.13, 0.065], [0.47, 0.35, 0.21], 0.5),
  board("navy", 16, [[0.002, 0.005, 0.022], [0.014, 0.032, 0.13], [0.8, 0.5, 0.12]], 0.72, build((put, w, h) => { hem(put, cord("goldcord", [0.62, 0.36, 0.09], 0.6), w, h, 0.17, 1, 1, true); corners(put, mount("mountg", GOLD), w, h, -0.03, 0.72); })),
  board("wood_oak", 17, [[0.17, 0.075, 0.026], [0.42, 0.225, 0.092], [0, 0, 0]], 0.48, build((put, w, h) => { for (const [x, k] of [[0.12, 1], [0.88, 1], [0.3, 4], [0.72, 4], [0.055, 3], [0.945, 3]] as const) put(KEY, w * x, (h / 5) * k, 1); })),
  board("wood_walnut", 17, [[0.030, 0.012, 0.006], [0.135, 0.058, 0.026], [0, 0, 0]], 0.66, build((put, w, h) => { corners(put, mount("mount", BRASS), w, h, -0.03, 0.72); hem(put, nail("tack", BRASS, 0.05), w, h, 0.12, 0.8); })),
  board("leather_brown", 18, [[0.055, 0.019, 0.008], [0.22, 0.092, 0.036], [0.62, 0.46, 0.27]], 0.72, build((put, w, h) => { hem(put, nail("nail", BRASS), w, h, 0.17, 0.42); })),
  board("leather_black", 18, [[0.006, 0.006, 0.007], [0.032, 0.031, 0.034], [0.42, 0.36, 0.28]], 0.80, build((put, w, h) => {
    hem(put, nail("naild", [0.5, 0.49, 0.47]), w, h, 0.17, 0.42);
    const U = h * Math.cos(TILT), k = 3.3, c = Math.SQRT1_2; for (let i = -14; i <= 14; i++) for (let j = -14; j <= 14; j++) { const a = (i + 0.0) / k, b = (j + 0.0) / k, x = c * a + c * b, y = (-c * a + c * b) / 0.82, X = w / 2 + x * U, Y = h / 2 + y * U; if (X > 0.75 && X < w - 0.75 && Y > 0.75 && Y < h - 0.75) put(BUTTON, X, Y, 1); }
  })),
  board("marble", 19, [[0.30, 0.31, 0.33], [0.72, 0.70, 0.67], [0.80, 0.48, 0.14]], 0.29, build((put, w, h) => { corners(put, mount("mountg", GOLD), w, h, -0.03, 0.8); hem(put, nail("goldstud", GOLD, 0.06), w, h, 0.17, 1.2); })),
  board("gold_table", 20, [[0.84, 0.44, 0.10], [0.93, 0.58, 0.19], [0, 0, 0]], 0.78, build((put, w, h) => {
    const n = w > 1.6 * h ? 34 : 22, a = w * 0.40, b = h * 0.375; for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n) * 6.28318; put(LAUREL, w / 2 + Math.cos(t) * a, h / 2 + Math.sin(t) * b, ((w > 1.6 * h ? 1.1 : 0.9)), Math.atan2(Math.cos(t) * b, -Math.sin(t) * a)); }
    corners(put, ROSETTE, w, h, 0.42, 1.1); hem(put, nail("goldbead", GOLD, 0.045), w, h, 0.13, 0.2);
  })),
  board("silver_plate", 21, [[0.72, 0.73, 0.74], [0.77, 0.77, 0.77], [0, 0, 0]], 0.86, build((put, w, h) => { const s = w > 1.6 * h ? 1 : 0.72; put(VINE, 0.2, 0.2, s, 0); put(VINE, w - 0.2, h - 0.2, s, 3.14159); hem(put, BEAD, w, h, 0.13, 0.2); put(VINER, w - 0.2, 0.2, s, 0); put(VINER, 0.2, h - 0.2, s, 3.14159); }), { sky: [0.42, 0.46, 0.54] }),
  board("bronze_plate", 22, [[0.17, 0.070, 0.030], [0.33, 0.150, 0.062], [0.034, 0.105, 0.082]], 1.0, build((put, w, h) => { const n = w > 1.6 * h ? 7 : 4; for (let i = 0; i < n; i++) for (const y of [1.18, h - 1.18]) put(BOSS, 1.15 + ((w - 2.3) * i) / (n - 1), y, 1.05); if (n > 4) for (const x of [1.15, w - 1.15]) put(BOSS, x, h * 0.5, 1.05); })),
];
