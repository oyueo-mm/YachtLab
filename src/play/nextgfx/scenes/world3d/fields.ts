import { rand, smooth, type Rgb } from "./build";
import { BUTTER, CLOVER, CORN, COSMOS, COSMOS_W, DAISY, EAR, FINE, LACE, POPPY, SPIKE, TURF, WILD, field, type Species } from "./plants";
import type { Plant, World } from "./scene";

/** Jittered cells: an even cover without rows. */
export function scatter(r: () => number, w: number, h: number, d: number, put: (x: number, y: number) => void) {
  const m = 1.1, nx = Math.ceil((w + 2 * m) / d), ny = Math.ceil((h + m + 1.6) / d);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) put((i + r()) * d - m, (j + r()) * d - 1.6);
}
type Drift = { sp: Species; f: number; o: number; from: number; p: number; low?: boolean };

/** Grass everywhere, taller and wilder toward the rim, with flowers in drifts. The middle, where the dice come to rest, stays the calmest. */
function grassland(drifts: Drift[], o: { wild: number; step: number; lush: boolean; seed: number }): World["plants"] {
  return (w, h, density) => {
    const r = rand(o.seed), out: Plant[] = [], thin = 1 / Math.sqrt(Math.max(0.4, density));
    const rim = (x: number, y: number) => Math.min(1.2, Math.max(0, Math.hypot((x - w / 2) / (w * 0.56), (y - h * 0.48) / (h * 0.56)) - 0.12));
    const tone = (x: number, y: number, s: number): Rgb => { const b = field(x, y, 0.22, 7), k = 0.78 + 0.42 * s; return [k * (0.8 + 0.5 * smooth(0.35, 0.7, b)), k * (0.92 + 0.14 * b), k * (1.05 - 0.4 * smooth(0.35, 0.7, b))]; };
    const add = (sp: Species, x: number, y: number, s: number, x2: Partial<Plant> = {}) => { const seed = r(); out.push({ sp, x, y, s, turn: r() * 6.283, seed, tint: tone(x, y, seed), ...x2 }); };
    scatter(r, w, h, 0.25 * thin, (x, y) => { const q = rim(x, y), c = field(x, y, 0.55, 3); add(field(x, y, 0.8, 9) > 0.55 ? FINE : TURF, x, y, (0.62 + 0.5 * c + 0.25 * q) * (0.9 + 0.25 * r()) * Math.sqrt(thin)); });
    scatter(r, w, h, 0.44 * thin, (x, y) => {
      const q = rim(x, y), c = field(x, y, 0.5, 21);
      if (r() < (q - 0.34) * 1.5 * o.wild * smooth(0.35, 0.6, c)) add(WILD, x, y, 0.62 + 0.42 * r() + 0.15 * q);
      if (r() < (q - 0.42) * 0.4 * o.wild) add(EAR, x, y, 0.8 + 0.25 * r());
    });
    scatter(r, w, h, o.step, (x, y) => {
      const q = rim(x, y);
      for (const d of drifts) {
        const c = field(x, y, d.f, d.o), from = d.from - 0.1 * q, room = d.sp === CLOVER ? 1 : !o.lush ? 0.25 + 0.9 * q : (d.low ? 1.05 : 1.35) * smooth(d.low ? 0.24 : 0.34, d.low ? 0.52 : 0.66, q + 0.3 * (field(x, y, 0.8, 5) - 0.5));
        if (c > from && r() < d.p * smooth(from, d.from + 0.22, c) * room) {
          const v = 0.88 + 0.24 * r(), flower = d.sp !== CLOVER;
          add(d.sp, x, y, 0.85 + 0.35 * r(), flower ? { tint: [v, v * (0.94 + 0.1 * r()), v * (0.94 + 0.12 * r())], open: r() < 0.24 ? 0.12 + 0.3 * r() : 0.8 + 0.2 * r() } : {});
          break;
        }
      }
    });
    return out;
  };
}
const day = { ground: [[0.03, 0.022, 0.012], [0.07, 0.055, 0.025], [0.11, 0.1, 0.04]] as [Rgb, Rgb, Rgb], sun: [3.1, 2.75, 2.15] as Rgb, sky: [0.42, 0.56, 0.78] as Rgb, bounce: [0.12, 0.17, 0.06] as Rgb, place: 0 as const, grow: [0.1, 0.16, 0.04] as Rgb, motes: { n: 26, c: [0.7, 0.66, 0.5] as Rgb } };

export const MEADOW_WORLD: World = {
  id: "board.meadow.r3", creatures: "meadow", ...day, exposure: 0.6, wind: 1,
  plants: grassland([
    { sp: DAISY, f: 0.45, o: 40, from: 0.66, p: 0.34 }, { sp: BUTTER, f: 0.5, o: 51, from: 0.62, p: 0.42 }, { sp: CORN, f: 0.6, o: 62, from: 0.74, p: 0.28 },
    { sp: LACE, f: 0.5, o: 73, from: 0.7, p: 0.24 }, { sp: CLOVER, f: 0.6, o: 84, from: 0.56, p: 0.95 },
  ], { wild: 1, step: 0.3, lush: false, seed: 7 }),
};
export const FLOWER_WORLD: World = {
  id: "board.flower_field.r3", creatures: "flowers", ...day, exposure: 0.52, wind: 0.8, calm: 0.2,
  plants: grassland([
    { sp: POPPY, f: 0.42, o: 12, from: 0.6, p: 0.27 }, { sp: COSMOS, f: 0.45, o: 23, from: 0.6, p: 0.3 }, { sp: SPIKE, f: 0.5, o: 34, from: 0.58, p: 0.62 }, { sp: COSMOS_W, f: 0.55, o: 91, from: 0.68, p: 0.26 },
    { sp: DAISY, f: 0.5, o: 40, from: 0.58, p: 0.5, low: true }, { sp: CORN, f: 0.6, o: 62, from: 0.62, p: 0.5, low: true }, { sp: BUTTER, f: 0.55, o: 51, from: 0.58, p: 0.6, low: true },
    { sp: LACE, f: 0.5, o: 73, from: 0.62, p: 0.34 }, { sp: CLOVER, f: 0.6, o: 84, from: 0.46, p: 0.95 },
  ], { wild: 0.55, step: 0.28, lush: true, seed: 7 }),
};
