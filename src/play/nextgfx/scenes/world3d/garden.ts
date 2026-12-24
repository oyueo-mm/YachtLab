import { PlantMesh, along, mixRgb, norm, rand, smooth, type Rgb, type V3 } from "./build";
import { scatter } from "./fields";
import { CLOVER, field, type Species } from "./plants";
import type { Plant, World } from "./scene";
import { MOSS, STIFF } from "./wilds";

/** A flagstone: a worn, flat top with a rounded edge, no two outlines alike. */
const FLAGS: Species[] = [0.95, 1.16, 1.37, 1.58, 1.79, 2].map((wide, i) => ({ id: `flag${i}`, forms: 2, spread: 1, make: (seed) => {
  const r = rand(seed + i * 9), m = new PlantMesh(STIFF, r), N = 40, k = [0, 1, 2, 3, 4].map(() => r() * 6.28), base = 5 + (seed % 3);
  const edge = (a: number) => { const c = Math.cos(a), s = Math.sin(a), box = Math.pow(Math.pow(Math.abs(c), 4.5) + Math.pow(Math.abs(s), 4.5), -1 / 4.5); return box * (1 + 0.05 * Math.sin(a * 2 + k[0]) + 0.045 * Math.sin(a * base + k[1]) + 0.022 * Math.sin(a * 9 + k[2]) + 0.012 * Math.sin(a * 17 + k[3])); };
  const P: V3[][] = [[1.0, -0.05], [1, 0.05], [0.975, 0.085], [0.93, 0.105], [0.7, 0.115], [0.35, 0.11], [0.0, 0.11]].map(([q, z]) => Array.from({ length: N + 1 }, (_, j) => { const a = (j / N) * 6.2832, e = edge(a) * q; return [e * Math.cos(a) * wide, e * Math.sin(a), z + (q < 0.9 ? 0.012 * Math.sin(a * 3 + k[4]) * q : 0)] as V3; }));
  m.grid(P, { paint: () => [0.2, 0.185, 0.19], gloss: 0 }, undefined, 1);
  return m;
} }));
const BLUSH: Rgb = [0.93, 0.22, 0.42], WHITE: Rgb = [0.97, 0.42, 0.58], DEEP: Rgb = [0.66, 0.05, 0.22];
const tip = (u: number) => Math.pow(Math.sin(Math.PI * Math.min(0.985, u * 0.72 + 0.1)), 0.75);
/** One fallen petal, curled a little and notched at the tip. */
const PETAL: Species = { id: "petal", forms: 8, spread: 0.1, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), a = mixRgb(BLUSH, WHITE, r());
  m.petal({ at: [0, 0, 0.012], up: norm([(r() - 0.5) * 0.7, (r() - 0.5) * 0.7, 1]), az: 0, len: 0.13, wide: 0.045, shape: tip, rise: 0.25 * r(), droop: 0.4 * r(), cup: 0.2 + 0.7 * r(), notch: 0.22, root: 0, nu: 5, nv: 4 }, { paint: along([0, mixRgb(a, DEEP, 0.45)], [0.4, a], [1, mixRgb(a, WHITE, 0.4)]), thin: 0.5, gloss: 0.15 });
  return m;
} };
function blossom(m: PlantMesh, r: () => number, at: V3, up: V3, size: number, low: boolean) {
  const c = mixRgb(BLUSH, WHITE, 0.25 + 0.75 * r()), t = r() * 6;
  for (let i = 0; i < 5; i++) m.petal({ at, up, az: t + i * 1.2566, len: size, wide: size * 0.36, shape: tip, rise: 0.5, droop: 0.5 + 0.3 * r(), cup: 0.35, notch: 0.18, nu: low ? 3 : 4, nv: 2 }, { paint: along([0, mixRgb(c, DEEP, 0.6)], [0.3, c], [1, mixRgb(c, WHITE, 0.5)]), thin: 0.6, gloss: 0.12 });
  for (let i = 0; i < 7; i++) { const a = i * 0.9 + t, q = size * 0.2; m.stud([at[0] + up[0] * size * 0.16 + q * Math.cos(a), at[1] + up[1] * size * 0.16 + q * Math.sin(a), at[2] + up[2] * size * 0.16], size * 0.045, size * 0.16, { paint: () => [0.86, 0.55, 0.16], gloss: 0.2 }); }
}
/** A cherry bough in full bloom, held over the path. */
const CHERRY: Species = { id: "cherry", forms: 4, spread: 2.4, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(3.2, r), bark = { paint: ((u, v) => mixRgb([0.045, 0.025, 0.022], [0.14, 0.085, 0.07], 0.5 + 0.5 * Math.sin(u * 60 + v * 5))) as (u: number, v: number) => Rgb, gloss: 0.12 };
  const go = (p: V3, a: number, L: number, R: number, k: number) => {
    const n = k ? 7 : 12, P: V3[] = [p]; let t = a;
    for (let i = 0; i < n; i++) { t += (r() - 0.5) * 0.5; const q = P[i]; P.push([q[0] + (Math.cos(t) * L) / n, q[1] + (Math.sin(t) * L) / n, q[2] + ((r() - 0.42) * 0.2 * L) / n]); }
    m.tube(P, (u) => R * (1 - 0.75 * u), bark, k ? 4 : 7);
    for (let i = k ? 1 : 3; i <= n; i++) {
      const clump = 1 + Math.floor(r() * (d < 0.7 ? 2.2 : 3.4)); if (r() < (k ? 0.12 : 0.4)) continue;
      for (let c = 0; c < clump; c++) { const b = r() * 6.28, e: V3 = [P[i][0] + 0.13 * Math.cos(b), P[i][1] + 0.13 * Math.sin(b), P[i][2] + 0.03 + 0.09 * r()]; m.tube([P[i], e], () => 0.007, { paint: () => [0.2, 0.22, 0.07], gloss: 0.1 }, 3); if (r() < 0.16) m.ball(e, 0.035, { paint: () => mixRgb(DEEP, BLUSH, 0.4), gloss: 0.25 }, 3, [0.8, 0.8, 1.2]); else blossom(m, r, e, norm([Math.cos(b) * 0.6, Math.sin(b) * 0.6 - 0.25, 0.9]), 0.125 + 0.03 * r(), d < 0.7); }
      if (r() < 0.16) m.blade([P[i][0], P[i][1], P[i][2]], 0.22, 0.045, r() * 6.28, 0.9, 0.4, { paint: along([0, [0.2, 0.1, 0.05]], [1, [0.42, 0.3, 0.12]]), thin: 0.5, gloss: 0.3 }, 3, 0.3, 3);
    }
    if (k < 2) for (let i = 2; i < n; i += k ? 3 : 2) go(P[i], t * 0.3 + a * 0.7 + (i % 4 < 2 ? 1 : -1) * (0.55 + 0.35 * r()), L * (k ? 0.45 : 0.42) * (1.1 - (0.5 * i) / n), R * 0.45, k + 1);
  };
  go([0, 0, 1.15], 0, 3.3, 0.1, 0);
  return m;
} };
/** 벚꽃길: worn flagstones set in moss, under cherry boughs. The petals that have come down gather against the stones and in the moss. */
export const SAKURA_WORLD: World = {
  id: "board.sakura.r3", place: 7, grow: [0.15, 0.13, 0.13], motes: { n: 26, c: [0.99, 0.55, 0.69], petals: true },
  ground: [[0.02, 0.018, 0.012], [0.05, 0.05, 0.022], [0.09, 0.11, 0.035]], sun: [2.9, 2.35, 1.95], sky: [0.5, 0.48, 0.62], bounce: [0.26, 0.17, 0.17], exposure: 0.62, wind: 0.5,
  plants: (w, h, density) => {
    const r = rand(71), out: Plant[] = [], add = (sp: Species, x: number, y: number, s: number, e: Partial<Plant> = {}) => { const k = 0.85 + 0.3 * r(); out.push({ sp, x, y, s, turn: r() * 6.283, seed: r(), tint: [k, k, k], stiff: 1, ...e }); };
    const flags: [number, number, number, number][] = [];
    // courses of unequal height, each laid with stones of unequal length
    for (let y = -0.5; y < h + 1; ) {
      const tall = 0.85 + 0.55 * r(); let x = -1.2 * r() - 0.3;
      while (x < w + 0.8) {
        const long = tall * (0.95 + 1.05 * r()), warm = 0.46 + 0.34 * r(), cx = x + long / 2, cy = y + tall / 2 + (r() - 0.5) * 0.1, sx = long / 2 - 0.045, sy = tall / 2 - 0.045, turn = (r() - 0.5) * 0.1;
        flags.push([cx, cy, sx, sy]); x += long;
        add(FLAGS[Math.min(FLAGS.length - 1, Math.max(0, Math.round((sx / sy - 0.95) / 0.21)))], cx, cy, sy, { turn: (r() < 0.5 ? 0 : 3.1416) + turn, z: 0.05 * (r() - 0.5), tint: [warm * (0.92 + 0.2 * r()), warm, warm * (0.94 + 0.16 * r())] });
      }
      y += tall;
    }
    // how far off the stones: 0 on a stone, 1 in the joint
    const joint = (x: number, y: number) => { let k = 1; for (const [a, b, sx, sy] of flags) { const u = Math.abs(x - a) / sx, v = Math.abs(y - b) / sy; if (u < 1.2 && v < 1.2) k = Math.min(k, smooth(0.93, 1.03, Math.pow(u ** 4.5 + v ** 4.5, 1 / 4.5))); } return k; };
    scatter(r, w, h, 0.17 / Math.sqrt(Math.max(0.6, density)), (x, y) => { const k = joint(x, y); if (k > 0.6) add(MOSS, x, y, 0.4 + 0.28 * r(), { tint: [0.9 + 0.5 * r(), 1.05, 0.8] }); else if (field(x, y, 0.5, 9) > 0.7 && r() < 0.06) add(MOSS, x, y, 0.32 + 0.2 * r(), { z: 0.06 * 0.7 }); });
    scatter(r, w, h, 0.42, (x, y) => { if (joint(x, y) > 0.7 && field(x, y, 0.45, 60) > 0.58) add(CLOVER, x, y, 0.5 + 0.2 * r(), { stiff: 0 }); });
    scatter(r, w, h, 0.17, (x, y) => { const k = joint(x, y), c = field(x, y, 0.55, 33), side = Math.min(1, Math.hypot((x - w / 2) / (w * 0.5), (y - h / 2) / (h * 0.5))); if (r() < 0.05 + 0.6 * smooth(0.48, 0.78, c) * (0.12 + 0.88 * side * side) + 0.3 * k * (0.4 + c)) add(PETAL, x, y, 0.95 + 0.4 * r(), { z: k > 0.5 ? 0.13 : 0.09, tint: [1, 1, 1] }); });
    // a narrow tray takes the two boughs that reach in from opposite corners; a wide one has room for the rest
    const boughs = [[-0.9, h - 0.1, -0.12, 1.15], [w + 0.8, 0.3, 2.85, 1], [w + 0.9, h + 0.1, 3.4, 1.1], [-0.8, h * 0.55, 0.3, 0.8], [w * 0.2, h + 0.7, -0.5, 0.8], [w * 0.7, -0.6, 2.7, 0.7]];
    for (const [x, y, a, s] of w > 1.6 * h ? boughs : boughs.slice(0, 2)) add(CHERRY, x, y, s, { turn: a, stiff: 0.2, tint: [1, 1, 1] });
    return out;
  },
};
