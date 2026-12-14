import { describe, expect, it } from "vitest";
import { ICE_CRACK_MIN, iceCrackFront, iceCrackPlan } from "../src/play/ice-crack";

/** BOARD-TUNING-2 §6: the plan shared by the picture (WebGL2 + Canvas2D) and the sound. Presentation only. */
describe("ice landing crack plan", () => {
  it("takes 0.5-0.9 s, faster and more branched for a harder hit", () => {
    const soft = iceCrackPlan(ICE_CRACK_MIN + 0.001), hard = iceCrackPlan(1.3);
    expect(soft.dur).toBeCloseTo(0.9, 1);
    expect(hard.dur).toBeCloseTo(0.5, 1);
    expect(hard.rays).toBeGreaterThan(soft.rays);
    expect(hard.rays).toBeLessThanOrEqual(8);
    expect(soft.rays).toBeGreaterThanOrEqual(5);
  });
  it("front runs 0 → 1 in jerks: never goes back, stalls between jumps, ticks sit on the jumps", () => {
    for (const s of [0.5, 0.9, 1.3]) {
      const plan = iceCrackPlan(s);
      let prev = 0, flat = 0;
      for (let i = 0; i <= 200; i++) {
        const p = iceCrackFront(i / 200, plan.steps);
        expect(p).toBeGreaterThanOrEqual(prev - 1e-9);
        if (p - prev < 1e-4) flat++;
        prev = p;
      }
      expect(prev).toBe(1);
      expect(iceCrackFront(0, plan.steps)).toBe(0);
      expect(flat).toBeGreaterThan(20);
      expect(plan.ticks.length).toBe(plan.steps);
      plan.ticks.forEach((t, i) => {
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThan(plan.dur);
        if (i) expect(t).toBeGreaterThan(plan.ticks[i - 1]);
        // just after a tick the front has started moving
        expect(iceCrackFront((t / plan.dur) + 0.02, plan.steps)).toBeGreaterThan(iceCrackFront(Math.max(0, t / plan.dur - 0.001), plan.steps));
      });
    }
  });
});
