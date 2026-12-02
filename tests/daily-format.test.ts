import { describe, expect, it } from "vitest";
import { fmtGapOf, fmtValue } from "../src/daily/format";

describe("퍼즐 결과 수치 표기 (DAILY-PUZZLE-RESULT-2)", () => {
  it("손실은 점수는 점, 확률은 %p로 표시한다", () => {
    expect(fmtGapOf(140.4601, 130.9199, "점")).toBe("−9.54점");
    expect(fmtGapOf(0.5, 0.25, "%")).toBe("−25.0%p");
  });
  it("손실은 화면에 표시된 두 값의 차이와 항상 같다(반올림 불일치 없음)", () => {
    // raw gap 0.018 would round to 0.02, but the shown values 57.31 − 57.30 differ by 0.01
    const best = 57.3149, mine = 57.2969;
    expect(fmtValue(best, "점")).toBe("57.31점");
    expect(fmtValue(mine, "점")).toBe("57.30점");
    expect(fmtGapOf(best, mine, "점")).toBe("−0.01점");
    // probabilities: 33.34 % and 33.26 % show as 33.3 % and 33.3 %
    expect(fmtGapOf(0.3334, 0.3326, "%")).toBe("0.1%p 미만");
  });
  it("같은 값이면 없음, 표시상 0이지만 실제로는 다르면 미만으로 쓴다", () => {
    expect(fmtGapOf(10, 10, "점")).toBe("없음");
    expect(fmtGapOf(10.004, 10.0, "점")).toBe("0.01점 미만");
  });
});
