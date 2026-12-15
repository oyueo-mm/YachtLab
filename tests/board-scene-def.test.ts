import { describe, expect, it } from "vitest";
import { baseArtworkId, hasBaseScene, hasNextScene } from "../src/play/board-scene-def";
import { NEXT_BOARD_ROLLOUT, NEXT_BOARD_SCENES } from "../src/play/next-board-rollout";
import { isArtBoard } from "../src/play/board-art";
import { BOARD_FX } from "../src/board-fx";
import { BOARD_FX_TEXT } from "../src/fx-texts";

/** ART-RESET-1: Lv.1 must mount the same base scene as Lv.2/3 for every board that has one (the layer was gated on isArtBoard, 8 of 35 boards). */
describe("board base scene definition", () => {
  it("every WebGL2 board and every art board has a base scene, with one artwork id for all levels", () => {
    for (const id of NEXT_BOARD_SCENES) {
      expect(hasNextScene(id), id).toBe(true);
      expect(hasBaseScene(id), id).toBe(true);
      expect(baseArtworkId(id), id).toBe(id);
    }
    expect(NEXT_BOARD_SCENES.length).toBe(37); // CELESTIAL-INFERNAL-3: + 천국, 지옥
    for (const id of NEXT_BOARD_ROLLOUT) expect(hasBaseScene(id), id).toBe(true);
    expect(hasBaseScene("board.deep_sea") && isArtBoard("board.deep_sea")).toBe(true);
  });
  it("every board with a base scene also has the effect profile and text the layer needs at Lv.1", () => {
    for (const id of NEXT_BOARD_SCENES) {
      expect(BOARD_FX[id], id).toBeTruthy();
      expect(BOARD_FX_TEXT[id], id).toBeTruthy();
    }
  });
  it("a board without a scene has none", () => {
    expect(hasBaseScene("board.unknown")).toBe(false);
    expect(hasBaseScene(null)).toBe(false);
    expect(baseArtworkId(undefined)).toBeNull();
  });
});
