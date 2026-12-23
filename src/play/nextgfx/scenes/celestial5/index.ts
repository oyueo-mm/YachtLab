import type { NextBoard } from "../index";
import { heaven5Scene } from "./heaven5";
import { hell5Scene } from "./hell5";

/**
 * CELESTIAL-INFERNAL-7: the heaven and hell boards redrawn from nothing ("board.heaven.r5", "board.hell.r5"): a new composition, new forms and new detail,
 * not the product picture regraded and not a variant of the second or third proposal. Lab only (see lab-prototypes.ts): never in NEXT_BOARDS, no rollout,
 * no catalogue entry, no Canvas2D fallback until the OWNER picks one.
 */
export const CELESTIAL5_BOARDS: NextBoard[] = [
  { id: "board.heaven.r5", factory: () => heaven5Scene("board.heaven.r5") },
  { id: "board.hell.r5", factory: () => hell5Scene("board.hell.r5") },
];
