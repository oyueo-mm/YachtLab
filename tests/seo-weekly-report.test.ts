import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM module
import { weeklyReport, splitWeeks } from "../scripts/seo/weekly-report.mjs";

const days = (n: number, clicks: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, "0")}`, clicks: clicks(i), impressions: 10 }));

describe("weekly search report", () => {
  it("compares the latest 7 days with the 7 before", () => {
    const daily = days(14, (i) => (i < 7 ? 1 : 3));
    const { cur, prev } = splitWeeks(daily);
    expect(cur).toHaveLength(7);
    expect(prev).toHaveLength(7);
    const md = weeklyReport({ site: "yachtdicelab.app", generatedAt: "2026-12-15T00:00:00Z", errors: [],
      performance: { daily, totals: { clicks: 28, impressions: 140, position: 12.1 }, queries: [], pages: [], devices: [] } });
    expect(md).toContain("클릭 +200%");
    expect(md).toContain("미측정");
  });
  it("never writes zero for missing data", () => {
    expect(weeklyReport({ site: "x", generatedAt: "", performance: null })).toContain("미측정");
    const md = weeklyReport({ site: "x", generatedAt: "2026-12-15", errors: [],
      performance: { daily: days(5, () => 1), totals: { clicks: 5, impressions: 50, position: null }, queries: [], pages: [], devices: [] } });
    expect(md).toContain("증감: 미측정");
  });
});
