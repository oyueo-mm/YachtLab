import { describe, expect, it } from "vitest";
import type { Assessment } from "../src/review/model";
import { accuracy, decisionAccuracy, decisionLoss } from "../src/review/quality";

// DEVOPS-3 defect injection found that the score-accuracy tolerance and scale (0.1 / 8 points, win 0.25 / 10 pp)
// could change without any test noticing. These pin the published formula: 100·exp(−max(0, loss − tol) / scale).
describe("game review decision accuracy formula", () => {
  it("score criterion: no penalty up to 0.1 point, then e-fold per 8 points", () => {
    expect(decisionAccuracy(0, "score")).toBe(100);
    expect(decisionAccuracy(0.1, "score")).toBe(100);
    expect(decisionAccuracy(1, "score")).toBeCloseTo(100 * Math.exp(-0.9 / 8), 10);
    expect(decisionAccuracy(8.1, "score")).toBeCloseTo(100 / Math.E, 10);
    expect(decisionAccuracy(16.1, "score")).toBeCloseTo(100 / Math.E ** 2, 10);
  });
  it("win criterion: no penalty up to 0.25 pp, then e-fold per 10 pp", () => {
    expect(decisionAccuracy(0.25, "win")).toBe(100);
    expect(decisionAccuracy(1, "win")).toBeCloseTo(100 * Math.exp(-0.75 / 10), 10);
    expect(decisionAccuracy(10.25, "win")).toBeCloseTo(100 / Math.E, 10);
  });
  it("averages per-decision accuracy over rows with a real choice, using the row's score loss", () => {
    const row = (loss: number, options = 2) =>
      ({ loss, actual: {}, options: Array.from({ length: options }, () => ({})), exactness: "estimate" }) as unknown as Assessment;
    expect(decisionLoss(row(3), "score")).toBe(3);
    expect(decisionLoss(row(3, 1), "score")).toBeUndefined(); // a forced move is not a decision
    expect(accuracy([row(0), row(8.1)], "score")).toBeCloseTo((100 + 100 / Math.E) / 2, 10);
    expect(accuracy([row(0), row(5, 1)], "score")).toBe(100);
    expect(accuracy([row(2, 1)], "score")).toBeUndefined();
  });
});
