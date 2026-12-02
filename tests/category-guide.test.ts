import { describe, expect, it } from "vitest";
import { categories } from "../src/engine";
import { helpEntries } from "../src/CategoryHelp";
import { STAT_FEATURES } from "../src/analytics/play-stats-contract";

describe("족보 도움말 (CATEGORY-HELP-2)", () => {
  it("모든 12칸 + 상단 보너스에 도움말이 있고 집계 키가 계약에 있다", () => {
    for (const c of [...categories, "bonus"] as const) {
      expect(helpEntries[c].text.length).toBeGreaterThan(0);
      expect(STAT_FEATURES).toContain(`help.${c}`);
    }
    expect(STAT_FEATURES).toContain("help.guide");
  });
});
