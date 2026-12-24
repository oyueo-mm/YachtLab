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

/** NATURE-WORLD-1: the boards as real-time 3D places. Lab only (see lab-prototypes.ts): never in NEXT_BOARDS, no rollout, no catalogue entry. */
export const WORLD_BOARDS: NextBoard[] = [MEADOW_WORLD, FLOWER_WORLD, FOREST_WORLD, DEEP_WORLD, OCEAN_WORLD, VOLCANO_WORLD, ICE_WORLD, DESERT_WORLD, SAKURA_WORLD, AURORA_WORLD, SPACE_WORLD, INK_WORLD, VAULT_WORLD, CAFE_WORLD, XMAS_WORLD, STORM_WORLD, ...MADE_WORLDS, ...WORK_WORLDS].map((w: World) => ({ id: w.id, factory: () => new WorldScene(w) }));
