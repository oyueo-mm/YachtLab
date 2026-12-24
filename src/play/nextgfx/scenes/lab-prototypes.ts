import type { NextBoard } from "./index";
import { CELESTIAL_BOARDS } from "./celestial";
import { CELESTIAL3_BOARDS } from "./celestial3";
import { CELESTIAL4_BOARDS } from "./celestial4";
import { CELESTIAL5_BOARDS } from "./celestial5";
import { WORLD_BOARDS } from "./world3d";
import { COURT_BOARDS } from "./courts";

/**
 * Admin-lab drafts of the heaven and hell boards (CELESTIAL-INFERNAL-1): the first pass, kept as ".v1" comparison drafts next to the product boards
 * (CELESTIAL-INFERNAL-3 made the second pass the product, see scenes/celestial2 and NEXT_BOARDS). Kept out of scenes/index.ts on purpose: only the lab
 * (src/lab/nextgfx, loaded lazily behind the "켜기" button) imports this file, so the game's board chunk does not carry the first-pass shaders.
 * Never part of NEXT_BOARDS (no catalogue entry, no rollout, no shop).
 */
export const LAB_PROTOTYPE_BOARDS: NextBoard[] = [...CELESTIAL_BOARDS];
/**
 * CELESTIAL-INFERNAL-4: the third-pass improvement proposals for the product boards "천국" and "지옥" (".r3"), shown next to them in the lab for comparison.
 * The product boards stay as they are until the OWNER chooses a proposal (then a separate decision swaps it in and adds its build-time still).
 * CELESTIAL-INFERNAL-6 adds ".r4": light / material / depth candidates on the product pictures themselves (variant 0 = the product look). Same rule as the drafts: only the lab imports this file; never part of NEXT_BOARDS, the rollout, the catalogue or the shop.
 */
export const LAB_PROPOSAL_BOARDS: NextBoard[] = [...CELESTIAL3_BOARDS, ...CELESTIAL4_BOARDS, ...CELESTIAL5_BOARDS];
/** NATURE-WORLD-1: the meadow, flower field, forest and deep sea as real-time 3D places, next to the boards in use. Same rule: only the lab imports this file. */
export const LAB_WORLD_BOARDS: NextBoard[] = WORLD_BOARDS;
/** CELESTIAL-INFERNAL-9: the heaven and hell boards the OWNER chose on 12-24, drawn by the game's own runtime. In the lab until their speed on real phones is known. */
export const LAB_COURT_BOARDS: NextBoard[] = COURT_BOARDS;
