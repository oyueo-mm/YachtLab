import { describe, expect, it } from "vitest";
import { buildModel, sumOf, type StatRow } from "../src/admin/screens/behavior-model";
import { validKey } from "../src/analytics/play-stats-contract";

/** D-1173: the admin 이용 행동 aggregation over client-reported PLAY_STATS counters. */
const R = (day: string, key: string, n: number): StatRow => ({ day, key, n });
const ROWS: StatRow[] = [
  R("2026-12-01", "visit|member|new|0|phone|ko", 3), R("2026-12-01", "visit|guest|new|0|desktop|ko", 5), R("2026-12-02", "visit|guest|return|1|phone|ko", 4), R("2026-12-02", "visit|member|return|7-13|phone|en", 2),
  R("2026-12-01", "session|guest|<30s|1", 6), R("2026-12-01", "session|member|5-15m|4-7", 2), R("2026-12-01", "session.entry|home", 7), R("2026-12-01", "session.exit|play", 5),
  R("2026-12-01", "screen.flow|home|play", 6), R("2026-12-01", "screen.flow|home|home", 9), R("2026-12-01", "screen.time|home|<10s", 3), R("2026-12-01", "screen.time|home|1-3m", 1),
  R("2026-12-01", "game.start|ai|1|2|guest", 10), R("2026-12-01", "game.finish|ai|1|2|win|guest", 6), R("2026-12-01", "game.abandon|ai|1|2|guest", 3), R("2026-12-01", "game.start|daily|1|-|member", 4),
  R("2026-12-01", "feature|tutorial.start|guest", 8), R("2026-12-01", "feature|tutorial.finish|guest", 2), R("2026-12-01", "tutorial.step|0", 8), R("2026-12-01", "tutorial.step|1", 5),
  R("2026-12-01", "utm.cmp|instagram|c001|k001", 20), R("2026-12-01", "acq.first_game|instagram|c001", 7), R("2026-12-01", "utm|instagram|social", 20),
];

describe("behavior model", () => {
  it("uses only keys the contract accepts (the fixtures are real counter shapes)", () => {
    for (const r of ROWS) expect(validKey(r.key), r.key).toBe(true);
  });
  it("sums visits and splits new / return, with the member / guest filter applied where the metric has one", () => {
    const all = buildModel(ROWS, "all");
    expect(all).toMatchObject({ visits: 14, newVisits: 8, returnVisits: 6 });
    expect(buildModel(ROWS, "guest")).toMatchObject({ visits: 9, newVisits: 5 });
    expect(buildModel(ROWS, "member")).toMatchObject({ visits: 5 });
  });
  it("derives rates only from present denominators and never from nothing", () => {
    const m = buildModel(ROWS, "all");
    expect(m.bounceRate).toBeCloseTo(6 / 8);
    expect(m.completion).toBeCloseTo(6 / 14);
    expect(m.tutCompletion).toBeCloseTo(2 / 8);
    const empty = buildModel([], "all");
    expect(empty.bounceRate).toBeNull();
    expect(empty.completion).toBeNull();
    expect(empty.firstGameRate).toBeNull();
    expect(empty.visits).toBe(0);
  });
  it("orders return age and keeps empty buckets as zero, and ignores same-screen moves", () => {
    const m = buildModel(ROWS, "all");
    expect(m.returnAge.map((c) => [c.label, c.value])).toEqual([["1", 4], ["2-6", 0], ["7-13", 2], ["14-29", 0], ["30+", 0]]);
    expect(m.flows).toEqual([{ label: "home → play", value: 6 }]);
  });
  it("splits games by mode, keeps daily puzzle starts and excludes seatless AI levels", () => {
    const m = buildModel(ROWS, "all");
    expect(m.byMode.find((x) => x.mode === "ai")).toMatchObject({ starts: 10, finishes: 6, abandons: 3 });
    expect(m.byMode.find((x) => x.mode === "daily")).toMatchObject({ starts: 4, finishes: 0, completion: 0 });
    expect(m.aiLevels).toEqual([{ label: "2", value: 10 }]);
  });
  it("computes the campaign first-game rate and per-campaign rows", () => {
    const m = buildModel(ROWS, "all");
    expect(m.firstGameRate).toBeCloseTo(7 / 20);
    expect(m.campaigns).toEqual([{ source: "instagram", campaign: "c001", visitors: 20, firstGame: 7 }]);
    expect(sumOf(ROWS, "utm")).toBe(20);
  });
});
