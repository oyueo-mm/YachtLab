import { describe, expect, it } from "vitest";
import { score, type Card } from "../src/engine";
import { COMBO_LEVEL, comboOf, smallStraightOf } from "../src/yacht-moment";

/** FX-2: which combo moment a landing plays — built from the very dice the engine scores. */
const dice = (...v: number[]) => v.map((value) => ({ value }));
const all: number[][] = [];
for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) for (let d = 1; d <= 6; d++) for (let e = 1; e <= 6; e++) all.push([a, b, c, d, e]);

describe("족보 자동 연출 선택 (FX-2)", () => {
  it("단계: 요트 5 > 라지 4 > 풀 하우스 3 > 스몰 2", () => {
    expect(COMBO_LEVEL).toEqual({ yacht: 5, large: 4, full: 3, small: 2 });
  });
  it("빈 점수판: 7,776가지 모든 눈에서 엔진이 점수를 주는 가장 센 족보 하나만, 없으면 없음", () => {
    for (const v of all) {
      const got = comboOf(dice(...v), 1)?.kind ?? null;
      const want = (["yacht", "large", "full", "small"] as const).find((c) => score(v, c) > 0) ?? null;
      expect(got, v.join("")).toBe(want);
    }
  });
  it("라지와 스몰이 같이 성립하면 라지", () => {
    expect(comboOf(dice(2, 3, 4, 5, 6), 1)?.kind).toBe("large");
  });
  it("이미 기록한 칸이어도 새 굴림이 실제로 조합을 만족하면 연출한다(점수판 무관)", () => {
    const card: Card = { yacht: 0, full: 0, small: 15, large: 30 };
    expect(comboOf(dice(4, 4, 4, 4, 4), 2, card)?.kind).toBe("yacht");
    expect(comboOf(dice(3, 3, 3, 5, 5), 1, card)?.kind).toBe("full");
    expect(comboOf(dice(1, 2, 3, 4, 6), 1, card)?.kind).toBe("small");
    expect(comboOf(dice(2, 3, 4, 5, 6), 1, card)?.kind).toBe("large");
    expect(comboOf(dice(1, 1, 3, 5, 6), 1, card)).toBeNull();
  });
  it("굴리기 전(rolls 0)에는 없음", () => {
    expect(comboOf(dice(1, 2, 3, 4, 5), 0)).toBeNull();
    expect(comboOf(dice(3, 3, 3, 5, 5), 0)).toBeNull();
  });
  it("같은 조합은 같은 서명(다시 굴려 같은 조합이 나오면 반복하지 않는 기준), 다른 조합은 다른 서명", () => {
    expect(comboOf(dice(1, 2, 3, 4, 6), 1)!.sig).toBe(comboOf(dice(6, 4, 3, 2, 1), 2)!.sig);
    expect(comboOf(dice(1, 2, 3, 4, 6), 1)!.sig).not.toBe(comboOf(dice(3, 4, 5, 6, 6), 1)!.sig);
    expect(comboOf(dice(3, 3, 3, 5, 5), 1)!.sig).toBe("full:35");
    expect(comboOf(dice(5, 5, 5, 3, 3), 1)!.sig).toBe("full:53");
  });
  it("스몰 스트레이트는 가장 높은 4연속 눈", () => {
    expect(smallStraightOf(dice(1, 2, 3, 4, 4), 1)).toEqual([1, 2, 3, 4]);
    expect(smallStraightOf(dice(3, 4, 5, 6, 1), 1)).toEqual([3, 4, 5, 6]);
    expect(smallStraightOf(dice(1, 2, 3, 4, 5), 1)).toEqual([2, 3, 4, 5]);
    expect(smallStraightOf(dice(1, 2, 3, 5, 6), 1)).toBeNull();
  });
});
