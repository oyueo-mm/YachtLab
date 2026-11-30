import { describe, expect, it } from "vitest";
import { mergeAccountRecords, pendingCount } from "../src/identity/account-records";
import { computeStats, RULES_ID, type MatchRecord } from "../src/identity/records";
import { deviceCounters } from "../src/engagement/achievements-model";
import { applyOffline, newEconState } from "../src/economy/live/rewards";
import { QUESTS } from "../src/economy/live/config";
import { aiRecordNote, outcomeText } from "../src/offline/rewards";
import { categories, type Card } from "../src/engine";

/**
 * BUG-OFFLINE-PROGRESS (ADDENDUM-1 Track A, D-600~D-603): an offline AI win must show in the personal record at once,
 * also when signed in and before the record sync acknowledged it; device AI-win achievements count every device's
 * games once; the server-checked path moves play-count quests / play days / "matches played", never win quests.
 */
const A = "u_" + "a".repeat(22);
const B = "u_" + "b".repeat(22);
const T0 = Date.UTC(2026, 10, 30, 3, 0, 0);
const card = (v: number): Card => Object.fromEntries(categories.map((c) => [c, v])) as Card;
const rec = (id: string, over: Partial<MatchRecord> = {}): MatchRecord => ({
  recordId: id, mode: "ai", rules: RULES_ID, source: "device", verification: "client-reported", startedAt: T0, endedAt: T0 + 1000,
  name: "나", score: 120, card: card(10), outcome: "win", endReason: "completed", opponent: { name: "AI · 보통", kind: "ai", score: 100, aiLevel: "보통" }, aiLevel: "보통", ...over,
});

describe("mergeAccountRecords (D-600)", () => {
  it("adds this account's device games the server does not list yet, once", () => {
    const remote = [rec("d_server_old", { endedAt: T0 }), rec("d_synced", { endedAt: T0 + 10 })];
    const local = [rec("d_synced", { owner: A, endedAt: T0 + 10 }), rec("d_just_now", { owner: A, endedAt: T0 + 99 })];
    const merged = mergeAccountRecords(remote, local, A);
    expect(merged.map((r) => r.recordId)).toEqual(["d_just_now", "d_synced", "d_server_old"]);
    expect(computeStats(merged).wins).toBe(3);
    expect(pendingCount(remote, merged)).toBe(1);
  });
  it("keeps account isolation: another account's, guest and untagged device games are not added", () => {
    const local = [rec("d_b", { owner: B }), rec("d_guest", { guest: true }), rec("d_legacy")];
    expect(mergeAccountRecords([], local, A)).toEqual([]);
  });
  it("the server copy wins over the device copy of the same game", () => {
    const merged = mergeAccountRecords([rec("x_1", { source: "guest-import" })], [rec("x_1", { owner: A, source: "device" })], A);
    expect(merged).toHaveLength(1);
    expect(merged[0].source).toBe("guest-import");
  });
  it("signed out, or before the server list arrived: the device list as before", () => {
    const local = [rec("d_1", { guest: true }), rec("d_2")];
    expect(mergeAccountRecords(null, local, null)).toEqual(local);
    expect(mergeAccountRecords(null, local, A)).toEqual(local);
    expect(pendingCount(null, local)).toBe(0);
  });
});

describe("device AI-win achievements (D-601)", () => {
  it("count synced games of other devices and this device's new ones once each; server AI is not offline", () => {
    const remote = [rec("d_other_device", { aiLevel: "매우 어려움" }), rec("srv", { source: "server", verification: "server-verified", aiLevel: "매우 어려움" })];
    const local = [rec("d_other_device", { owner: A, aiLevel: "매우 어려움" }), rec("d_here", { owner: A, aiLevel: "어려움" }), rec("d_lost", { owner: A, outcome: "loss" })];
    const union = [...new Map([...remote, ...local].map((r) => [r.recordId, r])).values()];
    const c = deviceCounters(union);
    expect(c.devWin5).toBe(1);
    expect(c.devWin4).toBe(1);
    expect(c.devWinAll).toBe(2);
  });
});

describe("server-checked offline AI game: what it moves under the current policy", () => {
  it("play-count / play-day quests and offAi move; win quests do not (online only)", () => {
    let s = newEconState(A, T0);
    s = { ...s, daily: [{ id: "d.play1", progress: 0, done: false }, { id: "d.win1", progress: 0, done: false }, { id: "d.any2", progress: 0, done: false }], weekly: [{ id: "w.days5", progress: 0, done: false }, { id: "w.win7", progress: 0, done: false }, { id: "w.play15", progress: 0, done: false }] };
    const r = applyOffline(s, { matchId: "t_win", mode: "ai", won: true, endedAt: T0 + 5_000, difficulty: 3 }, { userId: A });
    const q = (id: string) => [...r.state.daily, ...r.state.weekly].find((x) => x.id === id)!;
    expect(q("d.play1")).toMatchObject({ progress: 1, done: true });
    expect(q("d.any2").progress).toBe(1);
    expect(q("w.days5").progress).toBe(1);
    expect(q("w.play15").progress).toBe(1);
    expect(q("d.win1").progress).toBe(0);
    expect(q("w.win7").progress).toBe(0);
    expect(r.state.counters.offAi).toBe(1);
    expect(r.state.counters.match).toBe(1);
    expect(r.state.counters.win ?? 0).toBe(0);
    // the win still pays its small difficulty bonus and first wins (OFF-O3), inside the daily cap
    expect(r.grants.some((g) => g.key === "ofe:3")).toBe(true);
    expect(QUESTS.filter((d) => d.metric === "win").length).toBeGreaterThan(0);
  });
});

describe("result screen lines (D-602)", () => {
  it("say the record is saved and which quests offline games move", () => {
    expect(aiRecordNote("win", false, true)).toContain("승리가 개인 전적에 저장됐어요");
    expect(aiRecordNote("win", true, true)).toContain("계정에도 자동 저장");
    expect(aiRecordNote("loss", false, true)).toContain("온라인 경기에서만");
    expect(aiRecordNote("draw", false, false)).not.toContain("퀘스트");
    expect(outcomeText({ status: "paid", coins: 7, gems: 0 })).toContain("경기 수 퀘스트");
    expect(outcomeText({ status: "queued" })).toContain("퀘스트");
    expect(outcomeText({ status: "none", reason: "spent" })).toContain("코인·퀘스트·업적에는 반영되지 않았어요");
  });
});
