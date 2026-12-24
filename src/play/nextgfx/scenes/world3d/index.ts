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
import { deepDensity, worldDensity } from "./start";
import { DEEP_WORLD, FOREST_WORLD } from "./wilds";

/** NATURE-WORLD-1: every board made as a real-time 3D place. Their ids carry ".r3", the third pass of the board. */
const ALL: World[] = [MEADOW_WORLD, FLOWER_WORLD, FOREST_WORLD, DEEP_WORLD, OCEAN_WORLD, VOLCANO_WORLD, ICE_WORLD, DESERT_WORLD, SAKURA_WORLD, AURORA_WORLD, SPACE_WORLD, INK_WORLD, VAULT_WORLD, CAFE_WORLD, XMAS_WORLD, STORM_WORLD, ...MADE_WORLDS, ...WORK_WORLDS];
/** In the lab next to the scenes the game draws: two did not pass the review (D-1733); for the other five the OWNER liked the earlier picture better, or found the new one unpleasant (D-1735). */
const HELD = new Set(["bronze_plate", "neon_grid", "space", "aurora", "arcade_screen", "volcano", "gold_table"].map((id) => `board.${id}.r3`));
/** The boards of the game (D-1734), under the ids of the catalogue. */
export const WORLD_BOARDS: NextBoard[] = ALL.filter((w) => !HELD.has(w.id)).map((w) => { const id = w.id.replace(/\.r3$/, ""), world = { ...w, id }; return { id, density: w === DEEP_WORLD ? deepDensity : worldDensity, factory: () => new WorldScene(world) }; });
/** Lab only (see lab-prototypes.ts). */
export const HELD_WORLD_BOARDS: NextBoard[] = ALL.filter((w) => HELD.has(w.id)).map((w) => ({ id: w.id, density: worldDensity, factory: () => new WorldScene(w) }));
