import { afterEach, describe, expect, it, vi } from "vitest";
import { NEXT_BOARD_RETRY_MS, clearNextBoardFailure, isTransientBoardFailure, markNextBoardFailed, nextBoardFailed } from "../src/play/next-board-rollout";

/** OWNER-FEEDBACK-1216 §3: a context the browser took away must not leave a board on the static fallback for the rest of the session. */
describe("WebGL2 board failures", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearNextBoardFailure("board.t1");
    clearNextBoardFailure("board.t2");
  });
  it("tells a lost or refused context from a device limit", () => {
    expect(isTransientBoardFailure("The graphics context was lost.")).toBe(true);
    expect(isTransientBoardFailure("The WebGL2 context could not be created.")).toBe(true);
    expect(isTransientBoardFailure("software-renderer")).toBe(false);
    expect(isTransientBoardFailure("Float render targets (EXT_color_buffer_float) are not available.")).toBe(false);
    expect(isTransientBoardFailure("WebGL2 is not available.")).toBe(false);
    expect(isTransientBoardFailure("Shader compile failed")).toBe(false);
  });
  it("a lost context ends after the retry window; a device limit stays for the tab", () => {
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    markNextBoardFailed("board.t1", "The graphics context was lost.");
    markNextBoardFailed("board.t2", "software-renderer");
    expect(nextBoardFailed("board.t1")).toBe(true);
    now += NEXT_BOARD_RETRY_MS + 1;
    expect(nextBoardFailed("board.t1")).toBe(false);
    expect(nextBoardFailed("board.t2")).toBe(true);
  });
});
