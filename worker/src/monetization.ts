import { economyDay } from "../../src/economy/live/config";
import { ITEMS } from "../../src/economy/live/catalog";
import { AD_POLICY_CANDIDATES, RECOMMENDED_AD_POLICY, drawPoolConflicts, validateSkus, type AdPlacement, type AdPolicy, type MonetizationFlags, type Sku } from "../../src/monetization/config";
import type { EconSql } from "./economy";

/**
 * MONETIZATION-1 test environment: a MOCK rewarded-ad flow and a MOCK cosmetic-order flow (D-705~D-709).
 *
 * This module is not wired into `index.ts` and no wrangler variable enables it: with `ADS_MODE` / `PAY_MODE`
 * unset (the production state) every method answers `ADS_OFF` / `PAY_OFF` and touches nothing. "mock" is the
 * only other mode; a real ad network or payment gateway is not implemented and cannot be switched on from
 * here (docs/monetization/MONETIZATION-1.md §6 lists what the OWNER must provide first).
 *
 * Runtime-free like `EconomyStore` (any SQLite with `exec`/`transaction`), so Node tests run the same SQL.
 * The store never writes coins itself: a reward goes through the `credit` callback the integration supplies
 * (the economy ledger, with its own idempotency key `ad:<sessionId>`). Money never creates currency (D-681).
 */

type Fail = { ok: false; code: string; message: string };
const fail = (code: string, message: string): Fail => ({ ok: false, code, message });

export type AdSession = { sessionId: string; placement: AdPlacement; startedAt: number; expiresAt: number; minWatchMs: number };
/** What the integration writes to the economy ledger: coins only, one idempotent event per session. */
/** `funding: "ad"` keeps ad coins apart from play coins in the ledger (the integration must store it, not "play"). */
export type AdCredit = { eventId: string; coins: number; label: string; funding: "ad"; kind: "ad" };
export type AdStatus = { day: number; viewsToday: number; viewsLeft: number; nextViewAt: number; policy: string };

/** The mock provider's proof of a finished view. A real network sends a signed server-side callback instead. */
export const mockAdReceipt = (sessionId: string) => `mock-receipt:${sessionId}`;
/** The mock payment provider's proof that a payment succeeded. */
export const mockPaymentReceipt = (orderId: string) => `mock-paid:${orderId}`;

/** How long an unpaid order stays open: about a payment-window length. Later payments are still honoured (see orderPaid). */
export const ORDER_TTL_MS = 30 * 60_000;

export type OrderRow = { orderId: string; requestId: string; userId: string; sku: string; priceKrw: number; status: "created" | "fulfilled" | "refunded" | "needs_refund" | "expired" | "cancelled"; createdAt: number; updatedAt: number };

function rand(prefix: string) {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return prefix + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export class MonetizationStore {
  private readonly policy: AdPolicy;
  private readonly skus: Map<string, Sku>;

  constructor(private readonly sql: EconSql, private readonly flags: MonetizationFlags, opts: { policy?: string | AdPolicy; skus?: readonly Sku[]; catalog?: Parameters<typeof drawPoolConflicts>[1] } = {}) {
    this.policy = typeof opts.policy === "object" ? opts.policy : AD_POLICY_CANDIDATES[opts.policy ?? RECOMMENDED_AD_POLICY];
    const skus = opts.skus ?? [];
    const problems = validateSkus(skus);
    if (problems.length) throw new Error(`invalid skus: ${problems.join("; ")}`);
    const pooled = drawPoolConflicts(skus, opts.catalog ?? ITEMS);
    if (pooled.length) throw new Error(`paid items are in the coin draw pool: ${pooled.join(", ")}`);
    this.skus = new Map(skus.map((s) => [s.id, s]));
  }

  init() {
    const x = this.sql.exec.bind(this.sql);
    x("CREATE TABLE IF NOT EXISTS ad_views (session_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, placement TEXT NOT NULL, started_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, status TEXT NOT NULL, completed_at INTEGER, day INTEGER NOT NULL, coins INTEGER NOT NULL DEFAULT 0, policy TEXT NOT NULL)");
    x("CREATE INDEX IF NOT EXISTS ad_views_user ON ad_views (user_id, day, status)");
    x("CREATE TABLE IF NOT EXISTS orders (order_id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, sku TEXT NOT NULL, price_krw INTEGER NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, provider TEXT NOT NULL)");
    x("CREATE TABLE IF NOT EXISTS entitlements (order_id TEXT NOT NULL, item_id TEXT NOT NULL, user_id TEXT NOT NULL, granted_at INTEGER NOT NULL, revoked_at INTEGER, PRIMARY KEY (order_id, item_id))");
    // one active entitlement per account and item, whatever the order flow does
    x("CREATE UNIQUE INDEX IF NOT EXISTS entitlements_active ON entitlements (user_id, item_id) WHERE revoked_at IS NULL");
  }

  /* -------------------------------------------------------------------------------------------- ads */

  private adsOff(): Fail | null {
    return this.flags.ads === "mock" ? null : fail("ADS_OFF", "rewarded ads are off");
  }

  adStatus(userId: string, now: number): { ok: true; status: AdStatus } | Fail {
    const off = this.adsOff();
    if (off) return off;
    const day = economyDay(now);
    const done = this.sql.exec<{ n: number; last: number | null }>("SELECT COUNT(*) AS n, MAX(completed_at) AS last FROM ad_views WHERE user_id = ? AND day = ? AND status = 'done'", userId, day).toArray()[0];
    const last = this.sql.exec<{ last: number | null }>("SELECT MAX(completed_at) AS last FROM ad_views WHERE user_id = ? AND status = 'done'", userId).toArray()[0]?.last ?? null;
    return { ok: true, status: { day, viewsToday: done.n, viewsLeft: Math.max(0, this.policy.dailyViews - done.n), nextViewAt: last === null ? 0 : last + this.policy.cooldownMs, policy: this.policy.id } };
  }

  /** Starts one view. Members only; guests and signed-out visitors never earn ad coins (no stable identity to cap). */
  adStart(userId: string, placement: unknown, now: number, who: { member: boolean }): { ok: true; session: AdSession } | Fail {
    const off = this.adsOff();
    if (off) return off;
    if (!who.member) return fail("MEMBER_ONLY", "sign in to watch for coins");
    if (typeof placement !== "string" || !(this.policy.placements as readonly string[]).includes(placement)) return fail("BAD_PLACEMENT", "this placement has no offer");
    return this.sql.transaction(() => {
      const st = this.adStatus(userId, now);
      if (!st.ok) return st;
      if (st.status.viewsLeft <= 0) return fail("DAILY_CAP", "today's rewarded views are used up");
      if (now < st.status.nextViewAt) return fail("COOLDOWN", "wait before the next view");
      // one open view per account: an unexpired one is returned as it is, an expired one is closed.
      const open = this.sql.exec<{ session_id: string; placement: string; started_at: number; expires_at: number }>("SELECT session_id, placement, started_at, expires_at FROM ad_views WHERE user_id = ? AND status = 'open'", userId).toArray();
      for (const row of open) {
        if (row.expires_at > now) return { ok: true as const, session: { sessionId: row.session_id, placement: row.placement as AdPlacement, startedAt: row.started_at, expiresAt: row.expires_at, minWatchMs: this.policy.minWatchMs } };
        this.sql.exec("UPDATE ad_views SET status = 'expired' WHERE session_id = ?", row.session_id);
      }
      const sessionId = rand("ad_");
      const expiresAt = now + this.policy.sessionTtlMs;
      this.sql.exec("INSERT INTO ad_views (session_id, user_id, placement, started_at, expires_at, status, day, policy) VALUES (?, ?, ?, ?, ?, 'open', ?, ?)", sessionId, userId, placement, now, expiresAt, economyDay(now), this.policy.id);
      return { ok: true as const, session: { sessionId, placement: placement as AdPlacement, startedAt: now, expiresAt, minWatchMs: this.policy.minWatchMs } };
    });
  }

  /**
   * Finishes a view with the provider's proof. The reward is granted once per session: a replayed request finds the
   * session already done and answers `duplicate` with no second credit. Caps are checked again here because two
   * sessions cannot overlap, but the policy or the clock may have moved between start and completion.
   */
  adComplete(userId: string, sessionId: unknown, receipt: unknown, now: number, credit: (c: AdCredit) => void): { ok: true; duplicate: boolean; coins: number } | Fail {
    const off = this.adsOff();
    if (off) return off;
    if (typeof sessionId !== "string" || typeof receipt !== "string") return fail("BAD_REQUEST", "session and receipt are required");
    return this.sql.transaction(() => {
      const row = this.sql.exec<{ user_id: string; status: string; started_at: number; expires_at: number; day: number; coins: number; placement: string }>("SELECT user_id, status, started_at, expires_at, day, coins, placement FROM ad_views WHERE session_id = ?", sessionId).toArray()[0];
      if (!row || row.user_id !== userId) return fail("NO_SESSION", "no such view");
      if (row.status === "done") return { ok: true as const, duplicate: true, coins: row.coins };
      if (row.status !== "open") return fail("SESSION_CLOSED", "this view was abandoned");
      if (now > row.expires_at) {
        this.sql.exec("UPDATE ad_views SET status = 'expired' WHERE session_id = ?", sessionId);
        return fail("SESSION_EXPIRED", "this view timed out");
      }
      if (receipt !== mockAdReceipt(sessionId)) return fail("BAD_RECEIPT", "the provider proof does not match");
      if (now - row.started_at < this.policy.minWatchMs) return fail("TOO_FAST", "the view finished too quickly");
      const day = economyDay(now);
      const done = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM ad_views WHERE user_id = ? AND day = ? AND status = 'done'", userId, day).toArray()[0].n;
      if (done >= this.policy.dailyViews) return fail("DAILY_CAP", "today's rewarded views are used up");
      credit({ eventId: `ad:${sessionId}`, coins: this.policy.coinsPerView, label: "보상형 광고(모의)", funding: "ad", kind: "ad" });
      this.sql.exec("UPDATE ad_views SET status = 'done', completed_at = ?, coins = ?, day = ? WHERE session_id = ?", now, this.policy.coinsPerView, day, sessionId);
      return { ok: true as const, duplicate: false, coins: this.policy.coinsPerView };
    });
  }

  /** Coins handed out by ads in total and today (for the issuance dashboard and the kill-switch audit). */
  adIssuance(now: number): { today: number; total: number; views: number } {
    const day = economyDay(now);
    const t = this.sql.exec<{ coins: number | null; n: number }>("SELECT SUM(coins) AS coins, COUNT(*) AS n FROM ad_views WHERE status = 'done'").toArray()[0];
    const d = this.sql.exec<{ coins: number | null }>("SELECT SUM(coins) AS coins FROM ad_views WHERE status = 'done' AND day = ?", day).toArray()[0];
    return { today: d.coins ?? 0, total: t.coins ?? 0, views: t.n };
  }

  /* ------------------------------------------------------------------------------------------ orders */

  private payOff(): Fail | null {
    return this.flags.pay === "mock" ? null : fail("PAY_OFF", "purchases are off");
  }

  /**
   * Creates an order. Adults only (D-683): `who.adultVerified` must come from a real, server-held age check that
   * does not exist yet, so the live integration passes `false` and every order is refused until the OWNER has
   * chosen and approved the verification method. A repeated `requestId` returns the same order.
   */
  orderCreate(userId: string, skuId: unknown, requestId: unknown, now: number, who: { member: boolean; adultVerified: boolean }): { ok: true; duplicate: boolean; order: OrderRow } | Fail {
    const off = this.payOff();
    if (off) return off;
    if (!who.member) return fail("MEMBER_ONLY", "sign in to buy");
    if (!who.adultVerified) return fail("ADULT_REQUIRED", "purchases need a verified adult account");
    if (typeof requestId !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(requestId)) return fail("BAD_REQUEST", "requestId is required");
    const sku = typeof skuId === "string" ? this.skus.get(skuId) : undefined;
    if (!sku) return fail("NO_SKU", "unknown product");
    return this.sql.transaction(() => {
      const existing = this.orderByRequest(requestId);
      if (existing) return existing.userId === userId && existing.sku === sku.id ? { ok: true as const, duplicate: true, order: existing } : fail("REQUEST_REUSED", "requestId was used for another order");
      const owned = this.ownedItems(userId);
      if (sku.items.every((id) => owned.has(id))) return fail("ALREADY_OWNED", "you already own this");
      // a bundle with part of it owned would be refunded at payment: refuse it up front
      if (sku.items.some((id) => owned.has(id))) return fail("PARTIAL_OWNED", "you already own part of this bundle");
      // an unpaid order older than the payment window is closed; a younger one blocks a second checkout
      this.sql.exec("UPDATE orders SET status = 'expired', updated_at = ? WHERE user_id = ? AND sku = ? AND status = 'created' AND created_at <= ?", now, userId, sku.id, now - ORDER_TTL_MS);
      const open = this.sql.exec("SELECT * FROM orders WHERE user_id = ? AND sku = ? AND status = 'created'", userId, sku.id).toArray()[0];
      if (open) return fail("ORDER_PENDING", "finish or cancel the open order for this product first");
      const orderId = rand("ord_");
      this.sql.exec("INSERT INTO orders (order_id, request_id, user_id, sku, price_krw, status, created_at, updated_at, provider) VALUES (?, ?, ?, ?, ?, 'created', ?, ?, 'mock')", orderId, requestId, userId, sku.id, sku.priceKrw, now, now);
      return { ok: true as const, duplicate: false, order: this.orderById(orderId)! };
    });
  }

  /**
   * The mock "payment succeeded" callback. Grants the items exactly once; a replay changes nothing. A real gateway
   * calls a signed webhook here; the check for that signature replaces `mockPaymentReceipt`.
   */
  orderPaid(orderId: unknown, receipt: unknown, paidKrw: unknown, now: number): { ok: true; duplicate: boolean; order: OrderRow; items: string[] } | Fail {
    const off = this.payOff();
    if (off) return off;
    if (typeof orderId !== "string" || typeof receipt !== "string") return fail("BAD_REQUEST", "order and receipt are required");
    return this.sql.transaction(() => {
      const order = this.orderById(orderId);
      if (!order) return fail("NO_ORDER", "no such order");
      if (receipt !== mockPaymentReceipt(orderId)) return fail("BAD_RECEIPT", "the provider proof does not match");
      if (paidKrw !== order.priceKrw) return fail("AMOUNT_MISMATCH", "the paid amount does not match the order price");
      if (order.status === "fulfilled") return { ok: true as const, duplicate: true, order, items: this.grantedItems(orderId) };
      if (order.status === "refunded") return fail("REFUNDED", "this order was refunded");
      // expired and cancelled orders still take a late payment: the money arrived, so grant or mark for refund below
      if (order.status === "needs_refund") return fail("NEEDS_REFUND", "this payment duplicates something already owned and must be refunded");
      const sku = this.skus.get(order.sku);
      if (!sku) return fail("NO_SKU", "product no longer sold");
      // money arrived for something the account already owns (a second checkout paid late): keep the order for a refund
      if (sku.items.some((id) => this.ownedItems(order.userId).has(id))) {
        this.sql.exec("UPDATE orders SET status = 'needs_refund', updated_at = ? WHERE order_id = ?", now, orderId);
        return fail("DUPLICATE_PAID", "already owned: the payment is marked for refund");
      }
      for (const id of sku.items) this.sql.exec("INSERT OR IGNORE INTO entitlements (order_id, item_id, user_id, granted_at) VALUES (?, ?, ?, ?)", orderId, id, order.userId, now);
      this.sql.exec("UPDATE orders SET status = 'fulfilled', updated_at = ? WHERE order_id = ?", now, orderId);
      return { ok: true as const, duplicate: false, order: this.orderById(orderId)!, items: [...sku.items] };
    });
  }

  /** The buyer closes an unpaid order (checkout abandoned). A paid or closed order is left as it is. */
  orderCancel(userId: string, orderId: unknown, now: number): { ok: true; cancelled: boolean } | Fail {
    const off = this.payOff();
    if (off) return off;
    if (typeof orderId !== "string") return fail("BAD_REQUEST", "order is required");
    return this.sql.transaction(() => {
      const order = this.orderById(orderId);
      if (!order || order.userId !== userId) return fail("NO_ORDER", "no such order");
      if (order.status !== "created" && order.status !== "expired") return { ok: true as const, cancelled: false };
      this.sql.exec("UPDATE orders SET status = 'cancelled', updated_at = ? WHERE order_id = ?", now, orderId);
      return { ok: true as const, cancelled: true };
    });
  }

  /** Refund: the order is closed and its items are revoked (the item goes back; no currency is ever returned). */
  orderRefund(orderId: unknown, now: number): { ok: true; duplicate: boolean; revoked: string[] } | Fail {
    const off = this.payOff();
    if (off) return off;
    if (typeof orderId !== "string") return fail("BAD_REQUEST", "order is required");
    return this.sql.transaction(() => {
      const order = this.orderById(orderId);
      if (!order) return fail("NO_ORDER", "no such order");
      if (order.status === "refunded") return { ok: true as const, duplicate: true, revoked: [] };
      const items = this.grantedItems(orderId);
      this.sql.exec("UPDATE entitlements SET revoked_at = ? WHERE order_id = ? AND revoked_at IS NULL", now, orderId);
      this.sql.exec("UPDATE orders SET status = 'refunded', updated_at = ? WHERE order_id = ?", now, orderId);
      return { ok: true as const, duplicate: false, revoked: items };
    });
  }

  ownedItems(userId: string): Set<string> {
    return new Set(this.sql.exec<{ item_id: string }>("SELECT item_id FROM entitlements WHERE user_id = ? AND revoked_at IS NULL", userId).toArray().map((r) => r.item_id));
  }

  private grantedItems(orderId: string) {
    return this.sql.exec<{ item_id: string }>("SELECT item_id FROM entitlements WHERE order_id = ? AND revoked_at IS NULL", orderId).toArray().map((r) => r.item_id);
  }

  private mapOrder(r: Record<string, unknown> | undefined): OrderRow | null {
    return r ? { orderId: String(r.order_id), requestId: String(r.request_id), userId: String(r.user_id), sku: String(r.sku), priceKrw: Number(r.price_krw), status: r.status as OrderRow["status"], createdAt: Number(r.created_at), updatedAt: Number(r.updated_at) } : null;
  }
  private orderById(id: string) {
    return this.mapOrder(this.sql.exec("SELECT * FROM orders WHERE order_id = ?", id).toArray()[0]);
  }
  private orderByRequest(id: string) {
    return this.mapOrder(this.sql.exec("SELECT * FROM orders WHERE request_id = ?", id).toArray()[0]);
  }
}
