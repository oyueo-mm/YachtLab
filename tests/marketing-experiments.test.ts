import { describe, expect, it } from "vitest";
// @ts-expect-error plain ES module
import * as x from "../scripts/marketing/experiments.mjs";

const data = () => structuredClone(x.load());

describe("growth experiment backlog", () => {
  it("ships a valid backlog (locked estimates, $0, capacity)", () => {
    expect(x.validate(x.load())).toEqual([]);
  });

  it("rejects a result before the experiment is concluded, an unlabeled estimate and a paid experiment", () => {
    const d = data();
    d.experiments[0].result = { n: 5 };
    d.experiments[1].predicted = "방문 10";
    d.experiments[2].cost.cash = "50000";
    const bad = x.validate(d).join("\n");
    expect(bad).toMatch(/result\/learning only after/);
    expect(bad).toMatch(/labeled estimate/);
    expect(bad).toMatch(/cash cost must be 0/);
  });

  it("ranks ready experiments first and respects the capacity of running ones", () => {
    const d = data();
    const running = d.experiments.filter((e: { status: string }) => e.status === "running").length;
    expect(x.rank(d).free).toBe(d.capacity - running);
    expect(x.rank(d).next.length).toBeLessThanOrEqual(x.rank(d).free);
    for (const e of d.experiments.filter((e: { status: string }) => e.status === "ready")) { e.status = "running"; e.started = "2026-12-20"; }
    expect(x.rank(d).free).toBe(0);
    expect(x.rank(d).next).toEqual([]);
    expect(x.validate(d).join("\n")).toMatch(/running \d+ > capacity/);
  });

  it("holds the verdict whenever the sample is too small, whatever the value looks like", () => {
    const e = x.load().experiments.find((v: { id: string }) => v.id === "X10");
    expect(x.conclude(e, { n: 30, value: 9999 }).verdict).toBe("보류");
    expect(x.conclude(e, { n: Number.NaN, value: 1 }).verdict).toBe("보류");
    expect(x.conclude(e, { n: 100, value: 150 }).verdict).toBe("확대");
    expect(x.conclude(e, { n: 100, value: 10 }).verdict).toBe("중단");
    expect(x.conclude(e, { n: 100, value: 50 }).verdict).toBe("유지");
  });

  it("scores by impact x confidence x measurability over burden", () => {
    expect(x.score({ scores: { impact: 4, confidence: 3, measurability: 3, dev: 1, risk: 1 } })).toBe(18);
  });
});
