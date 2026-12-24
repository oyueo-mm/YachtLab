import { PlantMesh, norm, rand, type Rgb, type Skin, type V3 } from "./build";
import { rimOf } from "./extremes";
import { scatter } from "./fields";
import { field, type Species } from "./plants";
import type { Plant, World } from "./scene";
import { STIFF } from "./wilds";

const GOLD: Rgb = [0.83, 0.50, 0.13], OLD: Rgb = [0.62, 0.35, 0.10], SILVER: Rgb = [0.70, 0.69, 0.66];
/** Polished metal, and metal that carries the mint's relief (`thin` marks it). */
export const metal = (c: Rgb): Skin => ({ paint: () => c, gloss: 1 });
const minted = (c: Rgb): Skin => ({ paint: () => c, gloss: 1, thin: 1 });
export const jewel = (c: Rgb): Skin => ({ paint: () => c, gloss: 0.9 });
/** A die-struck coin. Its form decides how it lies: the first forms are nearly flat, the last ones lean on their neighbours. */
const COIN_FORMS = 12;
const COIN: Species = { id: "coin", forms: COIN_FORMS, spread: 0.3, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), k = (((seed - 5 - 4 * 17) / 131) % COIN_FORMS + COIN_FORMS) % COIN_FORMS, lean = 0.03 + 0.045 * k + (k > 8 ? 0.25 : 0), a = r() * 6.28, N = d < 0.7 ? 16 : 24;
  const T: V3 = [Math.sin(lean) * Math.cos(a), Math.sin(lean) * Math.sin(a), Math.cos(lean)], e = norm([T[2], 0, -T[0]]), f: V3 = [T[1] * e[2] - T[2] * e[1], T[2] * e[0] - T[0] * e[2], T[0] * e[1] - T[1] * e[0]], prof = [[0.001, 0.036], [0.255, 0.036], [0.262, 0.05], [0.292, 0.05], [0.3, 0.04], [0.3, 0.0]];
  // (u, v) is the place on the face, so that the relief can be drawn on it without a seam
  m.grid(prof.map(([R, z]) => Array.from({ length: N + 1 }, (_, j) => { const b = ((j % N) / N) * 6.28318, c = Math.cos(b) * R, s = Math.sin(b) * R; return [e[0] * c + f[0] * s + T[0] * z, e[1] * c + f[1] * s + T[1] * z, e[2] * c + f[2] * s + T[2] * z] as V3; })), minted(k % 5 === 3 ? OLD : GOLD), (i, j) => { const b = (j / N) * 6.28318, R = prof[i][0] / 0.6; return [0.5 + Math.cos(b) * R, 0.5 + Math.sin(b) * R]; }, 1);
  return m;
} };
/** A brilliant: table, crown and girdle, each facet flat. */
const CUTS: Rgb[] = [[0.75, 0.02, 0.05], [0.02, 0.42, 0.18], [0.03, 0.12, 0.75], [0.55, 0.12, 0.62]];
export function cutStone(m: PlantMesh, at: V3, up: V3, R: number, c: Rgb, n = 8) {
  const T = norm(up), e = norm([T[2] + 0.01, 0.02, -T[0]]), f: V3 = [T[1] * e[2] - T[2] * e[1], T[2] * e[0] - T[0] * e[2], T[0] * e[1] - T[1] * e[0]], s = jewel(c);
  const P = (r: number, a: number, z: number): V3 => [0, 1, 2].map((i) => at[i] + (e[i] * Math.cos(a) + f[i] * Math.sin(a)) * r * R + T[i] * z * R) as V3, A = (i: number) => (i / n) * Math.PI * 2;
  for (let i = 0; i < n; i++) { const a = A(i), b = A(i + 1), h = A(i + 0.5); m.facet([P(0, 0, 0.55), P(0.55, a, 0.55), P(0.55, b, 0.55)], s, 1); m.facet([P(0.55, a, 0.55), P(1, h, 0.12), P(0.55, b, 0.55)], s, 0.85); m.facet([P(0.55, a, 0.55), P(1, A(i - 0.5), 0.12), P(1, h, 0.12)], s, 1.1); m.facet([P(1, A(i - 0.5), 0.12), P(0.7, A(i - 0.5), -0.3), P(0.7, h, -0.3), P(1, h, 0.12)], s, 0.7); }
}
const GEM: Species = { id: "gem", forms: 4, spread: 0.3, make: (seed) => { const r = rand(seed), m = new PlantMesh(STIFF, r), k = [0, 2, 1, 0][seed % 4]; cutStone(m, [0, 0, 0.1], [(r() - 0.5) * 0.9, (r() - 0.5) * 0.9, 1], 0.24, CUTS[k], k === 1 ? 6 : 8); return m; } };
const lying = (a: number, up: number): V3 => [Math.cos(a) * Math.cos(up), Math.sin(a) * Math.cos(up), Math.sin(up)];
/** A goblet fallen on its side, stones set round the bowl. */
const GOBLET: Species = { id: "goblet", forms: 1, spread: 1, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), T = lying(0, 0.2);
  m.lathe([0, 0, 0.42], T, [[0.001, -0.02], [0.42, 0], [0.44, 0.03], [0.4, 0.07], [0.16, 0.14], [0.085, 0.24], [0.075, 0.36], [0.15, 0.42], [0.15, 0.48], [0.07, 0.54], [0.075, 0.68], [0.16, 0.76], [0.34, 0.86], [0.45, 1.02], [0.49, 1.22], [0.5, 1.44], [0.53, 1.5], [0.5, 1.5], [0.46, 1.42], [0.44, 1.2], [0.36, 1.0], [0.02, 0.9]], metal(GOLD), 32);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283, n: V3 = [-Math.sin(0.2) * Math.sin(a), Math.cos(a), Math.cos(0.2) * Math.sin(a)], b = 1.2; cutStone(m, [T[0] * b + n[0] * 0.48, T[1] * b + n[1] * 0.48, 0.42 + T[2] * b + n[2] * 0.48], n, 0.075, CUTS[i % 3], 6); }
  return m;
} };
/** A crown standing in the hoard: band, eight fleurons, pearls and stones, a velvet cap inside. */
const CROWN: Species = { id: "crown", forms: 1, spread: 1, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), N = 64, rows: V3[][] = [], up: V3 = norm([0.05, -0.3, 1]), X = norm([up[2], 0, -up[0]]), Y: V3 = [up[1] * X[2] - up[2] * X[1], up[2] * X[0] - up[0] * X[2], up[0] * X[1] - up[1] * X[0]];
  const at = (a: number, R: number, z: number): V3 => [0, 1, 2].map((i) => X[i] * Math.cos(a) * R + Y[i] * Math.sin(a) * R + up[i] * z + (i === 2 ? 0.05 : 0)) as V3;
  const top = (a: number) => { const t = Math.abs(((a / 6.28318) * 8) % 1 - 0.5) * 2; return 0.3 + 0.36 * Math.pow(t, 2.2); };
  for (let k = 0; k < 6; k++) { const t = k / 5; rows.push(Array.from({ length: N + 1 }, (_, j) => { const a = ((j % N) / N) * 6.28318; return at(a, 0.72 + 0.16 * t * t, 0.1 + t * top(a)); })); }
  m.grid(rows, metal(GOLD), undefined, 1);
  m.grid(rows.map((q) => q.map((p) => [p[0] * 0.975, p[1] * 0.975, p[2]] as V3)).reverse(), metal(OLD), undefined, 0.8);
  for (const z of [0.08, 0.27]) { const ring: V3[] = Array.from({ length: N + 1 }, (_, j) => at((j / N) * 6.28318, 0.745, z)); m.tube(ring, () => 0.035, metal(GOLD), 7); }
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28318, n = at(a, 1, 0), o = at(0, 0, 0); m.ball(at(a, 0.885, 0.8), 0.065, { paint: () => [0.86, 0.82, 0.76], gloss: 0.85 }, 7); cutStone(m, at(a, 0.76, 0.175), [n[0] - o[0], n[1] - o[1], n[2] - o[2]], 0.085, CUTS[i % 2 ? 2 : 0], 6); cutStone(m, at(a + 0.3927, 0.75, 0.175), [Math.cos(a + 0.39), Math.sin(a + 0.39), 0.2], 0.05, CUTS[1], 6); }
  m.lathe([0, 0, 0.05], up, [[0.7, 0.1], [0.66, 0.3], [0.5, 0.42], [0.25, 0.48], [0.001, 0.46]], { paint: (_, v) => { const k = 0.8 + 0.2 * Math.sin(v * 50.3); return [0.26 * k, 0.012 * k, 0.03 * k]; }, gloss: 0.1 }, 40, (a) => 1 + 0.03 * Math.sin(a * 8));
  // two arches cross over the cap and carry the orb
  for (let k = 0; k < 4; k++) { const a = (k / 4) * 6.28318, P: V3[] = Array.from({ length: 13 }, (_, i) => { const t = i / 12; return at(a, 0.86 * Math.cos(t * 1.57) + 0.02, 0.62 + 0.42 * Math.sin(t * 1.57)); }); m.tube(P, () => 0.05, metal(GOLD), 8); for (let i = 2; i < 11; i += 2) m.ball([P[i][0], P[i][1], P[i][2] + 0.055], 0.035, { paint: () => [0.86, 0.82, 0.76], gloss: 0.85 }, 5); }
  m.ball(at(0, 0, 1.14), 0.13, metal(GOLD), 12); cutStone(m, at(0, 0, 1.24), up, 0.09, CUTS[2], 6);
  return m;
} };
/** A ring with one big stone. */
const RING: Species = { id: "ring", forms: 2, spread: 0.4, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), P: V3[] = Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * 6.28318; return [Math.cos(a) * 0.23, Math.sin(a) * 0.23 * 0.82, 0.12 + Math.sin(a) * 0.12]; });
  m.tube(P, (t) => 0.036 + 0.022 * Math.exp(-Math.pow((t - 0.25) * 9, 2)), metal(seed % 2 ? SILVER : GOLD), 9); cutStone(m, [0, 0.24, 0.28], [0, 0.35, 1], 0.15, CUTS[seed % 2 ? 2 : 0]);
  return m;
} };
/** A string of pearls let fall. */
const PEARLS: Species = { id: "pearls", forms: 1, spread: 1.4, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r);
  for (let i = 0; i < 44; i++) { const t = i / 43, a = t * 7.4; m.ball([(t - 0.5) * 2.6 + 0.35 * Math.cos(a), 0.42 * Math.sin(a * 0.9) + 0.12 * Math.sin(a * 2.3), 0.1 + 0.05 * Math.sin(i * 1.9)], 0.062, { paint: () => [0.84, 0.79, 0.71], gloss: 0.85 }, 6); }
  return m;
} };
/** 황금 보물창고: a hoard you could put your hand in. Real coins, struck with a yacht, lie as they fell; the great pieces stand at the rim and the middle is trodden flat for the dice. */
export const VAULT_WORLD: World = {
  id: "board.gold_vault.r3", place: 12, grow: [0, 0, 0], motes: { n: 26, c: [0.5, 0.34, 0.14] },
  ground: [[0.05, 0.022, 0.006], [0.09, 0.045, 0.012], [0.16, 0.08, 0.02]], sun: [1.9, 1.55, 1.1], sky: [0.42, 0.33, 0.25], bounce: [0.2, 0.11, 0.04], exposure: 0.60, wind: 0,
  plants: (w, h, density) => {
    const r = rand(71), out: Plant[] = [], rim = rimOf(w, h), heap = (x: number, y: number) => { const q = Math.min(1, rim(x, y)); return 0.62 * q * q + 0.20 * field(x, y, 0.5, 4) * (0.25 + q); };
    const add = (sp: Species, x: number, y: number, s: number, e: Partial<Plant> = {}) => { const k = 0.9 + 0.2 * r(); out.push({ sp, x, y, s, turn: r() * 6.283, seed: r(), tint: [k, k * (0.97 + 0.06 * r()), k], stiff: 1, z: heap(x, y), ...e }); };
    const lay = (form: number) => (form + 0.5) / 97;
    for (const [step, up] of [[0.4, 0], [0.42, 0.045], [0.6, 0.09]] as const) scatter(r, w, h, step / Math.sqrt(density), (x, y) => { const q = rim(x, y), e = 0.2, sx = (heap(x + e, y) - heap(x - e, y)) / (2 * e), sy = (heap(x, y + e) - heap(x, y - e)) / (2 * e), steep = Math.hypot(sx, sy); add(COIN, x, y, 0.94 + 0.12 * r(), { z: heap(x, y) + up + 0.03 * r(), seed: lay(Math.min(11, Math.floor(r() * (3 + 9 * Math.min(1, q + steep))))) }); });
    const wide = w > 1.6 * h, set = (sp: Species, x: number, y: number, s: number, turn: number, z = 0.12) => add(sp, x, y, s, { turn, z: heap(x, y) + z, tint: [1, 1, 1] });
    set(CROWN, w * (wide ? 0.115 : 0.17), h * 0.76, wide ? 1.05 : 0.9, 0.3); set(GOBLET, w * (wide ? 0.86 : 0.74), h * (wide ? 0.2 : 0.1), 0.95, 0.5); set(PEARLS, w * (wide ? 0.8 : 0.72), h * 0.9, 0.95, -0.25, 0.05);
    set(RING, w * 0.3, h * 0.1, 1, 0.4, 0.08); if (wide) set(RING, w * 0.94, h * 0.66, 1, 2, 0.08);
    scatter(r, w, h, 0.62, (x, y) => { if (r() < 0.2 * rim(x, y)) add(GEM, x, y, 0.65 + 0.5 * r(), { z: heap(x, y) + 0.1, tint: [1, 1, 1] }); });
    return out;
  },
};
