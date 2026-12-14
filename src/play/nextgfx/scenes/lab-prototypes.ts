import type { NextBoard } from "./index";
import { CELESTIAL_BOARDS } from "./celestial";

/**
 * Admin-lab drafts of the heaven and hell boards (CELESTIAL-INFERNAL-1): the first pass, kept as ".v1" comparison drafts next to the product boards
 * (CELESTIAL-INFERNAL-3 made the second pass the product, see scenes/celestial2 and NEXT_BOARDS). Kept out of scenes/index.ts on purpose: only the lab
 * (src/lab/nextgfx, loaded lazily behind the "켜기" button) imports this file, so the game's board chunk does not carry the first-pass shaders.
 * Never part of NEXT_BOARDS (no catalogue entry, no rollout, no shop).
 */
export const LAB_PROTOTYPE_BOARDS: NextBoard[] = [...CELESTIAL_BOARDS];
