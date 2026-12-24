import type { NextBoard } from "../index";
import { heaven2Scene } from "./heaven2";
import { hell2Scene } from "./hell2";

/** CELESTIAL-INFERNAL-2: the second pass, the product boards until D-1694 put the courts (scenes/courts) in their place. Kept for the lab as ".v2". */
export const CELESTIAL2_BOARDS: NextBoard[] = [
  { id: "board.heaven.v2", factory: heaven2Scene },
  { id: "board.hell.v2", factory: hell2Scene },
];
