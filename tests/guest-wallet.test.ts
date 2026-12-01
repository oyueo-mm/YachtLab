import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { ECONOMY } from "../src/economy/live/config";
import { ITEMS, priceOf } from "../src/economy/live/catalog";
import { categories, type Card } from "../src/engine";
import type { MatchRecord } from "../src/identity/records";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { GUEST_WALLET_POLICY, GuestWalletStore } from "../worker/src/guest-wallet";

/**
 * GUEST-I (NEXT-1 Phase 2-C): server-managed guest wallet, two-step link to an account.
 * Node + node:sqlite, re-entrant transactions like the Durable Object wrapper.
 */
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
const G = "g_" + "a".repeat(22);
const U = "u_" + "x".repeat(22);
const T0 = Date.UTC(2026, 10, 29, 3, 0, 0);
const full: Card = Object.fromEntries(categories.map((c) => [c, 10])) as Card;
const rec = (n: number, over: Partial<MatchRecord> = {}): MatchRecord => ({
  recordId: "m_guest_" + n, mode: "online", rules: "yacht12@1", source: "server", verification: "server-verified", startedAt: T0 + n * 1000 - 500, endedAt: T0 + n * 1000,
  name: "게스트", score: 150, card: { ...full, yacht: 0 }, outcome: "win", endReason: "completed", opponent: { name: "상대", kind: "guest", score: 120 }, kind: "random", ...over,
});
function wallet() {
  const w = new GuestWalletStore(sql(), G);
  w.init();
  return w;
}
function account() {
  const e = new EconomyStore(sql());
  e.init();
  return e;
}
const cheapCoinItem = ITEMS.find((i) => priceOf(i, "coins") !== null && (priceOf(i, "coins") ?? 0) <= ECONOMY.newUser.coins && i.acquisition !== "achievement" && !i.season)!;

describe("게스트 지갑 적립", () => {
  it("서버 검증 무작위·친구 대전만 적립하고, 신규 보상은 주지 않는다(GW-P3: 계정 전용)", () => {
    const w = wallet();
    const r = w.recordMatch(rec(1), T0);
    expect(r.applied).toBe(true);
    const bal = w.econ.balance();
    // @4: fixed 4 + score part (150 → 7) + win 3 + new-user 5 + 1st daily match bonus; no member extras on a guest wallet
    expect(bal.coins).toBe(4 + 7 + 3 + 5 + ECONOMY.dailyMatchBonus.online[0] + (r.applied ? r.result.grants.filter((g) => g.kind === "quest" || g.kind === "quest-bonus" || g.kind === "achievement").reduce((a, g) => a + g.coins, 0) : 0));
    expect(bal.gems).toBeLessThan(ECONOMY.newUser.gems);
    w.recordMatch(rec(2), T0 + 2000);
    expect(w.econ.verify().ok).toBe(true);
    expect(w.econ.snapshot(G, T0).ledger.filter((l) => l.kind === "welcome")).toHaveLength(0);
  });
  it("같은 경기 재전달·client-reported·AI 대전은 지급하지 않는다", () => {
    const w = wallet();
    w.recordMatch(rec(1), T0);
    const before = w.econ.balance();
    expect(w.recordMatch(rec(1), T0 + 5)).toEqual({ applied: false, reason: "duplicate" });
    expect(w.recordMatch(rec(2, { verification: "client-reported", source: "device" } as Partial<MatchRecord>), T0)).toEqual({ applied: false, reason: "untrusted" });
    expect(w.recordMatch(rec(3, { kind: "ai" }), T0)).toEqual({ applied: false, reason: "mode" });
    expect(w.econ.balance()).toEqual(before);
  });
  it("본인 기권으로 끝난 경기는 적립이 없다", () => {
    const w = wallet();
    w.recordMatch(rec(1, { outcome: "loss", endReason: "resign" }), T0);
    expect(w.econ.balance()).toEqual({ coins: 0, gems: 0 });
  });
  it("보존 기간: 마지막 활동 후 기간이 지나면 만료, 연결 중인 지갑은 만료되지 않는다", () => {
    const w = wallet();
    w.recordMatch(rec(1), T0);
    const day = 86_400_000;
    expect(w.expired(T0 + (GUEST_WALLET_POLICY.retentionDays - 1) * day)).toBe(false);
    expect(w.expired(T0 + (GUEST_WALLET_POLICY.retentionDays + 1) * day)).toBe(true);
    w.beginMerge(U, T0);
    expect(w.expired(T0 + 1000 * day)).toBe(false);
  });
});

describe("게스트 지갑 → 계정 연결", () => {
  it("BAL 1회·일일 보상(처음 승리·오늘 첫 승리·오늘의 경기 보너스)은 연결해도 다시 나가지 않는다 (PR #217 검증 L-1)", () => {
    const w = wallet();
    const ai = (n: number) => ({ matchId: "t_m" + n, mode: "ai" as const, won: true, endedAt: T0 + n, difficulty: 4 as const });
    w.recordMatch(rec(99), T0); // opens the wallet
    for (let i = 1; i <= 5; i++) w.econ.applyOffline(G, ai(i), T0 + i);
    const keys = (rows: { id: string }[]) => rows.map((l) => l.id).filter((id) => /^(ofe|ofd|dmb):/.test(id));
    expect(keys(w.econ.snapshot(G, T0 + 6, 200).ledger).sort()).toHaveLength(3);
    const acc = account();
    acc.welcome(U, T0 + 10, null);
    const p = w.beginMerge(U, T0 + 11);
    if (!p.ok) throw Error("begin");
    expect(acc.absorbGuest(U, G, p.payload, T0 + 12).ok).toBe(true);
    for (let i = 20; i <= 26; i++) acc.applyOffline(U, ai(i), T0 + i);
    const snap = acc.snapshot(U, T0 + 30, 200);
    expect(keys(snap.ledger)).toEqual([]);
    expect(snap.state.dmb).toMatchObject({ count: ECONOMY.dailyMatchBonus.matches, paid: true });
    expect(acc.verify().ok).toBe(true);
  });
  it("M-1: 계정이 먼저 신규 보상을 받고 연결해도 신규 보상은 한 번뿐", () => {
    const w = wallet();
    for (let i = 1; i <= 3; i++) w.recordMatch(rec(i), T0 + i);
    const acc = account();
    acc.welcome(U, T0 + 10, null); // GET /api/me/economy before the link
    const p = w.beginMerge(U, T0 + 11);
    if (!p.ok) throw Error("begin");
    expect(acc.absorbGuest(U, G, p.payload, T0 + 12).ok).toBe(true);
    expect(acc.welcome(U, T0 + 13, null)).toEqual([]);
    expect(acc.snapshot(U, T0 + 13, 200).ledger.filter((l) => l.kind === "welcome")).toHaveLength(1);
    expect(acc.verify().ok).toBe(true);
  });
  it("2단계 연결: 잔액·아이템이 정확히 한 번 옮겨지고, 양쪽 원장이 맞는다", () => {
    const w = wallet();
    for (let i = 1; i <= 5; i++) w.recordMatch(rec(i), T0 + i);
    const bought = w.econ.buy(G, cheapCoinItem.id, "coins", "r1", T0 + 10);
    expect(bought.ok).toBe(true);
    const guestBal = w.econ.balance();
    const acc = account();
    acc.welcome(U, T0, null); // existing member
    const accBefore = acc.balance();
    const begun = w.beginMerge(U, T0 + 20);
    expect(begun.ok).toBe(true);
    if (!begun.ok) return;
    // frozen: no earning, no spending
    expect(w.recordMatch(rec(9), T0 + 30)).toEqual({ applied: false, reason: "closed" });
    expect(w.writable()).toBe(false);
    const a1 = acc.absorbGuest(U, G, begun.payload, T0 + 21);
    expect(a1.ok && !a1.duplicate).toBe(true);
    // crash + retry: the same payload is not credited twice
    const a2 = acc.absorbGuest(U, G, w.beginMerge(U, T0 + 22).ok ? begun.payload : begun.payload, T0 + 23);
    expect(a2.ok && a2.duplicate).toBe(true);
    expect(acc.balance()).toEqual({ coins: accBefore.coins + guestBal.coins, gems: accBefore.gems + guestBal.gems });
    expect(acc.owned().has(cheapCoinItem.id)).toBe(true);
    expect(w.finishMerge(U, T0 + 24).ok).toBe(true);
    expect(w.finishMerge(U, T0 + 25).ok).toBe(true);
    expect(w.econ.balance()).toEqual({ coins: 0, gems: 0 });
    expect(w.econ.owned().size).toBe(0);
    expect(w.econ.verify().ok).toBe(true);
    expect(acc.verify().ok).toBe(true);
    expect(w.info()?.state).toBe("merged");
  });
  it("N-2: 옮길 것이 없는 지갑(티켓만·기권만)은 연결로 치지 않고, 동결 시각을 남긴다", () => {
    const w = wallet();
    w.offlineTickets(T0);
    expect(w.beginMerge(U, T0)).toMatchObject({ ok: false, code: "EMPTY" });
    expect(w.info()?.state).toBe("open");
    w.recordMatch(rec(1), T0 + 1);
    expect(w.beginMerge(U, T0 + 2).ok).toBe(true);
    expect(w.mergingSince()).toBe(T0 + 2);
  });
  it("다른 계정은 동결·연결된 지갑을 가져갈 수 없다", () => {
    const w = wallet();
    w.recordMatch(rec(1), T0);
    expect(w.beginMerge(U, T0).ok).toBe(true);
    expect(w.beginMerge("u_other_account_0000000", T0)).toMatchObject({ ok: false, code: "TAKEN" });
    w.finishMerge(U, T0);
    expect(w.beginMerge("u_other_account_0000000", T0)).toMatchObject({ ok: false, code: "TAKEN" });
  });
  it("한 계정은 평생 게스트 지갑 하나만 받는다(빈 지갑도 연결로 기록)", () => {
    const acc = account();
    const w1 = wallet();
    w1.recordMatch(rec(1), T0);
    const p1 = w1.beginMerge(U, T0);
    if (!p1.ok) throw Error("begin");
    expect(acc.absorbGuest(U, G, p1.payload, T0).ok).toBe(true);
    const other = new GuestWalletStore(sql(), "g_" + "b".repeat(22));
    other.init();
    other.recordMatch(rec(2), T0);
    const p2 = other.beginMerge(U, T0);
    if (!p2.ok) throw Error("begin");
    expect(acc.absorbGuest(U, other.guestId, p2.payload, T0)).toMatchObject({ ok: false, code: "GUEST_ALREADY_MERGED" });
    other.cancelMerge(U);
    expect(other.info()?.state).toBe("open");
    expect(other.recordMatch(rec(3), T0 + 5).applied).toBe(true);
  });
  it("양쪽에 같은 아이템이 있으면 높은 단계를 남기고 낮은 쪽 구매 코인을 돌려준다", () => {
    const w = wallet();
    for (let i = 1; i <= 12; i++) w.recordMatch(rec(i), T0 + i);
    expect(w.econ.buy(G, cheapCoinItem.id, "coins", "r1", T0).ok).toBe(true);
    const acc = account();
    acc.welcome(U, T0, null);
    expect(acc.buy(U, cheapCoinItem.id, "coins", "r2", T0).ok).toBe(true);
    const before = acc.balance();
    const p = w.beginMerge(U, T0);
    if (!p.ok) throw Error("begin");
    const r = acc.absorbGuest(U, G, p.payload, T0);
    expect(r.ok && r.refund.coins).toBe(priceOf(cheapCoinItem, "coins"));
    expect(acc.balance().coins).toBe(before.coins + p.payload.coins + priceOf(cheapCoinItem, "coins")!);
    expect(acc.verify().ok).toBe(true);
  });
  it("새 계정은 연결 뒤에도 가입 보상을 한 번만 받고, 업적은 두 번 지급되지 않는다", () => {
    const w = wallet();
    for (let i = 1; i <= 12; i++) w.recordMatch(rec(i), T0 + i); // 경기 10회 업적 포함
    const p = w.beginMerge(U, T0 + 100);
    if (!p.ok) throw Error("begin");
    const acc = account();
    acc.absorbGuest(U, G, p.payload, T0 + 100);
    expect(acc.welcome(U, T0 + 101, null)).toHaveLength(1);
    expect(acc.welcome(U, T0 + 102, null)).toEqual([]);
    const achievementsBefore = acc.snapshot(U, T0 + 101).state.achievements.length;
    expect(achievementsBefore).toBeGreaterThan(0);
    const unlockedBefore = acc.snapshot(U, T0 + 101, 200).ledger.filter((l) => l.kind === "achievement").length;
    // the account keeps playing: the guest's unlocked achievements are not paid again
    for (let i = 20; i <= 25; i++) acc.applyMatch(U, T0, { matchId: "m_acc_" + i, kind: "random", outcome: "win", endReason: "completed", score: 150, card: { ...full, yacht: 0 }, endedAt: T0 + 86_400_000 + i }, T0 + 86_400_000 + i);
    const paid = acc.snapshot(U, T0 + 2 * 86_400_000, 200).ledger.filter((l) => l.kind === "achievement").map((l) => l.id);
    expect(new Set(paid).size).toBe(paid.length);
    expect(paid.length).toBeGreaterThanOrEqual(unlockedBefore);
    expect(paid.filter((id) => p.payload.state?.includes(id.slice(2)))).toEqual([]);
  });
});
