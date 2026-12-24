import { staticStill } from "../dice3d/static-stills";
import { NEXT_BOARD_SCENES } from "./next-board-rollout";

/**
 * ART-NEXT-GENERATION-1 §5.3 (D-1322): shop thumbnails of the redrawn boards made at build time from the real WebGL2 scene (Lv.1 still), through the same
 * stills channel as the dice (D-1281, scripts/perf/build-dice-stills.mjs). A card, a list row and the first frame of an item detail then show the
 * board's current art, never the older CSS picture, and no per-card WebGL context is created. Missing file / no flag / failure → null (the CSS board as before).
 */
export const BOARD_STILL_W = 360;
export const BOARD_STILL_H = 225;
/** Bump when the still's look must be regenerated for the same board id (the name hashes this key, so old files are simply not found). */
const BOARD_STILL_REV = 2;
export const boardStillKey = (id: string) => `board:${id}:lv1:${BOARD_STILL_W}x${BOARD_STILL_H}:r${BOARD_STILL_REV}`;
export const hasBoardStill = (id?: string | null) => !!id && NEXT_BOARD_SCENES.includes(id);

const cache = new Map<string, Promise<string | null>>();
export function boardStillUrl(id?: string | null): Promise<string | null> {
  if (!id || !hasBoardStill(id)) return Promise.resolve(null);
  let p = cache.get(id);
  if (!p) cache.set(id, (p = staticStill(boardStillKey(id))));
  return p;
}
