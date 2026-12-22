import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { GRANT_SOURCES, RewardGrants } from "../worker/src/grants";

/**
 * ECON-REVIEW-1 (D-1502) — verification model of the two-sided referral payout, NOT the implementation.
 *
 * The invitee's and the inviter's wallets live in two different account objects (one Durable Object each), so no
 * transaction spans both. This test runs the REAL `RewardGrants` / `EconomyStore` of two separate SQLite accounts
 * and drives the proposed payout saga (docs/economy/ECON-REVIEW-1.md §7) with a crash injected at every step, to prove
 * that the primitives the implementation will use (deterministic txId, decide-once inviter record, retry from a
 * persisted "qualified" record) never pay twice and never leave a half-paid link that cannot be completed.
 * A stand-in source (`event`) is used because `referral` is not a registered grant source yet; the implementation adds it
 * (and its grant limit) in `worker/src/grants.ts`.
 */
function sql(): EconSql & { db: DatabaseSync } {
  const db = new DatabaseSync(":memory:");
  let depth = 0;
  return {
    db,
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*select/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
    transaction<T>(fn: () => T): T {
      const name = `sp${depth++}`;
      db.exec(`SAVEPOINT ${name}`);
      try {
        const r = fn();
        db.exec(`RELEASE ${name}`);
        return r;
      } catch (e) {
        db.exec(`ROLLBACK TO ${name}`);
        db.exec(`RELEASE ${name}`);
        throw e;
      } finally {
        depth--;
      }
    },
  };
}

/** Initial-operation limits of the proposal; every number is a configuration knob in the implementation. */
const LIMITS = { fullCount: 10, fullCoins: 500, tailCount: 20, tailCoins: 100, perDay: 3, inviteeCoins: 500 };
const DAY = 86_400_000;
const T0 = Date.parse("2026-12-21T12:00:00+09:00");

class Account {
  readonly db = sql();
  readonly econ = new EconomyStore(this.db);
  readonly grants = new RewardGrants(this.db, this.econ, { enabled: new Set(GRANT_SOURCES) });
  constructor(readonly id: string) {
    this.econ.init();
    this.econ.welcome(id, T0, null);
    this.grants.init();
    this.db.exec("CREATE TABLE IF NOT EXISTS referral_out (invitee_id TEXT PRIMARY KEY, amount INTEGER NOT NULL, at INTEGER NOT NULL)");
    this.db.exec("CREATE TABLE IF NOT EXISTS referral_in (invitee_id TEXT PRIMARY KEY, inviter_id TEXT NOT NULL, qualified_at INTEGER NOT NULL, inviter_state TEXT NOT NULL, inviter_amount INTEGER)");
    this.db.exec("CREATE TABLE IF NOT EXISTS referral_tx (n INTEGER)");
  }
  coins() {
    return this.econ.balance().coins;
  }
  get<T>(query: string, ...params: unknown[]): T | undefined {
    return this.db.exec<T>(query, ...params).toArray()[0];
  }
  run(query: string, ...params: unknown[]) {
    this.db.exec(query, ...params);
  }
  tx<T>(fn: () => T): T {
    return this.db.transaction(fn);
  }
  /** The inviter's side: decides the amount ONCE (persisted), then issues with a deterministic txId. */
  payInviter(inviteeId: string, now: number, opts: { enabled?: boolean } = {}): { ok: true; amount: number; duplicate: boolean } | { ok: false; code: string } {
    if (opts.enabled === false) return { ok: false, code: "SOURCE_DISABLED" };
    return this.tx(() => {
      const done = this.get<{ amount: number }>("SELECT amount FROM referral_out WHERE invitee_id = ?", inviteeId);
      if (done) return { ok: true as const, amount: done.amount, duplicate: true };
      const n = this.get<{ n: number }>("SELECT count(*) AS n FROM referral_out WHERE amount > 0")!.n;
      const today = this.get<{ n: number }>("SELECT count(*) AS n FROM referral_out WHERE at > ?", now - DAY)!.n;
      const amount = today >= LIMITS.perDay ? 0 : n < LIMITS.fullCount ? LIMITS.fullCoins : n < LIMITS.fullCount + LIMITS.tailCount ? LIMITS.tailCoins : 0;
      if (amount > 0) {
        const r = this.grants.issue(this.id, { txId: `ref:out:${inviteeId}`, source: "event", coins: amount, gems: 0, policyVersion: "REF-1@1", label: "친구 추천 보상", actor: "system", delivery: "direct" }, now);
        if (!r.ok) throw new Error(r.code);
      }
      this.run("INSERT INTO referral_out (invitee_id, amount, at) VALUES (?, ?, ?)", inviteeId, amount, now);
      return { ok: true as const, amount, duplicate: false };
    });
  }
}
class Crash extends Error {}
/** Steps of one qualification, in order. A crash at `step` stops the run right after that step finished. */
const STEPS = ["qualified+invitee-paid", "inviter-paid", "inviter-result-saved"] as const;
type Step = (typeof STEPS)[number];

/** The invitee's side orchestrator. `crashAfter` simulates a Worker/DO failure; everything it persisted survives. */
function qualify(invitee: Account, inviter: Account, now: number, crashAfter?: Step, inviterEnabled = true) {
  // step 1: one transaction in the invitee's account: referral_in record + invitee grant (deterministic txId)
  invitee.tx(() => {
    if (!invitee.get("SELECT 1 FROM referral_in WHERE invitee_id = ?", invitee.id)) {
      invitee.run("INSERT INTO referral_in (invitee_id, inviter_id, qualified_at, inviter_state, inviter_amount) VALUES (?, ?, ?, 'pending', NULL)", invitee.id, inviter.id, now);
    }
    const r = invitee.grants.issue(invitee.id, { txId: `ref:in:${invitee.id}`, source: "event", coins: LIMITS.inviteeCoins, gems: 0, policyVersion: "REF-1@1", label: "친구 추천 보상", actor: "system", delivery: "direct" }, now);
    if (!r.ok) throw new Error(r.code);
  });
  if (crashAfter === STEPS[0]) throw new Crash();
  const link = invitee.get<{ inviter_state: string }>("SELECT inviter_state FROM referral_in WHERE invitee_id = ?", invitee.id)!;
  if (link.inviter_state !== "pending") return; // already completed on an earlier attempt
  // step 2: RPC to the inviter's account (idempotent by invitee id; it decides the amount once)
  const paid = inviter.payInviter(invitee.id, now, { enabled: inviterEnabled });
  if (crashAfter === STEPS[1]) throw new Crash(); // the inviter was paid but the response / the save is lost
  if (!paid.ok) return; // stays pending, retried later
  // step 3: save the result
  invitee.run("UPDATE referral_in SET inviter_state = 'paid', inviter_amount = ? WHERE invitee_id = ?", paid.amount, invitee.id);
  if (crashAfter === STEPS[2]) throw new Crash();
}
/** Retry driver: alarm-style, until nothing is pending. */
function retryUntilDone(invitee: Account, inviter: Account, now: number, attempts = 5) {
  for (let i = 0; i < attempts; i++) qualify(invitee, inviter, now);
}
const state = (invitee: Account) => invitee.get<{ inviter_state: string; inviter_amount: number | null }>("SELECT inviter_state, inviter_amount FROM referral_in WHERE invitee_id = ?", invitee.id)!;
const fresh = () => {
  const inviter = new Account("u_" + "i".repeat(22));
  const invitee = new Account("u_" + "n".repeat(22));
  return { inviter, invitee };
};
const verifyBoth = (...accounts: Account[]) => {
  for (const a of accounts) {
    expect(a.econ.verify().ok).toBe(true);
    expect(a.grants.verify().ok).toBe(true);
  }
};

describe("추천 보상 양쪽 지급 모델(두 계정, 실제 RewardGrants)", () => {
  it("정상 경로: 양쪽 500코인이 한 번씩 들어가고 원장이 맞는다", () => {
    const { inviter, invitee } = fresh();
    const before = [inviter.coins(), invitee.coins()];
    qualify(invitee, inviter, T0);
    expect([inviter.coins() - before[0], invitee.coins() - before[1]]).toEqual([500, 500]);
    expect(state(invitee)).toMatchObject({ inviter_state: "paid", inviter_amount: 500 });
    verifyBoth(inviter, invitee);
  });

  for (const step of STEPS) {
    it(`'${step}' 직후 중단돼도 재시도가 양쪽을 정확히 한 번씩만 지급한다`, () => {
      const { inviter, invitee } = fresh();
      const before = [inviter.coins(), invitee.coins()];
      expect(() => qualify(invitee, inviter, T0, step)).toThrow(Crash);
      retryUntilDone(invitee, inviter, T0 + 60_000);
      expect([inviter.coins() - before[0], invitee.coins() - before[1]]).toEqual([500, 500]);
      expect(state(invitee).inviter_state).toBe("paid");
      verifyBoth(inviter, invitee);
    });
  }

  it("초대한 사람 쪽 응답 유실(지급은 됐는데 저장 실패)을 여러 번 재시도해도 중복되지 않는다", () => {
    const { inviter, invitee } = fresh();
    const before = inviter.coins();
    expect(() => qualify(invitee, inviter, T0, "inviter-paid")).toThrow(Crash);
    expect(() => qualify(invitee, inviter, T0 + 1000, "inviter-paid")).toThrow(Crash);
    retryUntilDone(invitee, inviter, T0 + 2000, 10);
    expect(inviter.coins() - before).toBe(500);
  });

  it("금액은 한 번만 정한다: 그 사이 다른 추천이 쌓여도 재시도한 건의 금액·거래 내용이 바뀌지 않는다(TX_CONFLICT 없음)", () => {
    const inviter = new Account("u_" + "i".repeat(22));
    const first = new Account("u_" + "a".repeat(22));
    expect(() => qualify(first, inviter, T0, "inviter-paid")).toThrow(Crash); // paid 500, link still pending
    // nine more referrals on later days fill the 500-coin tier to the end (10 full) and start the tail tier
    for (let i = 0; i < 12; i++) {
      const other = new Account("u_" + String.fromCharCode(98 + i).repeat(22));
      qualify(other, inviter, T0 + (i + 1) * DAY);
    }
    retryUntilDone(first, inviter, T0 + 20 * DAY);
    expect(state(first)).toMatchObject({ inviter_state: "paid", inviter_amount: 500 });
    verifyBoth(inviter, first);
  });

  it("대조군: 금액을 재시도 때 다시 계산하면 같은 거래 ID가 다른 내용이라 거부된다(그래서 금액은 한 번만 정해 저장한다)", () => {
    const inviter = new Account("u_" + "i".repeat(22));
    const req = { txId: "ref:out:x", source: "event" as const, coins: 500, gems: 0, policyVersion: "REF-1@1", label: "친구 추천 보상", actor: "system" as const, delivery: "direct" as const };
    expect(inviter.grants.issue(inviter.id, req, T0).ok).toBe(true);
    const again = inviter.grants.issue(inviter.id, { ...req, coins: 100 }, T0 + 1);
    expect(again).toMatchObject({ ok: false, code: "TX_CONFLICT" });
  });

  it("한도: 500×10건 → 100×20건 → 0, 하루 3건 초과는 0, 합계는 원장과 일치한다", () => {
    const inviter = new Account("u_" + "i".repeat(22));
    const start = inviter.coins();
    let day = 0;
    let n = 0;
    const paidList: number[] = [];
    while (n < 36) {
      for (let k = 0; k < 3 && n < 36; k++, n++) {
        const invitee = new Account("u_" + n.toString(36).padStart(22, "x"));
        qualify(invitee, inviter, T0 + day * DAY + k * 1000);
        paidList.push(state(invitee).inviter_amount!);
      }
      day++;
    }
    expect(paidList.slice(0, 10)).toEqual(Array(10).fill(500));
    expect(paidList.slice(10, 30)).toEqual(Array(20).fill(100));
    expect(paidList.slice(30)).toEqual(Array(6).fill(0));
    expect(inviter.coins() - start).toBe(10 * 500 + 20 * 100);
    verifyBoth(inviter);
    // a 4th referral on the same day pays nothing (but the invitee is still paid in full)
    const burst = new Account("u_" + "q".repeat(22));
    const burstInviter = new Account("u_" + "w".repeat(22));
    const bursted: number[] = [];
    for (let k = 0; k < 4; k++) {
      const invitee = k === 0 ? burst : new Account("u_" + "e".repeat(21) + k);
      qualify(invitee, burstInviter, T0 + k * 1000);
      bursted.push(state(invitee).inviter_amount!);
      expect(invitee.coins()).toBe(500 + 500);
    }
    expect(bursted).toEqual([500, 500, 500, 0]);
  });

  it("초대한 사람 계정이 없거나 경제 기능을 쓰지 않았어도 초대받은 사람은 지급되고 재시도가 폭주하지 않는다", () => {
    const invitee = new Account("u_" + "n".repeat(22));
    // a deleted / never-economy inviter: the RPC fails permanently (modelled as an account without economy rows)
    const ghost = { id: "u_" + "g".repeat(22), payInviter: () => ({ ok: false as const, code: "NO_ECONOMY" }) } as unknown as Account;
    qualify(invitee, ghost, T0);
    expect(invitee.coins()).toBe(1000);
    expect(state(invitee).inviter_state).toBe("pending");
    // the implementation marks it void after its retry window; the model only pins "no duplicate, no crash"
    for (let i = 0; i < 5; i++) qualify(invitee, ghost, T0 + i * 1000);
    expect(invitee.coins()).toBe(1000);
  });

  it("비상 스위치를 끄면 새 지급은 멈추고, 이미 지급된 건은 되돌리지 않으며, 다시 켜면 대기 건이 한 번만 지급된다", () => {
    const { inviter, invitee } = fresh();
    const before = inviter.coins();
    qualify(invitee, inviter, T0, undefined, false); // inviter side switched off: invitee side was already paid, inviter pending
    expect(inviter.coins()).toBe(before);
    expect(state(invitee).inviter_state).toBe("pending");
    qualify(invitee, inviter, T0 + 1000, undefined, true);
    qualify(invitee, inviter, T0 + 2000, undefined, true);
    expect(inviter.coins() - before).toBe(500);
    verifyBoth(inviter, invitee);
  });

  it("같은 초대받은 사람에 대해 두 번째 '정상 완료'가 와도 추가 지급은 없다", () => {
    const { inviter, invitee } = fresh();
    qualify(invitee, inviter, T0);
    qualify(invitee, inviter, T0 + 5 * 60_000);
    qualify(invitee, inviter, T0 + 10 * 60_000);
    expect(inviter.coins()).toBe(500 + 500);
    expect(invitee.coins()).toBe(500 + 500);
  });
});
