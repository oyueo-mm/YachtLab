import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS_V1 as ACHIEVEMENTS } from "../src/economy/live/config";
import { achievementIcon, achievementTone } from "../src/engagement/achievement-icons";
import {
  GROUPS, achievementIdFromGrantLabel, buildUnits as buildAll, filterUnits, groupCounts as countAll, markSeen, seenOwner, sortUnits, summarize as summarizeAll, unseen,
  type Counters, type Unit,
} from "../src/engagement/achievements-model";
import { Crown, Medal } from "lucide-react";

/**
 * ACHIEVE (D-277~D-279): the collection view only reads the definitions it is given. These cases pin the 38 original
 * achievements and their original categories; the 140-achievement view is covered in achieve2-design.test.ts.
 */
const buildUnits = (earned: Iterable<string>, counters: Counters) => buildAll(earned, counters, ACHIEVEMENTS);
const summarize = (earned: Iterable<string>) => summarizeAll(earned, ACHIEVEMENTS);
const groupCounts = (units: readonly Unit[]) => countAll(units, GROUPS);
describe("achievement collection view", () => {
  it("covers every achievement exactly once, ids unchanged", () => {
    const units = buildUnits([], {});
    const ids = units.flatMap((u) => u.stages.map((s) => s.def.id));
    expect(ids.sort()).toEqual(ACHIEVEMENTS.map((a) => a.id).sort());
  });

  it("groups visible achievements on the same counter into ordered series", () => {
    const units = buildUnits(["a.match.10", "a.match.100"], { match: 230 });
    const match = units.find((u) => u.key === "series:match")!;
    expect(match.series).toBe(true);
    expect(match.stages.map((s) => s.def.count)).toEqual([10, 100, 500, 1000]);
    expect(match.reached).toBe(2);
    expect(match).toMatchObject({ complete: false, value: 230, target: 500, iconId: "a.match.500" });
    expect(units.find((u) => u.key === "series:best")!.stages.map((s) => s.def.id)).toEqual(["s.200", "s.250", "s.270"]);
  });

  it("keeps hidden achievements out of series and locked until earned", () => {
    const units = buildUnits(["x.300"], { best: 301 });
    const x300 = units.find((u) => u.key === "x.300")!;
    const x310 = units.find((u) => u.key === "x.310")!;
    expect(x300).toMatchObject({ series: false, locked: false, complete: true });
    expect(x310).toMatchObject({ series: false, locked: true, complete: false });
    expect(units.find((u) => u.key === "series:best")!.stages.some((s) => s.def.hidden)).toBe(false);
  });

  it("caps progress at the target and reads a finished card as full", () => {
    const units = buildUnits(["a.large.10", "a.large.100"], {});
    expect(units.find((u) => u.key === "series:large")).toMatchObject({ complete: true, value: 100, target: 100 });
    expect(buildUnits([], { yacht: 9 }).find((u) => u.key === "series:yacht")).toMatchObject({ value: 1, target: 1 });
  });

  it("filters by category and status and puts nearly done first", () => {
    const units = buildUnits(["a.match.10", "c.days.7", "c.days.30", "c.days.100"], { match: 90, win: 1, days: 100 });
    const luck = filterUnits(units, { group: "luck", status: "all" });
    expect(luck.length).toBeGreaterThan(0);
    expect(luck.every((u) => u.group === "luck")).toBe(true);
    expect(filterUnits(units, { group: "all", status: "done" }).map((u) => u.key)).toEqual(["series:days"]);
    expect(filterUnits(units, { group: "all", status: "progress" }).some((u) => u.complete)).toBe(false);
    const sorted = sortUnits(filterUnits(units, { group: "cumulative", status: "all" }));
    expect(sorted[0].key).toBe("series:match"); // 90/100
  });

  it("summarizes earned rewards from the definitions (unknown ids ignored)", () => {
    const s = summarize(["a.match.10", "x.300", "gone.id"]);
    expect(s).toMatchObject({ earned: 2, total: ACHIEVEMENTS.length, coins: 35, gems: 105, titles: 1 });
    const counts = groupCounts(buildUnits(["a.match.10"], {}));
    expect(counts.all).toEqual({ done: 1, total: ACHIEVEMENTS.length });
    expect(counts.cumulative.done).toBe(1);
  });

  it("finds an achievement from its receipt grant label", () => {
    expect(achievementIdFromGrantLabel("업적 · 요트 10회")).toBe("a.yacht.10");
    expect(achievementIdFromGrantLabel("업적 · 없는 업적")).toBeNull();
  });

  it("gives every achievement an icon and tone; unknown ids fall back", () => {
    for (const a of ACHIEVEMENTS) expect(achievementIcon(a.id)).toBeTruthy();
    expect(achievementIcon("x.perfect")).toBe(Crown);
    expect(achievementIcon("nope")).toBe(Medal);
    expect(achievementTone("l.firstyacht")).toBe("gold");
    expect(achievementTone("nope")).toBe("ink");
  });

  it("marks NEW per account, never from the session signature, and not on the first visit", () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const owner = seenOwner("s1.u_abcdefghijklmnopqrstuv.0123456789012345678901234567890123456789012");
    expect(owner).toBe("u_abcdefghijklmnopqrstuv");
    expect(seenOwner(null)).toBe("guest");
    expect(unseen(owner, ["a.match.10"], store)).toEqual([]); // first visit: baseline
    markSeen(owner, ["a.match.10"], store);
    expect(unseen(owner, ["a.match.10", "a.win.10"], store)).toEqual(["a.win.10"]);
    expect(unseen("guest", ["a.win.10"], store)).toEqual([]); // another owner has its own baseline
    expect([...mem.keys()].some((k) => k.includes("0123456789"))).toBe(false);
  });
});
