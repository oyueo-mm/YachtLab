import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { ReviewQuotaStore, REVIEW_POLICY_RQ1, reviewMode, type QuotaMetric, type ReviewMode } from "../worker/src/review-quota";
import type { EconSql } from "../worker/src/economy";

/** PASS-INSIGHT-1 (D-950~D-959): the weekly free detailed-review ledger. Node + node:sqlite, no network. */
const MIN = 60_000;
// Wed 2026-12-02 12:00 KST. Monday 2026-12-07 00:00 KST = Sunday 15:00 UTC.
const WED = Date.UTC(2026, 11, 2, 3, 0, 0);
const MON = Date.UTC(2026, 11, 6, 15, 0, 0);
const keys = ["rec-aaaaaaaa", "rec-bbbbbbbb", "rec-cccccccc", "rec-dddddddd", "rec-eeeeeeee", "rec-ffffffff"];

function sql(): EconSql {
  const db = new DatabaseSync(":memory:");
  return {
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*select/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
    transaction<T>(fn: () => T): T {
      db.exec("BEGIN");
      try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; }
    },
  };
}
function make(mode: ReviewMode = "on") {
  const metrics: QuotaMetric[] = [];
  const s = new ReviewQuotaStore(sql(), mode, REVIEW_POLICY_RQ1, (m) => metrics.push(m));
  s.init();
  return { s, metrics };
}
/** Opens and commits one review the way the client does after the analysis is shown. */
function view(s: ReviewQuotaStore, key: string, now: number) {
  const r = s.open(key, now, false);
  if (r.ok) expect(s.commit(key, now + 1000)).toMatchObject({ ok: true });
  return r;
}

describe("review mode switch", () => {
  it("is off unless exactly shadow or on", () => {
    expect(reviewMode(undefined)).toBe("off");
    expect(reviewMode("ON")).toBe("off");
    expect(reviewMode("true")).toBe("off");
    expect(reviewMode("shadow")).toBe("shadow");
    expect(reviewMode("on")).toBe("on");
  });
  it("off never limits and never writes: the beta benefit", () => {
    const { s, metrics } = make("off");
    for (let i = 0; i < 20; i++) expect(s.open("rec-" + String(i).padStart(8, "0"), WED, false)).toEqual({ ok: true, access: "open" });
    expect(s.commit(keys[0], WED)).toMatchObject({ ok: true });
    expect(s.status(WED).used).toBe(0);
    expect(metrics).toEqual([]);
  });
});

describe("weekly free reviews (mode on)", () => {
  it("allows three new matches and refuses the fourth with the status", () => {
    const { s } = make();
    for (const k of keys.slice(0, 3)) expect(view(s, k, WED)).toMatchObject({ ok: true, access: "reserved" });
    const denied = s.open(keys[3], WED, false);
    expect(denied).toMatchObject({ ok: false, code: "QUOTA_EXHAUSTED", status: { limit: 3, used: 3, remaining: 0 } });
    expect(s.status(WED)).toMatchObject({ used: 3, remaining: 0 });
  });

  it("does not charge twice for the same match, on reopen, refresh or a second tab", () => {
    const { s } = make();
    view(s, keys[0], WED);
    for (let i = 0; i < 5; i++) expect(s.open(keys[0], WED + i * MIN, false)).toEqual({ ok: true, access: "repeat" });
    expect(s.commit(keys[0], WED + 9 * MIN)).toEqual({ ok: true, duplicate: true });
    expect(s.status(WED)).toMatchObject({ used: 1, remaining: 2 });
  });

  it("keeps a charged match free to reopen after the week resets, and after the limit is used up", () => {
    const { s } = make();
    for (const k of keys.slice(0, 3)) view(s, k, WED);
    expect(s.open(keys[0], WED + 60 * MIN, false)).toEqual({ ok: true, access: "repeat" });
    expect(s.open(keys[0], MON + 5 * MIN, false)).toEqual({ ok: true, access: "repeat" });
    expect(s.status(MON + 5 * MIN).used).toBe(0);
  });

  it("resets Monday 00:00 KST exactly and carries nothing over", () => {
    const { s } = make();
    for (const k of keys.slice(0, 3)) view(s, k, MON - 10 * MIN); // Sunday 23:50 KST
    expect(s.open(keys[3], MON - 1, false)).toMatchObject({ ok: false, code: "QUOTA_EXHAUSTED" }); // 23:59:59.999
    expect(s.open(keys[3], MON, false)).toMatchObject({ ok: true, access: "reserved" }); // 00:00:00
    const unused = make();
    view(unused.s, keys[0], WED); // only one of three used
    for (const k of keys.slice(1, 5)) view(unused.s, k, MON + 1000);
    // 4 views in the new week: the 4th is refused, so last week's two unused reviews did not carry over
    expect(unused.s.status(MON + 2000)).toMatchObject({ used: 3 });
  });

  it("counts a reservation at once, so two parallel opens cannot both take the last free review", () => {
    const { s } = make();
    view(s, keys[0], WED);
    view(s, keys[1], WED);
    expect(s.open(keys[2], WED, false)).toMatchObject({ ok: true, access: "reserved" });
    expect(s.open(keys[3], WED, false)).toMatchObject({ ok: false, code: "QUOTA_EXHAUSTED" });
  });

  it("does not charge a failed analysis (release), and the same match can be tried again", () => {
    const { s } = make();
    expect(s.open(keys[0], WED, false)).toMatchObject({ access: "reserved" });
    expect(s.release(keys[0], WED + MIN)).toEqual({ ok: true, duplicate: false });
    expect(s.release(keys[0], WED + MIN)).toEqual({ ok: true, duplicate: true });
    expect(s.status(WED + MIN).used).toBe(0);
    expect(view(s, keys[0], WED + 2 * MIN)).toMatchObject({ access: "reserved" });
    expect(s.status(WED + 3 * MIN).used).toBe(1);
  });

  it("never refunds a charged review and bounds refunds so a client cannot fake failures forever", () => {
    const { s } = make();
    view(s, keys[0], WED);
    expect(s.release(keys[0], WED + MIN)).toMatchObject({ ok: false, code: "ALREADY_CHARGED" });
    for (let i = 0; i < REVIEW_POLICY_RQ1.refundsPerWeek; i++) {
      const k = "rec-fail000" + i;
      expect(s.open(k, WED, false)).toMatchObject({ access: "reserved" });
      expect(s.release(k, WED)).toMatchObject({ ok: true });
    }
    expect(s.open(keys[2], WED, false)).toMatchObject({ access: "reserved" });
    expect(s.release(keys[2], WED)).toMatchObject({ ok: false, code: "REFUND_LIMIT" });
    // the held reservation still counts
    expect(s.status(WED).used).toBe(2);
  });

  it("gives back an abandoned reservation within the allowance, then charges it", () => {
    const { s, metrics } = make();
    const later = WED + REVIEW_POLICY_RQ1.reserveTtlMs + MIN;
    s.open(keys[0], WED, false); // closed tab: never committed or released
    expect(s.status(later)).toMatchObject({ used: 0 });
    expect(metrics).toContain("review.quota.refund");
    // use up the rest of the allowance with explicit releases, then abandon one more
    for (let i = 0; i < REVIEW_POLICY_RQ1.refundsPerWeek - 1; i++) { s.open("rec-rel0000" + i, later, false); s.release("rec-rel0000" + i, later); }
    s.open(keys[1], later, false);
    expect(s.status(later + REVIEW_POLICY_RQ1.reserveTtlMs + MIN)).toMatchObject({ used: 1 });
    expect(metrics).toContain("review.quota.expired_charged");
  });

  it("commit without an open reservation fails, and a reservation that expired cannot be committed", () => {
    const { s } = make();
    expect(s.commit(keys[0], WED)).toMatchObject({ ok: false, code: "NOT_RESERVED" });
    s.open(keys[0], WED, false);
    expect(s.commit(keys[0], WED + REVIEW_POLICY_RQ1.reserveTtlMs + MIN)).toMatchObject({ ok: false, code: "NOT_RESERVED" });
  });

  it("rejects malformed keys and never stores them", () => {
    const { s } = make();
    for (const bad of [undefined, 5, "", "short", "x".repeat(97), "has space 12345", "a'; DROP TABLE x;--"]) {
      expect(s.open(bad, WED, false)).toMatchObject({ ok: false, code: "BAD_KEY" });
    }
    expect(s.status(WED).used).toBe(0);
  });

  it("isolates accounts: each account has its own ledger", () => {
    const a = make().s, b = make().s;
    for (const k of keys.slice(0, 3)) view(a, k, WED);
    expect(a.open(keys[3], WED, false)).toMatchObject({ ok: false });
    expect(b.open(keys[3], WED, false)).toMatchObject({ ok: true, access: "reserved" });
  });
});

describe("subscribers and operator bonus", () => {
  it("a subscriber is never limited and stores nothing; losing the entitlement returns to the free count", () => {
    const { s } = make();
    for (let i = 0; i < 10; i++) expect(s.open("rec-sub0000" + i, WED, true)).toEqual({ ok: true, access: "entitled" });
    expect(s.status(WED).used).toBe(0);
    expect(s.open(keys[0], WED, false)).toMatchObject({ access: "reserved" });
  });

  it("an operator bonus raises this week's limit only, capped, with a reason", () => {
    const { s } = make();
    for (const k of keys.slice(0, 3)) view(s, k, WED);
    expect(s.adjust(0, "x", WED)).toMatchObject({ ok: false, code: "BAD_DELTA" });
    expect(s.adjust(1, "  ", WED)).toMatchObject({ ok: false, code: "BAD_REASON" });
    expect(s.adjust(2, "support case", WED)).toEqual({ ok: true, limit: 5 });
    expect(view(s, keys[3], WED)).toMatchObject({ access: "reserved" });
    expect(s.adjust(REVIEW_POLICY_RQ1.maxBonusPerWeek, "again", WED)).toMatchObject({ ok: true, limit: 3 + REVIEW_POLICY_RQ1.maxBonusPerWeek });
    expect(s.status(MON + MIN).limit).toBe(3);
  });
});

describe("shadow mode (measure before limiting)", () => {
  it("never refuses, counts like on, and reports what on would have done", () => {
    const { s, metrics } = make("shadow");
    const results = keys.slice(0, 5).map((k) => s.open(k, WED, false));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.map((r) => (r.ok && r.access === "shadow" ? r.wouldDeny : null))).toEqual([false, false, false, true, true]);
    expect(metrics.filter((m) => m === "review.quota.would_exhaust")).toHaveLength(2);
    expect(s.status(WED)).toMatchObject({ mode: "shadow", used: 5 });
    expect(s.open(keys[0], WED + MIN, false)).toEqual({ ok: true, access: "repeat" });
  });
});
