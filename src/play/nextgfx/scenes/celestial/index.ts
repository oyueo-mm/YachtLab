import type { NextBoard } from "../index";
import { heavenScene } from "./heaven";
import { hellScene } from "./hell";

/**
 * CELESTIAL-INFERNAL-1: the first-pass prototypes (heaven, hell), kept in the admin lab only as ".v1" comparison drafts. They are NOT in NEXT_BOARDS, the rollout list or any catalogue: the game cannot mount, equip,
 * sell or draw them. The admin lab lists them after the comparison drafts (src/lab/nextgfx).
 */
export const CELESTIAL_BOARDS: NextBoard[] = [
  { id: "board.heaven.v1", factory: heavenScene },
  { id: "board.hell.v1", factory: hellScene },
];
