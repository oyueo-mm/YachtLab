import type { NextBoard } from "./index";
import { CELESTIAL_BOARDS } from "./celestial";
import { CELESTIAL2_BOARDS } from "./celestial2";

/**
 * Admin-lab prototypes of new board themes (CELESTIAL-INFERNAL-1: heaven, hell). Kept out of scenes/index.ts on purpose: only the lab
 * (src/lab/nextgfx, loaded lazily behind the "켜기" button) imports this file, so the game's board chunk does not carry their shaders.
 * Never part of NEXT_BOARDS (no catalogue entry, no rollout, no shop).
 */
export const LAB_PROTOTYPE_BOARDS: NextBoard[] = [...CELESTIAL_BOARDS, ...CELESTIAL2_BOARDS];
