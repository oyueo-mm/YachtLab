import { describe, expect, it } from "vitest";
import { categories, score } from "../src/engine";
import { seatAutoMove } from "../src/testlab/seat-ai";

/** The lab seat's auto move (formerly the server AI, retired in D-1292): legal, never reads future dice. */
describe("테스트 연구실 좌석 자동 수", () => {
  it("항상 합법적인 수를 두고, 세 번 굴린 뒤에는 가장 높은 빈 칸에 기록한다", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) % 6) + 1;
    for (let i = 0; i < 300; i++) {
      const dice = Array.from({ length: 5 }, rnd);
      const card = Object.fromEntries(categories.filter(() => rnd() <= 2).map((c) => [c, 0]));
      if (Object.keys(card).length === 12) continue;
      const m = seatAutoMove(dice, 1 + (i % 3), card);
      if (m.type === "score") expect(card[m.category]).toBeUndefined();
      else expect(m.keep.every((k) => k >= 0 && k < 5)).toBe(true);
    }
    expect(seatAutoMove([6, 6, 6, 6, 6], 3, {})).toEqual({ type: "score", category: categories.reduce((b, c) => (score([6, 6, 6, 6, 6], c) > score([6, 6, 6, 6, 6], b) ? c : b)) });
  });
});
