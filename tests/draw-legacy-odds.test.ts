import { describe, expect, it } from "vitest";
import { LEGACY_DRAW_DAILY_LIMIT, clientOdds, drawOdds } from "../src/economy/live/draw";

// Versions the Workers released before the daily limit was removed reported (limit 5 in the hashed body).
const OLD = { standard: "odds1-2deb022b", "christmas-2026": "odds1-93f62a52" } as const;

describe("draw odds after the daily limit was removed", () => {
  it("the legacy table reproduces the pre-change version strings exactly", () => {
    for (const pool of ["standard", "christmas-2026"] as const) {
      expect(drawOdds(pool, LEGACY_DRAW_DAILY_LIMIT).version).toBe(OLD[pool]);
      expect(drawOdds(pool, LEGACY_DRAW_DAILY_LIMIT).dailyLimit).toBe(5);
    }
  });
  it("the current table has no dailyLimit and a different version", () => {
    for (const pool of ["standard", "christmas-2026"] as const) {
      expect(drawOdds(pool).dailyLimit).toBeUndefined();
      expect(drawOdds(pool).version).not.toBe(OLD[pool]);
      expect(drawOdds(pool)).toBe(drawOdds(pool));
    }
  });
  it("clientOdds treats only the legacy version as an old Worker", () => {
    for (const pool of ["standard", "christmas-2026"] as const) {
      expect(clientOdds(pool, OLD[pool])).toEqual({ version: OLD[pool], legacy: true });
      expect(clientOdds(pool, drawOdds(pool).version)).toEqual({ version: drawOdds(pool).version, legacy: false });
      expect(clientOdds(pool)).toEqual({ version: drawOdds(pool).version, legacy: false });
      expect(clientOdds(pool, "odds1-00000000")).toEqual({ version: drawOdds(pool).version, legacy: false });
    }
  });
});
