import type { DiceLook } from "../dice-look";

/**
 * Which dice are drawn with the baked materials of material.ts in the game (GRAPHICS-METHOD-1, D-1712). Presentation only: values, physics,
 * prices and ownership never look at this file.
 *
 * Left out on purpose, because the painted die still reads better at table size: pastel_lavender.
 *
 * To go back to the painted dice, empty NEXT_DICE_ROLLOUT (all of them) or take one name out. Anything that goes wrong at run time (a picture that does not
 * arrive, a shader the device cannot compile) does the same for that die in this tab, and the slowest devices keep the painted dice (table.ts).
 * Browser-local override for checks: localStorage `yachtlab.nextdice` = "off", or "all" (every die that has a material, on a software renderer too).
 */
export const NEXT_DICE_ROLLOUT: ReadonlySet<string> = new Set([
  "classic", "mint", "ink", "sunset", "christmas", "pastel_pink", "pastel_sky", "pastel_lemon",
  "wood_oak", "wood_walnut", "marble_white", "marble_black", "frost", "glass_blue", "silver", "bronze",
  "aurora", "lava", "galaxy", "neon_pink", "neon_green", "hologram", "gold", "thunder",
  "sakura", "cookie", "pebble", "brass_parchment", "gold_ruby", "neon_cyan", "sea_pearl", "hell_ember",
  "royal", "carbon", "ruby", "sapphire", "emerald", "glass_amber", "pastel_peach", "flower", "meadow", "abyss", "pixel_cube", "ink_hanji", "heaven_wing",
]);

/** A look reaches the table without its item id (at Lv.1, and from another player), so a die is recognised by its face and pip colours, which no two dice share. */
export const LOOK_OF: Record<string, string> = {
  classic: "#ffffff#202020",
  mint: "#dff5ec#123d31",
  ink: "#2b2b2e#f6f6f6",
  sunset: "#ffe2c8#7a2310",
  royal: "#1d2a5c#f3d36b",
  christmas: "#12503b#ffe6a0",
  pastel_pink: "#ffe3ec#7a2346",
  pastel_sky: "#e1f1ff#1d3f66",
  pastel_lemon: "#fff8d6#5c4a00",
  pastel_lavender: "#efe6ff#3d2470",
  pastel_peach: "#ffeadb#6b2c0c",
  wood_oak: "#d9b27c#2b1a08",
  wood_walnut: "#7b5233#fff3e0",
  marble_white: "#f4f4f2#1e1e1e",
  marble_black: "#232325#f2f2f2",
  frost: "#e8f6ff#0e3954",
  carbon: "#2a2c30#e9ecef",
  ruby: "#b3122e#fff0f2",
  sapphire: "#1740a6#eef3ff",
  emerald: "#0f7a4f#eafff4",
  glass_blue: "#cfe6ff#082a52",
  glass_amber: "#ffd9a0#3f2200",
  silver: "#d7dbe0#0a0a0a",
  bronze: "#b5763c#0a0a0a",
  aurora: "#10233a#f2fffb",
  lava: "#2a0d07#ffe9d6",
  galaxy: "#120f2e#f6f2ff",
  neon_pink: "#16111c#ff7ad9",
  neon_green: "#0e1612#7dffb0",
  hologram: "#f2f4ff#22114d",
  gold: "#e6b93d#0a0a0a",
  thunder: "#151a33#f4f7ff",
  meadow: "#cfe8a6#1f3a12",
  flower: "#fff6ec#4a2433",
  sakura: "#ffe8ef#5a2236",
  abyss: "#06182a#d8fffb",
  cookie: "#ffe7d2#4a2616",
  pebble: "#66645b#f6f3ea",
  pixel_cube: "#0a0e1f#35f0ff",
  brass_parchment: "#e6d3a3#5a3a12",
  ink_hanji: "#f6f2e7#15120f",
  gold_ruby: "#e0b030#3d0210",
  neon_cyan: "#0b1620#6ff3ff",
  sea_pearl: "#f3fbfa#0f6f86",
  heaven_wing: "#f3eee0#3a2f10",
  hell_ember: "#0d0912#ffb25a",
};
const BY_LOOK = new Map(Object.entries(LOOK_OF).map(([name, k]) => [k, name]));

export type NextDieRef = { name: string; level: number };
const failed = new Set<string>();
const override = (): string => {
  try { return localStorage.getItem("yachtlab.nextdice") ?? ""; } catch { return ""; }
};
/** The "all" override also lets a software renderer draw the baked dice (CI and local checks have no GPU). */
export const nextDiceForced = () => override() === "all";

export function nextDieOf(look: DiceLook): NextDieRef | null {
  const name = BY_LOOK.get(look.face + look.pip);
  if (!name || failed.has(name)) return null;
  const o = override();
  if (o === "off" || (o !== "all" && !NEXT_DICE_ROLLOUT.has(name))) return null;
  return { name, level: look.fx ? Math.max(1, Math.min(3, look.fxLevel ?? 1)) : 1 };
}
export function markNextDieFailed(name: string, why: unknown) {
  failed.add(name);
  console.warn(`dice: ${name} falls back to the painted look`, why);
}
