import type { NextBoard } from "../index";
import { getSettings } from "../../../../settings";
import { modestDevice } from "../../../../fx-quality";
import { CourtScene } from "./scene";
import type { Step } from "./scene";

/** The boards the OWNER chose on 12-24 (heaven as the lying door, hell as the keep over the lava), on the game's own board engine (D-1693, product since D-1694). */

/**
 * Phones and small computers begin on the light side, because nobody has measured the boards on a real phone yet: the place thirty times a second at most and up to 1.5 pixels
 * per CSS pixel. That is less work than the boards these replaced. A player who asks for the high effect quality gets all of it.
 */
export const courtCap = (light: boolean): { least: Step; px: number } => (light ? { least: 1, px: 1.5 } : { least: 0, px: 2 });
const cap = () => courtCap(modestDevice() && getSettings().fxQuality !== "high");
/** Fine gold lines beside sharp dice: up to two pixels per CSS pixel on the best tier. The place itself is drawn less often, and with fewer pixels, on the lower ones (see scene.ts). */
export const courtDensity = (tier: number, dpr: number, px: number) => (tier === 0 ? Math.min(px, Math.max(1.25, dpr)) : tier === 1 ? 1.25 : 1);
const density = (tier: number, dpr: number) => courtDensity(tier, dpr, cap().px);
export const least = () => cap().least;
export const COURT_BOARDS: NextBoard[] = [
  { id: "board.heaven", factory: () => new CourtScene("board.heaven", "heaven", least), density },
  { id: "board.hell", factory: () => new CourtScene("board.hell", "hell", least), density },
];
