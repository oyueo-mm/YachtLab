/**
 * CELESTIAL-INFERNAL-1: the shared layout of the heaven and hell prototype boards.
 *
 * One list of landmarks (islands, spires, chains, the seal) feeds BOTH renderers: the WebGL2 scenes get them as GLSL constants and the Canvas2D fallback
 * (fallback.ts) paints them from the same numbers, so the two always show one composition (a fallback must be the same world, not another picture).
 * Coordinates: x is a fraction of the half width (see halfWidth), y runs from the bottom (0) to the top (1) like the WebGL2 scenes; sizes are in tray heights. Colours are sRGB hex.
 */
/** The floor (marble terrace / obsidian plates) fills the tray below FLOOR_TOP; the world beyond it rises to the horizon. */
export const FLOOR_TOP = 0.38;
export const HORIZON = 0.5;
/** x fractions are of this half width: the tray's own, but never narrower than a phone-portrait tray, so a composition crops instead of collapsing. */
export const halfWidth = (aspect: number) => Math.max(aspect * 0.5, 0.8);

export const hexVec = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
export const glslVec3 = (h: string) => `vec3(${hexVec(h).map((v) => v.toFixed(3)).join(",")})`;
export const glslConst = (name: string, rows: number[][]) =>
  `const vec${rows[0].length} ${name}[${rows.length}] = vec${rows[0].length}[${rows.length}](${rows.map((r) => `vec${r.length}(${r.map((v) => v.toFixed(3)).join(",")})`).join(",")});`;

/* ── heaven ─────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
export type Isle = { x: number; y: number; s: number; seed: number; tree?: number; shrine?: number; fall?: boolean };
/** Back to front. Direction A (noon temple) and direction B (dusk gardens) use the same islands; only the hero building and the light differ. */
export const HEAVEN_ISLES: Isle[] = [
  { x: 0.6, y: 0.87, s: 0.075, seed: 1.3 },
  { x: -0.04, y: 0.92, s: 0.06, seed: 5.2 },
  { x: -0.88, y: 0.76, s: 0.15, seed: 4.1, tree: 0.25 },
  { x: 0.28, y: 0.76, s: 0.115, seed: 7.7, shrine: -0.12 },
  { x: 0.8, y: 0.62, s: 0.19, seed: 2.9, tree: -0.35, fall: true },
];
export const HEAVEN = {
  /** The sun (direction A high and bright on the right, direction B low). */
  sun: [[0.42, 0.66], [0.36, 0.56]] as [number, number][],
  hero: [-0.3, HORIZON - 0.035, 0.21] as [number, number, number],
  sky: [
    { top: "#2b62c8", mid: "#8cc2f4", low: "#fff0b8", cloudLit: "#fffaf0", cloudShade: "#9fb4dc", gold: "#ffcf5c", stone: "#f6f0e4", shade: "#b4b8d2", grass: "#8fcf6a" },
    { top: "#2a1f66", mid: "#c8648c", low: "#ffb86e", cloudLit: "#ffd8bc", cloudShade: "#7e5a9e", gold: "#ffb347", stone: "#f6dcd6", shade: "#8a6aa4", grass: "#c3c76a" },
  ],
};

/* ── hell ───────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
/** Spires of the fortress on the far ridge: x, height, half width, kind (0 spire, 1 tower with a rose window, 2 buttress wall). */
export const HELL_SPIRES: number[][] = [
  [-0.95, 0.2, 0.05, 0], [-0.78, 0.31, 0.06, 1], [-0.62, 0.17, 0.04, 0], [-0.5, 0.26, 0.085, 2], [-0.36, 0.4, 0.07, 0], [-0.24, 0.5, 0.11, 1],
  [-0.08, 0.34, 0.065, 0], [0.06, 0.24, 0.085, 2], [0.2, 0.37, 0.06, 0], [0.34, 0.27, 0.075, 1], [0.5, 0.2, 0.05, 0], [0.7, 0.3, 0.06, 0], [0.9, 0.18, 0.08, 2],
];
/** The chains: (x0, y0, x1, y1, sag, link size). Colossal links hung from the spires. */
export const HELL_CHAINS: number[][] = [
  [-1.2, 1.0, 1.2, 0.86, 0.2, 0.07],
  [-1.2, 0.72, -0.1, 0.94, 0.14, 0.05],
  [0.1, 0.92, 1.3, 0.66, 0.17, 0.06],
];
export const HELL = {
  /** The dark sun (an eclipse) of direction A, and the seal of direction B. */
  sun: [-0.5, 0.74, 0.085] as [number, number, number],
  /** The seal on the floor: centre x, centre y, radius. */
  seal: [0, 0.2, 0.17] as [number, number, number],
  sky: [
    { top: "#0a0412", mid: "#3a0c26", low: "#d4401f", ember: "#ff7a2e", obsidian: "#14101c", glint: "#7a6aa8", crack: "#ff4a1c", seal: "#ffb25a", bone: "#e8dcc8" },
    { top: "#05020c", mid: "#240a2e", low: "#8a1e3a", ember: "#ff5a3a", obsidian: "#100c1a", glint: "#6a5a9a", crack: "#ff3a48", seal: "#ffd27a", bone: "#e8dcc8" },
  ],
};

/** Names of the two lab directions per theme (the lab shows them as chips; the shaders read them as `uVar` 0 / 1). */
export const DIRECTIONS = {
  "board.heaven": ["A 정오의 대리석 신전", "B 황혼의 공중 정원"],
  "board.hell": ["A 흑요석 요새", "B 봉인의 심연"],
} as const;
