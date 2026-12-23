import { PART, ball, loft, mesh, sheet, surface, tube, type Mesh } from "./mesh";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const S = [1, -1] as const;

type FishSpec = {
  /** [x, top, bottom, halfWidth] nose → tail stem. */
  body: number[][];
  tail: { len: number; up: number; down: number; fork: number; root: number };
  dorsal?: { from: number; to: number; h: number; peak: number; back: number };
  dorsal2?: { from: number; to: number; h: number; peak: number; back: number };
  anal?: { from: number; to: number; h: number; peak: number; back: number };
  pec?: { x: number; z: number; len: number; w: number; sweep: number; droop?: number };
  pelvic?: { x: number; len: number };
  eye?: { x: number; z: number; r: number };
  rings?: number; segs?: number;
  /** Small schooling fish: fewer cells in the fins. */
  lite?: boolean;
  /** A shark's tail: the upper lobe is much longer. */
  flukes?: boolean;
};

function fish(s: FishSpec): Mesh {
  const m = mesh(), stem = s.body[s.body.length - 1];
  loft(m, s.body, s.rings ?? 18, s.segs ?? 12);
  const at = (x: number) => { let i = 0; while (i < s.body.length - 2 && x < s.body[i + 1][0]) i++; const a = s.body[i], b = s.body[i + 1], t = (x - a[0]) / (b[0] - a[0]); return a.map((v, k) => lerp(v, b[k], t)); };
  if (s.eye) for (const q of S) { const w = at(s.eye.x); ball(m, [s.eye.x, q * (w[3] * 0.86), s.eye.z], [s.eye.r, s.eye.r * 0.6, s.eye.r], s.lite ? 3 : 5, PART.eye, q); }
  // tail: two lobes with a fork, thin, a little fuller at the root
  const T = s.tail, x0 = stem[0] + 0.02;
  if (s.flukes) {
    for (const q of S) sheet(m, 10, 5, (a, c) => { const ch = T.len * (0.25 + 0.95 * Math.sin(Math.min(1, a * 1.1 + 0.12) * 2.4)) * (1 - a ** 3); return [x0 - 0.01 - T.fork * 1.25 * a ** 1.3 + 0.03 * Math.sin(a * 2.6) - ch * c * 0.85, q * (0.006 + T.up * a ** 0.9), 0.004]; }, PART.tail, q);
  } else sheet(m, s.lite ? 3 : 7, s.lite ? 8 : 14, (a, c) => {
    // two rounded lobes: they spread in a curve from the stem and their tips lean back
    const v = c * 2 - 1, lobe = Math.abs(v), len = T.len * (1 - T.fork * (1 - lobe ** 1.6) - 0.2 * Math.max(0, lobe - 0.8) ** 2 * 5);
    const spread = lerp(T.root * 0.8, 1, a ** 1.25 * (1.25 - 0.25 * a));
    return [x0 - len * (a + 0.12 * lobe * Math.sin(a * Math.PI)), 0, v * spread * (1 - 0.1 * lobe * a * a) * (v > 0 ? T.up : T.down)];
  }, PART.tail);
  const ridge = (d: NonNullable<FishSpec["dorsal"]>, dir: 1 | -1) => sheet(m, s.lite ? 1 : 3, s.lite ? 5 : 12, (a, c) => {
    const x = lerp(d.from, d.to, c), b = at(x), root = dir > 0 ? b[1] : b[2];
    const h = d.h * Math.min(1, (c / d.peak) ** 0.7) * (c > d.peak ? 1 - 0.75 * ((c - d.peak) / (1 - d.peak)) ** 1.2 : 1);
    return [x - d.back * a * h, 0, root * 0.9 + dir * (h * a + 0.0)];
  }, PART.fin);
  if (s.dorsal) ridge(s.dorsal, 1);
  if (s.dorsal2) ridge(s.dorsal2, 1);
  if (s.anal) ridge(s.anal, -1);
  if (s.pec) for (const q of S) {
    const p = s.pec, w = at(p.x)[3];
    sheet(m, s.lite ? 2 : 5, s.lite ? 2 : 4, (a, c) => {
      const chord = p.w * (1 - 0.8 * a ** 2) * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, a * 0.8 + 0.25)));
      return [p.x - c * chord - p.sweep * a ** 1.3, q * (w * 0.85 + p.len * a), p.z - (p.droop ?? 0.35) * p.len * a];
    }, PART.pectoral, q);
  }
  if (s.pelvic) for (const q of S) { const b = at(s.pelvic.x); sheet(m, 3, 3, (a, c) => [s.pelvic!.x - c * 0.05 * (1 - a * 0.7) - a * 0.05, q * (b[3] * 0.4 + s.pelvic!.len * 0.35 * a), b[2] * 0.9 - s.pelvic!.len * a], PART.pectoral, q); }
  return m;
}

const reef = (deep: number, thick: number, o: Partial<FishSpec> = {}): Mesh => fish({
  body: [[0.5, 0.004, -0.008, 0.006], [0.488, 0.02, -0.026, 0.02], [0.44, 0.062 * deep, -0.055 * deep, 0.042 * thick], [0.36, 0.115 * deep, -0.096 * deep, 0.062 * thick], [0.24, 0.158 * deep, -0.135 * deep, 0.068 * thick], [0.08, 0.17 * deep, -0.155 * deep, 0.066 * thick], [-0.08, 0.145 * deep, -0.135 * deep, 0.052 * thick], [-0.2, 0.095 * deep, -0.09 * deep, 0.034 * thick], [-0.29, 0.046, -0.044, 0.02], [-0.34, 0.04, -0.04, 0.012]],
  tail: { len: 0.17, up: 0.125, down: 0.12, fork: 0.32, root: 0.32 },
  dorsal: { from: 0.24, to: -0.24, h: 0.075, peak: 0.28, back: 0.9 }, anal: { from: -0.02, to: -0.25, h: 0.07, peak: 0.3, back: 0.9 },
  pec: { x: 0.2, z: -0.02, len: 0.12, w: 0.07, sweep: 0.08 }, pelvic: { x: 0.18, len: 0.07 }, eye: { x: 0.39, z: 0.03 * deep, r: 0.0215 }, rings: 22, segs: 16, ...o,
});

const slim = (h: number, w: number, o: Partial<FishSpec> = {}): Mesh => fish({
  body: [[0.5, 0.002, -0.002, 0.002], [0.47, 0.022 * h, -0.026 * h, 0.016 * w], [0.4, 0.05 * h, -0.056 * h, 0.032 * w], [0.26, 0.074 * h, -0.084 * h, 0.044 * w], [0.08, 0.078 * h, -0.09 * h, 0.046 * w], [-0.1, 0.062 * h, -0.07 * h, 0.036 * w], [-0.25, 0.034 * h, -0.036 * h, 0.018 * w], [-0.35, 0.016, -0.016, 0.009]],
  tail: { len: 0.16, up: 0.11, down: 0.11, fork: 0.62, root: 0.16 }, dorsal: { from: 0.1, to: -0.06, h: 0.055, peak: 0.25, back: 0.9 }, anal: { from: -0.1, to: -0.24, h: 0.035, peak: 0.2, back: 0.8 },
  pec: { x: 0.27, z: -0.035, len: 0.08, w: 0.035, sweep: 0.07 }, eye: { x: 0.41, z: 0.012, r: 0.017 }, ...o,
});

const tuna = () => fish({
  body: [[0.5, 0.002, -0.002, 0.002], [0.47, 0.02, -0.022, 0.018], [0.4, 0.052, -0.05, 0.042], [0.26, 0.086, -0.088, 0.068], [0.1, 0.098, -0.102, 0.075], [-0.08, 0.08, -0.084, 0.058], [-0.24, 0.036, -0.038, 0.028], [-0.36, 0.012, -0.012, 0.018], [-0.4, 0.014, -0.014, 0.008]],
  tail: { len: 0.13, up: 0.15, down: 0.145, fork: 0.72, root: 0.1 }, dorsal: { from: 0.2, to: 0.02, h: 0.07, peak: 0.18, back: 1.1 }, dorsal2: { from: -0.04, to: -0.14, h: 0.09, peak: 0.3, back: 1.5 }, anal: { from: -0.06, to: -0.16, h: 0.09, peak: 0.3, back: 1.5 },
  pec: { x: 0.24, z: -0.01, len: 0.13, w: 0.035, sweep: 0.13, droop: 0.2 }, eye: { x: 0.42, z: 0.01, r: 0.014 }, rings: 20,
});

const shark = () => fish({
  body: [[0.5, 0.004, -0.004, 0.006], [0.48, 0.016, -0.012, 0.028], [0.42, 0.036, -0.03, 0.05], [0.32, 0.058, -0.052, 0.064], [0.18, 0.076, -0.066, 0.072], [0.02, 0.07, -0.062, 0.064], [-0.14, 0.05, -0.044, 0.044], [-0.28, 0.028, -0.024, 0.022], [-0.36, 0.018, -0.016, 0.012]],
  tail: { len: 0.17, up: 0.17, down: 0.085, fork: 0.72, root: 0.12 }, dorsal: { from: 0.12, to: -0.02, h: 0.1, peak: 0.45, back: 0.9 }, dorsal2: { from: -0.22, to: -0.27, h: 0.03, peak: 0.4, back: 1 },
  pec: { x: 0.22, z: -0.035, len: 0.2, w: 0.1, sweep: 0.14, droop: 0.28 }, pelvic: { x: -0.1, len: 0.045 }, eye: { x: 0.415, z: 0.008, r: 0.008 }, rings: 22, segs: 14,
});

const dolphin = () => fish({
  body: [[0.5, 0.006, -0.008, 0.01], [0.48, 0.014, -0.018, 0.018], [0.435, 0.02, -0.026, 0.024], [0.415, 0.04, -0.034, 0.036], [0.36, 0.064, -0.052, 0.054], [0.24, 0.082, -0.074, 0.07], [0.08, 0.086, -0.082, 0.074], [-0.1, 0.068, -0.062, 0.054], [-0.26, 0.036, -0.034, 0.026], [-0.38, 0.016, -0.016, 0.012]],
  tail: { len: 0.1, up: 0.13, down: 0, fork: 0.07, root: 0 }, flukes: true, dorsal: { from: 0.05, to: -0.09, h: 0.085, peak: 0.55, back: 1.0 },
  pec: { x: 0.24, z: -0.04, len: 0.12, w: 0.06, sweep: 0.1, droop: 0.5 }, eye: { x: 0.35, z: -0.012, r: 0.008 }, rings: 24, segs: 14,
});

const whale = () => fish({
  body: [[0.5, 0.004, -0.01, 0.012], [0.485, 0.018, -0.034, 0.036], [0.43, 0.036, -0.07, 0.064], [0.32, 0.06, -0.098, 0.088], [0.16, 0.078, -0.1, 0.1], [-0.02, 0.074, -0.078, 0.086], [-0.2, 0.05, -0.046, 0.048], [-0.34, 0.026, -0.024, 0.022], [-0.4, 0.016, -0.014, 0.014]],
  tail: { len: 0.1, up: 0.17, down: 0, fork: 0.07, root: 0 }, flukes: true, dorsal: { from: -0.08, to: -0.18, h: 0.026, peak: 0.5, back: 1.2 },
  pec: { x: 0.24, z: -0.05, len: 0.26, w: 0.07, sweep: 0.12, droop: 0.25 }, eye: { x: 0.36, z: -0.035, r: 0.005 }, rings: 26, segs: 16,
});

/** Manta: a body that is mostly wing. z thickness falls off along the span; the horns (cephalic fins) reach forward. */
function manta(): Mesh {
  const m = mesh();
  const lead = (s: number) => 0.3 - 0.1 * s - 0.42 * s ** 2.6, trail = (s: number) => -0.2 + 0.13 * Math.sin(Math.min(1, s * 1.1) * Math.PI) + 0.0 * s - 0.022 * s ** 6;
  for (const q of S) for (const up of [1, -1]) surface(m, 14, 7, (s, c) => {
    const x = lerp(lead(s), Math.min(trail(s), lead(s) - 0.002), c), th = (0.062 * (1 - s) ** 1.7 + 0.004) * Math.sin(Math.PI * Math.min(0.999, c ** 0.7)) ** 0.8;
    return [x, q * s * 0.62, up * th * (up > 0 ? 1 : 0.7)];
  }, (s, c) => [s, up > 0 ? c * 0.5 : 1 - c * 0.5], (s, c) => [PART.wing, q, s, c], q * up < 0);
  for (const q of S) sheet(m, 5, 3, (a, c) => [0.27 + 0.13 * a, q * (0.09 + 0.03 * Math.sin(a * 2.4) - c * 0.02), -0.012 - 0.035 * c * (1 - a * 0.6)], PART.fin, q);
  tube(m, [[-0.18, 0, 0.01], [-0.3, 0, 0.012], [-0.45, 0, 0.008], [-0.62, 0, 0], [-0.8, 0, 0]], [0.016, 0.009, 0.006, 0.004, 0.001], 5, PART.tail, 0, 0);
  return m;
}

function turtle(): Mesh {
  const m = mesh();
  // the plastron and soft body under the shell
  loft(m, [[0.27, 0.005, -0.03, 0.03], [0.2, 0.012, -0.055, 0.13], [0, 0.03, -0.065, 0.2], [-0.2, 0.02, -0.05, 0.15], [-0.36, 0.01, -0.012, 0.02]], 8, 12, { part: PART.body });
  // carapace: heart-shaped from above, domed, with a thin flared rim
  surface(m, 9, 24, (r, b) => {
    const th = b * 2 * Math.PI, c = Math.cos(th), s = Math.sin(th), R = c > 0 ? 0.3 - 0.015 * c * c * c * c : 0.3 + 0.055 * c ** 4;
    const w = 0.235 * (1 + 0.1 * c - 0.1 * Math.max(0, -c) ** 2);
    return [-0.02 + R * c * r, w * s * r, 0.115 * (1 - r * r) ** 0.72 + 0.012 - 0.008 * r];
  }, (r, b) => [r, b], (r, b) => [PART.shell, 0, r, b], () => [-0.02, 0, -0.2]);
  loft(m, [[0.5, 0.008, -0.01, 0.012], [0.485, 0.028, -0.022, 0.03], [0.44, 0.045, -0.034, 0.045], [0.38, 0.044, -0.036, 0.046], [0.32, 0.032, -0.034, 0.038], [0.24, 0.03, -0.04, 0.05]], 9, 10, { part: PART.head, at: [0, 0, 0.012] });
  for (const q of S) ball(m, [0.455, q * 0.038, 0.03], [0.011, 0.007, 0.011], 5, PART.eye, q);
  for (const q of S) {
    // fore flippers: long, swept wings with a thick leading edge; hind flippers: short paddles
    for (const up of [1, -1]) surface(m, 9, 5, (s, c) => {
      const ch = 0.1 * (1 - s ** 2.6) * (0.75 + 0.6 * Math.sin(Math.min(1, s * 1.3) * Math.PI * 0.75)) + 0.004;
      const lx = 0.235 + 0.09 * Math.sin(s * 2.0) - 0.3 * s ** 1.9;
      return [lx - c * ch, q * (0.13 + 0.36 * s ** 0.92), 0.004 + up * 0.014 * (1 - s) * Math.sin(Math.PI * Math.min(0.99, c ** 0.6)) - 0.02 * s];
    }, (s, c) => [s, c], (s, c) => [PART.pectoral, q, s, c], q * up < 0);
    sheet(m, 5, 4, (s, c) => [-0.24 - 0.17 * s - c * 0.02, q * (0.12 + 0.05 * s + (c - 0.5) * 0.085 * Math.sin(0.5 + s * 2.2)), -0.006], PART.hind, q);
  }
  return m;
}

/** Jellyfish: x is the axis of the bell (apex forward). Two shells, oral arms and thin tentacles that trail. */
function jelly(arms: number, tents: number, flat: number): Mesh {
  const m = mesh();
  tubeSet(m, arms, 0.05, 0.62, 0.016, 0.4);
  tubeSet(m, tents, 0.2, 0.78, 0.0045, 1);
  // the bell curves in again below its widest point and ends in soft lobes, so that from the side it closes round instead of looking sliced off
  const bell = (R: number, H: number, end: number, lobe: number) => (a: number, b: number): [number, number, number] => {
    const t = a * end, th = b * 2 * Math.PI, r = R * Math.sin(t), rim = Math.max(0, (a - 0.72) / 0.28) ** 2;
    return [0.18 + H * Math.cos(t) - rim * lobe * (0.5 + 0.5 * Math.cos(th * 12)) - rim * lobe * 0.5 * Math.sin(th * 3 + 1), r * Math.cos(th), r * Math.sin(th)];
  };
  surface(m, 9, 20, bell(0.145, 0.2 * flat, 1.82, 0.03), (a, b) => [a, b], (a, b) => [PART.head, 0, a, b], () => [0.1, 0, 0]);
  surface(m, 15, 48, bell(0.24, 0.29 * flat, 1.86, 0.06), (a, b) => [a, b], (a, b) => [PART.body, 0, a, b], () => [0.1, 0, 0]);
  return m;
}
function tubeSet(m: Mesh, n: number, R: number, L: number, r: number, vary: number) {
  for (let i = 0; i < n; i++) {
    const th = (i / n) * 2 * Math.PI + 0.3, l = L * (1 - 0.35 * vary * ((i * 7) % 5) / 5), pts: [number, number, number][] = [], rad: number[] = [];
    for (let k = 0; k <= 7; k++) { const t = k / 7; pts.push([0.16 - l * t, R * Math.cos(th) * (1 - 0.35 * t), R * Math.sin(th) * (1 - 0.35 * t)]); rad.push(r * (1 - 0.75 * t) * (r > 0.01 ? 1 + 0.45 * Math.sin(k * 2.4 + i) : 1)); }
    tube(m, pts, rad, 3, PART.tent, r > 0.01 ? 1 : 0, i * 1.7);
  }
}

/** Kelp: a stalk that rises from the bed with long wavy blades. Here x is up the stalk (0..1). */
function kelp(): Mesh {
  const m = mesh();
  for (let i = 0; i < 13; i++) {
    const h = 0.06 + i * 0.07, q = i % 2 ? 1 : -1, L = 0.3 * (1 - 0.45 * (i / 13)) * (0.8 + 0.2 * Math.sin(i * 2.3));
    // a blade is a long wavy ribbon that leaves the stalk sideways and lies over with the current
    sheet(m, 10, 4, (s, c) => {
      const w = (c - 0.5) * 0.085 * Math.sin(Math.min(1, s * 0.98 + 0.07) * Math.PI) ** 0.65 * (1 + 0.12 * Math.sin(s * 23 + i + c * 5)), an = 0.75 - 1.0 * s + 0.25 * Math.sin(i * 1.7);
      return [h + L * (0.8 * s - 0.5 * s * s) + Math.cos(an) * w, q * (L * 1.1 * s ** 0.95 - Math.sin(an) * w), 0.02 * Math.sin(s * 7 + i) + 0.02 * Math.cos(c * Math.PI * 2) * s];
    }, PART.fin, q);
  }
  tube(m, [[0, 0, 0], [0.25, 0.008, 0], [0.5, -0.006, 0.01], [0.75, 0.006, 0], [1, 0, 0]], [0.011, 0.01, 0.008, 0.006, 0.003], 5, PART.body, 0, 0);
  return m;
}

/** Wing plans; the vertex shader folds a wing at the wrist, so it is told the arm's length. */
export const WINGS: Record<string, { arm: number; hand: number; sweep: number; chord: number; point: number }> = {
  swallow: { arm: 0.23, hand: 0.6, sweep: 0.6, chord: 0.19, point: 1 }, songbird: { arm: 0.22, hand: 0.38, sweep: 0.24, chord: 0.235, point: 0.72 }, dove: { arm: 0.29, hand: 0.47, sweep: 0.36, chord: 0.26, point: 0.84 },
};
type Bird = {
  /** Fullness of the breast, and head size. */
  fat: number; head: number;
  /** Arm from shoulder to wrist, longest primary, how far back the outermost primary points (radians), and depth of the secondaries. */
  arm: number; hand: number; sweep: number; chord: number;
  /** Which primary is the longest, 0 the innermost .. 1 the outermost: a pointed or a rounded wing. */
  point: number;
  tail: number; fork: number; bill: number;
};
/**
 * Birds. The body is head, neck, full breast and rump under a coat of feathers; every flight feather of the wings and the tail is a blade of its own, rooted
 * on the arm, the hand or the rump, so that a wing can open, close and fold as feathers sliding over each other.
 */
function bird(o: Bird): Mesh {
  const m = mesh(), f = o.fat, h = o.head, SX = 0.135, SY = 0.05, Z = 0.045;
  loft(m, [[0.445, 0.016 * h, -0.022 * h, 0.018 * h], [0.432, 0.046 * h, -0.038 * h, 0.042 * h], [0.395, 0.076 * h, -0.052 * h, 0.068 * h], [0.345, 0.078 * h, -0.058 * h, 0.072 * h], [0.285, 0.056 * f, -0.07 * f, 0.058 * f], [0.24, 0.058 * f, -0.09 * f, 0.074 * f], [0.17, 0.068 * f, -0.105 * f, 0.093 * f], [0.05, 0.066 * f, -0.1 * f, 0.096 * f], [-0.07, 0.05 * f, -0.068 * f, 0.07 * f], [-0.17, 0.028 * f, -0.034 * f, 0.04 * f], [-0.24, 0.01, -0.012, 0.018]], 20, 14);
  loft(m, [[0.44 + o.bill, 0.001, -0.004, 0.002], [0.44 + o.bill * 0.5, 0.011, -0.011, 0.012], [0.425, 0.02, -0.018, 0.021]], 3, 6, { part: PART.leg, at: [0, 0, 0.002] });
  for (const q of S) ball(m, [0.4, q * 0.06 * h, 0.028 * h], [0.015, 0.01, 0.015], 5, PART.eye, q);
  /** A feather: a slightly arched blade with a rounded end, from `root` along `ang` (0 = straight out to the side, π/2 = to the rear). */
  const blade = (root: [number, number, number], ang: number, len: number, wide: number, part: number, q: number, s: number, id: number, n = 5) => {
    const dx = -Math.sin(ang), dy = Math.cos(ang) * q, nx = -dy, ny = dx;
    surface(m, n, 2, (a, b) => {
      const v = b * 2 - 1, w = wide * Math.min(1, 0.45 + a * 2.2) * Math.sqrt(Math.max(0, 1 - Math.max(0, (a - 0.72) / 0.28) ** 2.4)), t = a * len;
      return [root[0] + dx * t + nx * v * w, root[1] + dy * t + ny * v * w, root[2] + 0.05 * len * Math.sin(a * 2.4) - 0.006 * v * v - (part === PART.wing ? 0.004 * v * q : 0)];
    }, (a, b) => [a, b * 2 - 1], () => [part, q, s, id]);
  };
  const T = 5;
  for (let i = -T; i <= T; i++) {
    const v = i / T, av = Math.abs(v);
    blade([-0.17, v * 0.022, 0.012 - 0.012 * av], Math.PI / 2 - v * (0.2 + 0.16 * o.fork), o.tail * (1 - o.fork * (1 - av ** 2.2)) * (1 - 0.06 * av * (1 - o.fork)), 0.019 * (1 - 0.75 * o.fork * av), PART.tail, i < 0 ? -1 : 1, av, 1 + i + T);
  }
  const NS = 7, NP = 9;
  for (const q of S) {
    // secondaries along the arm, the innermost covering the next; then the primaries fanned from the hand
    for (let i = 0; i < NS; i++) {
      const s = (i + 0.5) / NS;
      blade([SX - 0.03 + 0.065 * Math.sin(s * 1.57), q * (SY - 0.012 + o.arm * s), Z + 0.012 - 0.0012 * i], 1.62 - 0.12 * s, o.chord * (1 - 0.06 * Math.sin(s * 3)), (o.arm / NS) * 0.95, PART.wing, q, s * 0.5, 1 + i);
    }
    for (let i = 0; i < NP; i++) {
      const g = i / (NP - 1), k = (g - o.point) / (g > o.point ? 1.6 : 1), len = o.hand + (o.chord - o.hand) * Math.min(1, Math.abs(k / (g > o.point ? 1 : o.point))) ** 1.35;
      blade([SX + 0.035 - 0.012 * g, q * (SY + o.arm + 0.075 * g), Z + 0.004 - 0.0012 * i], 1.5 + (o.sweep - 1.5) * g ** 0.85, len, 0.03 * (1 - 0.35 * g) * (0.5 + o.chord * 2), PART.wing, q, 0.5 + 0.5 * g, 1 + NS + i, 6);
    }
    // the feathered arm: a soft wedge over the roots, rounded at the front, that runs out along the hand
    surface(m, 14, 6, (s, c) => {
      const hand = Math.max(0, (s - 0.5) / 0.5), y = s < 0.5 ? o.arm * s * 2 : o.arm + 0.5 * o.hand * hand;
      const lead = SX + 0.07 * Math.sin(Math.min(1, s * 2) * 1.57) - 0.5 * o.hand * Math.tan(o.sweep) * hand ** 1.25 + 0.016 * (1 - hand), ch = o.chord * 0.62 * (1 - 0.1 * Math.min(1, s * 2)) * (1 - hand) ** 0.8 + 0.01;
      return [lead - c * ch, q * (SY - 0.02 + y + 0.02 * Math.min(1, s * 4)), Z + 0.016 - 0.004 * hand + 0.017 * Math.sin(Math.PI * Math.min(1, c * 1.1 + 0.12)) * (1 - 0.75 * s) - 0.02 * (1 - c) ** 6];
    }, (s, c) => [s, c], (s) => [PART.wing, q, s, 0]);
  }
  return m;
}

/** Butterfly: slim body, antennae, and wing cards whose outline and pattern the fragment shader cuts (part wing: side ±1 fore, hind part for the hind wing). */
function butterfly(): Mesh {
  const m = mesh();
  for (const q of S) {
    sheet(m, 6, 6, (s, c) => [-0.34 + 0.44 * c + 0.0 * s, q * (0.012 + 0.44 * s), 0.004], PART.hind, q);
    sheet(m, 6, 6, (s, c) => [-0.12 + 0.6 * c, q * (0.014 + 0.58 * s), 0.008], PART.wing, q);
  }
  loft(m, [[0.24, 0.02, -0.018, 0.02], [0.2, 0.03, -0.026, 0.03], [0.16, 0.024, -0.022, 0.022], [0.08, 0.038, -0.034, 0.036], [-0.02, 0.026, -0.024, 0.024], [-0.2, 0.022, -0.02, 0.02], [-0.32, 0.004, -0.004, 0.004]], 10, 8);
  for (const q of S) tube(m, [[0.22, q * 0.01, 0.015], [0.32, q * 0.06, 0.05], [0.42, q * 0.11, 0.06], [0.44, q * 0.12, 0.06]], [0.004, 0.003, 0.004, 0.008], 4, PART.leg, q, 0);
  return m;
}

function bee(): Mesh {
  const m = mesh();
  loft(m, [[0.5, 0.05, -0.05, 0.05], [0.42, 0.13, -0.12, 0.14], [0.33, 0.08, -0.08, 0.08], [0.2, 0.19, -0.17, 0.19], [0.08, 0.17, -0.15, 0.17], [0.03, 0.09, -0.09, 0.09], [-0.12, 0.19, -0.18, 0.18], [-0.32, 0.15, -0.14, 0.14], [-0.5, 0.004, -0.02, 0.006]], 20, 12);
  for (const q of S) {
    ball(m, [0.44, q * 0.1, 0.03], [0.045, 0.03, 0.06], 5, PART.eye, q);
    tube(m, [[0.48, q * 0.03, 0.06], [0.56, q * 0.08, 0.1], [0.64, q * 0.13, 0.06]], [0.012, 0.012, 0.014], 4, PART.leg, q, 0);
    for (let k = 0; k < 3; k++) tube(m, [[0.22 - k * 0.09, q * 0.1, -0.12], [0.2 - k * 0.15, q * 0.26, -0.16], [0.14 - k * 0.2, q * 0.3, -0.3]], [0.022, 0.02, 0.01], 4, PART.leg, q, k);
    sheet(m, 6, 4, (s, c) => [0.16 - 0.12 * s + (0.5 - c) * 0.24 * Math.sin(Math.min(1, s + 0.12) * 2.75), q * (0.08 + 0.62 * s), 0.19], PART.wing, q);
  }
  return m;
}

function ladybird(): Mesh {
  const m = mesh();
  for (const q of S) for (let k = 0; k < 3; k++) tube(m, [[0.2 - k * 0.2, q * 0.26, 0.05], [0.24 - k * 0.24, q * 0.44, 0.1], [0.28 - k * 0.32, q * 0.56, 0]], [0.03, 0.024, 0.012], 4, PART.leg, q, k);
  for (const q of S) tube(m, [[0.45, q * 0.06, 0.1], [0.55, q * 0.13, 0.13]], [0.014, 0.018], 4, PART.leg, q, 5);
  loft(m, [[0.5, 0.03, 0, 0.05], [0.46, 0.13, 0, 0.13], [0.36, 0.17, 0, 0.17]], 4, 10, { part: PART.head, at: [0, 0, 0.03] });
  loft(m, [[0.4, 0.12, 0, 0.17], [0.33, 0.24, 0, 0.27], [0.24, 0.3, 0, 0.34]], 5, 14, { part: PART.shell, at: [0, 0, 0.03] });
  surface(m, 10, 24, (r, b) => { const th = b * 2 * Math.PI; return [-0.1 + 0.4 * Math.cos(th) * r, 0.4 * Math.sin(th) * r, 0.03 + 0.37 * Math.sqrt(Math.max(0, 1 - r * r))]; }, (r, b) => [r, b], (r, b) => [PART.body, 0, r, b], () => [-0.1, 0, 0]);
  return m;
}

function grasshopper(): Mesh {
  const m = mesh();
  for (const q of S) {
    for (let k = 0; k < 2; k++) tube(m, [[0.22 - k * 0.12, q * 0.05, -0.03], [0.27 - k * 0.17, q * 0.16, 0.02], [0.3 - k * 0.22, q * 0.22, -0.1]], [0.013, 0.01, 0.006], 4, PART.leg, q, k);
    tube(m, [[0.04, q * 0.06, 0.0], [-0.1, q * 0.11, 0.1], [-0.26, q * 0.14, 0.17]], [0.034, 0.03, 0.011], 6, PART.hind, q, 0);
    tube(m, [[-0.26, q * 0.14, 0.17], [-0.2, q * 0.17, 0.02], [-0.12, q * 0.19, -0.1], [-0.2, q * 0.2, -0.105]], [0.011, 0.009, 0.007, 0.004], 4, PART.hind, q, 1);
    tube(m, [[0.42, q * 0.02, 0.06], [0.58, q * 0.07, 0.13], [0.78, q * 0.15, 0.13]], [0.006, 0.004, 0.002], 4, PART.leg, q, 6);
    ball(m, [0.4, q * 0.045, 0.04], [0.022, 0.016, 0.028], 5, PART.eye, q);
  }
  loft(m, [[0.45, 0.01, -0.05, 0.02], [0.41, 0.065, -0.06, 0.05], [0.33, 0.07, -0.06, 0.055], [0.3, 0.08, -0.065, 0.064], [0.14, 0.078, -0.065, 0.064], [-0.1, 0.05, -0.05, 0.05], [-0.34, 0.03, -0.022, 0.026], [-0.46, 0.006, -0.004, 0.006]], 18, 10);
  // folded wings lie along the back
  for (const q of S) sheet(m, 6, 3, (s, c) => [0.16 - 0.66 * s, q * (0.004 + 0.062 * c * (1 - 0.4 * s)), 0.088 - 0.03 * s - 0.05 * c], PART.wing, q);
  return m;
}

export const BODIES: Record<string, () => Mesh> = {
  sergeant: () => reef(1.3, 1.05), tang: () => reef(1.45, 0.85, { tail: { len: 0.15, up: 0.12, down: 0.12, fork: 0.35, root: 0.3 }, dorsal: { from: 0.3, to: -0.27, h: 0.06, peak: 0.2, back: 0.6 }, anal: { from: 0.05, to: -0.27, h: 0.055, peak: 0.2, back: 0.6 } }),
  parrot: () => reef(1, 1.35, { tail: { len: 0.17, up: 0.125, down: 0.12, fork: 0.14, root: 0.45 }, dorsal: { from: 0.24, to: -0.25, h: 0.05, peak: 0.15, back: 0.7 } }),
  bream: () => reef(1, 1.05, { tail: { len: 0.19, up: 0.14, down: 0.135, fork: 0.55, root: 0.24 } }),
  silver: () => slim(1.15, 1.1, { rings: 11, segs: 8, lite: true }), lantern: () => slim(1.25, 1.25, { eye: { x: 0.42, z: 0.018, r: 0.03 }, rings: 12, segs: 8, lite: true }),
  tuna, shark, dolphin, whale, manta, turtle, kelp,
  jelly: () => jelly(5, 16, 0.8), jelly2: () => jelly(4, 13, 1),
  swallow: () => bird({ ...WINGS.swallow, fat: 0.84, head: 0.98, tail: 0.36, fork: 0.62, bill: 0.025 }),
  songbird: () => bird({ ...WINGS.songbird, fat: 1.08, head: 1.2, tail: 0.27, fork: 0.1, bill: 0.055 }),
  dove: () => bird({ ...WINGS.dove, fat: 1, head: 0.88, tail: 0.27, fork: 0, bill: 0.05 }),
  butterfly, bee, ladybird, grasshopper,
};
