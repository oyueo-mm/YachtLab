import { describe, expect, it } from "vitest";
import { restFrameMs } from "../src/play/next-board-rest";

describe("resting frame rate of the heavy boards", () => {
  it("lowers only the three heavy boards, and only once the effect tier is down", () => {
    for (const id of ["board.aurora", "board.ocean", "board.deep_sea"]) {
      expect(restFrameMs(id, 0)).toBe(0);
      expect(restFrameMs(id, 1)).toBeCloseTo(1000 / 30);
      expect(restFrameMs(id, 2)).toBeCloseTo(1000 / 30);
    }
    expect(restFrameMs("board.meadow", 2)).toBe(0);
  });
});
