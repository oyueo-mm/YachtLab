import { PART, PlantMesh, along, norm, rand, smooth, type Paint, type Rgb, type V3 } from "./build";

/** The species of the nature boards. `head` is where a flower head sits (0 when the plant has none); `spread` how far it reaches sideways, for culling and spacing. */
export type Species = { id: string; make: (seed: number, detail: number) => PlantMesh; head?: number; forms: number; spread: number };

const root: Rgb = [0.02, 0.055, 0.01], dark: Rgb = [0.03, 0.085, 0.02], leafy: Rgb = [0.08, 0.2, 0.04], pale: Rgb = [0.17, 0.32, 0.075];
const stemSkin = { paint: along([0, dark], [0.4, leafy], [1, pale]), thin: 0.25, gloss: 0.25 };
const leafSkin = { paint: along([0, dark], [0.4, leafy], [1, pale]), thin: 0.55, gloss: 0.4 };
const round = (a = 0.62, p = 0.6) => (u: number) => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u * a + 0.06))), p);

function stem(m: PlantMesh, h: number, rad: number) { m.tube([[0, 0, 0], [0, 0, h * 0.5], [0, 0, h]], (t) => rad * (1 - 0.3 * t), stemSkin, 4); }
function leaves(m: PlantMesh, n: number, h: number, len: number, wide: number, segs = 4) {
  for (let i = 0; i < n; i++) m.blade([0, 0, h * m.r() * 0.8], len * (0.6 + 0.6 * m.r()), wide * (0.7 + 0.5 * m.r()), m.r() * 6.28, 0.5 + 0.5 * m.r(), 0.6 + 0.8 * m.r(), leafSkin, segs, 0.25);
}
/** The dotted middle of a flower: a dome with small grains on it. */
function middle(m: PlantMesh, R: number, dome: number, c: Rgb, deep: Rgb, grains: number, size: number) {
  m.ball([0, 0, 0.004], R, { paint: along([0, c], [0.35, c], [0.6, deep], [1, deep]), part: PART.head, gloss: 0.1 }, 3, [1, 1, dome / R]);
  for (let i = 0; i < grains; i++) { const q = Math.sqrt((i + 0.5) / grains), a = i * 2.39996; m.stud([q * R * Math.cos(a), q * R * Math.sin(a), dome * (1 - q * q)], size * 1.35, size * 1.8, { paint: () => c, part: PART.head, gloss: 0.15 }); }
}

const turf = (base: Rgb, mid: Rgb, tip: Rgb, dry: number): Paint => { const p = along([0, base], [0.35, mid], [1, tip]); return (u, v, s) => { const c = p(u, v, s); return s > 1 - dry ? [0.4 * (0.4 + 0.6 * u), 0.31 * (0.4 + 0.6 * u), 0.11 * (0.4 + 0.6 * u)] : c; }; };
function tuft(id: string, n: number, radius: number, len: number, wide: number, lean: number, curl: number, paint: Paint, segs = 3, forms = 4): Species {
  return { id, forms, spread: radius + len * 0.6, make: (seed, detail) => {
    const r = rand(seed), m = new PlantMesh(len, r), k = Math.max(4, Math.round(n * detail)), fat = Math.min(1.6, Math.sqrt(n / k));
    for (let i = 0; i < k; i++) { const a = r() * 6.28, d = radius * Math.sqrt(r()); m.blade([d * Math.cos(a), d * Math.sin(a), -0.02], len * (0.5 + 0.65 * r()), wide * fat * (0.7 + 0.6 * r()), a + (r() - 0.5) * 1.8, lean * (0.4 + d / radius) * (0.5 + r()), curl * (0.5 + r()), { paint, thin: 0.6, gloss: 0.5 }, segs); }
    return m;
  } };
}
export const TURF = tuft("turf", 19, 0.27, 0.5, 0.025, 0.35, 0.9, turf(root, [0.07, 0.2, 0.024], [0.24, 0.43, 0.06], 0.08));
export const FINE = tuft("fine", 21, 0.27, 0.4, 0.020, 0.4, 1, turf(root, [0.05, 0.2, 0.03], [0.16, 0.41, 0.06], 0.02));
export const WILD = tuft("wild", 26, 0.2, 1.25, 0.028, 0.35, 1.35, turf([0.02, 0.05, 0.012], [0.1, 0.21, 0.04], [0.36, 0.43, 0.12], 0.18), 4);

export const EAR: Species = { id: "ear", forms: 3, spread: 0.9, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(1.6, r), skin = { paint: along([0, [0.1, 0.16, 0.04]], [0.5, [0.34, 0.32, 0.13]], [1, [0.62, 0.52, 0.3]]), thin: 0.5, gloss: 0.2 };
  for (let k = 0; k < 5; k++) {
    const h = 1.2 + 0.5 * r(), az = r() * 6.28, b = 0.3 + 0.5 * r(), o: V3 = [(r() - 0.5) * 0.2, (r() - 0.5) * 0.2, 0], at = (t: number): V3 => [o[0] + b * t * t * Math.cos(az), o[1] + b * t * t * Math.sin(az), h * t];
    m.tube([0, 0.35, 0.7, 1].map(at), () => 0.007, skin, 3);
    for (let i = 0; i < 16; i++) { const q = 0.72 + (0.28 * i) / 16; m.blade(at(q), 0.12 * (1.45 - q), 0.012, r() * 6.28, 0.5, 0.5, { ...skin, paint: () => [0.55, 0.46, 0.25] }, 1); }
  }
  return m;
} };
export const CLOVER: Species = { id: "clover", forms: 4, spread: 0.35, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(0.42, r), skin = { paint: along([0, [0.035, 0.11, 0.035]], [0.5, [0.05, 0.19, 0.045]], [1, [0.085, 0.27, 0.06]]), thin: 0.45, gloss: 0.35 };
  for (let q = 0; q < 7; q++) {
    const a = r() * 6.28, d = 0.26 * Math.sqrt(r()), h = 0.42 * (0.6 + 0.5 * r()), c: V3 = [d * Math.cos(a) * 1.2, d * Math.sin(a) * 1.2, h], s = r() * 6;
    m.tube([[c[0] * 0.8, c[1] * 0.8, 0], c], () => 0.007, stemSkin, 3);
    const up = norm([(r() - 0.5) * 0.5, -0.25 + (r() - 0.5) * 0.5, 1]);
    for (let k = 0; k < 3; k++) m.petal({ at: c, up, az: s + k * 2.094, len: 0.125, wide: 0.066, shape: (u) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + 0.74 * u)), 0.75), rise: 0.15, droop: 0.2, cup: 0.35, notch: 0.08, nu: 2, nv: 2 }, skin);
  }
  return m;
} };

type Bloom = { id: string; h: number; spread: number; stem?: number; leaf: [number, number, number]; head: (m: PlantMesh, d: number) => void };
const bloom = (b: Bloom): Species => ({ id: b.id, forms: 3, spread: b.spread + 0.35, head: b.h, make: (seed, detail) => { const m = new PlantMesh(b.h, rand(seed)); stem(m, b.h, b.stem ?? 0.018); leaves(m, b.leaf[0], b.h * 0.5, b.leaf[1], b.leaf[2]); b.head(m, detail); return m; } });
const petals = (paint: Paint, thin = 0.42, gloss = 0.2) => ({ paint, thin, gloss, part: PART.petal });

export const DAISY = bloom({ id: "daisy", h: 0.95, spread: 0.25, leaf: [4, 0.5, 0.035], head: (m, d) => {
  const n = d < 0.5 ? 13 : 19, rise = 0.25 - 0.35 * m.r(), s = petals(along([0, [0.56, 0.6, 0.38]], [0.25, [0.66, 0.67, 0.64]], [1, [0.74, 0.74, 0.74]]));
  for (let i = 0; i < n; i++) m.petal({ az: (i / n) * 6.283 + (m.r() - 0.5) * 0.1, len: 0.24, wide: 0.037 * (19 / n), shape: (u) => Math.min(1, 0.35 + 1.3 * u) * (u > 0.95 ? 0.45 : 1), rise: rise + (i % 2) * 0.08, droop: 0.35, cup: 0.5, root: 0.28, nu: 4, nv: 2 }, s);
  middle(m, 0.078, 0.036, [0.85, 0.5, 0.02], [0.5, 0.24, 0.01], Math.round(26 * d), 0.013);
} });
export const POPPY = bloom({ id: "poppy", h: 1.15, spread: 0.4, stem: 0.017, leaf: [5, 0.55, 0.045], head: (m, d) => {
  const a0 = m.r() * 6, s = petals(along([0, [0.02, 0.004, 0.01]], [0.17, [0.03, 0.004, 0.008]], [0.27, [0.52, 0.012, 0.01]], [0.8, [0.72, 0.028, 0.014]], [1, [0.8, 0.05, 0.02]]), 0.5, 0.15), q = d < 0.5 ? 4 : 5;
  for (const [k, n, rise] of [[0, 2, 0.5], [1, 3, 0.72]]) for (let i = 0; i < n; i++) m.petal({ at: [0, 0, 0.01 * k], az: a0 + k * 0.9 + (i / n) * 6.283, len: 0.36 - 0.03 * k, wide: 0.29, shape: round(), rise: rise - 0.25 * m.r(), droop: 0.75, cup: 0.3, ruffle: 0.12, root: 0.05, nu: q, nv: q + 1 }, s);
  m.ball([0, 0, 0.05], 0.046, { paint: along([0, [0.3, 0.38, 0.14]], [0.4, [0.12, 0.18, 0.06]], [1, [0.06, 0.1, 0.03]]), part: PART.head }, 5, [1, 1, 1.2]);
  for (let i = 0; i < 26 * d; i++) { const a = m.r() * 6.28, r = 0.055 + 0.05 * m.r(); m.stud([r * Math.cos(a), r * Math.sin(a), 0.045 + 0.035 * m.r()], 0.015, 0.018, { paint: () => [0.025, 0.018, 0.035], part: PART.head }); }
} });
const cosmos = (id: string, a: Rgb, b: Rgb, c: Rgb) => bloom({ id, h: 1.25, spread: 0.36, stem: 0.014, leaf: [6, 0.4, 0.013], head: (m, d) => {
  const a0 = m.r(), s = petals((u, v) => { const base = along([0, a], [0.35, b], [1, c])(u, v, 0), rib = 1 - 0.14 * Math.pow(Math.abs(Math.sin(v * Math.PI * 3)), 6); return [base[0] * rib, base[1] * rib, base[2] * rib]; }, 0.45);
  for (let i = 0; i < 8; i++) m.petal({ at: [0, 0, 0.006 * (i % 2)], az: a0 + (i / 8) * 6.283, len: 0.34, wide: 0.135, shape: (u) => Math.pow(Math.sin(Math.PI * (0.08 + 0.6 * u)), 0.9), rise: 0.28 - 0.2 * m.r(), droop: 0.3, cup: 0.25, ruffle: 0.04, root: 0.1, notch: 0.07, nu: d < 0.5 ? 3 : 4, nv: d < 0.5 ? 2 : 4 }, s);
  middle(m, 0.062, 0.032, [0.85, 0.5, 0.03], [0.45, 0.2, 0.01], Math.round(22 * d), 0.013);
} });
export const COSMOS = cosmos("cosmos", [0.3, 0.008, 0.12], [0.6, 0.05, 0.27], [0.77, 0.21, 0.47]);
export const COSMOS_W = cosmos("cosmosw", [0.62, 0.2, 0.36], [0.70, 0.55, 0.61], [0.74, 0.69, 0.70]);
export const CORN = bloom({ id: "corn", h: 1.1, spread: 0.24, stem: 0.015, leaf: [5, 0.5, 0.024], head: (m, d) => {
  const a0 = m.r(), s = petals(along([0, [0.14, 0.09, 0.4]], [0.35, [0.06, 0.12, 0.68]], [1, [0.14, 0.27, 0.86]]), 0.35);
  m.ball([0, 0, -0.05], 0.055, { ...stemSkin, part: PART.head }, 4, [1, 1, 1.3]);
  for (let i = 0; i < 10; i++) {
    const az = a0 + (i / 10) * 6.283 + (m.r() - 0.5) * 0.2, rise = 0.5 - 0.3 * m.r();
    // each floret splits into three teeth
    for (const k of [-1, 0, 1]) m.petal({ az: az + k * 0.17, len: 0.225 - 0.025 * Math.abs(k), wide: 0.03, shape: (u) => (0.25 + 0.95 * Math.pow(u, 1.4)) * (u > 0.85 ? 0.12 : 1), rise: rise + 0.1 * Math.abs(k), droop: 0.35, cup: 0.5, root: 0.1, nu: d < 0.5 ? 2 : 3, nv: 1 }, s);
  }
  for (let i = 0; i < 14; i++) m.petal({ az: m.r() * 6.283, len: 0.1, wide: 0.011, shape: (u) => 0.5 + 0.5 * u, rise: 1 - 0.5 * m.r(), droop: 0.5, cup: 0.3, nu: 2, nv: 1 }, { paint: along([0, [0.24, 0.05, 0.38]], [1, [0.36, 0.13, 0.52]]), part: PART.petal, thin: 0.2 });
} });
export const BUTTER = bloom({ id: "butter", h: 0.85, spread: 0.15, stem: 0.011, leaf: [4, 0.35, 0.04], head: (m) => {
  const a0 = m.r(), s = petals(along([0, [0.62, 0.34, 0.006]], [0.3, [0.88, 0.58, 0.01]], [1, [0.93, 0.68, 0.02]]), 0.3, 0.75);
  for (let i = 0; i < 5; i++) m.petal({ az: a0 + (i / 5) * 6.283, len: 0.135, wide: 0.09, shape: round(0.68, 0.6), rise: 0.7 - 0.3 * m.r(), droop: 0.35, cup: 0.45, root: 0.1, nu: 4, nv: 4 }, s);
  middle(m, 0.036, 0.022, [0.8, 0.56, 0.03], [0.4, 0.3, 0.02], 9, 0.011);
} });
export const LACE = bloom({ id: "lace", h: 1.3, spread: 0.25, stem: 0.013, leaf: [5, 0.45, 0.028], head: (m, d) => {
  for (let i = 0; i < 18; i++) {
    const q = Math.sqrt((i + 0.4) / 18) * 0.23, a = i * 2.4, c: V3 = [q * Math.cos(a), q * Math.sin(a), 0.16 - q * q * 1.1];
    m.tube([[0, 0, 0], [c[0] * 0.55, c[1] * 0.55, c[2] * 0.4], c], () => 0.006, { ...stemSkin, part: PART.head }, 3);
    for (let k = 0; k < 11; k++) { const rr = 0.04 * Math.sqrt(k / 11); m.stud([c[0] + rr * Math.cos(k * 2.4), c[1] + rr * Math.sin(k * 2.4), c[2]], 0.0165, 0.012, { paint: (u) => (u ? [0.62, 0.66, 0.52] : [0.86, 0.87, 0.82]), part: PART.head, thin: 0.3 }); }
  }
} });
export const SPIKE: Species = { id: "spike", forms: 4, spread: 0.7, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(1.35, r), s = { paint: along([0, [0.11, 0.045, 0.34]], [0.5, [0.22, 0.1, 0.54]], [1, [0.42, 0.25, 0.76]]), thin: 0.35, gloss: 0.15 };
  for (let q = 0; q < 3; q++) {
    const h = 1.35 * (0.72 + 0.4 * r()), az = r() * 6.28, b = 0.15 + 0.35 * r(), L = 0.55 * h, n = Math.round(26 * Math.max(0.6, d));
    const at = (z: number): V3 => { const x = b * Math.pow(z / h, 1.8); return [x * Math.cos(az), x * Math.sin(az), z]; };
    m.tube([0, h * 0.35, h * 0.7, h].map(at), (t) => 0.014 * (1 - 0.4 * t), stemSkin, 3);
    for (let i = 0; i < n; i++) {
      const t = i / n, z = h - L * (1 - t), c = at(z), a = i * 2.4, rr = 0.055 * (1 - t * 0.75) + 0.012, up = norm([Math.cos(a), Math.sin(a), 0.75]);
      m.petal({ at: [c[0] + rr * Math.cos(a), c[1] + rr * Math.sin(a), z], up, az: a, len: 0.09 * (1 - 0.4 * t), wide: 0.044 * (1 - 0.35 * t), shape: round(0.7, 0.7), rise: 0.4, droop: 0.9, cup: 0.5, nu: 2, nv: 1 }, s);
      m.stud([c[0] + rr * 0.7 * Math.cos(a + 1.2), c[1] + rr * 0.7 * Math.sin(a + 1.2), z], 0.03 * (1 - 0.4 * t), 0.03, { paint: () => [0.13, 0.055, 0.27] });
    }
  }
  leaves(m, 7, 0.4, 0.55, 0.02);
  return m;
} };

/** Smooth 0..1 noise for scattering: where a species drifts and where the turf stands taller. */
const NOISE = (() => { const r = rand(99); return Array.from({ length: 4096 }, r); })();
export function field(x: number, y: number, f = 1, o = 0) {
  x = x * f + o + 31.7; y = y * f + o * 1.7 + 17.3;
  const i = Math.floor(x), j = Math.floor(y), a = smooth(0, 1, x - i), b = smooth(0, 1, y - j), g = (p: number, q: number) => NOISE[((q & 63) << 6) | (p & 63)];
  return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
}
