import type { NextBoard } from "../index";
import { heaven3Scene } from "./heaven3";
import { hell3Scene } from "./hell3";

/** CELESTIAL-INFERNAL-4: the third-pass comparison proposals of the heaven and hell boards. Lab only (see lab-prototypes.ts): never in NEXT_BOARDS, no rollout, no catalogue entry. */
export const CELESTIAL3_BOARDS: NextBoard[] = [
  { id: "board.heaven.r3", factory: heaven3Scene },
  { id: "board.hell.r3", factory: hell3Scene },
];
