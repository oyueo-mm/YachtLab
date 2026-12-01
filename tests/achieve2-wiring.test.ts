import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { ACHIEVEMENTS, ECONOMY } from "../src/economy/live/config";
import { A2_OPPONENTS_KEPT, a2MatchFacts, applyMatch, applyOffline, foldA2, matchStats, newEconState, startA2, type RewardInput } from "../src/economy/live/rewards";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { categories, type Card } from "../src/engine";

/**
 * ACHIEVE-2 stage 2 (D-425~D-429): live counters for the 93 server achievements, verified offline counts, ownership
 * counters, and the one-time backfill from stored server records. Node + node:sqlite (same SQL as the DO).
 */
const U = "u_" + "y".repeat(22);
const T0 = Date.UTC(2026, 10, 30, 3, 0, 0); // 12:00 KST
const DAY = 86_400_000;
const flat = (v: number): Card => Object.fromEntries(categories.map((c) => [c, v])) as Card;
const account = { userId: U, createdAt: T0 - 30 * DAY };
const input = (n: number, over: Partial<RewardInput> = {}): RewardInput => ({
  matchId: "m_" + n, kind: "random", outcome: "loss", endReason: "completed", score: 150, card: flat(10), endedAt: T0 + n * 1000, ...over,
});

function sql(): EconSql & { db: DatabaseSync } {
  const db = new DatabaseSync(":memory:");
  return {
    db,
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*select/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
    transaction<T>(fn: () => T): T {
      db.exec("BEGIN");
      try {
        const r = fn();
        db.exec("COMMIT");
        return r;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

describe("ACHIEVE-2 match facts", () => {
  it("counts card, margin, mode and roll facts of one match", () => {
    const card = { ...flat(0), aces: 3, deuces: 6, threes: 9, fours: 12, fives: 15, sixes: 24, choice: 28, four: 28, full: 25, small: 15, large: 30, yacht: 50 } as Card;
    const f = a2MatchFacts({ kind: "random", outcome: "win", endReason: "completed", score: 260, card, opponentScore: 155, opponentUserId: "u_other",
      stats: { firstRollYachts: 0, firstRollLarge: 3, finalRoundYacht: false, yachtFaces: [6], comeback30: false, firstRollFull: 2, lastRollYacht: 1, yachtRolls: 3, lastRoundComeback: true } });
    expect(f.add).toMatchObject({ upperBonus: 1, upperPar: 1, t250: 1, allSpecial: 1, choice28: 1, four28: 1, noZero250: 1, winBy100: 1, yacht6: 1, firstRollLarge3: 1,
      firstRollFull: 2, lastRollYacht: 1, yachtRolls2: 1, yachtRolls3: 1, lastRoundComeback: 1, random: 1, randomWin: 1 });
    expect(f.add.tightWin).toBeUndefined();
    expect(f.max).toEqual({ upperBest: 69 });
    expect(f.opponent).toBe("u_other");
  });

  it("needs a completed two-player win for margins; AI, multi-player and guests count apart", () => {
    const base = { card: flat(10), score: 150, endReason: "completed" as const };
    expect(a2MatchFacts({ ...base, kind: "random", outcome: "win", endReason: "resign", opponentScore: 40 }).add.winBy100).toBeUndefined();
    expect(a2MatchFacts({ ...base, kind: "random", outcome: "win", opponentScore: 147 }).add.tightWin).toBe(1);
    const ai = a2MatchFacts({ ...base, kind: "ai", outcome: "win", score: 250, opponentScore: 140, opponentUserId: "u_ai" });
    expect(ai.add).toMatchObject({ aiPlay: 1, aiWin: 1, aiWinBy100: 1 });
    expect(ai.max.aiBest).toBe(250);
    expect(ai.opponent).toBeNull();
    const multi = a2MatchFacts({ ...base, kind: "friend", outcome: "win", field: { players: 3, rank: 1 }, co: { users: ["u2", "u3"], guests: [], anon: 0, completed: { users: ["u2", "u3"], guests: [], anon: 0 } }, opponentUserId: "guest:abc" });
    expect(multi.add).toMatchObject({ friend: 1, multi: 1, multiWin: 1 });
    // seat count alone proves nothing: 10 seats where everyone else left, or only free guest keys, count nothing
    const ten = { players: 10, rank: 1 };
    const left = a2MatchFacts({ ...base, kind: "friend", outcome: "win", field: ten, co: { users: [], guests: [], anon: 9, completed: { users: [], guests: [], anon: 0 } } });
    expect(left.add.multi ?? left.add.multi5 ?? left.add.multi10).toBeUndefined();
    const keys = a2MatchFacts({ ...base, kind: "friend", outcome: "win", field: ten, co: { users: [], guests: [], anon: 9, completed: { users: [], guests: [], anon: 9 } } });
    expect(keys.add.multi10).toBeUndefined();
    expect(multi.add.tightWin ?? multi.add.winBy100).toBeUndefined();
    expect(multi.opponent).toBeNull();
  });

  it("remembers distinct opponents by hash, up to the kept limit", () => {
    let c: Record<string, number> = {};
    let seen: string[] | undefined;
    for (let i = 0; i < A2_OPPONENTS_KEPT + 5; i++) for (let rep = 0; rep < 2; rep++) { // each opponent twice: counted once
      const r = foldA2(c, seen, { add: {}, max: {}, opponent: "u_" + i });
      c = r.counters;
      seen = r.seen;
    }
    expect(c.opponents).toBe(A2_OPPONENTS_KEPT);
    expect(seen!.every((h) => !h.startsWith("u_"))).toBe(true);
  });

  it("matchStats reads first-roll full house, last-roll yacht, yacht turns and a last-round comeback", () => {
    const log: { type: string; [k: string]: unknown }[] = [];
    const cats = categories.filter((c) => c !== "yacht");
    // 11 rounds: b leads 110 to 100, then a rolls a yacht on the 3rd roll of round 12 and wins.
    cats.forEach((c, i) => {
      log.push({ type: "turnStarted", playerId: "a", round: i + 1 });
      log.push({ type: "diceRolled", playerId: "a", dice: i === 0 ? [2, 2, 3, 3, 3] : [1, 2, 3, 4, 6], roll: 1 });
      log.push({ type: "categoryScored", playerId: "a", category: c, points: i === 0 ? 0 : 10, dice: [1, 2, 3, 4, 6] });
      log.push({ type: "turnStarted", playerId: "b", round: i + 1 });
      log.push({ type: "categoryScored", playerId: "b", category: c, points: 10, dice: [1, 2, 3, 4, 6] });
    });
    log.push({ type: "turnStarted", playerId: "a", round: 12 });
    log.push({ type: "diceRolled", playerId: "a", dice: [5, 5, 1, 2, 3], roll: 1 });
    log.push({ type: "diceRolled", playerId: "a", dice: [5, 5, 5, 5, 5], roll: 3 });
    log.push({ type: "categoryScored", playerId: "a", category: "yacht", points: 50, dice: [5, 5, 5, 5, 5] });
    log.push({ type: "turnStarted", playerId: "b", round: 12 });
    log.push({ type: "categoryScored", playerId: "b", category: "yacht", points: 0, dice: [1, 2, 3, 4, 6] });
    const st = matchStats(log, "a", "b", ["a"]);
    expect(st).toMatchObject({ firstRollFull: 1, lastRollYacht: 1, yachtRolls: 1, lastRoundComeback: true, finalRoundYacht: true });
    expect(matchStats(log, "b", "a", ["a"]).lastRoundComeback).toBe(false);
  });
});

describe("ACHIEVE-2 settlement", () => {
  it("starts the counters with the first settlement and pays a v2 achievement once, at the BAL amount", () => {
    const def = ACHIEVEMENTS.find((a) => a.id === "o.random.10")!;
    expect([def.coins, def.gems]).toEqual([35, Math.round(5 * ECONOMY.achievementsV2Scale.gems)]);
    let s = newEconState(U, T0);
    const paid: string[] = [];
    for (let i = 0; i < 12; i++) {
      const r = applyMatch(s, input(i), account);
      s = r.state;
      paid.push(...r.grants.filter((g) => g.kind === "achievement").map((g) => g.key));
    }
    expect(s.a2).toMatchObject({ from: T0, done: false });
    expect(s.counters.random).toBe(12);
    expect(paid.filter((k) => k === "a:o.random.10")).toHaveLength(1);
    const r = applyMatch(newEconState(U, T0), input(0), account);
    expect(r.state.counters.random).toBe(1);
  });

  it("does not count v2 facts of a match that ended before the counters started (the backfill does)", () => {
    const s = startA2(newEconState(U, T0), T0 + 10_000);
    const r = applyMatch(s, input(1), account);
    expect(r.state.counters.random ?? 0).toBe(0);
    expect(r.state.counters.match).toBe(1);
  });

  it("counts v2 facts only inside the daily achievement-match cap", () => {
    let s = newEconState(U, T0);
    for (let i = 0; i < ECONOMY.daily.achievementMatches + 5; i++) s = applyMatch(s, input(i), account).state;
    expect(s.counters.random).toBe(ECONOMY.daily.achievementMatches);
  });

  it("verified offline matches count per mode, coins only", () => {
    let s = newEconState(U, T0);
    const grants = [];
    for (const [i, mode] of (["solo", "local", "ai", "ai"] as const).entries()) {
      const r = applyOffline(s, { matchId: "t_" + i, mode, won: false, endedAt: T0 + i * 1000, difficulty: 0 }, account);
      s = r.state;
      grants.push(...r.grants);
    }
    expect([s.counters.offSolo, s.counters.offLocal, s.counters.offAi]).toEqual([1, 1, 2]);
    for (const a of ACHIEVEMENTS.filter((x) => ["offSolo", "offLocal", "offAi"].includes(x.key))) expect(a.gems, a.id).toBe(0);
    expect(grants.filter((g) => g.kind === "achievement").every((g) => g.gems === 0)).toBe(true);
  });
});

describe("ACHIEVE-2 backfill and ownership counters (Worker store)", () => {
  const setup = () => {
    const db = sql();
    db.db.exec("CREATE TABLE IF NOT EXISTS matches (record_id TEXT PRIMARY KEY, ended_at INTEGER NOT NULL, mode TEXT NOT NULL, source TEXT NOT NULL, verification TEXT NOT NULL, outcome TEXT NOT NULL, score INTEGER NOT NULL, data TEXT NOT NULL)");
    const store = new EconomyStore(db);
    store.init();
    store.welcome(U, T0 - 20 * DAY, null);
    return { db, store };
  };
  const record = (id: string, endedAt: number, over: Record<string, unknown> = {}) => ({
    id, kind: "random", outcome: "win", endReason: "completed", score: 260, card: { ...flat(10), aces: 3, deuces: 6, threes: 9, fours: 12, fives: 15, sixes: 24 },
    opponent: { userId: "u_opp_" + id, score: 150 }, endedAt, ...over,
  });
  const insert = (db: ReturnType<typeof sql>, rec: ReturnType<typeof record>, verification = "server-verified", source = "server") =>
    db.db.prepare("INSERT INTO matches VALUES (?, ?, 'random', ?, ?, ?, ?, ?)").run(rec.id, rec.endedAt, source, verification, rec.outcome, rec.score, JSON.stringify(rec));

  it("counts only server-verified server records before the start, per-day capped, in batches, and pays once", () => {
    const { db, store } = setup();
    const start = T0;
    // 45 verified wins on one KST day (cap 40), 3 on another, plus records that must be ignored
    for (let i = 0; i < 45; i++) insert(db, record("r" + String(i).padStart(2, "0"), start - 5 * DAY + i * 1000));
    for (let i = 0; i < 3; i++) insert(db, record("s" + i, start - 3 * DAY + i * 1000));
    insert(db, record("x-unverified", start - 2 * DAY), "client-only");
    insert(db, record("x-device", start - 2 * DAY + 1), "server-verified", "device");
    insert(db, record("x-resign", start - 2 * DAY + 2, { endReason: "resign", card: { aces: 1 } }));
    insert(db, record("x-after", start + 1000));
    // start the counters now (first settlement / snapshot after release)
    expect(store.a2Backfill(U, start, 20)).toBe(false);
    let calls = 1;
    while (!store.a2Backfill(U, start + calls, 20)) calls++;
    expect(calls).toBeGreaterThanOrEqual(2);
    const snap = store.snapshot(U, start + 100);
    const counted = ECONOMY.daily.achievementMatches + 3;
    const ach = snap.ledger.filter((l) => l.kind === "achievement");
    const ten = ACHIEVEMENTS.find((a) => a.id === "o.random.10")!;
    expect(ach.filter((l) => l.label === "업적 · " + ten.label).map((l) => [l.coins, l.gems])).toEqual([[ten.coins, ten.gems]]);
    expect(store.verify().ok).toBe(true);
    // a repeated call after done changes nothing
    const before = store.snapshot(U, start + 200).wallet;
    expect(store.a2Backfill(U, start + 300)).toBe(true);
    expect(store.snapshot(U, start + 300).wallet).toEqual(before);
    // the counted total matches: random wins = 43 (40 capped + 3), upper bonus on every counted record
    const state = JSON.parse((db.db.prepare("SELECT data FROM econ WHERE id = 1").get() as { data: string }).data);
    expect(state.counters.randomWin).toBe(counted);
    expect(state.counters.upperBonus).toBe(counted);
    expect(state.counters.opponents).toBe(Math.min(counted, A2_OPPONENTS_KEPT));
    expect(state.a2).toEqual({ from: start, done: true });
  });

  it("recounts ownership exactly (achievement-only items excluded) and unlocks on upgrade", () => {
    const { db, store } = setup();
    db.db.exec("INSERT INTO inventory VALUES ('emote.fire', 1, 'coins', 0)");
    db.db.exec("INSERT INTO inventory VALUES ('title.ach.veteran', 1, 'achievement', 0)");
    db.exec("UPDATE econ SET coins = coins + 1000 WHERE id = 1");
    db.db.exec("INSERT INTO ledger (event_id, at, kind, coins, gems, coins_after, gems_after, funding, label, config) VALUES ('test-grant', 0, 'test', 1000, 0, (SELECT coins FROM econ WHERE id = 1), (SELECT gems FROM econ WHERE id = 1), 'play', 'test', 'x')");
    expect(store.upgrade(U, "emote.fire", "a2-up-1", T0).ok).toBe(true);
    const state = JSON.parse((db.db.prepare("SELECT data FROM econ WHERE id = 1").get() as { data: string }).data);
    expect(state.counters.items).toBe(1);
    expect(state.counters.lv2).toBe(1);
    expect(state.counters.catEmote).toBe(1);
    const lv2 = ACHIEVEMENTS.find((a) => a.key === "lv2" && a.count === 1);
    if (lv2) expect(state.achievements).toContain(lv2.id);
    expect(store.verify().ok).toBe(true);
  });
});
