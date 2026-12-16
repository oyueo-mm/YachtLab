import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS, ACHIEVEMENTS_V3, ECONOMY, QUESTS, economyMonth, economyWeek, questFamily, type QuestDef } from "../src/economy/live/config";
import { applyDailyEvent, applyMatch, applyOffline, loadEconState, newEconState, replaceQuests, unlockAchievements, type EconState, type RewardInput, type WeekHistory } from "../src/economy/live/rewards";
import { categories, type Card } from "../src/engine";

/** QUEST-ACHIEVE-EXPAND-1 (D-1500): new weekly / monthly quests, history-based assignment, daily events, retired and new achievements. */
const U = "u_" + "q".repeat(22);
const T0 = Date.UTC(2026, 11, 20, 3, 0, 0); // a Sunday noon KST
const WEEK = 7 * 86_400_000;
const full: Card = Object.fromEntries(categories.map((c) => [c, 10])) as Card;
const account = { userId: U, createdAt: T0 - 90 * 86_400_000 };
const input = (n: number, over: Partial<RewardInput> = {}): RewardInput => ({ matchId: `m_${n}`, kind: "random", outcome: "win", endReason: "completed", score: 230, card: { ...full, yacht: 0, large: 0, small: 0 }, endedAt: T0 + n * 1000, ...over });
const heavy: WeekHistory = { play: 40, win: 20, days: 7, full: 10, small: 8, large: 8, yacht: 4, friend: 3, random: 30, offai: 4, solo: 6, upper: 8, s180: 10, s200: 6, s220: 3, s250: 1, modes: 4, special: 5, streak: 4, dy: 5, pz: 9, pzday: 3 };
const withSlots = (s: EconState, weekly: string[], monthly: string[] = []): EconState => ({
  ...s,
  weekly: weekly.map((id) => ({ id, progress: 0, done: false })),
  monthly: monthly.map((id) => ({ id, progress: 0, done: false })),
});
const q = (id: string): QuestDef => QUESTS.find((d) => d.id === id)!;

describe("QUEST-ACHIEVE-EXPAND-1 definitions", () => {
  it("has 28 weekly and 11 monthly quests, 10 of the weekly ones being the legacy pool; ids are unique", () => {
    expect(QUESTS.filter((d) => d.period === "weekly").length).toBe(28);
    expect(QUESTS.filter((d) => d.period === "weekly" && d.legacy).length).toBe(10);
    expect(QUESTS.filter((d) => d.period === "monthly").length).toBe(11);
    expect(new Set(QUESTS.map((d) => d.id)).size).toBe(QUESTS.length);
    for (const d of [0, 1, 2]) expect(QUESTS.filter((x) => x.period === "monthly" && x.difficulty === d).length).toBeGreaterThanOrEqual(3);
    expect(ECONOMY.quests.monthlyCoins).toEqual([50, 80, 130]);
    expect(ECONOMY.quests.monthlyGems).toEqual([0, 0, 0]);
    expect(ECONOMY.quests.weeklyCoins).toEqual([75, 110, 145]); // slot rewards unchanged
  });
  it("adds 34 achievements with the live formula (coins ×1, gems ×0.5), at most 3,864 coins and 282 gems in all", () => {
    expect(ACHIEVEMENTS_V3.length).toBe(34);
    expect(ACHIEVEMENTS.length).toBe(38 + 96 + 34);
    expect(ACHIEVEMENTS_V3.reduce((s, a) => s + a.coins, 0)).toBe(3864);
    expect(ACHIEVEMENTS_V3.reduce((s, a) => s + a.gems, 0)).toBe(282);
    expect(ACHIEVEMENTS_V3.find((a) => a.id === "dy.1")).toMatchObject({ coins: 14, gems: 1 });
    expect(ACHIEVEMENTS_V3.find((a) => a.id === "pz.600")).toMatchObject({ coins: 280, gems: 20 });
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });
});

describe("assignment from play history", () => {
  it("without enough history the weekly slots come from the legacy pool and no monthly challenge is opened", () => {
    for (let w = 0; w < 30; w++) {
      const s = newEconState(U + w, T0 + w * WEEK);
      expect(s.weekly.every((x) => q(x.id).legacy)).toBe(true);
      expect(s.monthly).toEqual([]);
    }
  });
  it("a heavy history draws feasible quests of three different families; a lapsed one falls back to the legacy pool", () => {
    const base = newEconState(U, T0);
    const feasible = { ...base, hist: Array.from({ length: 8 }, () => heavy) };
    const seen = new Set<string>();
    for (let w = 0; w < 60; w++) {
      const s = loadEconState(JSON.stringify({ ...feasible, week: base.week - 1 }), U + w, T0 + w * 0);
      expect(new Set(s.weekly.map((x) => questFamily(q(x.id)))).size).toBe(3);
      for (const x of s.weekly) seen.add(x.id);
    }
    expect([...seen].some((id) => !q(id).legacy)).toBe(true);
    const lapsed = loadEconState(JSON.stringify({ ...base, hist: [{}, {}, {}, {}], week: base.week - 1 }), U, T0);
    expect(lapsed.weekly.every((x) => q(x.id).legacy)).toBe(true);
  });
  it("closes a week into the history (empty weeks for a gap) and opens the monthly challenge only for players who qualify", () => {
    let s = applyMatch(newEconState(U, T0), input(1), account).state;
    expect(s.wk?.s.play).toBe(1);
    const next = loadEconState(JSON.stringify(s), U, T0 + 3 * WEEK);
    expect(next.hist?.length).toBe(3); // the played week + two empty weeks
    expect(next.hist?.[0].play).toBe(1);
    const monthStart = Date.UTC(2027, 0, 5, 3, 0, 0);
    const qualified = loadEconState(JSON.stringify({ ...s, hist: Array.from({ length: 8 }, () => heavy), week: economyWeek(monthStart) - 1, month: economyMonth(monthStart) - 1 }), U, monthStart);
    expect(qualified.monthly?.length).toBe(3);
    expect(new Set(qualified.monthly!.map((x) => questFamily(q(x.id)))).size).toBe(3);
  });
  it("a weekly re-roll keeps the family rule and restarts progress at 0", () => {
    const s = { ...newEconState(U, T0), hist: Array.from({ length: 4 }, () => heavy) };
    const r = replaceQuests(withSlots(s, ["w.play15", "w.win7", "w.yacht4"]), U, "weekly", s.week, "all");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state.weekly.every((x) => x.progress === 0)).toBe(true);
      expect(new Set(r.state.weekly.map((x) => questFamily(q(x.id)))).size).toBe(3);
    }
  });
});

describe("progress of the new metrics", () => {
  it("counts distinct modes across online and offline matches, offline AI and solo games", () => {
    let s = withSlots(newEconState(U, T0), ["w.mode3", "w.ai3", "w.solo5"]);
    s = applyMatch(s, input(1), account).state;
    s = applyOffline(s, { matchId: "o1", mode: "ai", won: true, endedAt: T0 + 5000, difficulty: 1 }, { userId: U }).state;
    s = applyOffline(s, { matchId: "o2", mode: "solo", won: false, endedAt: T0 + 6000 }, { userId: U }).state;
    expect(s.weekly.map((x) => x.progress)).toEqual([3, 1, 1]);
    expect(s.weekly[0].done).toBe(true);
  });
  it("scores, upper bonuses, special hands and the quick-match win streak", () => {
    const upper: Card = { ...full, aces: 5, deuces: 10, threes: 15, fours: 20, fives: 25, sixes: 30, small: 15, large: 30, yacht: 50, four: 20, full: 25 };
    let s = withSlots(newEconState(U, T0), ["w.upper2", "w.sp5", "w.streak3"], []);
    for (let i = 1; i <= 2; i++) s = applyMatch(s, input(i, { card: upper, score: 260 }), account).state;
    expect(s.weekly[0]).toMatchObject({ progress: 2, done: true });
    expect(s.weekly[1]).toMatchObject({ progress: 5, done: true });
    expect(s.weekly[2].progress).toBe(2);
    s = applyMatch(s, input(3, { outcome: "loss" }), account).state;
    s = applyMatch(s, input(4), account).state;
    expect(s.weekly[2].progress).toBe(2);
    let t = withSlots(newEconState(U, T0), ["w.s220", "w.s180x2", "w.win3"]);
    for (let i = 1; i <= 3; i++) t = applyMatch(t, input(i, { score: 200 }), account).state;
    expect(t.weekly.map((x) => x.progress)).toEqual([0, 2, 3]);
  });
  it("offline games never move score, dice, win or online-mode quests", () => {
    let s = withSlots(newEconState(U, T0), ["w.win3", "w.s220", "w.friend2"]);
    s = applyOffline(s, { matchId: "o1", mode: "ai", won: true, endedAt: T0 + 1000, difficulty: 2 }, { userId: U }).state;
    expect(s.weekly.map((x) => x.progress)).toEqual([0, 0, 0]);
  });
  it("pays the monthly slots and the all-done bonus exactly once and counts them for the achievements", () => {
    let s = withSlots(newEconState(U, T0), ["w.play15", "w.win7", "w.yacht4"], ["m.play40", "m.win15", "m.s250"]);
    s = { ...s, monthly: s.monthly!.map((x) => ({ ...x, progress: x.id === "m.play40" ? 39 : x.id === "m.win15" ? 14 : 0 })) };
    const r = applyMatch(s, input(1, { score: 255 }), account);
    const keys = r.grants.map((g) => g.key);
    expect(keys.filter((k) => k.startsWith("q:monthly:"))).toHaveLength(3);
    expect(keys.filter((k) => k.startsWith("qb:monthly:"))).toHaveLength(1);
    const coins = r.grants.filter((g) => g.key.startsWith("q:monthly:")).map((g) => g.coins).sort((a, b) => a - b);
    expect(coins).toEqual([50, 80, 130]);
    expect(r.grants.find((g) => g.key.startsWith("qb:monthly:"))).toMatchObject({ coins: 60, gems: 0 });
    expect(r.state.counters.monthlyAll).toBe(1);
    expect(r.state.counters.monthlySlots).toBe(3);
    const again = applyMatch(r.state, input(2, { score: 255 }), account);
    expect(again.grants.some((g) => g.key.startsWith("q:monthly:") || g.key.startsWith("qb:monthly:"))).toBe(false);
  });
});

describe("Today's Yacht and Puzzle events", () => {
  it("counts a challenge day and its 200+ score; achievements and quests pay once", () => {
    let s = withSlots(newEconState(U, T0), ["w.dy3", "w.pz5", "w.pzday2"]);
    const r = applyDailyEvent(s, { type: "dy", endedAt: T0 + 1000, score: 210 }, { userId: U });
    expect(r.state.counters).toMatchObject({ dyDays: 1, dyS200: 1 });
    expect(r.grants.map((g) => g.key)).toEqual(expect.arrayContaining(["a:dy.1", "a:dy.s200.1"]));
    expect(r.state.weekly[0].progress).toBe(1);
    expect(unlockAchievements(r.state).grants).toEqual([]);
  });
  it("counts correct puzzle answers, a day with 3 correct answers and a cleared day", () => {
    let s = withSlots(newEconState(U, T0), ["w.pz5", "w.pzday2", "w.dy3"]);
    for (let i = 0; i < 3; i++) s = applyDailyEvent(s, { type: "pz", endedAt: T0 + i * 1000, clear: i === 2 }, { userId: U }).state;
    expect(s.counters).toMatchObject({ pzSolved: 3, pzClear: 1 });
    expect(s.weekly.map((x) => x.progress)).toEqual([3, 1, 0]);
    expect(s.achievements).toEqual(expect.arrayContaining(["pz.1", "pz.clr.1"]));
  });
});

describe("achievements", () => {
  it("never unlocks a retired server-AI achievement, and keeps the ones already earned", () => {
    const s = { ...newEconState(U, T0), counters: { aiPlay: 500, aiWin: 500, aiBest: 300, aiWinBy100: 3 } };
    expect(unlockAchievements(s).grants).toEqual([]);
    const kept = { ...s, achievements: ["ai.srv.win.1"] };
    expect(unlockAchievements(kept).state.achievements).toEqual(["ai.srv.win.1"]);
    expect(ACHIEVEMENTS.filter((a) => a.retired).length).toBe(8);
  });
  it("moves the 'AI 사냥꾼' item to the offline AI achievement of 200 matches", () => {
    expect(ACHIEVEMENTS.find((a) => a.id === "ai.off.play.200")?.item).toBe("title.ach.ai_hunter");
    const r = unlockAchievements({ ...newEconState(U, T0), counters: { offAi: 200 } });
    expect(r.grants.find((g) => g.key === "a:ai.off.play.200")?.item).toBe("title.ach.ai_hunter");
  });
  it("derives 'every mode once' from the mode counters and counts small, four, 180 and 220 points", () => {
    const r = unlockAchievements({ ...newEconState(U, T0), counters: { random: 1, friend: 1, offAi: 1, offSolo: 1, offLocal: 1 } });
    expect(r.state.achievements).toContain("mode.all");
    const m = applyMatch({ ...newEconState(U, T0), a2: { from: 0, done: true } }, input(1, { score: 230, card: { ...full, small: 15, four: 20 } }), account).state;
    expect(m.counters).toMatchObject({ small: 1, four: 1, t180: 1, t220: 1 });
  });
  it("an older stored state without the new fields loads and plays on", () => {
    const old = newEconState(U, T0) as Partial<EconState>;
    for (const k of ["wk", "hist", "month", "monthly", "monthlyAll", "pzDay"] as const) delete old[k];
    const s = loadEconState(JSON.stringify(old), U, T0);
    expect(s.weekly).toHaveLength(3);
    expect(applyMatch(s, input(1), account).countable).toBe(true);
  });
});
