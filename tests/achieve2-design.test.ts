import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS as PAID, ACHIEVEMENTS_V1 as ACHIEVEMENTS, ACHIEVEMENTS_V3, ECONOMY } from "../src/economy/live/config";
import { ACHIEVEMENTS_V2, ACHIEVEMENT_ITEMS_V2 } from "../src/economy/live/achievements-v2";
import { itemById } from "../src/economy/live/catalog";
import { GROUPS_V2, buildUnits, categoryV2, groupCounts, previewDefs, summarize } from "../src/engagement/achievements-model";

/** ACHIEVE-2 (D-415~D-429): the 105 new achievements follow the verification rules; the server pays the non-device ones. */
describe("ACHIEVE-2 design data", () => {
  it("adds 105 achievements with new permanent ids (143 in all), no live id reused", () => {
    const live = new Set(ACHIEVEMENTS.map((a) => a.id));
    expect(ACHIEVEMENTS.length).toBe(38);
    expect(ACHIEVEMENTS_V2.length).toBe(105);
    expect(new Set(ACHIEVEMENTS_V2.map((a) => a.id)).size).toBe(105);
    for (const a of ACHIEVEMENTS_V2) expect(live.has(a.id), a.id).toBe(false);
  });

  it("fills the §6.1 category plan once live achievements are re-filed", () => {
    const n: Record<string, number> = {};
    for (const d of previewDefs().filter((x) => !ACHIEVEMENTS_V3.some((v) => v.id === x.id))) n[d.group] = (n[d.group] ?? 0) + 1;
    expect(n).toEqual({ play: 20, ai: 20, skill: 20, luck: 20, online: 18, collection: 20, activity: 15, hidden: 10 });
    expect(GROUPS_V2.map((g) => g.id).sort()).toEqual(Object.keys(n).sort());
    // re-filing is presentation only: the live definitions keep their own group
    expect(categoryV2(ACHIEVEMENTS.find((a) => a.id === "s.streak5")!)).toBe("online");
    expect(ACHIEVEMENTS.find((a) => a.id === "s.streak5")!.group).toBe("skill");
  });

  it("never pays for device records, pays offline counts in coins only, hidden ones in gems only", () => {
    for (const a of ACHIEVEMENTS_V2) {
      if (a.verify === "device") expect([a.coins, a.gems, a.item ?? null], a.id).toEqual([0, 0, null]);
      if (a.verify === "offline") expect(a.gems, a.id).toBe(0);
      if (a.hidden) expect(a.coins, a.id).toBe(0);
      expect(a.gems, a.id).toBeLessThanOrEqual(100);
      expect(Number.isInteger(a.coins) && Number.isInteger(a.gems)).toBe(true);
    }
    // offline play can only feed play-count keys (scores, dice, wins and difficulty are not server facts offline)
    expect([...new Set(ACHIEVEMENTS_V2.filter((a) => a.verify === "offline").map((a) => a.key))].sort()).toEqual(["offAi", "offLocal", "offSolo"]);
  });

  it("gives every exclusive item to exactly one achievement; the catalog lists it as achievement-only (never sold or drawn)", () => {
    for (const it of ACHIEVEMENT_ITEMS_V2) {
      expect(ACHIEVEMENTS_V2.filter((a) => a.item === it.id).map((a) => a.id)).toEqual([it.by]);
      const item = itemById(it.id);
      expect([item?.category, item?.tier, item?.acquisition, item?.drawExcluded], it.id).toEqual([it.category, "special", "achievement", true]);
    }
    for (const a of ACHIEVEMENTS_V2) if (a.item) expect(ACHIEVEMENT_ITEMS_V2.some((i) => i.id === a.item), a.id).toBe(true);
  });

  it("pays the 96 non-device achievements on the server at the BAL scale (D-425); device records never reach the payout list", () => {
    const v2 = new Map(ACHIEVEMENTS_V2.map((a) => [a.id, a]));
    const paid = PAID.filter((a) => v2.has(a.id));
    expect(PAID.length).toBe(38 + 96 + 34);
    expect(paid.length).toBe(96);
    expect(paid.some((a) => v2.get(a.id)!.verify === "device")).toBe(false);
    expect(ECONOMY.achievementsV2Scale).toEqual({ coins: 1, gems: 0.5 });
    for (const a of paid) {
      const d = v2.get(a.id)!;
      expect([a.coins, a.gems, a.item, a.key, a.count], a.id).toEqual([Math.round(d.coins * ECONOMY.achievementsV2Scale.coins), Math.round(d.gems * ECONOMY.achievementsV2Scale.gems), a.id === "ai.off.play.200" ? "title.ach.ai_hunter" : d.item, d.key, d.count]);
    }
    // the 38 original achievements are first and unchanged in order
    expect(PAID.slice(0, 38).map((a) => a.id)).toEqual(ACHIEVEMENTS.map((a) => a.id));
    // the device-record view model stays client only
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
    expect([...files("worker/src"), "src/economy/live/rewards.ts", "src/economy/live/config.ts"].filter((f) => /\.(ts|tsx)$/.test(f) && readFileSync(f, "utf8").includes("achievements-model"))).toEqual([]);
  });

  it("previews 143 + 34 new − 8 retired (locked) achievements as fewer cards and keeps hidden ones locked", () => {
    const units = buildUnits(["a.match.10", "a.match.100"], { match: 120, upperBonus: 3 }, previewDefs());
    expect(units.flatMap((u) => u.stages).length).toBe(143 + 34 - 8);
    expect(units.length).toBeLessThan(100);
    const match = units.find((u) => u.key === "series:match")!;
    expect(match.stages.map((s) => s.def.count)).toEqual([10, 25, 50, 100, 250, 500, 1000, 2500]);
    expect(match.reached).toBe(1 + 1); // only earned ids count, the counter alone unlocks nothing in a preview
    expect(units.filter((u) => u.locked).every((u) => u.stages.length === 1 && u.stages[0].def.hidden)).toBe(true);
    expect(units.find((u) => u.key === "series:devWin5")!.verify).toBe("device");
    const counts = groupCounts(units, GROUPS_V2);
    expect(counts.all.total).toBe(143 + 34 - 8);
    expect(summarize(["a.match.10"], previewDefs())).toMatchObject({ earned: 1, total: 143 + 34 - 8 });
  });
});
