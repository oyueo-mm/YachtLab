import type { NextBoard } from "../index";
import { FLOWER_WORLD, MEADOW_WORLD } from "./fields";
import { VOLCANO_WORLD } from "./fire";
import { DESERT_WORLD, ICE_WORLD } from "./extremes";
import { INK_WORLD } from "./brush";
import { VAULT_WORLD } from "./hoard";
import { CAFE_WORLD, XMAS_WORLD } from "./table";
import { STORM_WORLD } from "./quay";
import { WORK_WORLDS } from "./works";
import { MADE_WORLDS } from "./made";
import { AURORA_WORLD, SPACE_WORLD } from "./night";
import { SAKURA_WORLD } from "./garden";
import { OCEAN_WORLD } from "./shore";
import { WorldScene, type World } from "./scene";
import { DEEP_WORLD, FOREST_WORLD } from "./wilds";

/**
 * Fine lines (grass, stitches, engraving) go soft below the screen's own pixels, and a phone's tray is small, so these boards draw at up to two pixels per CSS
 * pixel; the lower effect tiers give that up first.
 */
const density = (tier: number, dpr: number) => [Math.max(1.25, dpr), Math.min(dpr, 1.5), Math.min(dpr, 1.25)][tier] ?? 1;
/** NATURE-WORLD-1: every board made as a real-time 3D place. Their ids carry ".r3", the third pass of the board. */
const ALL: World[] = [MEADOW_WORLD, FLOWER_WORLD, FOREST_WORLD, DEEP_WORLD, OCEAN_WORLD, VOLCANO_WORLD, ICE_WORLD, DESERT_WORLD, SAKURA_WORLD, AURORA_WORLD, SPACE_WORLD, INK_WORLD, VAULT_WORLD, CAFE_WORLD, XMAS_WORLD, STORM_WORLD, ...MADE_WORLDS, ...WORK_WORLDS];
/** Not good enough yet (independent review of 12-24, D-1733): these two stay in the lab next to the scenes the game keeps. */
const HELD = new Set(["board.bronze_plate.r3", "board.neon_grid.r3"]);
/** The boards of the game (D-1734), under the ids of the catalogue. */
export const WORLD_BOARDS: NextBoard[] = ALL.filter((w) => !HELD.has(w.id)).map((w) => { const id = w.id.replace(/\.r3$/, ""), world = { ...w, id }; return { id, density, factory: () => new WorldScene(world) }; });
/** Lab only (see lab-prototypes.ts). */
export const HELD_WORLD_BOARDS: NextBoard[] = ALL.filter((w) => HELD.has(w.id)).map((w) => ({ id: w.id, density, factory: () => new WorldScene(w) }));
