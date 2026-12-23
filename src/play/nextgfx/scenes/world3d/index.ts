import type { NextBoard } from "../index";
import { FLOWER_WORLD, MEADOW_WORLD } from "./fields";
import { WorldScene, type World } from "./scene";
import { DEEP_WORLD, FOREST_WORLD } from "./wilds";

/** NATURE-WORLD-1: the nature boards as real-time 3D places. Lab only (see lab-prototypes.ts): never in NEXT_BOARDS, no rollout, no catalogue entry. */
export const WORLD_BOARDS: NextBoard[] = [MEADOW_WORLD, FLOWER_WORLD, FOREST_WORLD, DEEP_WORLD].map((w: World) => ({ id: w.id, factory: () => new WorldScene(w) }));
