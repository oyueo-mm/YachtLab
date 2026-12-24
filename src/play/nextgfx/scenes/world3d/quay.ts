import { PlantMesh, rand, type Rgb, type V3 } from "./build";
import type { Species } from "./plants";
import { unitFor, type Plant, type World } from "./scene";
import { STIFF } from "./wilds";

/** A split block of slate: straight broken faces, a tilted top. */
const shard = (id: string, c: Rgb): Species => ({ id, forms: 6, spread: 1, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), n = 5 + (seed % 3), s = { paint: () => c, gloss: 0.5 }, R = Array.from({ length: n }, () => 0.62 + 0.55 * r()), A = Array.from({ length: n }, (_, i) => ((i + 0.55 * r()) / n) * 6.283), tilt = [0.5 * (r() - 0.5), 0.5 * (r() - 0.5)], long = 0.6 + 0.4 * r();
  const ring = (k: number, z: number, t: number): V3[] => Array.from({ length: n + 1 }, (_, i) => { const x = Math.cos(A[i % n]) * R[i % n] * k, y = Math.sin(A[i % n]) * R[i % n] * k * long; return [x, y, z + t * (x * tilt[0] + y * tilt[1])]; });
  const lo = ring(0.8, 0, 0), mid = ring(1, 0.26, 0.6), top = ring(0.72, 0.5, 1); for (let i = 0; i < n; i++) { m.grid([[lo[i], lo[i + 1]], [mid[i], mid[i + 1]]], s); m.grid([[mid[i], mid[i + 1]], [top[i], top[i + 1]]], s, undefined, 1.2); }
  m.grid([ring(0.02, 0.5, 1), top], s, undefined, 1.1); return m;
} });
const SLATE = shard("slate", [0.10, 0.115, 0.155]), PALE = shard("slate2", [0.16, 0.18, 0.23]);
/** 폭풍 번개: a round floor of slate, bound with silver, hanging in the eye of a thunderstorm. Rubble has broken from its rim; lightning walks round it in the clouds. */
export const STORM_WORLD: World = {
  id: "board.storm.r3", place: 15, grow: [0, 0, 0], motes: { n: 110, c: [0.16, 0.20, 0.28] },
  ground: [[0.020, 0.024, 0.036], [0.085, 0.095, 0.125], [0, 0, 0]], sun: [0.95, 1.1, 1.45], sky: [0.16, 0.21, 0.34], bounce: [0.03, 0.05, 0.12], exposure: 0.9, wind: 0,
  plants: (w, h, q) => {
    const r = rand(61), out: Plant[] = []; let A = 1; for (let i = 0; i < 24; i++) A = w / unitFor(A);
    const U = w / A, wide = A > 1.6, n = Math.round(24 + 16 * Math.min(1, q)), R = wide ? U : Math.max(w * 0.54, h * 0.5);
    for (let i = 0; i < n; i++) {
      const a = (i / n + 0.09 * r()) * 6.283, k = 0.75 + 0.5 * r(), far = r() > 0.5, k2 = far ? 1.05 + 0.34 * r() : 0.99, s = far ? 0.07 + 0.30 * r() * r() * r() : 0.09 + 0.26 * r() * r();
      if (r() < 0.25) continue;
      out.push({ sp: r() < 0.6 ? SLATE : PALE, x: w / 2 + R * k2 * Math.cos(a), y: h / 2 + R * k2 * Math.sin(a), s, turn: r() * 6.283, seed: r(), tint: [k, k, k], stiff: 1 });
    }
    return out;
  },
};
