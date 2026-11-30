import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { available, createGame, total, transition, type Action } from "../src/engine";
import { createGameFor, transitionMulti } from "../src/multi-engine";
import { OFFLINE } from "../src/economy/live/offline";
import { ECONOMY, QUESTS } from "../src/economy/live/config";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { OfflineTickets, replayOffline, submitOffline } from "../worker/src/offline-play";
import { GuestWalletStore } from "../worker/src/guest-wallet";

/** OFFLINE-I: server-issued tickets, replay with the local engine, own daily cap, same wallet. */
function sql(): EconSql {
  const db = new DatabaseSync(":memory:");
  let depth = 0;
  return {
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*select/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
    transaction<T>(fn: () => T): T {
      if (depth > 0) return fn();
      depth++;
      db.exec("BEGIN");
      try {
        const r = fn();
        db.exec("COMMIT");
        return r;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      } finally {
        depth--;
      }
    },
  };
}
/** Plays a whole game with the server's seed: roll once, score the best open category (seat 0 greedy, others first open). */
function transcript(seed: number, players: number): Action[] {
  let s = createGameFor(players, seed);
  const out: Action[] = [];
  while (!s.done) {
    const roll: Action = { type: "roll" };
    s = transitionMulti(s, roll);
    out.push(roll);
    const open = available(s.cards[s.player]);
    const a: Action = { type: "score", category: open[0] };
    s = transitionMulti(s, a);
    out.push(a);
  }
  return out;
}
const U = "u_" + "x".repeat(22);
const T0 = Date.UTC(2026, 10, 29, 3, 0, 0);
function setup() {
  const q = sql();
  const econ = new EconomyStore(q);
  econ.init();
  const t = new OfflineTickets(q);
  t.init();
  return { q, econ, t };
}

describe("오프라인 경기 재검증", () => {
  it("서버 시드로 끝까지 둔 기록만 통과한다(미완료·잘못된 수·다른 시드 거부)", () => {
    const actions = transcript(12345, 2);
    expect(replayOffline(12345, { ticketId: "x", mode: "ai", players: 2, actions })).toMatchObject({ ok: true, mode: "ai" });
    expect(replayOffline(12345, { ticketId: "x", mode: "ai", players: 2, actions: actions.slice(0, -1) })).toMatchObject({ ok: false });
    expect(replayOffline(12345, { ticketId: "x", mode: "ai", players: 2, actions: [...actions, { type: "roll" }] })).toMatchObject({ ok: false });
    expect(replayOffline(12345, { ticketId: "x", mode: "ai", players: 2, actions: [{ type: "score", category: "yacht" }] })).toMatchObject({ ok: false });
    expect(replayOffline(12345, { ticketId: "x", mode: "solo", players: 1, actions: transcript(12345, 1) })).toMatchObject({ ok: true, mode: "solo" });
    expect(replayOffline(12345, { ticketId: "x", mode: "local", players: 3, actions: transcript(12345, 3) })).toMatchObject({ ok: true, mode: "local" });
    expect(replayOffline(12345, { ticketId: "x", mode: "local", players: 9, actions: [] })).toMatchObject({ ok: false });
    expect(replayOffline(1, { ticketId: "x", mode: "ai", players: 2, actions: Array(OFFLINE.maxActions + 1).fill({ type: "roll" }) })).toMatchObject({ ok: false });
  });
  it("같은 기록이라도 다른 시드에서는 점수가 달라진다(서버 주사위로 판정)", () => {
    const actions = transcript(777, 2);
    const a = replayOffline(777, { ticketId: "x", mode: "ai", players: 2, actions });
    const b = replayOffline(778, { ticketId: "x", mode: "ai", players: 2, actions });
    expect(a.ok).toBe(true);
    if (a.ok && b.ok) expect(b.score).not.toBe(a.score);
  });
});

describe("오프라인 경기 자리·엔진", () => {
  it("AI 대전의 기기 주인 자리(seat)로 점수·승리를 판정하고, 잘못된 자리는 거부한다", () => {
    const actions = transcript(4242, 2);
    const s0 = replayOffline(4242, { ticketId: "x", mode: "ai", players: 2, actions, seat: 0 });
    const s1 = replayOffline(4242, { ticketId: "x", mode: "ai", players: 2, actions, seat: 1 });
    expect(s0.ok && s1.ok).toBe(true);
    let g = createGameFor(2, 4242);
    for (const a of actions) g = transitionMulti(g, a);
    if (s0.ok && s1.ok) {
      expect(s0.score).toBe(total(g.cards[0]));
      expect(s1.score).toBe(total(g.cards[1]));
      expect(s0.won).toBe(g.winners.length === 1 && g.winners[0] === 0);
      expect(s1.won).toBe(g.winners.length === 1 && g.winners[0] === 1);
    }
    expect(replayOffline(4242, { ticketId: "x", mode: "ai", players: 2, actions, seat: 2 })).toMatchObject({ ok: false });
  });
  it("로컬 AI 대국 엔진(createGame(seed, true))과 서버 재생 엔진이 같은 주사위를 낸다", () => {
    for (const seed of [1, 99, 0xfffffffe]) {
      let a = createGame(seed, true);
      let b = createGameFor(2, seed);
      while (!a.done) {
        a = transition(a, { type: "roll" });
        b = transitionMulti(b, { type: "roll" });
        expect(b.dice.map((d) => d.value)).toEqual(a.dice.map((d) => d.value));
        const c = available(a.cards[a.player])[0];
        a = transition(a, { type: "score", category: c });
        b = transitionMulti(b, { type: "score", category: c });
      }
      expect(b.done).toBe(true);
      expect(b.cards).toEqual(a.cards);
    }
  });
});

describe("티켓·보상", () => {
  it("발급 상한, 1회 사용, 만료", () => {
    const { q, econ, t } = setup();
    const tickets = t.issue(T0);
    expect(tickets).toHaveLength(OFFLINE.maxOutstanding);
    expect(t.issue(T0 + 1)).toHaveLength(OFFLINE.maxOutstanding); // top-up only
    const tk = tickets[0];
    const sub = { ticketId: tk.id, mode: "solo", players: 1, actions: transcript(tk.seed, 1) };
    const r1 = submitOffline(q, t, econ, U, sub, T0 + 10);
    expect(r1.ok).toBe(true);
    expect(econ.balance().coins).toBeGreaterThanOrEqual(OFFLINE.match.solo.complete);
    expect(submitOffline(q, t, econ, U, sub, T0 + 11)).toMatchObject({ ok: false, code: "DUPLICATE" });
    expect(submitOffline(q, t, econ, U, { ...sub, ticketId: "t_" + "z".repeat(20) }, T0)).toMatchObject({ ok: false, code: "TICKET" });
    const late = tickets[1];
    expect(submitOffline(q, t, econ, U, { ticketId: late.id, mode: "solo", players: 1, actions: transcript(late.seed, 1) }, T0 + (OFFLINE.ticketTtlDays + 1) * 86_400_000)).toMatchObject({ ok: false, code: "EXPIRED" });
    // a failed replay does not consume the ticket
    const t3 = tickets[2];
    expect(submitOffline(q, t, econ, U, { ticketId: t3.id, mode: "solo", players: 1, actions: [] }, T0)).toMatchObject({ ok: false });
    expect(submitOffline(q, t, econ, U, { ticketId: t3.id, mode: "solo", players: 1, actions: transcript(t3.seed, 1) }, T0 + 20).ok).toBe(true);
    expect(econ.verify().ok).toBe(true);
  });
  it("하루 10경기까지 지급하고 온라인 하루 순번은 건드리지 않는다, 하루 발급 20장", () => {
    const { q, econ, t } = setup();
    let paid = 0;
    let issuedToday = 0;
    for (let round = 0; round < 3; round++) {
      const batch = t.issue(T0 + round);
      issuedToday = Math.max(issuedToday, batch.length);
      for (const tk of batch) {
        const r = submitOffline(q, t, econ, U, { ticketId: tk.id, mode: "ai", players: 2, actions: transcript(tk.seed, 2) }, T0 + round * 10 + 5);
        if (r.ok && r.reason === "ok") paid++;
      }
    }
    expect(paid).toBe(OFFLINE.dailyCap);
    expect(t.issue(T0 + 100)).toHaveLength(0); // 20 issued today already
    const snap = econ.snapshot(U, T0 + 200, 200);
    expect(snap.state.rewarded).toBe(0); // online order untouched
    const matchCoins = snap.ledger.filter((l) => l.id.startsWith("o:")).reduce((a, l) => a + l.coins, 0);
    // OFF-O3: the difficulty win bonus is at most max(aiWin); the daily match bonus adds its offline amounts to the first 5 (D-333, @4 front-loaded)
    // and a member's first 3 matches ever carry the first-matches bonus (@4, D-564)
    const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);
    expect(matchCoins).toBeLessThanOrEqual(OFFLINE.dailyCap * (OFFLINE.match.ai.complete + Math.max(...OFFLINE.aiWin)) + sum(ECONOMY.dailyMatchBonus.offline) + sum(ECONOMY.firstMatches));
    // only play-count / play-day quests advance
    for (const quest of snap.state.daily) {
      const metricPlay = ["play", "days"].includes(QUESTS.find((d) => d.id === quest.id)?.metric ?? "");
      if (!metricPlay) expect(quest.progress).toBe(0);
    }
    expect(econ.verify().ok).toBe(true);
    void ECONOMY;
  });
  it("같은 티켓 id는 한도 초과 경기라도 지갑 상태를 한 번만 바꾼다(연결 지갑 경합 대비)", () => {
    const { econ } = setup();
    for (let i = 0; i < OFFLINE.dailyCap; i++) econ.applyOffline(U, { matchId: "t_cap" + i, mode: "solo", won: false, endedAt: T0 }, T0);
    const before = econ.snapshot(U, T0 + 1);
    const a = econ.applyOffline(U, { matchId: "t_over", mode: "ai", won: true, endedAt: T0 }, T0 + 2);
    expect(a.reason).toBe("offline-cap");
    const mid = econ.snapshot(U, T0 + 3);
    const b = econ.applyOffline(U, { matchId: "t_over", mode: "ai", won: true, endedAt: T0 }, T0 + 4);
    expect(b).toMatchObject({ reason: "duplicate", grants: [] });
    expect(econ.snapshot(U, T0 + 5).state).toEqual(mid.state);
    const c = econ.applyOffline(U, { matchId: "t_cap0", mode: "solo", won: false, endedAt: T0 }, T0 + 6);
    expect(c.reason).toBe("duplicate");
    expect(econ.balance()).toEqual(mid.wallet);
    expect(before.wallet).toEqual(mid.wallet);
    expect(econ.verify().ok).toBe(true);
  });
  it("게스트 지갑(GW-P3): 오프라인 경기는 같은 지갑에 쌓이고 신규 보상은 없음, 연결 후에는 거부", () => {
    const w = new GuestWalletStore(sql(), "g_" + "c".repeat(22));
    w.init();
    const [tk, tk2] = w.offlineTickets(T0);
    expect(w.submitOffline({ ticketId: tk.id, mode: "solo", players: 1, actions: transcript(tk.seed, 1) }, T0 + 5).ok).toBe(true);
    expect(w.econ.balance().coins).toBeGreaterThanOrEqual(OFFLINE.match.solo.complete);
    expect(w.econ.balance().coins).toBeLessThan(ECONOMY.newUser.coins);
    expect(w.econ.snapshot(w.guestId, T0).ledger.filter((l) => l.kind === "welcome")).toHaveLength(0);
    w.beginMerge(U, T0 + 6);
    expect(w.submitOffline({ ticketId: tk2.id, mode: "solo", players: 1, actions: transcript(tk2.seed, 1) }, T0 + 7)).toMatchObject({ ok: false, code: "GUEST_LINKED" });
    expect(w.offlineTickets(T0 + 8)).toEqual([]);
  });
});

describe("BUG-SEED: 그만둔 경기의 티켓 해제 (D-310)", () => {
  it("해제한 티켓은 지급되지 않고 미사용 한도에서 빠지며, 재발급은 하루 발급 한도 안에서만 된다", () => {
    const db = sql();
    const t = new OfflineTickets(db);
    t.init();
    const now = Date.UTC(2026, 10, 29, 3);
    const first = t.issue(now);
    expect(first).toHaveLength(OFFLINE.maxOutstanding);
    // malformed, unknown and duplicate ids are ignored; only open tickets count
    expect(t.release([first[0].id, first[0].id, "x", 7, "t_" + "z".repeat(20)], now)).toBe(1);
    expect(t.release([first[0].id], now)).toBe(1 - 1);
    expect(t.release("nope", now)).toBe(0);
    expect(t.check({ ticketId: first[0].id, mode: "solo", players: 1, actions: transcript(first[0].seed, 1) }, now)).toMatchObject({ ok: false, code: "DUPLICATE" });
    const again = t.issue(now);
    expect(again).toHaveLength(OFFLINE.maxOutstanding);
    expect(again.some((x) => x.id === first[0].id)).toBe(false);
    // abandon everything repeatedly: the daily budget still bounds the seeds handed out
    const ids = new Set([...first, ...again].map((x) => x.id));
    for (let i = 0; i < 5; i++) {
      t.release(t.open(now).map((x) => x.id), now);
      for (const x of t.issue(now)) ids.add(x.id);
    }
    expect(ids.size).toBe(OFFLINE.ticketsPerDay);
    expect(t.release(Array.from({ length: 50 }, (_, i) => "t_" + String(i).padStart(20, "a")), now)).toBe(0);
  });

  it("게스트 지갑: 지갑이 없으면 아무것도 만들지 않고, 있으면 그 지갑의 티켓만 해제한다", () => {
    const w = new GuestWalletStore(sql(), "g_" + "d".repeat(22));
    w.init();
    expect(w.releaseOffline(["t_" + "a".repeat(20)], Date.UTC(2026, 10, 29, 3))).toBe(0);
    expect(w.exists()).toBe(false);
    const now = Date.UTC(2026, 10, 29, 3);
    const [a] = w.offlineTickets(now);
    expect(w.releaseOffline([a.id], now)).toBe(1);
    expect(w.offlineTickets(now).some((x) => x.id === a.id)).toBe(false);
    expect(w.submitOffline({ ticketId: a.id, mode: "solo", players: 1, actions: transcript(a.seed, 1) }, now)).toMatchObject({ ok: false, code: "DUPLICATE" });
    expect(w.econ.balance().coins).toBe(0);
  });
});
