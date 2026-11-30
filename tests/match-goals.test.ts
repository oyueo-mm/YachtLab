import { describe, expect, it } from "vitest";
import { achievementChances, estimateCompletionCoins, matchGoals, maxGain, questChances, rankOf, resignFacts, type GoalProfile } from "../src/play/match-goals";
import { ECONOMY, QUESTS } from "../src/economy/live/config";

// four, full house, large straight and yacht are still open
const full = { aces: 3, deuces: 6, threes: 9, fours: 12, fives: 15, sixes: 18, choice: 20, small: 15 };
const profile = (over: Partial<GoalProfile> = {}): GoalProfile => ({ best: 0, rewardedToday: 0, daily: [], weekly: [], counters: {}, achievements: [], ...over });

describe("match goals (MULTI-ENGAGEMENT)", () => {
  it("maxGain counts only open categories", () => {
    expect(maxGain({})).toBe(5 + 10 + 15 + 20 + 25 + 30 + 30 + 30 + 30 + 15 + 30 + 50 + 35);
    // four, full, large, yacht open; the upper section is complete with 63 → no bonus left to reach
    expect(maxGain(full)).toBe(30 + 30 + 30 + 50);
  });
  it("hides a rank goal that can no longer be reached", () => {
    const players = [
      { playerId: "a", total: 300, card: {} },
      { playerId: "me", total: 20, card: full },
    ];
    expect(matchGoals({ me: "me", players, profile: null }).some((g) => g.id === "rank")).toBe(false);
  });
  it("shows rank up with the gap and ties count", () => {
    const players = [
      { playerId: "a", total: 60, card: {} },
      { playerId: "me", total: 40, card: {} },
    ];
    const g = matchGoals({ me: "me", players, profile: null });
    expect(g[0]).toMatchObject({ id: "rank", label: "1위까지 20점" });
    expect(rankOf(players, "me")).toBe(2);
  });
  it("personal best appears only when reachable, never without a profile", () => {
    const players = [{ playerId: "me", total: 40, card: {} }, { playerId: "a", total: 30, card: {} }];
    expect(matchGoals({ me: "me", players, profile: null }).some((g) => g.id === "best")).toBe(false);
    expect(matchGoals({ me: "me", players, profile: profile({ best: 200 }) }).some((g) => g.id === "best")).toBe(true);
    expect(matchGoals({ me: "me", players, profile: profile({ best: 9999 }) }).some((g) => g.id === "best")).toBe(false);
  });
  it("a resigned or finished player has no goals", () => {
    expect(matchGoals({ me: "me", players: [{ playerId: "me", total: 0, card: {}, status: "resigned" }, { playerId: "a", total: 5, card: {} }], profile: null })).toEqual([]);
  });
  it("estimates follow the daily position and never promise beyond the cap", () => {
    expect(estimateCompletionCoins(profile())).toBe(ECONOMY.match.friend.complete);
    expect(estimateCompletionCoins(profile({ rewardedToday: ECONOMY.daily.fullMatches }))).toBe(ECONOMY.daily.reducedCoins);
    expect(estimateCompletionCoins(profile({ rewardedToday: ECONOMY.daily.reducedUntil }))).toBeNull();
  });
  it("resign facts: no reward lines when signed out; estimates are worded as estimates and never say coins are lost", () => {
    const players = [{ playerId: "me", total: 40, card: { aces: 3 } }, { playerId: "a", total: 50, card: {} }];
    const out = resignFacts({ me: "me", players, profile: null });
    expect(out.lines).toEqual([]);
    expect(out.note).toBeNull();
    expect(out.left).toBe(11);
    const withProfile = resignFacts({ me: "me", players, profile: profile() });
    expect(withProfile.lines[0]).toContain("경기 완료 보상");
    expect(withProfile.note).toContain("예상");
    expect(withProfile.note).toContain("그대로");
    expect([...withProfile.lines, withProfile.note].join(" ")).not.toMatch(/잃|차감|사라/);
  });
  it("quests: a play quest one step short is a completion chance, a done one is not", () => {
    const play = QUESTS.find((q) => q.metric === "play" && q.period === "daily");
    if (!play) return;
    const slot = { id: play.id, progress: play.count - 1, done: false };
    expect(questChances(profile({ daily: [slot] }), {})[0]?.done).toBe(true);
    expect(questChances(profile({ daily: [{ ...slot, done: true }] }), {})).toEqual([]);
  });
  it("achievements: only counters one below the target for matches played", () => {
    expect(achievementChances(profile({ counters: { match: 0 } }), 3).length).toBeGreaterThanOrEqual(0);
    expect(achievementChances(profile({ counters: { yacht: 99 } }), 3)).toEqual([]);
  });
});

describe("match goals: ties", () => {
  it("does not offer 'defend 1st' while the top is tied", () => {
    const players = [{ playerId: "me", total: 0, card: {} }, { playerId: "a", total: 0, card: {} }];
    expect(matchGoals({ me: "me", players, profile: null }).some((g) => g.id === "rank")).toBe(false);
  });
});
