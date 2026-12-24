import type { SynergyKind } from "../../economy/live/collections";

/** How the dice are joined once they rest: a cord with a lit side and a shadow side, or nothing (the pieces alone make the line). */
type Cord = { dark: string; mid: string; light: string; w: number; dash?: [number, number] };
/** Where a piece goes when its time is over: carried off by the wind, up like a bubble, or simply gone. */
type Exit = "wind" | "rise" | "fade";
export type PropTheme = { form: "props"; art: string; /** rows of the sheet along the path / along the link */ rows: number[]; link: number[]; size: number; /** pieces that are small beside the others */ small?: Record<number, number>; step: number; exit: Exit; cord?: Cord; glow?: string; /** never turned: pixels stay on their grid */ grid?: boolean; furrow?: boolean; /** the cord is drawn along the way too: a course on a chart */ trace?: boolean; /** the cord runs like a crack / nothing hangs on it */ crack?: boolean; bare?: boolean };
export type LightTheme = { form: "bolt" | "molten" | "fissure" | "stars" | "curtain" | "tube" | "brush"; colors: [string, string, string] };
export type Theme = PropTheme | LightTheme;

const VINE: Cord = { dark: "#24481c", mid: "#4f8a34", light: "#a5d774", w: 0.11 };
const props = (art: string, rows: number[], size: number, step: number, exit: Exit, more: Partial<PropTheme> = {}): PropTheme => ({ form: "props", art, rows, link: rows, size, step, exit, ...more });

export const THEMES: Record<SynergyKind, Theme> = {
  meadow: props("daisy", [2, 0, 1, 2, 1, 0], 1.0, 0.95, "fade", { cord: VINE }),
  bloom: props("bloom", [0, 1, 2], 1, 1.05, "fade", { cord: VINE }),
  sakura: props("sakura", [0, 1], 0.86, 1.0, "wind", { cord: { dark: "#3a231c", mid: "#6b4434", light: "#b98a70", w: 0.12 } }),
  forest: props("forest", [0, 1, 0, 2, 1, 3], 0.95, 1.0, "wind", { link: [1, 1, 2, 1, 3], cord: { dark: "#2c1d10", mid: "#6a4826", light: "#b08850", w: 0.13 } }),
  sea: props("shell", [0, 3, 2, 1], 0.9, 1.25, "fade", { link: [3], small: { 3: 0.56 }, cord: { dark: "#3e6a74", mid: "#cfe9e6", light: "#ffffff", w: 0.045 } }),
  abyss: props("shell", [4, 4, 1], 0.8, 1.35, "rise", { link: [4], small: { 4: 0.6 }, glow: "#3fe0d0", cord: { dark: "#0c5a66", mid: "#4fd8d0", light: "#d8fffa", w: 0.10 } }),
  zen: props("pebble", [0, 1, 2], 0.72, 1.7, "fade", { link: [0, 1, 2, 1], furrow: true }),
  cafe: props("sweet", [3, 2, 0, 3, 1], 0.95, 1.2, "fade", { cord: { dark: "#a83a63", mid: "#ff8fb4", light: "#ffe3ec", w: 0.12 } }),
  arcade: props("voxel", [0], 0.7, 2.0, "rise", { link: [0], grid: true, glow: "#35f0ff" }),
  nautical: props("voyage", [0], 1.1, 7, "fade", { trace: true, link: [1], cord: { dark: "#3a1c0a", mid: "#6e3c1a", light: "#b57a48", w: 0.12, dash: [0.36, 0.24] } }),
  frost: props("ice", [0], 0.9, 1.35, "fade", { glow: "#bfe9ff", crack: true, cord: { dark: "#3f8fc4", mid: "#dff6ff", light: "#ffffff", w: 0.075 } }),
  christmas: props("xmas", [0, 1, 2, 3], 0.86, 1.05, "fade", { link: [0, 1, 2], glow: "#ffd27a", cord: { dark: "#0f2f1b", mid: "#2c6b3e", light: "#6fb27c", w: 0.08 } }),
  heaven: props("feather", [0, 0, 1], 1.05, 1.0, "wind", { link: [1, 0], glow: "#ffe9a0", cord: { dark: "#a8741c", mid: "#ffd873", light: "#fffbe6", w: 0.05 } }),
  gold: props("gold", [1, 0, 1], 0.8, 1.35, "fade", { small: { 1: 0.8 }, glow: "#ffcf4a", cord: { dark: "#8a4a00", mid: "#f4b52c", light: "#fff3b8", w: 0.08 } }),
  silver: props("silver", [0, 1, 1], 0.82, 1.35, "fade", { link: [0, 1], cord: { dark: "#56636f", mid: "#cbd7e2", light: "#ffffff", w: 0.115 } }),
  bronze: props("gear", [0, 1], 0.95, 1.9, "fade", { link: [1, 0], small: { 1: 0.66 }, cord: { dark: "#3a1c0a", mid: "#8e5426", light: "#d99a5c", w: 0.10 } }),
  marble: props("marble", [1, 0], 0.78, 1.5, "fade", { cord: { dark: "#8a5a14", mid: "#dca63a", light: "#fff0b4", w: 0.09 }, crack: true, bare: true }),
  lightning: { form: "bolt", colors: ["#ffffff", "#a9c6ff", "#4a6cff"] },
  lava: { form: "molten", colors: ["#fff0b8", "#ff8a1e", "#c42a06"] },
  hell: { form: "fissure", colors: ["#ffd45e", "#ff6a10", "#c01e06"] },
  cosmos: { form: "stars", colors: ["#fff6dc", "#b48cff", "#4a5cff"] },
  aurora: { form: "curtain", colors: ["#8dffd0", "#38d8c8", "#9a6cff"] },
  neon: { form: "tube", colors: ["#ffffff", "#ff3fc4", "#22d3ff"] },
  ink: { form: "brush", colors: ["#15120f", "#2c2723", "#5a534c"] },
};
