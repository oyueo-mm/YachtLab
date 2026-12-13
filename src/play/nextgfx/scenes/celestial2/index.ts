import type { NextBoard } from "../index";
import { heaven2Scene } from "./heaven2";
import { hell2Scene } from "./hell2";

/** CELESTIAL-INFERNAL-2: the second-pass prototype boards (admin lab only, never in NEXT_BOARDS). */
export const CELESTIAL2_BOARDS: NextBoard[] = [
  { id: "board.heaven2", factory: heaven2Scene },
  { id: "board.hell2", factory: hell2Scene },
];
