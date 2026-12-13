/**
 * CELESTIAL-INFERNAL-2: layout and palettes of the second-pass boards. x is a fraction of the half width (see halfWidth in ../celestial/layout.ts), y runs
 * from the bottom (0) to the top (1), sizes are tray heights. The same numbers feed the GLSL constants and the Canvas2D twin's overlay positions.
 */
export const FL2 = 0.36;            // the far edge of the terrace floor (the balustrade stands here)
export const HZ2 = 0.5;             // the top of the cloud sea
export type Isle2 = { x: number; y: number; s: number; seed: number; tree: number; garden: number; fall: number };
/** Back to front. tree: x of a tree on the cap (9 = none); garden: 1 pavilion, 2 hedges and arch; fall: a waterfall leaves the left lip. */
export const HEAVEN2_ISLES: Isle2[] = [
  { x: 0.7, y: 0.9, s: 0.06, seed: 1.3, tree: 9, garden: 0, fall: 0 },
  { x: 0.02, y: 0.95, s: 0.05, seed: 5.2, tree: 0.1, garden: 0, fall: 0 },
  { x: -0.93, y: 0.76, s: 0.17, seed: 4.1, tree: 0.3, garden: 2, fall: 0 },
  { x: 0.24, y: 0.8, s: 0.1, seed: 7.7, tree: 9, garden: 1, fall: 0 },
  { x: 0.86, y: 0.7, s: 0.21, seed: 2.9, tree: -0.4, garden: 0, fall: 1 },
];
/** The hero building: centre x, base y, scale. */
export const HEAVEN2_HERO: [number, number, number] = [-0.3, FL2 + 0.012, 0.19];
/** Direction A (noon) and B (dusk): the sun and the palette. Colours as sRGB hex. */
export const HEAVEN2 = {
  sun: [[0.55, 0.8], [0.5, 0.6]] as [number, number][],
  pal: [
    { top: "#3566c8", mid: "#86c4f2", low: "#fde8b0", cloudS: "#8aa0d8", cloudM: "#c8d9f6", cloudL: "#ffffff", gold: "#ffd46a", marS: "#b4b7dc", marM: "#d6d8ee", marL: "#faf2e4", marG: "#ffffff", ink: "#4a4a82", deep: "#6a6aa0", rockS: "#6e5266", rockM: "#b08e7c", rockL: "#ead0a8", grassS: "#3d8a4a", grassM: "#69bf57", grassL: "#b4e46a" },
    { top: "#2d2470", mid: "#c9628c", low: "#ffb46c", cloudS: "#7c5a9e", cloudM: "#e49aa8", cloudL: "#ffe3c4", gold: "#ffb347", marS: "#9c7aa8", marM: "#e0b4bc", marL: "#ffe0cc", marG: "#fff4e4", ink: "#4c2c62", deep: "#5a3470", rockS: "#523a5e", rockM: "#8c6676", rockL: "#d6a688", grassS: "#4c7a44", grassM: "#8cae52", grassL: "#d6d070" },
  ],
};

export const HELL2 = {
  /** The eclipse (direction A): x of the half width, y, radius. */
  eclipse: [0.64, 0.78, 0.07] as [number, number, number],
  /** The fortress: centre x, base y, scale. */
  fort: [-0.12, 0.5, 0.15] as [number, number, number],
  pal: [
    { top: "#0a0513", mid: "#2b0d2c", low: "#b02a1c", glow: "#ff5e2c", obsS: "#05030a", obsM: "#140e26", obsL: "#2a2150", obsG: "#6a5aa0", ink: "#020107", ember: "#ff6a2e", crack: "#ff3a1c", seal: "#ffb25a", bone: "#e8dcc6", mist: "#8a1e38", iron: "#3a3552" },
    { top: "#06030e", mid: "#1c0a2e", low: "#7e1636", glow: "#ff4a4a", obsS: "#04020a", obsM: "#110c24", obsL: "#241c48", obsG: "#5a4c96", ink: "#020107", ember: "#ff5a3a", crack: "#ff3a52", seal: "#ffd27a", bone: "#e8dcc6", mist: "#6a1840", iron: "#34304e" },
  ],
};
