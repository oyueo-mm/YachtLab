import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { APPROVED_SOURCES, RewardGrants, type GrantSource } from "../worker/src/grants";
import { ReferralStore, driveReferral } from "../worker/src/referral";
import { issueInviteCode, verifyInviteCode } from "../worker/src/referral-code";
import { REFERRAL, inviterAmount, inviterProgress, qualifyingMatch } from "../src/economy/referral/policy";

/**
 * REFERRAL-1 (REF-1@1): the REAL ReferralStore over two real accounts (RewardGrants + EconomyStore, SQLite), driven with a
 * crash injected after every step. This revives tests/referral-saga-model.test.ts (ECON-REVIEW-1 §7.3) against the implementation.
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
const DAY = 86_400_000;
const T0 = Date.parse("2026-12-21T12:00:00+09:00");
const ON: ReadonlySet<GrantSource> = new Set([...APPROVED_SOURCES, "referral"] as GrantSource[]);

class Account {
  readonly db = sql();
  readonly econ = new EconomyStore(this.db);
  readonly grants: RewardGrants;
  readonly ref: ReferralStore;
  constructor(readonly id: string, enabled: ReadonlySet<GrantSource> = ON) {
    this.econ.init();
    this.econ.welcome(id, T0, null);
    this.grants = new RewardGrants(this.db, this.econ, { enabled });
    this.grants.init();
    this.ref = new ReferralStore(this.db, this.grants);
    this.ref.init();
  }
  coins() {
    return this.econ.balance().coins;
  }
}
const uid = (c: string) => "u_" + c.repeat(22);
/** The inviter RPC as the Worker wires it: pays in the inviter's own account object. */
const rpcTo = (inviter: Account, opts: { eligible?: boolean; crashAfter?: boolean; crashBefore?: boolean } = {}) => async (inviterId: string) => {
  expect(inviterId).toBe(inviter.id);
  if (opts.crashBefore) throw new Error("network");
  const r = inviter.ref.payInviter(inviter.id, currentInvitee, { eligible: opts.eligible ?? true }, now);
  if (opts.crashAfter) throw new Error("response lost");
  return r.ok ? { ok: true as const, amount: r.amount } : r;
};
let currentInvitee = "";
let now = T0;
const link = (invitee: Account, inviter: Account, at = T0) => invitee.ref.attach(invitee.id, inviter.id, { createdAt: at - 1000, completedMatches: 0 }, at);
const drive = (invitee: Account, rpc: ReturnType<typeof rpcTo>, at: number) => {
  currentInvitee = invitee.id;
  now = at;
  return driveReferral(invitee.ref, invitee.id, at, rpc);
};
const verify = (...a: Account[]) => a.forEach((x) => expect(x.econ.verify().ok && x.grants.verify().ok).toBe(true));

describe("추천 정책 REF-1@1", () => {
  it("초대한 사람 금액: 500×10 → 100×20 → 0, 하루 3건 초과는 0", () => {
    expect([0, 9, 10, 29, 30].map((n) => inviterAmount(n, 0))).toEqual([500, 500, 100, 100, 0]);
    expect(inviterAmount(0, 3)).toBe(0);
    expect(inviterAmount(0, 2)).toBe(500);
  });
  it("정상 완료 판정: 서버 검증·보상 가능·완료·180초·60점", () => {
    const m = { source: "server", verification: "server-verified", kind: "random", endReason: "completed", startedAt: 0, endedAt: REFERRAL.minDurationMs, score: 60 };
    expect(qualifyingMatch(m, "ok")).toBe(true);
    expect(qualifyingMatch({ ...m, kind: "friend" }, "ok")).toBe(true);
    for (const bad of [{ ...m, source: "client" }, { ...m, kind: "ai" }, { ...m, endReason: "resign" }, { ...m, endedAt: REFERRAL.minDurationMs - 1 }, { ...m, score: 59 }]) expect(qualifyingMatch(bad, "ok")).toBe(false);
    for (const reason of ["self-play", "friend-cap", "same-opponent-cap", "low-score", "own-forfeit"]) expect(qualifyingMatch(m, reason)).toBe(false);
  });
});

describe("초대 코드", () => {
  const secret = "s".repeat(40);
  it("발급한 코드만 통과하고, 변조·다른 키·형식 오류는 거부한다", async () => {
    const code = await issueInviteCode(secret, uid("i"));
    expect(await verifyInviteCode(secret, code)).toBe(uid("i"));
    expect(await verifyInviteCode(secret, code.replace(uid("i"), uid("x")))).toBeNull();
    expect(await verifyInviteCode("t".repeat(40), code)).toBeNull();
    expect(await verifyInviteCode(secret, "r1.bad")).toBeNull();
    expect(await verifyInviteCode("short", code)).toBeNull();
  });
});

describe("연결(attach)", () => {
  it("자기 추천·기존 완료 경기가 있는 계정·가입 14일 뒤·두 번째 초대·꺼짐은 거부", () => {
    const inviter = new Account(uid("i"));
    const a = new Account(uid("a"));
    expect(a.ref.attach(a.id, a.id, { createdAt: T0, completedMatches: 0 }, T0)).toMatchObject({ ok: false, code: "SELF_REFERRAL" });
    expect(a.ref.attach(a.id, inviter.id, { createdAt: T0, completedMatches: 1 }, T0)).toMatchObject({ ok: false, code: "NOT_NEW" });
    expect(a.ref.attach(a.id, inviter.id, { createdAt: T0 - REFERRAL.linkWindowMs - 1, completedMatches: 0 }, T0)).toMatchObject({ ok: false, code: "NOT_NEW" });
    // delete → re-join → link: refused inside the re-join cooldown, allowed after it
    expect(a.ref.attach(a.id, inviter.id, { createdAt: T0, completedMatches: 0, rejoinBlockedUntil: T0 + DAY }, T0)).toMatchObject({ ok: false, code: "REJOIN_COOLDOWN" });
    expect(link(a, inviter)).toEqual({ ok: true, duplicate: false });
    expect(link(a, inviter)).toEqual({ ok: true, duplicate: true });
    expect(a.ref.attach(a.id, uid("o"), { createdAt: T0, completedMatches: 0 }, T0)).toMatchObject({ ok: false, code: "ALREADY_LINKED" });
    const off = new Account(uid("b"), APPROVED_SOURCES);
    expect(off.ref.attach(off.id, inviter.id, { createdAt: T0, completedMatches: 0 }, T0)).toMatchObject({ ok: false, code: "REFERRAL_OFF" });
  });
});

describe("양쪽 지급(실제 ReferralStore, 두 계정)", () => {
  const fresh = () => ({ inviter: new Account(uid("i")), invitee: new Account(uid("n")) });
  it("정상: 양쪽 500코인이 한 번씩, 원장이 맞는다", async () => {
    const { inviter, invitee } = fresh();
    const before = [inviter.coins(), invitee.coins()];
    link(invitee, inviter);
    expect(await drive(invitee, rpcTo(inviter), T0 + 1000)).toBe("paid");
    expect([inviter.coins() - before[0], invitee.coins() - before[1]]).toEqual([500, 500]);
    verify(inviter, invitee);
  });
  it("연결이 없거나 꺼져 있으면 지급 없음", async () => {
    const { inviter, invitee } = fresh();
    expect(await drive(invitee, rpcTo(inviter), T0)).toBeNull();
    const off = new Account(uid("o"), APPROVED_SOURCES);
    off.ref.init();
    expect(off.ref.qualify(off.id, T0)).toBeNull();
  });
  for (const [name, opts] of [["초대한 쪽 호출 전 장애", { crashBefore: true }], ["초대한 쪽은 지급됐는데 응답 유실", { crashAfter: true }]] as const) {
    it(`${name}: 재시도가 양쪽을 정확히 한 번씩만 지급한다`, async () => {
      const { inviter, invitee } = fresh();
      const before = [inviter.coins(), invitee.coins()];
      link(invitee, inviter);
      expect(await drive(invitee, rpcTo(inviter, opts), T0 + 1000)).toBe("pending");
      expect(await drive(invitee, rpcTo(inviter, opts), T0 + 2000)).toBe("pending");
      expect(await drive(invitee, rpcTo(inviter), T0 + 3000)).toBe("paid");
      expect(await drive(invitee, rpcTo(inviter), T0 + 4000)).toBe("paid");
      expect([inviter.coins() - before[0], invitee.coins() - before[1]]).toEqual([500, 500]);
      verify(inviter, invitee);
    });
  }
  it("금액은 한 번만 정해 저장한다: 재시도 사이 다른 추천이 쌓여도 원래 금액(TX_CONFLICT 없음)", async () => {
    const inviter = new Account(uid("i"));
    const first = new Account(uid("a"));
    link(first, inviter);
    await drive(first, rpcTo(inviter, { crashAfter: true }), T0 + 1000); // inviter paid 500, link pending
    for (let i = 0; i < 12; i++) {
      const other = new Account(uid(String.fromCharCode(98 + i)));
      link(other, inviter, T0 + (i + 1) * DAY);
      await drive(other, rpcTo(inviter), T0 + (i + 1) * DAY + 1000);
    }
    expect(await drive(first, rpcTo(inviter), T0 + 20 * DAY)).toBe("paid");
    expect(first.ref.link(first.id)?.inviter_amount).toBe(500);
    verify(inviter, first);
  });
  it("한도: 500×10 → 100×20 → 0, 초대받은 쪽도 초대자 슬롯이 있을 때만 500, 합계는 원장과 일치", async () => {
    const inviter = new Account(uid("i"));
    const start = inviter.coins();
    const amounts: number[] = [];
    let n = 0;
    for (let day = 0; n < 36; day++) {
      for (let k = 0; k < 3 && n < 36; k++, n++) {
        const invitee = new Account(uid(n.toString(36).padStart(1, "x")) .slice(0, 2) + n.toString(36).padStart(20, "y"));
        const before = invitee.coins();
        link(invitee, inviter, T0 + day * DAY + k * 1000);
        await drive(invitee, rpcTo(inviter), T0 + day * DAY + k * 1000 + 500);
        const amount = invitee.ref.link(invitee.id)!.inviter_amount!;
        amounts.push(amount);
        // the invitee's 500 follows the inviter's slot: once the inviter's limits are spent nobody is paid
        expect(invitee.coins() - before).toBe(amount > 0 ? 500 : 0);
        if (amount === 0) expect(invitee.ref.link(invitee.id)?.inviter_state).toBe("void");
      }
    }
    expect(amounts.slice(0, 10)).toEqual(Array(10).fill(500));
    expect(amounts.slice(10, 30)).toEqual(Array(20).fill(100));
    expect(amounts.slice(30)).toEqual(Array(6).fill(0));
    expect(inviter.coins() - start).toBe(10 * 500 + 20 * 100);
    expect(inviter.ref.stats(T0 + 40 * DAY)).toMatchObject({ paidCount: 30, paidCoins: 7000 });
    verify(inviter);
    const burst = new Account(uid("w"));
    const states: string[] = [];
    let fourth: Account | null = null;
    for (let k = 0; k < 4; k++) {
      const invitee = new Account(uid("e").slice(0, 21) + k);
      link(invitee, burst, T0 + k * 1000);
      states.push((await drive(invitee, rpcTo(burst), T0 + k * 1000 + 500)) ?? "none");
      fourth = invitee;
    }
    // the 4th invitee of a day is only delayed (nothing decided, nobody paid); the next day it is paid in full
    expect(states).toEqual(["paid", "paid", "paid", "pending"]);
    expect(fourth!.coins()).toBe(500);
    expect(await drive(fourth!, rpcTo(burst), T0 + DAY + 5000)).toBe("paid");
    expect(fourth!.coins()).toBe(1000);
  });
  it("초대한 사람이 자격 미달이면 양쪽 보류, 자격이 생기면 양쪽 한 번씩 지급", async () => {
    const { inviter, invitee } = fresh();
    link(invitee, inviter);
    expect(await drive(invitee, rpcTo(inviter, { eligible: false }), T0 + 1000)).toBe("pending");
    expect(invitee.coins()).toBe(500);
    expect(inviter.coins()).toBe(500);
    expect(await drive(invitee, rpcTo(inviter), T0 + 2000)).toBe("paid");
    expect(inviter.coins()).toBe(1000);
    expect(invitee.coins()).toBe(1000);
  });
  it("초대한 계정이 없으면(영구 실패) 닫고 아무도 받지 않으며, 재시도가 더 지급하지 않는다", async () => {
    const invitee = new Account(uid("n"));
    link(invitee, new Account(uid("i")));
    const ghost = async () => ({ ok: false as const, code: "NO_ACCOUNT" });
    expect(await driveReferral(invitee.ref, invitee.id, T0 + 1000, ghost)).toBe("void");
    expect(await driveReferral(invitee.ref, invitee.id, T0 + 2000, ghost)).toBe("void");
    expect(invitee.coins()).toBe(500);
  });
  it("재시도 창(14일)이 지난 보류 건은 닫힌다", async () => {
    const { inviter, invitee } = fresh();
    link(invitee, inviter);
    await drive(invitee, rpcTo(inviter, { crashBefore: true }), T0 + 1000);
    expect(invitee.ref.retryList(T0 + 1000 + REFERRAL.retryWindowMs + 1)).toEqual([]);
    expect(invitee.ref.link(invitee.id)?.inviter_state).toBe("void");
  });
  it("스위치(초대한 쪽) 끔 → 보류·지급 0, 켬 → 한 번만 지급", async () => {
    const inviter = new Account(uid("i"), APPROVED_SOURCES);
    const invitee = new Account(uid("n"));
    link(invitee, inviter);
    const before = inviter.coins();
    expect(await drive(invitee, rpcTo(inviter), T0 + 1000)).toBe("pending");
    expect(inviter.coins()).toBe(before);
    const on = new Account(uid("i"));
    inviter.db.db.exec("SELECT 1");
    const rpc = async (): Promise<{ ok: true; amount: number } | { ok: false; code: string }> => {
      const r = on.ref.payInviter(on.id, invitee.id, { eligible: true }, T0 + 2000);
      return r.ok ? { ok: true, amount: r.amount } : r;
    };
    expect(await driveReferral(invitee.ref, invitee.id, T0 + 2000, rpc)).toBe("paid");
    expect(await driveReferral(invitee.ref, invitee.id, T0 + 3000, rpc)).toBe("paid");
    expect(on.coins() - 500).toBe(500);
  });
  it("같은 초대받은 사람의 두 번째 정상 완료·동시 호출은 추가 지급이 없다", async () => {
    const { inviter, invitee } = fresh();
    link(invitee, inviter);
    await Promise.all([drive(invitee, rpcTo(inviter), T0 + 1000), drive(invitee, rpcTo(inviter), T0 + 1000)]);
    await drive(invitee, rpcTo(inviter), T0 + 5 * 60_000);
    expect(inviter.coins()).toBe(1000);
    expect(invitee.coins()).toBe(1000);
    verify(inviter, invitee);
  });
  it("한쪽이 거절하면 사유를 저장하고(대기 사유 표시), 지급되면 지운다", async () => {
    const { inviter, invitee } = fresh();
    link(invitee, inviter);
    expect(await drive(invitee, rpcTo(inviter, { eligible: false }), T0 + 1000)).toBe("pending");
    expect(invitee.ref.link(invitee.id)?.wait_code).toBe("INVITER_INELIGIBLE");
    expect(await drive(invitee, rpcTo(inviter, { crashBefore: true }), T0 + 2000)).toBe("pending");
    expect(invitee.ref.link(invitee.id)?.wait_code).toBe("UNAVAILABLE");
    expect(await drive(invitee, rpcTo(inviter), T0 + 3000)).toBe("paid");
    expect(invitee.ref.link(invitee.id)?.wait_code).toBeNull();
  });
  it("하루 한도로 늦어진 초대는 사유 DAILY_LIMIT, 다음 날 지급", async () => {
    const burst = new Account(uid("w"));
    let fourth: Account | null = null;
    for (let k = 0; k < 4; k++) {
      const invitee = new Account(uid("e").slice(0, 21) + k);
      link(invitee, burst, T0 + k * 1000);
      await drive(invitee, rpcTo(burst), T0 + k * 1000 + 500);
      fourth = invitee;
    }
    expect(fourth!.ref.link(fourth!.id)).toMatchObject({ inviter_state: "pending", wait_code: "DAILY_LIMIT" });
    expect(await drive(fourth!, rpcTo(burst), T0 + DAY + 1000)).toBe("paid");
  });
  it("초대자 자격 진행: 남은 일수와 경기 수를 한 규칙으로 계산한다", () => {
    expect(inviterProgress(T0, 0, T0)).toEqual({ eligible: false, daysLeft: 3, matchesLeft: 3 });
    expect(inviterProgress(T0 - 2 * DAY - 1000, 5, T0)).toEqual({ eligible: false, daysLeft: 1, matchesLeft: 0 });
    expect(inviterProgress(T0 - 3 * DAY, 3, T0)).toEqual({ eligible: true, daysLeft: 0, matchesLeft: 0 });
  });
});
