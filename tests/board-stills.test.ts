import { describe, expect, it } from "vitest";
import { BOARD_STILL_H, BOARD_STILL_W, boardStillKey, hasBoardStill } from "../src/play/board-stills";
import { stillName } from "../src/dice3d/static-stills";
import { NEXT_BOARD_SCENES } from "../src/play/next-board-rollout";

/** ART-NEXT-GENERATION-1 §5.3 (D-1322): build-time board stills share the dice stills channel; names must be unique and tied to the board id and size. */
describe("board stills", () => {
  it("every redrawn board has its own still name, distinct from the others", () => {
    const names = NEXT_BOARD_SCENES.map((id) => stillName(boardStillKey(id)));
    expect(new Set(names).size).toBe(NEXT_BOARD_SCENES.length);
    expect(NEXT_BOARD_SCENES.length).toBeGreaterThan(30);
  });
  it("the key names the board, the level and the size, so a changed size or revision finds no old file", () => {
    expect(boardStillKey("board.ocean")).toBe(`board:board.ocean:lv1:${BOARD_STILL_W}x${BOARD_STILL_H}:r3`);
    expect(hasBoardStill("board.ocean")).toBe(true);
    expect(hasBoardStill("board.felt_default")).toBe(false);
    expect(hasBoardStill(null)).toBe(false);
  });
});
