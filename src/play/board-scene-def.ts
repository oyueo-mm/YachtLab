import { isArtBoard } from "./board-art/index";
import { NEXT_BOARD_SCENES } from "./next-board-rollout";

/**
 * ART-RESET-1: one definition of "this board has a base scene". A board with a scene shows the same base artwork (same scene, same id) at every
 * level; Lv.2 / Lv.3 only add movement and reactions on top (BoardFxLayer.setLevel). A board is listed when it has a redrawn Canvas2D still life
 * (board-art) or a WebGL2 scene (nextgfx). Before this, Lv.1 mounted nothing for the WebGL2 boards that are not art boards, so Lv.1 showed the CSS
 * floor and Lv.2 swapped in a different background.
 */
export const hasNextScene = (id?: string | null) => !!id && NEXT_BOARD_SCENES.includes(id);
export const hasBaseScene = (id?: string | null) => isArtBoard(id) || hasNextScene(id);
/** The artwork shown at every level of this board. */
export const baseArtworkId = (id?: string | null) => (hasBaseScene(id) ? (id as string) : null);
