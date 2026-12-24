import type { NextBoard } from "../index";
import { CourtScene } from "./scene";

/** The boards the OWNER chose on 12-24 (heaven as the lying door, hell as the keep over the lava), on the game's own board engine. In the lab until their speed on real phones is known. */
/** Fine gold lines beside sharp dice: up to two pixels per CSS pixel on the best tier. The place itself is drawn less often, and with fewer pixels, on the lower ones (see scene.ts). */
const density = (tier: number, dpr: number) => (tier === 0 ? Math.min(2, Math.max(1.25, dpr)) : tier === 1 ? 1.25 : 1);
export const COURT_BOARDS: NextBoard[] = [
  { id: "board.heaven.r7", factory: () => new CourtScene("board.heaven.r7", "heaven"), density },
  { id: "board.hell.r7", factory: () => new CourtScene("board.hell.r7", "hell"), density },
];
