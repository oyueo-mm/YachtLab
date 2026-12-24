import { PlantMesh, rand, smooth, type Rgb, type V3 } from "./build";
import { scatter } from "./fields";
import { stream } from "./grounds";
import { field, type Species } from "./plants";
import { unitFor, type Plant, type World } from "./scene";
import { STIFF, rock } from "./wilds";

/** Basalt columns: a stand of six-sided pillars broken off at different heights. */
const COLUMNS: Species = { id: "columns", forms: 5, spread: 0.9, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), s = { paint: () => [0.055, 0.052, 0.056] as Rgb, gloss: 0 }, R = 0.25;
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const x = (i + j * 0.5) * R * 1.76, y = j * R * 1.53, q = Math.hypot(x, y); if (q > 0.78 + 0.25 * r()) continue;
    const h = Math.max(0.08, (0.95 - q * 1.15) * (0.55 + 0.6 * r())), lean = 0.05, ring = (z: number, k: number): V3[] => Array.from({ length: 7 }, (_, e) => { const t = (e * Math.PI) / 3 + Math.PI / 6; return [x + R * k * Math.cos(t) + z * lean, y + R * k * Math.sin(t), z]; });
    const lo = ring(-0.05, 0.99), mid = ring(h - 0.025, 0.99), top = ring(h, 0.86);
    for (let e = 0; e < 6; e++) { m.grid([[lo[e], lo[e + 1]], [mid[e], mid[e + 1]]], s); m.grid([[mid[e], mid[e + 1]], [top[e], top[e + 1]]], s, undefined, 1.35); }
    const cap = ring(h + 0.004, 0.06); m.grid([cap, ring(h + 0.002, 0.5), top], s, undefined, 1.1); m.grid([[cap[0], cap[1], cap[2]], [cap[5], cap[4], cap[3]]], s, undefined, 1.1);
  }
  return m;
} };
const SLAG = rock("slag", [0.045, 0.04, 0.042]), CINDER = rock("cinder", [0.09, 0.05, 0.042]);

/** 화산: two streams of melt between cooled, ropy crust. The stones on the banks are lit from below; the middle is dark, still rock, so that the dice stand out. */
export const VOLCANO_WORLD: World = {
  id: "board.volcano.r3", place: 4, grow: [0.1, 0.092, 0.088], motes: { n: 46, c: [1, 0.36, 0.07] },
  ground: [[0.010, 0.009, 0.011], [0.075, 0.068, 0.07], [0.13, 0.115, 0.11]], sun: [2.0, 1.75, 1.6], sky: [0.16, 0.17, 0.24], bounce: [0.1, 0.03, 0.015], exposure: 0.85, wind: 0,
  plants: (w, h) => {
    const r = rand(37), out: Plant[] = [];                    // the course is laid out in tray heights: undo the units
    let A = 1; for (let i = 0; i < 24; i++) A = w / unitFor(A);
    const U = w / A, mid = (x: number, y: number) => Math.hypot((x - w / 2) / (w * 0.5), (y - h * 0.5) / (h * 0.5));
    const add = (sp: Species, x: number, y: number, s: number, e: Partial<Plant> = {}) => { const k = 0.75 + 0.5 * r(); out.push({ sp, x, y, s, turn: r() * 6.283, seed: r(), tint: [k, k, k], stiff: 1, ...e }); };
    scatter(r, w, h, 0.85, (x, y) => { const d = stream(x / U, y / U, A); if (d > 1.9 && r() < 2.2 * Math.max(0, mid(x, y) - 0.86) * smooth(0.42, 0.62, field(x, y, 0.35, 44))) add(COLUMNS, x, y, 0.75 + 0.55 * r(), { turn: r() * 0.5 }); });
    scatter(r, w, h, 0.36, (x, y) => {
      const d = stream(x / U, y / U, A), c = field(x, y, 0.7, 5), bank = d > 0.95 && d < 2.1;
      if (r() < (bank ? 0.34 * (0.4 + c) : d > 2 ? 0.04 + 0.32 * Math.max(0, mid(x, y) - 0.55) : 0.015)) { const s = (bank ? 0.1 + 0.26 * r() * r() : 0.05 + 0.24 * r() * r() * mid(x, y)); add(r() < 0.75 ? SLAG : CINDER, x, y, s, { z: s * 0.15 }); }
    });
    scatter(r, w, h, 0.3, (x, y) => { if (r() < 0.14 && stream(x / U, y / U, A) > 1.2) add(r() < 0.6 ? SLAG : CINDER, x, y, 0.02 + 0.045 * r() * r()); });
    return out;
  },
};
