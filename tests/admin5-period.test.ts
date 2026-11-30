import { describe, expect, it } from "vitest";
import { fetchDays, inRange, normalize, periodLabel, periodQuery, presetRange, previous, restore, spanDays } from "../src/admin/ui/period";
import { trimPre, type Point } from "../src/admin/ui/series";

// 2026-11-30 01:00 KST = 2026-11-29 16:00 UTC: the KST day is already the 30th
const NOW = Date.parse("2026-11-29T16:00:00Z");

describe("ADMIN-5 common period (D-621)", () => {
  it("presets are KST calendar ranges", () => {
    expect(presetRange("today", NOW)).toEqual({ preset: "today", from: "2026-11-30", to: "2026-11-30" });
    expect(presetRange("yesterday", NOW)).toEqual({ preset: "yesterday", from: "2026-11-29", to: "2026-11-29" });
    expect(presetRange("7", NOW)).toEqual({ preset: "7", from: "2026-11-24", to: "2026-11-30" });
    expect(spanDays("2026-11-01", "2026-11-30")).toBe(30);
  });
  it("previous window has the same length right before", () => {
    expect(previous(presetRange("7", NOW))).toEqual({ from: "2026-11-17", to: "2026-11-23" });
    expect(previous(presetRange("yesterday", NOW))).toEqual({ from: "2026-11-28", to: "2026-11-28" });
  });
  it("custom ranges are clamped: swapped, no future, within the 120-day retention", () => {
    expect(normalize("2026-11-28", "2026-11-20", NOW)).toEqual({ preset: "custom", from: "2026-11-20", to: "2026-11-28" });
    expect(normalize("2026-11-28", "2026-12-05", NOW)?.to).toBe("2026-11-30");
    expect(normalize("2025-01-01", "2026-11-30", NOW)?.from).toBe("2026-08-03");
    expect(normalize("bad", "2026-11-30", NOW)).toBeNull();
    expect(normalize("2026-02-31", "2026-11-30", NOW)).toBeNull();
  });
  it("restore recomputes presets against today and falls back to 30 days", () => {
    expect(restore({ preset: "7", from: "2020-01-01", to: "2020-01-07" }, NOW).from).toBe("2026-11-24");
    expect(restore("junk", NOW)).toEqual(presetRange("30", NOW));
    expect(restore({ preset: "custom", from: "2026-11-10", to: "2026-11-12" }, NOW)).toEqual({ preset: "custom", from: "2026-11-10", to: "2026-11-12" });
  });
  it("query sends the KST range and a days fallback covering the comparison", () => {
    const p = presetRange("30", NOW);
    expect(fetchDays(p, false, NOW)).toBe(30);
    expect(fetchDays(p, true, NOW)).toBe(60);
    expect(fetchDays(presetRange("90", NOW), true, NOW)).toBe(120);
    expect(periodQuery(presetRange("yesterday", NOW), true, NOW)).toBe("days=3&from=2026-11-29&to=2026-11-29&compare=1");
  });
  it("labels and range cuts", () => {
    expect(periodLabel(presetRange("today", NOW))).toBe("오늘 (11-30)");
    expect(periodLabel(presetRange("7", NOW))).toBe("11-24 ~ 11-30 (7일)");
    expect(inRange([{ key: "2026-11-23" }, { key: "2026-11-24" }, { key: "2026-11-30" }], { from: "2026-11-24", to: "2026-11-29" })).toEqual([{ key: "2026-11-24" }]);
  });
});

describe("ADMIN-5 trimPre (D-624)", () => {
  const pt = (key: string, state: Point["state"]): Point => ({ key, value: state === "pre" ? null : 1, state });
  it("cuts shared leading 집계 전 days but keeps at least `min` days", () => {
    const a = [...Array.from({ length: 20 }, (_, i) => pt(`d${i}`, "pre")), pt("x", "ok"), pt("y", "ok")];
    const b = [...Array.from({ length: 19 }, (_, i) => pt(`d${i}`, "pre")), pt("w", "none"), pt("x", "ok"), pt("y", "ok")];
    const r = trimPre([a, b], 7);
    expect(r.cut).toBe(15);
    expect(r.series[0]).toHaveLength(7);
    expect(trimPre([b], 2).cut).toBe(19);
    expect(trimPre([[pt("a", "pre"), pt("b", "pre")]], 7).cut).toBe(0);
  });
});
