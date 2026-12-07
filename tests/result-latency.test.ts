import { describe, expect, it } from "vitest";
import { RESULT_OPEN_MAX_MS, markResultFinal, markResultShown, openDelay, percentile } from "../src/match-result/latency";

describe("RESULT-LATENCY-1 result popup latency", () => {
  it("never waits longer than the cap for a score effect to lead in", () => {
    expect(openDelay(0)).toBe(0);
    expect(openDelay(-50)).toBe(0);
    expect(openDelay(120)).toBe(120);
    expect(openDelay(1450)).toBe(RESULT_OPEN_MAX_MS);
    expect(RESULT_OPEN_MAX_MS).toBeLessThanOrEqual(300);
  });
  it("records final → open once per match", () => {
    markResultFinal("m1", 1000);
    markResultFinal("m1", 1500); // a re-render does not restart the clock
    expect(markResultShown("m1", 1180)).toBe(180);
    expect(markResultShown("m1", 2000)).toBeNull();
    expect(markResultShown("never-started", 5)).toBeNull();
  });
  it("computes nearest-rank percentiles", () => {
    const v = [5, 1, 9, 3, 7, 2, 8, 4, 6, 10];
    expect(percentile(v, 50)).toBe(5);
    expect(percentile(v, 95)).toBe(10);
    expect(percentile([], 50)).toBeNull();
  });
});
