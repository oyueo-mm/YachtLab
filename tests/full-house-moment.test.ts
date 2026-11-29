import { describe, expect, it } from "vitest";
import { score } from "../src/engine";
import { fullHouseGroups } from "../src/yacht-moment";

/** NEXT-2 §5 / DAILY-2 audit: the full house picture is built from the very dice the engine scores. */
describe("풀 하우스 연출 묶음", () => {
  it("엔진이 풀 하우스로 점수를 주는 주사위만 3개·2개 묶음이 되고 눈이 일치한다", () => {
    for (let a = 1; a <= 6; a++)
      for (let b = 1; b <= 6; b++) {
        const dice = [a, a, a, b, b];
        const g = fullHouseGroups(dice);
        if (a === b) {
          expect(g).toBeNull(); // five of a kind is a yacht, not a full house (engine: 0)
          expect(score(dice, "full")).toBe(0);
        } else {
          expect(g).toEqual({ triple: a, pair: b });
          expect(score(dice, "full")).toBeGreaterThan(0);
        }
      }
  });
  it("풀 하우스가 아닌 주사위에는 만들지 않는다", () => {
    for (const d of [[1, 2, 3, 4, 5], [2, 2, 2, 2, 3], [1, 1, 2, 2, 3], [4, 4, 4, 5, 6]]) {
      expect(fullHouseGroups(d)).toBeNull();
      expect(score(d, "full")).toBe(0);
    }
    expect(fullHouseGroups([3, 3, 3, 2])).toBeNull();
  });
});
