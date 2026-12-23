import { REFERRAL, inviterAmount, referralLabel } from "../../src/economy/referral/policy";
import type { EconSql } from "./economy";
import type { RewardGrants } from "./grants";

/**
 * REFERRAL-1 two-sided referral payout (policy REF-1@1, docs/economy/ECON-REVIEW-1.md §7). The invitee's and the inviter's
 * wallets live in two account objects, so no transaction spans both. Instead (and proven by tests/referral-worker.test.ts
 * with a crash after every step):
 *   1. invitee object, ONE transaction: link `linked → pending` + invitee grant `ref:in:<invitee>`            (`qualify`)
 *   2. inviter object RPC `payInviter`, ONE transaction: decide the amount ONCE, store it (`referral_out`), grant `ref:out:<invitee>`
 *   3. invitee object: `pending → paid` with the amount                                                       (`settle`)
 * A crash anywhere leaves `pending`; the alarm retries with the same transaction ids and the stored amount, so nothing is
 * paid twice and no TX_CONFLICT can occur. The invitee is paid whatever the inviter's state; an inviter that can never be
 * paid is closed (`void`) after the retry window. Paid grants are never edited or revoked (existing ledger rule).
 * Tables are additive (rollback-safe).
 */
export type LinkRow = { invitee_id: string; inviter_id: string; linked_at: number; qualified_at: number | null; inviter_state: "linked" | "pending" | "paid" | "void"; inviter_amount: number | null; wait_code?: string | null };

export class ReferralStore {
  constructor(private readonly sql: EconSql, private readonly grants: RewardGrants) {}

  init() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS referral_in (invitee_id TEXT PRIMARY KEY, inviter_id TEXT NOT NULL, linked_at INTEGER NOT NULL, qualified_at INTEGER, inviter_state TEXT NOT NULL, inviter_amount INTEGER)");
    // REFERRAL-2: why a pending link has not paid yet (the inviter's last refusal), shown to both sides. Older tables get the column once.
    try {
      this.sql.exec("ALTER TABLE referral_in ADD COLUMN wait_code TEXT");
    } catch {
      /* column already there */
    }
    this.sql.exec("CREATE TABLE IF NOT EXISTS referral_out (invitee_id TEXT PRIMARY KEY, amount INTEGER NOT NULL, at INTEGER NOT NULL)");
  }
  get enabled() {
    return this.grants.isEnabled("referral");
  }
  private row(inviteeId: string): LinkRow | null {
    return this.sql.exec<LinkRow>("SELECT * FROM referral_in WHERE invitee_id = ?", inviteeId).toArray()[0] ?? null;
  }
  /** The invitee's own link, if any. */
  link(inviteeId: string): LinkRow | null {
    return this.row(inviteeId);
  }

  /** Attach this account to an inviter (once, for life). The caller supplies the facts the Worker knows about the account. */
  attach(inviteeId: string, inviterId: string, facts: { createdAt: number; completedMatches: number; rejoinBlockedUntil?: number | null }, now: number): { ok: true; duplicate: boolean } | { ok: false; code: string } {
    if (!this.enabled) return { ok: false, code: "REFERRAL_OFF" };
    if (inviterId === inviteeId) return { ok: false, code: "SELF_REFERRAL" };
    // a deleted-and-rejoined account is inside the re-join cooldown (like the welcome grant): no referral reward until it ends
    if (facts.rejoinBlockedUntil != null && facts.rejoinBlockedUntil > now) return { ok: false, code: "REJOIN_COOLDOWN" };
    return this.sql.transaction(() => {
      const existing = this.row(inviteeId);
      if (existing) return existing.inviter_id === inviterId ? { ok: true as const, duplicate: true } : { ok: false as const, code: "ALREADY_LINKED" };
      if (now - facts.createdAt > REFERRAL.linkWindowMs) return { ok: false as const, code: "NOT_NEW" };
      if (facts.completedMatches > 0) return { ok: false as const, code: "NOT_NEW" };
      this.sql.exec("INSERT INTO referral_in (invitee_id, inviter_id, linked_at, qualified_at, inviter_state, inviter_amount) VALUES (?, ?, ?, NULL, 'linked', NULL)", inviteeId, inviterId, now);
      return { ok: true as const, duplicate: false };
    });
  }

  /** Step 1: the invitee's first qualifying match. Persists `pending`; nothing is paid yet (the invitee's reward follows the inviter's slot, see `settle`). Returns the inviter to settle with, or null. */
  qualify(inviteeId: string, now: number): { inviterId: string } | null {
    if (!this.enabled) return null;
    return this.sql.transaction(() => {
      const r = this.row(inviteeId);
      if (!r || r.inviter_state !== "linked" || now - r.linked_at > REFERRAL.linkWindowMs) return null;
      this.sql.exec("UPDATE referral_in SET inviter_state = 'pending', qualified_at = ? WHERE invitee_id = ? AND inviter_state = 'linked'", now, inviteeId);
      return { inviterId: r.inviter_id };
    });
  }

  /** Step 2 (inviter's object): decide the amount ONCE, store it, pay with a deterministic id. */
  payInviter(inviterId: string, inviteeId: string, facts: { eligible: boolean }, now: number): { ok: true; amount: number; duplicate: boolean } | { ok: false; code: string } {
    return this.sql.transaction(() => {
      const done = this.sql.exec<{ amount: number }>("SELECT amount FROM referral_out WHERE invitee_id = ?", inviteeId).toArray()[0];
      if (done) return { ok: true as const, amount: done.amount, duplicate: true };
      if (!this.enabled) return { ok: false as const, code: "SOURCE_DISABLED" };
      if (!facts.eligible) return { ok: false as const, code: "INVITER_INELIGIBLE" };
      const count = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM referral_out WHERE amount > 0").toArray()[0]?.n ?? 0;
      const today = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM referral_out WHERE at > ?", now - 86_400_000).toArray()[0]?.n ?? 0;
      // the per-day cap only delays: nothing is decided or written, the link stays pending and the alarm retries it
      if (today >= REFERRAL.inviter.perDay && count < REFERRAL.inviter.fullCount + REFERRAL.inviter.tailCount) return { ok: false as const, code: "DAILY_LIMIT" };
      const amount = inviterAmount(count, today);
      if (amount > 0) {
        const g = this.grants.issue(inviterId, { txId: `ref:out:${inviteeId}`, source: "referral", coins: amount, gems: 0, policyVersion: REFERRAL.version, label: referralLabel(), actor: "system", delivery: "direct" }, now);
        if (!g.ok) throw Error(`referral inviter grant refused: ${g.code}`);
      }
      this.sql.exec("INSERT INTO referral_out (invitee_id, amount, at) VALUES (?, ?, ?)", inviteeId, amount, now);
      return { ok: true as const, amount, duplicate: false };
    });
  }

  /**
   * Step 3: the inviter's slot was decided. The invitee's 500 is paid HERE, only while the inviter still had a paying slot, so one
   * shared code cannot mint unlimited invitee rewards (ECON-REVIEW: the inviter limits bound both sides). A slot of 0 (limits spent)
   * closes the link unpaid. Deterministic id `ref:in:<invitee>`, one transaction: a crash re-runs it and pays once.
   */
  settle(inviteeId: string, amount: number, now: number) {
    this.sql.transaction(() => {
      const r = this.row(inviteeId);
      if (!r || r.inviter_state !== "pending") return;
      if (amount <= 0) {
        this.sql.exec("UPDATE referral_in SET inviter_state = 'void', inviter_amount = 0 WHERE invitee_id = ?", inviteeId);
        return;
      }
      if (this.enabled) {
        const g = this.grants.issue(inviteeId, { txId: `ref:in:${inviteeId}`, source: "referral", coins: REFERRAL.inviteeCoins, gems: 0, policyVersion: REFERRAL.version, label: referralLabel(), actor: "system", delivery: "direct" }, now);
        // every precondition is checked before any write, so a refusal means a corrupt store: roll the whole step back
        if (!g.ok) throw Error(`referral invitee grant refused: ${g.code}`);
      } else return; // switched off: stays pending, retried when it is back on (or closed at the window end)
      this.sql.exec("UPDATE referral_in SET inviter_state = 'paid', wait_code = NULL, inviter_amount = ? WHERE invitee_id = ? AND inviter_state = 'pending'", amount, inviteeId);
    });
  }
  /** Remember why the inviter's side refused this time (INVITER_INELIGIBLE, DAILY_LIMIT, ...); a later success or close clears it. */
  note(inviteeId: string, code: string | null) {
    this.sql.exec("UPDATE referral_in SET wait_code = ? WHERE invitee_id = ? AND inviter_state = 'pending'", code, inviteeId);
  }
  /** Close a link whose inviter can never be paid (the invitee keeps theirs). */
  close(inviteeId: string) {
    this.sql.exec("UPDATE referral_in SET inviter_state = 'void' WHERE invitee_id = ? AND inviter_state = 'pending'", inviteeId);
  }
  /** `pending` links to retry (the alarm); links past the retry window are closed first. */
  retryList(now: number): LinkRow[] {
    this.sql.exec("UPDATE referral_in SET inviter_state = 'void' WHERE inviter_state = 'pending' AND qualified_at < ?", now - REFERRAL.retryWindowMs);
    return this.sql.exec<LinkRow>("SELECT * FROM referral_in WHERE inviter_state = 'pending'").toArray();
  }
  pendingCount(): number {
    return this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM referral_in WHERE inviter_state = 'pending'").toArray()[0]?.n ?? 0;
  }

  /** The inviter's own numbers (no ids of invitees). */
  stats(now: number) {
    const paid = this.sql.exec<{ n: number; c: number }>("SELECT count(*) AS n, COALESCE(sum(amount), 0) AS c FROM referral_out WHERE amount > 0").toArray()[0] ?? { n: 0, c: 0 };
    const today = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM referral_out WHERE at > ?", now - 86_400_000).toArray()[0]?.n ?? 0;
    return { paidCount: paid.n, paidCoins: paid.c, todayCount: today, nextAmount: inviterAmount(paid.n, today) };
  }
}

/** Inviter failures that can never succeed on a retry (the link is closed; the invitee keeps theirs). */
export const PERMANENT_INVITER_FAILURES: ReadonlySet<string> = new Set(["NO_ACCOUNT"]);
export type InviterRpc = (inviterId: string) => Promise<{ ok: true; amount: number } | { ok: false; code: string }>;

/**
 * Drive one invitee's referral as far as it goes (qualification, inviter payout, saving the result). Safe to call again at any
 * point: every step is idempotent. `rpc` pays the inviter in THEIR account object (`ReferralStore.payInviter` there); a thrown
 * error (network, crash) leaves the link `pending` for the next call. Returns the link state afterwards.
 */
export async function driveReferral(store: ReferralStore, inviteeId: string, now: number, rpc: InviterRpc): Promise<LinkRow["inviter_state"] | null> {
  store.qualify(inviteeId, now);
  const link = store.link(inviteeId);
  if (!link || link.inviter_state !== "pending") return link?.inviter_state ?? null;
  let r: Awaited<ReturnType<InviterRpc>>;
  try {
    r = await rpc(link.inviter_id);
  } catch {
    store.note(inviteeId, "UNAVAILABLE");
    return "pending";
  }
  if (r.ok) store.settle(inviteeId, r.amount, now);
  else if (PERMANENT_INVITER_FAILURES.has(r.code)) store.close(inviteeId);
  else store.note(inviteeId, r.code);
  return store.link(inviteeId)?.inviter_state ?? null;
}
