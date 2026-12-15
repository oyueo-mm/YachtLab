/**
 * CELESTIAL-INFERNAL-4 (admin-lab comparison proposals "3차 개선안"): layout and palettes of the third-pass heaven and hell boards.
 *
 * The second pass (the product boards) painted solids with ink outlines on a stack of separate layers. This pass drops the outlines and the primitive shapes: one
 * light direction, one depth ordering and one atmosphere (haze by distance) tie every layer to the same space. Three directions per board, picked by the lab
 * as `uVar` 0 / 1 / 2; production never reads them (these boards are not in NEXT_BOARDS and have no rollout, catalogue or shop entry).
 */
export const FL3 = 0.36;            // the edge of the terrace (heaven: where the parapet stands)
export const HZ3 = 0.5;             // the horizon (heaven: the top of the cloud sea; hell: where the ground plane ends)

export type HeavenPal = Record<"top" | "mid" | "low" | "cloudS" | "cloudM" | "cloudL" | "gold" | "marS" | "marM" | "marL" | "haze" | "deep" | "sun", string>;
/** A noon, B dusk, C light breaking through an overcast sky. */
export const HEAVEN3: { sun: [number, number][]; rays: number[]; pal: HeavenPal[] } = {
  sun: [[0.5, 0.8], [0.46, 0.6], [0.4, 0.88]],
  rays: [0.14, 0.24, 0.42],
  pal: [
    { top: "#2b66cc", mid: "#86c0f0", low: "#fdeccb", cloudS: "#93a9d6", cloudM: "#cfdcf4", cloudL: "#ffffff", gold: "#f6c75a", marS: "#aab4d6", marM: "#dcdff0", marL: "#fffaf0", haze: "#cfe3f6", deep: "#5d86c6", sun: "#fff6dc" },
    { top: "#2a2670", mid: "#cf6a90", low: "#ffbe7c", cloudS: "#7c5c9c", cloudM: "#e49cac", cloudL: "#ffe6c8", gold: "#ffb64d", marS: "#9a82aa", marM: "#e6bfc4", marL: "#fff0dc", haze: "#f0b4a4", deep: "#5a3a78", sun: "#fff0d0" },
    { top: "#4d78ac", mid: "#a9c6df", low: "#f1ecdd", cloudS: "#8d9db6", cloudM: "#c6d2e2", cloudL: "#f8f6ee", gold: "#e8c068", marS: "#9fa9c4", marM: "#d6dbe8", marL: "#f6f3ea", haze: "#d3dde8", deep: "#6f8cb4", sun: "#fffbe8" },
  ],
};

export type HellPal = Record<"top" | "mid" | "low" | "glow" | "rockS" | "rockM" | "rockL" | "lava" | "core" | "smoke" | "ash" | "gold", string>;
/** A lava canyon, B caldera, C ashen smoke. lava: how much of the ground is molten; smoke: density of the plumes; glow: the horizon's red. */
export const HELL3: { lava: number[]; smoke: number[]; glow: number[]; pal: HellPal[] } = {
  lava: [1, 1.6, 0.55],
  smoke: [0.9, 1.1, 1.5],
  glow: [1, 1.3, 0.7],
  pal: [
    { top: "#0d0612", mid: "#3a0f1c", low: "#c2381a", glow: "#ff6a2a", rockS: "#0c0809", rockM: "#2a1e1f", rockL: "#6a4a42", lava: "#ff4a14", core: "#ffd070", smoke: "#2a1a1c", ash: "#9a8a84", gold: "#ffd88a" },
    { top: "#12060e", mid: "#4a1214", low: "#e04a16", glow: "#ff8a2a", rockS: "#0e0808", rockM: "#2e2020", rockL: "#7a5444", lava: "#ff5a10", core: "#ffe08a", smoke: "#2e1a18", ash: "#a8968a", gold: "#ffd88a" },
    { top: "#0a0812", mid: "#241830", low: "#7a2a30", glow: "#e0562a", rockS: "#0a080c", rockM: "#241e26", rockL: "#58484e", lava: "#ff4a22", core: "#ffc070", smoke: "#1e1620", ash: "#8c8490", gold: "#ffd88a" },
  ],
};
