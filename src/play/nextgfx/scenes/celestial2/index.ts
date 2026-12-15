import type { NextBoard } from "../index";
import { heaven2Scene } from "./heaven2";
import { hell2Scene } from "./hell2";

/** CELESTIAL-INFERNAL-2: the second-pass boards: the product boards "천국" and "지옥" (CELESTIAL-INFERNAL-3, A direction = variant 0; variant 1 stays lab-only). */
export const CELESTIAL2_BOARDS: NextBoard[] = [
  { id: "board.heaven", factory: heaven2Scene },
  { id: "board.hell", factory: hell2Scene },
];
