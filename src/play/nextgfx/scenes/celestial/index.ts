import type { NextBoard } from "../index";
import { heavenScene } from "./heaven";
import { hellScene } from "./hell";

/**
 * CELESTIAL-INFERNAL-1: lab-only prototypes (heaven, hell). They are NOT in NEXT_BOARDS, the rollout list or any catalogue: the game cannot mount, equip,
 * sell or draw them. The admin lab lists them after the comparison drafts (src/lab/nextgfx).
 */
export const CELESTIAL_BOARDS: NextBoard[] = [
  { id: "board.heaven", factory: heavenScene },
  { id: "board.hell", factory: hellScene },
];
