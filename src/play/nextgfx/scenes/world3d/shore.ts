import { PlantMesh, along, mixRgb, rand, smooth, type Rgb, type V3 } from "./build";
import { scatter } from "./fields";
import { field, type Species } from "./plants";
import type { Plant, World } from "./scene";
import { GRASS, STIFF, anemone, brain, coral, fan, rock } from "./wilds";

/** A plate of coral: tiers of short twigs held flat to the light, pale at the growing rim. */
const table = (id: string, a: Rgb, b: Rgb): Species => ({ id, forms: 3, spread: 0.9, make: (seed, d) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), rim = 5 + r() * 3, lobes = r() * 6;
  for (let k = 0; k < 2; k++) {
    const R = (k ? 0.5 : 0.82) * (0.9 + 0.2 * r()), z = 0.22 + k * 0.2, cx = k * 0.22 * (r() - 0.5), cy = k * 0.2, edge = (t: number) => R * (1 + 0.1 * Math.sin(t * rim + lobes) + 0.06 * Math.sin(t * 11 + k)), P: V3[][] = [];
    for (let i = 0; i <= 4; i++) P.push(Array.from({ length: 25 }, (_, j) => { const t = (j / 24) * 6.2832, q = (i / 4) * edge(t); return [cx + q * Math.cos(t), cy + q * Math.sin(t), z + 0.1 * (i / 4) ** 2]; }));
    m.grid(P, { paint: along([0, a], [0.75, mixRgb(a, b, 0.5)], [1, b]), gloss: 0.05 }, undefined, 1);
    m.tube([[cx, cy, 0], [cx, cy, z]], (t) => 0.1 + 0.08 * t, { paint: () => a, gloss: 0.05 }, 6);
    const n = Math.round((k ? 150 : 330) * Math.max(0.6, d));
    for (let i = 0; i < n; i++) { const q = Math.sqrt((i + r()) / n), t = i * 2.39996 + r() * 0.5, e = q * edge(t); m.stud([cx + e * Math.cos(t), cy + e * Math.sin(t), z + 0.1 * q * q - 0.01], 0.024 + 0.014 * r(), 0.09 + 0.11 * r(), { paint: (u) => mixRgb(mixRgb(a, b, 0.35 + 0.65 * q * q), b, u ? 0 : 0.9), gloss: 0.1 }); }
  }
  return m;
} });
const starfish = (id: string, a: Rgb, b: Rgb): Species => ({ id, forms: 3, spread: 0.5, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), bend = Array.from({ length: 5 }, () => (r() - 0.5) * 0.5), L = Array.from({ length: 5 }, () => 0.42 + 0.08 * r());
  for (let k = 0; k < 5; k++) {
    const P: V3[][] = [];
    for (let i = 0; i <= 9; i++) {
      const u = i / 9, t = k * 1.2566 + bend[k] * u * u, w = 0.13 * (1 - 0.8 * u ** 1.1) * Math.sqrt(Math.max(0, 1 - u ** 8)) + 0.004, x = u * L[k];
      P.push(Array.from({ length: 7 }, (_, j) => { const v = (j / 6) * 2 - 1; return [x * Math.cos(t) - v * w * Math.sin(t), x * Math.sin(t) + v * w * Math.cos(t), (0.1 * (1 - 0.65 * u) + 0.012) * Math.sqrt(1 - v * v * 0.98)]; }));
    }
    m.grid(P, { paint: (u, v) => mixRgb(a, b, 0.25 + 0.5 * Math.abs(v - 0.5) * 2 + 0.2 * u), gloss: 0.2 }, undefined, 1);
    for (let i = 1; i < 9; i++) for (const v of [-0.5, 0, 0.5]) { const u = (i + (v ? 0.5 : 0)) / 9.4, t = k * 1.2566 + bend[k] * u * u, w = 0.13 * (1 - 0.8 * u) * v; m.stud([u * L[k] * Math.cos(t) - w * Math.sin(t), u * L[k] * Math.sin(t) + w * Math.cos(t), 0.1 * (1 - 0.65 * u) * (v ? 0.86 : 1)], 0.013, 0.02, { paint: () => mixRgb(b, [0.9, 0.8, 0.66], 0.6), gloss: 0.1 }); }
  }
  return m;
} });
const SHELLS: [Rgb, Rgb][] = [[[0.75, 0.42, 0.3], [0.86, 0.74, 0.6]], [[0.62, 0.36, 0.4], [0.88, 0.76, 0.72]], [[0.55, 0.38, 0.2], [0.84, 0.72, 0.5]]];
/** Scallops lying in the sand, and a spiral among them. */
const SHELL: Species = { id: "shell", forms: 6, spread: 0.25, make: (seed) => {
  const r = rand(seed), m = new PlantMesh(STIFF, r), [a, b] = SHELLS[seed % 3];
  if (r() < 0.62) {
    const R = 0.2, P: V3[][] = [];
    for (let i = 0; i <= 8; i++) P.push(Array.from({ length: 33 }, (_, j) => { const t = ((j / 32) * 2 - 1) * 1.25, u = i / 8, rib = Math.cos(t * 26), q = R * u * (1 + 0.025 * rib * u); return [q * Math.sin(t), q * Math.cos(t) - R * 0.5, 0.012 + 0.085 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.82)) * Math.cos(t * 0.95) + 0.009 * rib * u]; }));
    m.grid(P, { paint: (u, v) => mixRgb(a, b, 0.5 + 0.5 * Math.sin(u * 19 + 0.6 * Math.cos(v * 65))), gloss: 0.45 }, undefined, 1);
  } else {
    const P: V3[] = []; for (let i = 0; i <= 46; i++) { const u = i / 46, t = u * 21, q = 0.075 * (1 - u) ** 1.1; P.push([0.19 - 0.38 * (1 - u) ** 0.9 + 0.1 * (1 - u), q * Math.cos(t), 0.06 + q * Math.sin(t) * 0.9]); }
    m.tube(P, (t) => 0.062 * (1 - t) ** 1.1 + 0.004, { paint: (u, v) => mixRgb(b, a, smooth(0.3, 0.8, 0.5 + 0.5 * Math.sin(v * 12.6 + u * 70))), gloss: 0.5 }, 7);
  }
  return m;
} };

const REEF = [
  coral("sun", [0.4, 0.12, 0.03], [0.98, 0.5, 0.14], 1.5, 0.046), coral("blush", [0.42, 0.1, 0.12], [1, 0.52, 0.45], 1.05, 0.055),
  coral("lilac", [0.22, 0.14, 0.42], [0.72, 0.56, 0.95], 1.5, 0.042), coral("cream", [0.42, 0.32, 0.14], [0.95, 0.84, 0.5], 1, 0.058),
];
const PLATE = [table("plate1", [0.3, 0.17, 0.07], [0.86, 0.66, 0.34]), table("plate2", [0.3, 0.13, 0.16], [0.86, 0.5, 0.5])];
const SOFT = [anemone("lan1", [0.2, 0.24, 0.08], [0.8, 0.88, 0.45]), anemone("lan2", [0.4, 0.12, 0.2], [1, 0.62, 0.72])];
const DOME = [brain("lbr1", [0.62, 0.46, 0.16]), brain("lbr2", [0.36, 0.5, 0.26])], FAN = fan("lfan", [0.34, 0.05, 0.2], [0.85, 0.3, 0.58]), PALE = rock("coralrock", [0.4, 0.34, 0.26]);
const STAR = [starfish("star1", [0.75, 0.2, 0.05], [0.95, 0.42, 0.12]), starfish("star2", [0.62, 0.08, 0.09], [0.9, 0.3, 0.22])];

/** 바다: a sunlit lagoon over pale sand. Reef heads crowd the corners; the middle is open sand with shells, so that it reads as the shallow, bright one of the two seas. */
export const OCEAN_WORLD: World = {
  id: "board.ocean.r3", creatures: "ocean", place: 3, grow: [0.3, 0.26, 0.2], motes: { n: 34, c: [0.5, 0.62, 0.6] },
  ground: [[0.52, 0.38, 0.22], [0.82, 0.68, 0.46], [0.98, 0.92, 0.78]], sun: [2.35, 2.05, 1.55], sky: [0.2, 0.36, 0.44], bounce: [0.2, 0.17, 0.1], exposure: 0.56, wind: 0.6,
  plants: (w, h, density) => {
    const r = rand(29), out: Plant[] = [];
    const add = (sp: Species, x: number, y: number, s: number, e: Partial<Plant> = {}) => { const k = 0.85 + 0.3 * r(); out.push({ sp, x, y, s, turn: r() * 6.283, seed: r(), tint: [k, k, k], stiff: 1, ...e }); };
    // how much reef: grows from the corners and two of the sides, never evenly round the rim
    const reef = (x: number, y: number) => { const u = x / w, v = y / h, c = Math.max(1.05 - Math.hypot(u * 2.5, v * 1.7), 1.0 - Math.hypot((1 - u) * 2.3, (1 - v) * 1.6), 0.72 - Math.hypot((1 - u) * 3, v * 2.1), 0.62 - Math.hypot(u * 3.2, (1 - v) * 2.2)); return c + 0.5 * (field(x, y, 0.6, 12) - 0.5); };
    scatter(r, w, h, 0.72, (x, y) => { const q = reef(x, y); if (r() < smooth(0.02, 0.4, q)) { const s = 0.26 + 0.5 * r() * smooth(0, 0.7, q); add(PALE, x, y, s, { z: s * 0.1 }); } });
    scatter(r, w, h, 0.47 / Math.sqrt(Math.max(0.6, density)), (x, y) => {
      const q = reef(x, y), v = r(); if (r() > smooth(0.04, 0.36, q) * 0.8) return;
      const z = 0.02 + 0.22 * Math.max(0, q) * r(), i = Math.max(0, Math.min(3, Math.floor(field(x, y, 0.5, 131) * 7 - 1.4)));
      if (v < 0.4) add(REEF[i], x, y, 0.6 + 0.45 * r(), { z });
      else if (v < 0.45) add(PLATE[i % 2], x, y, 0.55 + 0.45 * r(), { z: z + 0.1 });
      else if (v < 0.63) add(SOFT[i % 2], x, y, 0.75 + 0.45 * r(), { z, stiff: 0 });
      else if (v < 0.75) { const s = 0.22 + 0.26 * r(); add(DOME[i % 2], x, y, s, { z: z * 0.4 }); }
      else if (v < 0.83) add(FAN, x, y, 0.65 + 0.35 * r(), { z, turn: (r() - 0.5) * 1.2, stiff: 0.4 });
      else add(GRASS, x, y, 0.65 + 0.35 * r(), { z: z * 0.3, stiff: 0, tint: [1.6, 1.7, 1] });
    });
    scatter(r, w, h, 0.5, (x, y) => { const q = reef(x, y), v = r(); if (q > 0.15) return; if (v < 0.09) add(SHELL, x, y, 0.75 + 0.5 * r()); else if (v < 0.108) add(STAR[Math.floor(r() * 2)], x, y, 0.62 + 0.3 * r()); else if (v < 0.36) add(PALE, x, y, 0.025 + 0.05 * r() * r()); });
    return out;
  },
};
