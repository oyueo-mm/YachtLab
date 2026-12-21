import type { NextBoard } from "../index";
import { heaven2GradeScene } from "../celestial2/heaven2";
import { hell2GradeScene } from "../celestial2/hell2";
import { HEAVEN_GRADE, HELL_GRADE } from "./grade4";

/**
 * CELESTIAL-INFERNAL-6: light / material / depth candidates on the PRODUCT pictures of the heaven and hell boards ("board.heaven.r4", "board.hell.r4").
 * Lab only (see lab-prototypes.ts): never in NEXT_BOARDS, no rollout, no catalogue entry. Variant 0 is the product look itself, 1..3 the three candidates.
 */
export const CELESTIAL4_BOARDS: NextBoard[] = [
  { id: "board.heaven.r4", factory: () => heaven2GradeScene("board.heaven.r4", HEAVEN_GRADE) },
  { id: "board.hell.r4", factory: () => hell2GradeScene("board.hell.r4", HELL_GRADE) },
];
