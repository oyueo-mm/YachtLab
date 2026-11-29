import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { available, type Action } from "../src/engine";
import { createGameFor, transitionMulti } from "../src/multi-engine";
import { OFFLINE } from "../src/economy/live/offline";
import { ECONOMY } from "../src/economy/live/config";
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
    expect(matchCoins).toBeLessThanOrEqual(OFFLINE.dailyCap * (OFFLINE.match.ai.complete + OFFLINE.match.ai.win));
    // only play-count / play-day quests advance
    for (const quest of snap.state.daily) {
      const metricPlay = quest.id.includes("play");
      if (!metricPlay) expect(quest.progress).toBe(0);
    }
    expect(econ.verify().ok).toBe(true);
    void ECONOMY;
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
