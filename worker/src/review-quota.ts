import { economyWeek, nextWeekStart } from "../../src/economy/live/config";
import type { EconSql } from "./economy";

/**
 * PASS-INSIGHT-1 (D-950~D-959): weekly free-review ledger for the "상세 리뷰" (docs/monetization/PASS-INSIGHT-1.md).
 *
 * NOT wired into `index.ts` and no wrangler variable exists: with `REVIEW_QUOTA` unset (the production state) nothing
 * calls this module, and even if called, any mode other than "shadow" / "on" answers `open` without touching storage.
 * No route, no UI and no payment is connected. It counts; it never charges money.
 *
 * What it guarantees (server facts only): a review key is charged at most once per account, reservations count
 * against the limit at once (two parallel opens cannot both take the last free one), a failed analysis is not
 * charged, and the week resets Monday 00:00 KST with no carry-over. What it cannot guarantee: the review analysis
 * runs in the public client, so a caller who skips this ledger still sees the analysis (see the design doc §3).
 *
 * Runtime-free like `EconomyStore` and `MonetizationStore`: any SQLite with `exec`/`transaction`, so Node tests run
 * the same SQL. One store per account (the account's own Durable Object database).
 */

export type ReviewMode = "off" | "shadow" | "on";
/** Anything but exactly "shadow" or "on" is off (a typo or a missing variable never starts counting). */
export const reviewMode = (value: string | undefined): ReviewMode => (value === "shadow" || value === "on" ? value : "off");

/** Entitlement item id the integration looks up in `MonetizationStore.entitlements` (active, not revoked). */
export const INSIGHT_PASS_ITEM = "insight.pass";

export type ReviewPolicy = {
  version: string;
  /** Detailed reviews per account and KST week, not carried over. */
  freePerWeek: number;
  /** Reservations the account may give back per week (failed analysis, closed tab) before they count anyway. */
  refundsPerWeek: number;
  /** A reservation not committed within this time is released (within the refund allowance) or charged. */
  reserveTtlMs: number;
  /** Hard cap on the operator's per-week bonus for one account. */
  maxBonusPerWeek: number;
};
export const REVIEW_POLICY_RQ1: ReviewPolicy = { version: "RQ-1", freePerWeek: 3, refundsPerWeek: 3, reserveTtlMs: 20 * 60_000, maxBonusPerWeek: 20 };

type Fail = { ok: false; code: string; message: string };
const fail = (code: string, message: string): Fail => ({ ok: false, code, message });

export type QuotaStatus = { mode: ReviewMode; week: number; limit: number; used: number; remaining: number; resetsAt: number; policy: string };
export type OpenAccess =
  /** Mode off: nothing is counted and nothing is limited (today's production behaviour, the beta benefit). */
  | { access: "open" }
  /** Subscriber: unlimited, nothing stored. */
  | { access: "entitled" }
  /** The same review key was already charged: free again, no second charge. */
  | { access: "repeat" }
  /** A free review was reserved; the client commits it after the analysis is shown, or releases it on failure. */
  | { access: "reserved"; expiresAt: number }
  /** Shadow mode only: counted like "on", but never refused. `wouldDeny` says the limit would have refused it. */
  | { access: "shadow"; wouldDeny: boolean };

/** Aggregate counters only (no ids, no keys): the integration forwards them to the anonymous play-stats pipeline. */
export type QuotaMetric = "review.quota.open" | "review.quota.repeat" | "review.quota.entitled" | "review.quota.exhausted" | "review.quota.would_exhaust" | "review.quota.refund" | "review.quota.refund_denied" | "review.quota.expired_charged";

const KEY = /^[A-Za-z0-9_.:-]{8,96}$/;

export class ReviewQuotaStore {
  constructor(
    private readonly sql: EconSql,
    private readonly mode: ReviewMode,
    private readonly policy: ReviewPolicy = REVIEW_POLICY_RQ1,
    private readonly count: (metric: QuotaMetric) => void = () => {},
  ) {}

  init() {
    const x = this.sql.exec.bind(this.sql);
    // one row per review key; `week` is the KST week the reservation or charge counts in
    x("CREATE TABLE IF NOT EXISTS review_views (key TEXT PRIMARY KEY, week INTEGER NOT NULL, state TEXT NOT NULL, reserved_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, charged_at INTEGER)");
    x("CREATE INDEX IF NOT EXISTS review_views_week ON review_views (week, state)");
    // operator bonus: an audited, per-week addition to one account's limit (support cases)
    x("CREATE TABLE IF NOT EXISTS review_adjust (id INTEGER PRIMARY KEY AUTOINCREMENT, week INTEGER NOT NULL, delta INTEGER NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL)");
  }

  private active() {
    return this.mode !== "off";
  }

  /** Reservations past their time: given back while the week's refund allowance lasts, else they count. */
  private sweep(now: number) {
    const stale = this.sql.exec<{ key: string; week: number }>("SELECT key, week FROM review_views WHERE state = 'reserved' AND expires_at <= ? ORDER BY expires_at", now).toArray();
    for (const row of stale) {
      if (this.refundsUsed(row.week) < this.policy.refundsPerWeek) {
        this.sql.exec("UPDATE review_views SET state = 'released' WHERE key = ?", row.key);
        this.count("review.quota.refund");
      } else {
        this.sql.exec("UPDATE review_views SET state = 'charged', charged_at = ? WHERE key = ?", now, row.key);
        this.count("review.quota.expired_charged");
      }
    }
  }

  private refundsUsed(week: number) {
    return this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM review_views WHERE week = ? AND state = 'released'", week).toArray()[0].n;
  }

  private limit(week: number) {
    const bonus = this.sql.exec<{ n: number | null }>("SELECT SUM(delta) AS n FROM review_adjust WHERE week = ?", week).toArray()[0].n ?? 0;
    return this.policy.freePerWeek + Math.min(this.policy.maxBonusPerWeek, Math.max(0, bonus));
  }

  private used(week: number) {
    // live reservations and charges both count: the last free review cannot be taken twice in parallel
    return this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM review_views WHERE week = ? AND state IN ('reserved', 'charged')", week).toArray()[0].n;
  }

  status(now: number): QuotaStatus {
    return this.sql.transaction(() => {
      this.sweep(now);
      const week = economyWeek(now), limit = this.limit(week), used = this.used(week);
      return { mode: this.mode, week, limit, used, remaining: Math.max(0, limit - used), resetsAt: nextWeekStart(now), policy: this.policy.version };
    });
  }

  /**
   * Asks to open the detailed review of one match. `key` is the server-known record id when the match is one of the
   * account's synced records (preferred: the server can check it exists), else a stable hash of the match.
   * `entitled` is a server fact from the entitlement table, never a client claim.
   */
  open(key: unknown, now: number, entitled: boolean): { ok: true } & OpenAccess | Fail & { status: QuotaStatus } | Fail {
    if (!this.active()) return { ok: true, access: "open" };
    if (typeof key !== "string" || !KEY.test(key)) return fail("BAD_KEY", "review key is invalid");
    return this.sql.transaction(() => {
      this.sweep(now);
      if (entitled) {
        this.count("review.quota.entitled");
        return { ok: true as const, access: "entitled" as const };
      }
      const week = economyWeek(now);
      const row = this.sql.exec<{ state: string; week: number; expires_at: number }>("SELECT state, week, expires_at FROM review_views WHERE key = ?", key).toArray()[0];
      // a review charged in any earlier week is still free to reopen; a live reservation is the same view continuing
      if (row?.state === "charged" || row?.state === "reserved") {
        this.count("review.quota.repeat");
        return { ok: true as const, access: "repeat" as const };
      }
      const limit = this.limit(week), used = this.used(week);
      const exhausted = used >= limit;
      if (exhausted && this.mode === "on") {
        this.count("review.quota.exhausted");
        return { ...fail("QUOTA_EXHAUSTED", "this week's free detailed reviews are used up"), status: { mode: this.mode, week, limit, used, remaining: 0, resetsAt: nextWeekStart(now), policy: this.policy.version } };
      }
      const expiresAt = now + this.policy.reserveTtlMs;
      // shadow mode only measures: the view counts at once (no client step is needed), so exhaustion is what "on" would see
      const state = this.mode === "shadow" ? "charged" : "reserved";
      // a released row of the same key is reused (the primary key is the key)
      this.sql.exec("INSERT INTO review_views (key, week, state, reserved_at, expires_at, charged_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET week = excluded.week, state = excluded.state, reserved_at = excluded.reserved_at, expires_at = excluded.expires_at, charged_at = excluded.charged_at", key, week, state, now, expiresAt, state === "charged" ? now : null);
      if (this.mode === "shadow") {
        if (exhausted) this.count("review.quota.would_exhaust");
        return { ok: true as const, access: "shadow" as const, wouldDeny: exhausted };
      }
      return { ok: true as const, access: "reserved" as const, expiresAt };
    });
  }

  /** The analysis was shown: the reservation becomes a charge. Idempotent. */
  commit(key: unknown, now: number): { ok: true; duplicate: boolean } | Fail {
    if (!this.active()) return { ok: true, duplicate: true };
    if (typeof key !== "string" || !KEY.test(key)) return fail("BAD_KEY", "review key is invalid");
    return this.sql.transaction(() => {
      this.sweep(now);
      const row = this.sql.exec<{ state: string }>("SELECT state FROM review_views WHERE key = ?", key).toArray()[0];
      if (row?.state === "charged") return { ok: true as const, duplicate: true };
      if (row?.state !== "reserved") return fail("NOT_RESERVED", "no open reservation for this review");
      this.sql.exec("UPDATE review_views SET state = 'charged', charged_at = ? WHERE key = ?", now, key);
      return { ok: true as const, duplicate: false };
    });
  }

  /**
   * The analysis failed or was abandoned: the reservation is given back, within the week's refund allowance (a client
   * that "fails" every time cannot get unlimited reviews). A charged review is never refunded.
   */
  release(key: unknown, now: number): { ok: true; duplicate: boolean } | Fail {
    if (!this.active()) return { ok: true, duplicate: true };
    if (typeof key !== "string" || !KEY.test(key)) return fail("BAD_KEY", "review key is invalid");
    return this.sql.transaction(() => {
      this.sweep(now);
      const row = this.sql.exec<{ state: string; week: number }>("SELECT state, week FROM review_views WHERE key = ?", key).toArray()[0];
      if (!row || row.state === "released") return { ok: true as const, duplicate: true };
      if (row.state === "charged") return fail("ALREADY_CHARGED", "this review was already counted");
      if (this.refundsUsed(row.week) >= this.policy.refundsPerWeek) {
        this.count("review.quota.refund_denied");
        return fail("REFUND_LIMIT", "too many given-back reviews this week");
      }
      this.sql.exec("UPDATE review_views SET state = 'released' WHERE key = ?", key);
      this.count("review.quota.refund");
      return { ok: true as const, duplicate: false };
    });
  }

  /** Operator bonus for the current week (support). Positive only, capped; the reason is the audit text. */
  adjust(delta: unknown, reason: unknown, now: number): { ok: true; limit: number } | Fail {
    if (typeof delta !== "number" || !Number.isInteger(delta) || delta < 1 || delta > this.policy.maxBonusPerWeek) return fail("BAD_DELTA", "bonus must be a small positive integer");
    if (typeof reason !== "string" || !reason.trim() || reason.length > 200) return fail("BAD_REASON", "a reason is required");
    const week = economyWeek(now);
    this.sql.exec("INSERT INTO review_adjust (week, delta, reason, at) VALUES (?, ?, ?, ?)", week, delta, reason.trim(), now);
    return { ok: true, limit: this.limit(week) };
  }
}
