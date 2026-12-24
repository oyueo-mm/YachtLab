import { PlantMesh, along, mixRgb, norm, rand, smooth, type Paint, type Rgb, type V3 } from "./build";
import { metal } from "./hoard";
import { field, type Species } from "./plants";
import type { Plant, World } from "./scene";
import { STIFF, rough } from "./wilds";

// ---- 디저트 카페
/** Glazed china, warm white with a thin line of gold at the lip. */
const CHINA: Rgb = [0.80, 0.76, 0.69], GILT: Rgb = [0.72, 0.42, 0.11];
const china = (line = 2): Paint => (u) => (Math.abs(u - line) < 0.03 ? GILT : CHINA);
const glaze = (paint: Paint) => ({ paint, gloss: 0.78 });
const matte = (paint: Paint, gloss = 0.1) => ({ paint, gloss });
type Prof = [number, number][];
const UP: V3 = [0, 0, 1], O: V3 = [0, 0, 0];
const plate = (m: PlantMesh, R: number, wave = 0) => m.lathe(O, UP, ([[0.001, 0.05], [0.3, 0.05], [0.6, 0.05], [0.68, 0.07], [0.76, 0.115], [0.9, 0.15], [0.97, 0.17], [1, 0.165], [0.96, 0.13], [0.7, 0.03], [0.6, 0]] as Prof).map(([r, z]) => [r * R, z * R] as [number, number]), glaze(china(0.62)), 56, (a, i) => 1 + (i > 4 ? wave * Math.cos(a * 12) : 0));
/** A cup of latte on its saucer: the milk is poured into a rosetta, a spoon rests beside it. */
const LATTE: Species = { id: "latte", forms: 1, spread: 1, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r); plate(m, 0.88);
  const cup: Prof = [[0.2, 0.08], [0.27, 0.1], [0.42, 0.22], [0.52, 0.42], [0.555, 0.6], [0.565, 0.61], [0.555, 0.62], [0.53, 0.6], [0.51, 0.5]];
  m.lathe(O, UP, cup, glaze(china(0.75)), 48);
  const coffee: Rgb = [0.24, 0.095, 0.03], crema: Rgb = [0.42, 0.20, 0.075], milk: Rgb = [0.82, 0.70, 0.54], n = d < 0.7 ? 24 : 34;
  const art = (x: number, y: number): Rgb => {
    const q = Math.hypot(x, y); let k = 0; const leaf = Math.pow(Math.max(0, 1 - Math.pow((y + 0.08) / 0.66, 2)), 0.6) * 0.5;
    if (Math.abs(x) < leaf) { const w = Math.abs(x) / leaf, s = Math.sin((y * 1.0 + 0.55 * Math.abs(x)) * 26); k = smooth(-0.25, 0.25, s + 0.25 - w * 0.35); }
    if (Math.abs(x) < 0.022 * (1.2 - y)) k = 1; if (Math.hypot(x, (y - 0.52) * 1.1) < 0.17 && y > 0.35) k = 1;
    return mixRgb(mixRgb(crema, coffee, smooth(0.62, 1, q)), milk, k * 0.95);
  };
  const P: V3[][] = [], C = new Map<string, Rgb>();
  for (let i = 0; i <= n; i++) { const row: V3[] = []; for (let j = 0; j <= n * 2; j++) { const a = (j / (n * 2)) * 6.28318, q = i / n; row.push([Math.cos(a) * q * 0.522, Math.sin(a) * q * 0.522, 0.555 - 0.006 * q]); C.set(`${i}|${j}`, art(Math.cos(a) * q, Math.sin(a) * q)); } P.push(row); }
  m.grid(P, { paint: (u, v) => C.get(`${Math.round(u * n)}|${Math.round(v * n * 2)}`)!, gloss: 0.3 }, undefined, 1);
  m.tube([[0.5, 0.05, 0.42], [0.66, 0.05, 0.5], [0.8, 0.05, 0.47], [0.84, 0.05, 0.36], [0.76, 0.05, 0.25], [0.5, 0.05, 0.22]], () => 0.045, glaze(() => CHINA), 9);
  spoon(m, [-0.3, -0.72, 0.17], [0.55, -0.6, 0.16]); return m;
} };
function spoon(m: PlantMesh, a: V3, b: V3) {
  const s = metal([0.72, 0.70, 0.66]), d = norm([b[0] - a[0], b[1] - a[1], 0]), P: V3[][] = []; m.tube([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2] + 0.03], b], (t) => 0.026 - 0.01 * Math.sin(t * 3.1), s, 7);
  for (let i = 0; i <= 8; i++) { const t = i / 8, w = 0.11 * Math.sqrt(Math.max(0, 1 - Math.pow(t * 2 - 1, 2))) + 0.002, row: V3[] = []; for (let j = 0; j <= 6; j++) { const q = j / 3 - 1; row.push([b[0] + d[0] * t * 0.32 - d[1] * q * w, b[1] + d[1] * t * 0.32 + d[0] * q * w, b[2] - 0.03 * (1 - q * q) * Math.sin(t * 3.1)]); } P.push(row); } m.grid(P, s);
}
/** A strawberry: seeds set in dimples, a ruff of leaves. */
function berry(m: PlantMesh, at: V3, axis: V3, R: number) {
  const prof: Prof = Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [R * (Math.sin(Math.PI * Math.pow(t, 0.62)) * (0.72 + 0.28 * t) + 0.001), R * 1.5 * (1 - t) - R * 0.3]; });
  m.lathe(at, axis, prof, { paint: (u, v) => { const row = Math.floor(u * 9), q = (v * 11 + (row % 2) * 0.5) % 1, s = Math.abs(q - 0.5) < 0.13 && Math.abs((u * 9) % 1 - 0.5) < 0.3; return s ? [0.72, 0.42, 0.1] : mixRgb([0.62, 0.015, 0.02], [0.75, 0.16, 0.1], smooth(0.82, 1, u)); }, gloss: 0.72 }, 33);
  const A = norm(axis); for (let i = 0; i < 7; i++) m.petal({ at: [at[0] - A[0] * R * 0.3, at[1] - A[1] * R * 0.3, at[2] - A[2] * R * 0.3], up: [-A[0], -A[1], -A[2]], az: (i / 7) * 6.28, len: R * 0.75, wide: R * 0.17, shape: (u) => Math.sin(Math.PI * Math.min(1, u + 0.12)), rise: 0.3, droop: 0.7, cup: 0.3 }, { paint: () => [0.1, 0.27, 0.05], thin: 0.2, gloss: 0.2 });
}
/** Whipped cream from a star nozzle. */
const swirl = (m: PlantMesh, at: V3, R: number) => m.lathe(at, UP, [[0.001, 1.25], [0.1, 1.15], [0.36, 0.88], [0.5, 0.78], [0.52, 0.66], [0.74, 0.5], [0.84, 0.36], [0.82, 0.24], [1, 0.1], [0.95, 0]].map(([r, z]) => [r * R, z * R * 0.9] as [number, number]), matte(() => [0.86, 0.79, 0.68], 0.3), 40, (a, i) => 1 + 0.13 * Math.cos(a * 7 + i * 0.55));
/** A slice of strawberry cake on a scalloped plate. */
const CAKE: Species = { id: "cake", forms: 1, spread: 1.2, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), H = 0.62, L = 1.5, half = 0.36, z0 = 0.07; plate(m, 1.15, 0.018);
  const tip: V2 = [-0.72, 0], A: V2 = [-0.72 + L * Math.cos(half), L * Math.sin(half)], B: V2 = [A[0], -A[1]], sponge: Rgb = [0.78, 0.50, 0.19], cream: Rgb = [0.86, 0.79, 0.68];
  const side: Paint = (u, v, s) => { const y = v * 7, k = y % 2.4; if (v > 0.9 || v < 0.03) return cream; if (k > 1.75) return Math.sin(u * 23 + s * 9 + Math.floor(y / 2.4) * 2) > 0.35 ? [0.62, 0.05, 0.04] : cream; const g = field(u * 9, v * 9, 0.35, 3); return mixRgb([0.52, 0.27, 0.07], sponge, smooth(0.3, 0.7, g)); };
  const wall = (p: V2, q: V2, paint: Paint) => { const P: V3[][] = []; for (let i = 0; i <= 26; i++) { const t = i / 26, row: V3[] = []; for (let j = 0; j <= 24; j++) { const b = 0.008 * Math.sin(i * 2.1 + j * 1.3); row.push([p[0] + (q[0] - p[0]) * t + b, p[1] + (q[1] - p[1]) * t + b, z0 + (H * j) / 24]); } P.push(row); } m.grid(P, matte(paint, 0.05), undefined, 1); };
  wall(tip, A, side); wall(tip, B, side);
  const back: V3[][] = []; for (let i = 0; i <= 14; i++) { const a = -half + (2 * half * i) / 14; back.push([0, 1].map((j) => [tip[0] + Math.cos(a) * L, Math.sin(a) * L, z0 + H * j] as V3)); } m.grid(back, matte(() => cream, 0.3), undefined, 1);
  const top: V3[][] = []; for (let i = 0; i <= 14; i++) { const q = i / 14, row: V3[] = []; for (let j = 0; j <= 12; j++) { const a = -half + (2 * half * j) / 12; row.push([tip[0] + Math.cos(a) * L * q, Math.sin(a) * L * q, z0 + H + 0.025 * Math.sin(q * 9) * Math.cos(a * 5) - 0.03 * Math.pow(q, 14)]); } top.push(row); } m.grid(top, matte(() => cream, 0.3), undefined, 1);
  for (const a of [-0.24, 0, 0.24]) swirl(m, [tip[0] + Math.cos(a) * L * 0.86, Math.sin(a) * L * 0.86, z0 + H], 0.15);
  berry(m, [tip[0] + L * 0.52, 0.0, z0 + H + 0.14], [-0.75, 0.25, 0.42], 0.19); berry(m, [0.62, -0.72, 0.24], [0.4, -0.7, 0.4], 0.16);
  m.petal({ at: [tip[0] + L * 0.6, 0.12, z0 + H + 0.03], az: 1.0, len: 0.32, wide: 0.1, shape: (u) => Math.sin(Math.PI * Math.min(1, u * 0.95 + 0.05)), rise: 0.5, droop: 0.6, cup: 0.4 }, { paint: () => [0.12, 0.34, 0.09], thin: 0.3, gloss: 0.3 });
  return m;
} };
type V2 = [number, number];
const SHELLS: Rgb[] = [[0.72, 0.28, 0.30], [0.50, 0.60, 0.30], [0.78, 0.58, 0.26], [0.55, 0.36, 0.55], [0.36, 0.17, 0.08]];
const macaron = (m: PlantMesh, at: V3, axis: V3, c: Rgb, R = 0.3) => m.lathe(at, axis, ([[0.001, 0.56], [0.35, 0.55], [0.65, 0.49], [0.88, 0.38], [0.96, 0.28], [0.95, 0.22], [1.02, 0.18], [0.98, 0.13], [0.9, 0.11], [0.92, 0], [0.9, -0.11], [0.98, -0.13], [1.02, -0.18], [0.95, -0.22], [0.96, -0.28], [0.88, -0.38], [0.65, -0.49], [0.001, -0.56]] as Prof).map(([r, z]) => [r * R, z * R] as [number, number]), matte((u) => (Math.abs(u - 0.53) < 0.04 ? [0.84, 0.75, 0.62] : c), 0.25), 34, (a, i) => 1 + (i > 5 && i < 9 || i > 9 && i < 13 ? 0.035 * Math.sin(a * 17 + i * 2) : 0));
const MACARON: Species = { id: "macaron", forms: 5, spread: 0.4, make: (seed) => { const r = rand(seed), m = new PlantMesh(STIFF, r); macaron(m, [0, 0, 0.17], [(r() - 0.5) * 0.2, (r() - 0.5) * 0.2, 1], SHELLS[seed % 5]); if (seed % 2) macaron(m, [0.36, -0.1, 0.3], [0.85, -0.2, 0.62], SHELLS[(seed + 2) % 5]); return m; } };
/** A croissant: rolled from thick to thin, each turn browned on its ridge. */
const CROISSANT: Species = { id: "croissant", forms: 1, spread: 1, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), n = 96, k = 26, P: V3[][] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, a = 0.35 + t * 2.44, q = Math.pow(Math.sin(Math.PI * t), 0.75), step = (t * 9) % 1, R = 0.05 + 0.29 * q * (0.80 + 0.22 * Math.pow(step, 0.6)), c: V3 = [Math.cos(a) * 0.78, Math.sin(a) * 0.62 - 0.3, 0.26 * q + 0.05], row: V3[] = []; for (let j = 0; j <= k; j++) { const b = (j / k) * 6.28318, w = R * (1 + 0.03 * Math.sin(b * 5 + i * 0.3)); row.push([c[0] + Math.cos(a) * Math.cos(b) * w, c[1] + Math.sin(a) * Math.cos(b) * w, Math.max(0.01, c[2] + Math.sin(b) * w * 0.92)]); } P.push(row); }
  m.grid(P, matte((u, v) => { const s = (u * 9) % 1, g = field(u * 30, v * 6, 0.6, 5); return mixRgb([0.74, 0.43, 0.13], [0.36, 0.125, 0.025], smooth(0.15, 1.0, s * 0.7 + g * 0.5)); }, 0.45), undefined, 1); return m;
} };
/** Cookies with chunks of chocolate. */
const COOKIE: Species = { id: "cookie", forms: 3, spread: 0.6, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), f = rough(seed % 17, 0.2); m.lump([0.42, 0.42, 0.13], f, matte((u, v) => mixRgb([0.50, 0.23, 0.065], [0.27, 0.10, 0.025], field(u * 12, v * 20, 0.5, 2)), 0.05), 20, [0, 0, 0.09]);
  for (let i = 0; i < 13; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * 0.33; m.lump([0.05 + 0.03 * r(), 0.045, 0.04], rough(i, 0.5), matte(() => [0.045, 0.018, 0.008], 0.5), 5, [Math.cos(a) * q, Math.sin(a) * q, 0.09 + 0.12 * Math.sqrt(1 - Math.pow(q / 0.42, 2))]); }
  return m;
} };
/** Sprig of eucalyptus: round, grey-green leaves in pairs. */
const SPRIG: Species = { id: "sprig", forms: 2, spread: 1, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(1.4, r), P: V3[] = Array.from({ length: 12 }, (_, i) => [i * 0.15, 0.10 * Math.sin(i * 0.5 + seed), 0.06 + 0.02 * Math.sin(i)]); m.tube(P, (t) => 0.018 * (1.1 - t), matte(() => [0.25, 0.13, 0.08]), 5);
  for (let i = 1; i < 12; i++) for (const g of [-1, 1]) m.petal({ at: P[i], az: g * (1.0 + 0.3 * r()), len: 0.3 - 0.014 * i, wide: 0.115 - 0.005 * i, shape: (u) => Math.sqrt(Math.max(0, Math.sin(Math.PI * (0.08 + 0.92 * u)))), rise: 0.25 + 0.3 * r(), droop: 0.4, cup: 0.35 }, { paint: along([0, [0.20, 0.31, 0.2]], [1, [0.32, 0.44, 0.33]]), thin: 0.2, gloss: 0.25 });
  return m;
} };
const placer = (r: () => number, out: Plant[]) => (sp: Species, x: number, y: number, s: number, turn: number, e: Partial<Plant> = {}) => { out.push({ sp, x, y, s, turn, seed: r(), tint: [1, 1, 1], stiff: 1, ...e }); };
const pick = (form: number) => (form + 0.5) / 97;
/** 디저트 카페: an afternoon table by the window. Everything edible sits at the edges; the cloth in the middle is for the dice. */
export const CAFE_WORLD: World = {
  id: "board.cafe.r3", place: 13, grow: [0, 0, 0], motes: { n: 14, c: [0.3, 0.26, 0.2] },
  ground: [[0.13, 0.05, 0.02], [0.30, 0.135, 0.055], [0.76, 0.69, 0.58]], sun: [2.5, 2.2, 1.75], sky: [0.44, 0.45, 0.48], bounce: [0.34, 0.26, 0.2], exposure: 0.32, wind: 0,
  plants: (w, h) => {
    const r = rand(17), out: Plant[] = [], put = placer(r, out), wide = w > 1.6 * h;
    if (wide) {
      put(LATTE, w * 0.915, h * 0.76, 1.12, 0.5); put(CAKE, w * 0.085, h * 0.24, 1.08, 0.75); put(CROISSANT, w * 0.1, h * 0.86, 0.98, 0.5);
      for (const [x, y, k] of [[0.89, 0.2, 0], [0.935, 0.29, 1], [0.955, 0.14, 2]] as const) put(COOKIE, w * x, h * y, 0.95, r() * 6, { seed: pick(k) });
      for (const [x, y, k] of [[0.235, 0.955, 0], [0.285, 0.93, 1], [0.7, 0.95, 3]] as const) put(MACARON, w * x, h * y, 0.95, r() * 6, { seed: pick(k) }); put(SPRIG, w * 0.4, h * 0.965, 1, 0.05); put(SPRIG, w * 0.62, h * 0.03, 0.95, 3.2);
    } else {
      put(LATTE, w * 0.86, h * 0.9, 0.95, 0.5); put(CAKE, w * 0.12, h * 0.09, 0.95, 0.9); put(CROISSANT, w * 0.14, h * 0.93, 0.85, 0.4);
      for (const [x, y, k] of [[0.84, 0.06, 0], [0.95, 0.13, 1]] as const) put(COOKIE, w * x, h * y, 0.85, r() * 6, { seed: pick(k) }); put(MACARON, w * 0.47, h * 0.965, 0.85, 1, { seed: pick(1) }); put(MACARON, w * 0.56, h * 0.03, 0.85, 1, { seed: pick(0) });
    }
    return out;
  },
};

// ---- 크리스마스
const NEEDLE: Rgb[] = [[0.025, 0.085, 0.04], [0.07, 0.17, 0.07]];
/** A fir branch cut for the house: no snow, dense needles. */
const FIR: Species = { id: "fir", forms: 3, spread: 1.6, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(1.4, r), bark = { paint: () => [0.09, 0.05, 0.03] as Rgb, gloss: 0.1 }, K = d < 0.7 ? 14 : 20;
  const twig = (p: V3, a: number, L: number, n: number, k: number) => {
    const P: V3[] = Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [p[0] + Math.cos(a) * L * u, p[1] + Math.sin(a) * L * u, p[2] + 0.12 * u * L - 0.2 * u * u * L] as V3; }); m.tube([P[0], P[n >> 1], P[n]], (t) => (k ? 0.013 : 0.03) * (1 - 0.7 * t), bark, 4);
    for (let i = 1; i <= n; i++) for (const g of [-1, 1]) for (let j = 0; j < 3; j++) m.blade(P[i], 0.17 + 0.06 * r(), 0.0115, a + g * (0.45 + 0.35 * j) + (r() - 0.5) * 0.3, 0.85 + 0.5 * r(), 0.2, { paint: along([0, NEEDLE[0]], [1, mixRgb(NEEDLE[0], NEEDLE[1], 0.4 + 0.6 * r())]), thin: 0.12, gloss: 0.3 }, 2);
    if (!k) for (let i = 2; i < n - 1; i++) twig(P[i], a + (i % 2 ? 1 : -1) * (0.7 + 0.2 * r()), L * 0.46 * (1.1 - i / n), Math.max(4, Math.round(K * 0.55 * (1.15 - i / n))), 1);
  };
  twig([0, 0, 0.12], 0, 2.1, K, 0); return m;
} };
const GLASS: Rgb[] = [[0.62, 0.02, 0.025], [0.80, 0.49, 0.13], [0.05, 0.27, 0.12], [0.70, 0.68, 0.64]];
/** A glass ball with its cap and loop. */
const BAUBLE: Species = { id: "bauble", forms: 4, spread: 0.6, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), c = GLASS[seed % 4], a: V3 = [0.3, 0.75, 0.35], n = norm(a), R = 0.42, band = seed % 4 !== 1;
  m.ball([0, 0, R], R, { paint: (_, v) => (band && Math.abs(Math.sin(v * 12.566)) < 0.1 ? mixRgb(c, [1, 0.9, 0.7], 0.45) : c), gloss: 1 }, 26);
  m.lathe([n[0] * R * 0.97, n[1] * R * 0.97, R + n[2] * R * 0.97], a, [[0.1, 0], [0.1, 0.07], [0.09, 0.09], [0.001, 0.09]], metal([0.8, 0.52, 0.16]), 18, (b) => 1 + 0.06 * Math.cos(b * 9));
  const t: V3 = [n[0] * (R + 0.13), n[1] * (R + 0.13), R + n[2] * (R + 0.13)]; m.tube(Array.from({ length: 13 }, (_, i) => { const b = (i / 12) * 6.28; return [t[0] + Math.cos(b) * 0.05, t[1] + Math.sin(b) * 0.05 * n[1], t[2] + Math.sin(b) * 0.04] as V3; }), () => 0.01, metal([0.8, 0.52, 0.16]), 5); return m;
} };
/** A pine cone lying on its side: scales in a spiral. */
const CONE: Species = { id: "cone", forms: 2, spread: 0.6, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), n = 74; m.lathe([-0.42, 0, 0.27], [1, 0, 0.05], [[0.02, 0], [0.16, 0.1], [0.2, 0.35], [0.13, 0.7], [0.02, 0.9]], matte(() => [0.08, 0.04, 0.02]), 10);
  for (let i = 0; i < n; i++) { const t = i / n, a = i * 2.39996, q = Math.sin(Math.PI * Math.pow(0.12 + 0.84 * t, 0.8)), up = norm([0.75 + 0.3 * t, Math.cos(a) * 0.001, 0.001]), R = 0.1 * q; m.petal({ at: [-0.42 + 0.82 * t, Math.cos(a) * R, 0.27 + Math.sin(a) * R], up, az: a, len: 0.12 + 0.2 * q, wide: 0.10 * (0.4 + 0.6 * q), shape: (u) => 0.35 + 0.75 * Math.sin(Math.PI * 0.62 * u), rise: 0.55, droop: -0.2, cup: -0.3, nu: 3, nv: 3 }, { paint: along([0, [0.09, 0.04, 0.02]], [0.75, [0.27, 0.14, 0.07]], [1, [0.55, 0.40, 0.27]]), gloss: 0.15 }); }
  return m;
} };
/** Candy cane, striped as it was twisted. */
const CANE: Species = { id: "cane", forms: 1, spread: 1, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), P: V3[] = []; for (let i = 0; i <= 26; i++) P.push([-0.9 + i * 0.05, 0, 0.1]); for (let i = 1; i <= 18; i++) { const a = (i / 18) * 3.3; P.push([0.4 + Math.sin(a) * 0.26, 0.26 - Math.cos(a) * 0.26, 0.1]); }
  const n = P.length * 3, Q: V3[] = Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * (P.length - 1), k = Math.min(P.length - 2, Math.floor(t)), f = t - k; return [0, 1, 2].map((c) => P[k][c] * (1 - f) + P[k + 1][c] * f) as V3; });
  m.tube(Q, () => 0.088, { paint: (u, v) => { const s = (u * 13 + v) % 1; return s < 0.42 || (s > 0.6 && s < 0.67) ? [0.62, 0.012, 0.02] : [0.85, 0.80, 0.74]; }, gloss: 0.8 }, 24); return m;
} };
/** Gingerbread star, piped with icing. */
const GINGER: Species = { id: "ginger", forms: 1, spread: 0.7, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), star = (a: number) => 1 - 0.36 * Math.pow(Math.abs(Math.sin(a * 2.5)), 0.8);
  m.lathe(O, UP, [[0.001, 0.13], [0.3, 0.13], [0.5, 0.125], [0.57, 0.1], [0.6, 0.05], [0.58, 0]], matte((u, v) => mixRgb([0.42, 0.18, 0.05], [0.27, 0.10, 0.025], field(u * 14, v * 60, 0.5, 6)), 0.1), 80, star);
  const ice = matte(() => [0.86, 0.82, 0.76], 0.5); m.tube(Array.from({ length: 81 }, (_, i) => { const a = (i / 80) * 6.28318, q = 0.47 * star(a) * (1 + 0.02 * Math.sin(i * 2)); return [Math.cos(a) * q, Math.sin(a) * q, 0.135] as V3; }), () => 0.02, ice, 6);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28318; m.ball([Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.14], 0.035, ice, 6); m.tube([[0, 0, 0.135], [Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0.137]], () => 0.015, ice, 5); } m.ball([0, 0, 0.14], 0.05, { paint: () => [0.62, 0.02, 0.025], gloss: 0.8 }, 8); return m;
} };
/** Holly: spined leaves and a bunch of berries. */
const HOLLY: Species = { id: "holly", forms: 2, spread: 0.7, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r); for (let i = 0; i < 4; i++) m.petal({ at: [0, 0, 0.12], az: i * 1.57 + r() * 0.5, len: 0.72, wide: 0.24, shape: (u) => Math.sin(Math.PI * Math.min(1, u * 0.96 + 0.04)) * (0.72 + 0.34 * Math.abs(Math.cos(u * 11))), rise: 0.35, droop: 0.75, cup: 0.35, ruffle: 0.12, nu: 16, nv: 6 }, { paint: (u, v) => mixRgb([0.02, 0.13, 0.045], [0.16, 0.30, 0.12], Math.exp(-Math.pow((v - 0.5) * 16, 2)) * 0.8), gloss: 0.74 });
  for (const [x, y, z] of [[0.09, 0.02, 0.2], [-0.07, 0.08, 0.2], [0, -0.1, 0.21], [0.02, 0.02, 0.31]] as V3[]) m.ball([x, y, z], 0.095, { paint: () => [0.66, 0.012, 0.015], gloss: 0.8 }, 11); return m;
} };
/** Fairy lights: a wire that wanders between the branches with warm little bulbs. */
const LIGHTS: Species = { id: "lights", forms: 2, spread: 2, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), P: V3[] = Array.from({ length: 60 }, (_, i) => { const x = i * 0.085 - 2.5; return [x, 0.28 * Math.sin(x * 1.9 + seed) + 0.1 * Math.sin(x * 5.1), 0.3 + 0.08 * Math.sin(x * 3.3)]; }); m.tube(P, () => 0.011, matte(() => [0.03, 0.06, 0.035], 0.3), 4);
  for (let i = 3; i < 58; i += 6) { m.ball([P[i][0], P[i][1] + 0.05, P[i][2] + 0.05], 0.05, { paint: () => [1, 0.62, 0.2], thin: 1, gloss: 0.2 }, 7, [0.8, 1.3, 1]); } return m;
} };
/** 크리스마스: a hand-knitted red blanket with the tree's lower branches, glass and gingerbread laid round it. */
export const XMAS_WORLD: World = {
  id: "board.christmas.r3", place: 14, grow: [0, 0, 0], motes: { n: 30, c: [0.5, 0.45, 0.38] },
  ground: [[0.12, 0.004, 0.008], [0.46, 0.022, 0.03], [0.8, 0.4, 0.36]], sun: [1.75, 1.4, 1.02], sky: [0.34, 0.30, 0.30], bounce: [0.26, 0.10, 0.07], exposure: 0.70, wind: 0.05,
  plants: (w, h) => {
    const r = rand(29), out: Plant[] = [], put = placer(r, out), wide = w > 1.6 * h;
    const edge: [number, number, number][] = wide ? [[-0.2, 1, -0.5], [-0.25, 0.72, -0.15], [0.14, 1.06, -0.75], [-0.25, 0.02, 0.45], [0.1, -0.12, 1.0], [1.02, 1.02, 3.7], [1.03, 0.68, 3.2], [0.84, 1.1, 4.2], [1.02, 0.0, 2.6], [0.87, -0.1, 2.1], [0.32, 1.1, -0.9], [0.68, 1.1, 4.1], [0.05, 1.12, -1.0], [0.95, 1.12, 4.0], [-0.02, 0.5, 0.1], [1.02, 0.36, 3.0], [0.03, -0.12, 0.9], [0.97, -0.12, 2.3], [0.22, 1.12, -0.6], [0.78, 1.12, 3.8]] : [[-0.2, 1.02, -0.55], [-0.2, 0.8, -0.2], [0.25, 1.1, -0.9], [1.1, 1.02, 3.75], [1.15, 0.78, 3.3], [0.75, 1.1, 4.1], [-0.2, 0.0, 0.5], [0.2, -0.12, 1.1], [1.15, 0.0, 2.6], [0.8, -0.12, 2.0], [0.0, 1.1, -0.9], [1.0, 1.1, 4.0], [0.0, -0.1, 0.9], [1.0, -0.1, 2.3]];
    for (const [x, y, a] of edge) { const k = 0.9 + 0.2 * r(); put(FIR, w * x, h * y, (wide ? 1.12 : 0.9) * (0.9 + 0.25 * r()), a + (r() - 0.5) * 0.2, { tint: [k, k, k], stiff: 0.4, z: 0.02 + 0.1 * r() }); }
    if (wide) {
      for (const [x, y, k, s] of [[0.055, 0.84, 0, 1.15], [0.125, 0.93, 1, 0.85], [0.94, 0.86, 1, 1.1], [0.87, 0.95, 2, 0.85], [0.945, 0.13, 0, 1], [0.045, 0.12, 3, 0.95]] as const) put(BAUBLE, w * x, h * y, s, r() * 6, { seed: pick(k), z: 0.12 });
      put(CONE, w * 0.115, h * 0.1, 1, 0.5); put(CONE, w * 0.955, h * 0.6, 0.95, 1.9, { seed: pick(1) }); put(CANE, w * 0.83, h * 0.12, 0.95, 0.35, { z: 0.34 }); put(GINGER, w * 0.19, h * 0.14, 0.92, 0.3, { z: 0.3 }); put(HOLLY, w * 0.055, h * 0.56, 0.95, 0.4, { z: 0.08 }); put(HOLLY, w * 0.8, h * 0.95, 0.9, 1.4, { z: 0.08 });
      put(LIGHTS, w * 0.12, h * 0.9, 0.9, -0.35); put(LIGHTS, w * 0.86, h * 0.9, 0.9, 0.35, { seed: pick(1) }); put(LIGHTS, w * 0.9, h * 0.08, 0.85, -0.3);
    } else {
      for (const [x, y, k, s] of [[0.12, 0.93, 0, 0.95], [0.9, 0.92, 1, 0.95], [0.9, 0.08, 0, 0.85]] as const) put(BAUBLE, w * x, h * y, s, r() * 6, { seed: pick(k), z: 0.12 });
      put(CONE, w * 0.13, h * 0.08, 0.85, 0.5); put(CANE, w * 0.68, h * 0.07, 0.8, 0.3, { z: 0.34 }); put(GINGER, w * 0.36, h * 0.06, 0.75, 0.3, { z: 0.3 }); put(HOLLY, w * 0.7, h * 0.96, 0.8, 1.4, { z: 0.08 }); put(LIGHTS, w * 0.2, h * 0.92, 0.75, -0.3); put(LIGHTS, w * 0.85, h * 0.93, 0.75, 0.35, { seed: pick(1) });
    }
    return out;
  },
};
