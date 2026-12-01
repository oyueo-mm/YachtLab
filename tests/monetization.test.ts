import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { ITEMS } from "../src/economy/live/catalog";
import { AD_POLICY_CANDIDATES, MOCK_SKUS, drawPoolConflicts, monetizationFlags, validateSkus } from "../src/monetization/config";
import { MonetizationStore, ORDER_TTL_MS, mockAdReceipt, mockPaymentReceipt, type AdCredit } from "../worker/src/monetization";
import type { EconSql } from "../worker/src/economy";

/** MONETIZATION-1 (D-705~D-709): mock rewarded ads and mock cosmetic orders. Node + node:sqlite, no network, no SDK. */
const U = "u_" + "a".repeat(22);
const V = "u_" + "b".repeat(22);
const T0 = Date.UTC(2026, 11, 1, 3, 0, 0); // 12:00 KST
const MIN = 60_000;
const member = { member: true };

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
const LOCAL = "http://127.0.0.1:5173/";
const store = (env: { ADS_MODE?: string; PAY_MODE?: string; APP_URL?: string } = { ADS_MODE: "mock", PAY_MODE: "mock", APP_URL: LOCAL }, policy = "AD-LITE") => {
  const s = new MonetizationStore(sql(), monetizationFlags(env), { policy, skus: MOCK_SKUS });
  s.init();
  return s;
};
const watch = (s: MonetizationStore, user: string, at: number, credits: AdCredit[] = []) => {
  const st = s.adStart(user, "shop_free_coins", at, member);
  if (!st.ok) return st;
  return s.adComplete(user, st.session.sessionId, mockAdReceipt(st.session.sessionId), at + 20_000, (c) => credits.push(c));
};

describe("flags", () => {
  it("everything is off unless the exact word mock is set", () => {
    expect(monetizationFlags({})).toEqual({ ads: "off", pay: "off" });
    expect(monetizationFlags({ ADS_MODE: "on", PAY_MODE: "live" })).toEqual({ ads: "off", pay: "off" });
    expect(monetizationFlags({ ADS_MODE: "mock", PAY_MODE: "mock", APP_URL: LOCAL })).toEqual({ ads: "mock", pay: "mock" });
  });
  it("mock never runs on a deployed Worker: it needs a loopback APP_URL", () => {
    for (const APP_URL of ["https://oyueo-mm.github.io/YachtLab/", "https://yachtdicelab.app/", "", undefined, "not a url"]) {
      expect(monetizationFlags({ ADS_MODE: "mock", PAY_MODE: "mock", APP_URL })).toEqual({ ads: "off", pay: "off" });
    }
    expect(monetizationFlags({ ADS_MODE: "mock", APP_URL: "http://localhost:5173" }).ads).toBe("mock");
  });
  it("off answers ADS_OFF / PAY_OFF on every method and writes nothing", () => {
    const s = store({});
    expect(s.adStart(U, "shop_free_coins", T0, member)).toMatchObject({ ok: false, code: "ADS_OFF" });
    expect(s.adComplete(U, "x", "y", T0, () => { throw new Error("credited"); })).toMatchObject({ code: "ADS_OFF" });
    expect(s.adStatus(U, T0)).toMatchObject({ code: "ADS_OFF" });
    expect(s.orderCreate(U, MOCK_SKUS[0].id, "req-00000001", T0, { member: true, adultVerified: true })).toMatchObject({ code: "PAY_OFF" });
    expect(s.orderPaid("o", "r", 1, T0)).toMatchObject({ code: "PAY_OFF" });
    expect(s.orderRefund("o", T0)).toMatchObject({ code: "PAY_OFF" });
    expect(s.adIssuance(T0)).toEqual({ today: 0, total: 0, views: 0 });
  });
});

describe("mock rewarded ads", () => {
  it("pays the policy amount once per view and a replay changes nothing", () => {
    const s = store();
    const credits: AdCredit[] = [];
    const st = s.adStart(U, "result_bonus", T0, member);
    if (!st.ok) throw new Error(st.code);
    const receipt = mockAdReceipt(st.session.sessionId);
    const a = s.adComplete(U, st.session.sessionId, receipt, T0 + 20_000, (c) => credits.push(c));
    const b = s.adComplete(U, st.session.sessionId, receipt, T0 + 21_000, (c) => credits.push(c));
    expect(a).toEqual({ ok: true, duplicate: false, coins: AD_POLICY_CANDIDATES["AD-LITE"].coinsPerView });
    expect(b).toEqual({ ok: true, duplicate: true, coins: a.ok ? a.coins : 0 });
    expect(credits).toEqual([{ funding: "ad", kind: "ad", eventId: `ad:${st.session.sessionId}`, coins: 5, label: "보상형 광고(모의)" }]);
  });
  it("members only, known placements only", () => {
    const s = store();
    expect(s.adStart(U, "shop_free_coins", T0, { member: false })).toMatchObject({ code: "MEMBER_ONLY" });
    expect(s.adStart(U, "in_match", T0, member)).toMatchObject({ code: "BAD_PLACEMENT" });
    expect(s.adStart(U, 5, T0, member)).toMatchObject({ code: "BAD_PLACEMENT" });
  });
  it("rejects a forged receipt, someone else's session, and a too-fast completion", () => {
    const s = store();
    const st = s.adStart(U, "shop_free_coins", T0, member);
    if (!st.ok) throw new Error(st.code);
    const id = st.session.sessionId;
    const never = () => { throw new Error("credited"); };
    expect(s.adComplete(U, id, "forged", T0 + 20_000, never)).toMatchObject({ code: "BAD_RECEIPT" });
    expect(s.adComplete(V, id, mockAdReceipt(id), T0 + 20_000, never)).toMatchObject({ code: "NO_SESSION" });
    expect(s.adComplete(U, id, mockAdReceipt(id), T0 + 1_000, never)).toMatchObject({ code: "TOO_FAST" });
    expect(s.adComplete(U, "nope", "x", T0, never)).toMatchObject({ code: "NO_SESSION" });
    expect(s.adIssuance(T0).total).toBe(0);
  });
  it("a view that outlives its session pays nothing and is closed", () => {
    const s = store();
    const st = s.adStart(U, "shop_free_coins", T0, member);
    if (!st.ok) throw new Error(st.code);
    const late = T0 + 11 * MIN;
    expect(s.adComplete(U, st.session.sessionId, mockAdReceipt(st.session.sessionId), late, () => { throw new Error("credited"); })).toMatchObject({ code: "SESSION_EXPIRED" });
    expect(s.adComplete(U, st.session.sessionId, mockAdReceipt(st.session.sessionId), late, () => { throw new Error("credited"); })).toMatchObject({ code: "SESSION_CLOSED" });
    // and the account can start a fresh view
    expect(s.adStart(U, "shop_free_coins", late, member)).toMatchObject({ ok: true });
  });
  it("one open view per account: a second start returns the same session", () => {
    const s = store();
    const a = s.adStart(U, "shop_free_coins", T0, member);
    const b = s.adStart(U, "result_bonus", T0 + 1000, member);
    expect(a.ok && b.ok && a.session.sessionId === b.session.sessionId).toBe(true);
  });
  it("enforces the cooldown and the daily cap, then resets at 00:00 KST", () => {
    const s = store();
    const credits: AdCredit[] = [];
    expect(watch(s, U, T0, credits)).toMatchObject({ ok: true });
    expect(s.adStart(U, "shop_free_coins", T0 + 2 * MIN, member)).toMatchObject({ code: "COOLDOWN" });
    expect(watch(s, U, T0 + 6 * MIN, credits)).toMatchObject({ ok: true });
    expect(watch(s, U, T0 + 12 * MIN, credits)).toMatchObject({ ok: true });
    expect(watch(s, U, T0 + 18 * MIN, credits)).toMatchObject({ code: "DAILY_CAP" });
    expect(credits).toHaveLength(3);
    expect(s.adIssuance(T0 + 18 * MIN)).toEqual({ today: 15, total: 15, views: 3 });
    // the next economy day is open again
    const nextDay = T0 + 24 * 3600_000;
    expect(s.adStatus(U, nextDay)).toMatchObject({ ok: true, status: { viewsToday: 0, viewsLeft: 3 } });
    expect(watch(s, U, nextDay, credits)).toMatchObject({ ok: true });
  });
  it("the cap is per account", () => {
    const s = store();
    for (let i = 0; i < 3; i++) watch(s, U, T0 + i * 6 * MIN);
    expect(watch(s, V, T0 + 20 * MIN)).toMatchObject({ ok: true });
  });
  it("a failing credit rolls the whole view back (nothing is marked done)", () => {
    const s = store();
    const st = s.adStart(U, "shop_free_coins", T0, member);
    if (!st.ok) throw new Error(st.code);
    expect(() => s.adComplete(U, st.session.sessionId, mockAdReceipt(st.session.sessionId), T0 + 20_000, () => { throw new Error("ledger down"); })).toThrow("ledger down");
    expect(s.adIssuance(T0).total).toBe(0);
    expect(s.adComplete(U, st.session.sessionId, mockAdReceipt(st.session.sessionId), T0 + 21_000, () => {})).toMatchObject({ ok: true, duplicate: false });
  });
  it("all candidate policies stay below the draw cost per day for one view and cap the daily total", () => {
    for (const p of Object.values(AD_POLICY_CANDIDATES)) {
      expect(p.approved).toBe(false);
      expect(p.placements).not.toContain("in_match");
      expect(p.coinsPerView * p.dailyViews).toBeLessThanOrEqual(100);
    }
  });
});

describe("mock cosmetic orders", () => {
  const adult = { member: true, adultVerified: true };
  const sku = MOCK_SKUS[1];

  it("money buys items only: a paid order grants the items once, a replay changes nothing", () => {
    const s = store();
    const o = s.orderCreate(U, sku.id, "req-00000001", T0, adult);
    if (!o.ok) throw new Error(o.code);
    expect(o.duplicate).toBe(false);
    expect(o.order).toMatchObject({ status: "created", priceKrw: sku.priceKrw });
    const p = s.orderPaid(o.order.orderId, mockPaymentReceipt(o.order.orderId), sku.priceKrw, T0 + 1000);
    expect(p).toMatchObject({ ok: true, duplicate: false, items: [...sku.items] });
    const again = s.orderPaid(o.order.orderId, mockPaymentReceipt(o.order.orderId), sku.priceKrw, T0 + 2000);
    expect(again).toMatchObject({ ok: true, duplicate: true });
    expect([...s.ownedItems(U)].sort()).toEqual([...sku.items].sort());
    expect(s.ownedItems(V).size).toBe(0);
  });
  it("adults only, members only (D-683)", () => {
    const s = store();
    expect(s.orderCreate(U, sku.id, "req-00000001", T0, { member: true, adultVerified: false })).toMatchObject({ code: "ADULT_REQUIRED" });
    expect(s.orderCreate(U, sku.id, "req-00000001", T0, { member: false, adultVerified: true })).toMatchObject({ code: "MEMBER_ONLY" });
  });
  it("validates product and request id, and a request id cannot be reused for another order", () => {
    const s = store();
    expect(s.orderCreate(U, "nope", "req-00000001", T0, adult)).toMatchObject({ code: "NO_SKU" });
    expect(s.orderCreate(U, sku.id, "x", T0, adult)).toMatchObject({ code: "BAD_REQUEST" });
    const first = s.orderCreate(U, sku.id, "req-00000001", T0, adult);
    expect(s.orderCreate(U, sku.id, "req-00000001", T0 + 5, adult)).toMatchObject({ ok: true, duplicate: true, order: { orderId: first.ok ? first.order.orderId : "" } });
    expect(s.orderCreate(U, MOCK_SKUS[0].id, "req-00000001", T0, adult)).toMatchObject({ code: "REQUEST_REUSED" });
    expect(s.orderCreate(V, sku.id, "req-00000001", T0, adult)).toMatchObject({ code: "REQUEST_REUSED" });
  });
  it("a forged payment proof grants nothing", () => {
    const s = store();
    const o = s.orderCreate(U, sku.id, "req-00000001", T0, adult);
    if (!o.ok) throw new Error(o.code);
    expect(s.orderPaid(o.order.orderId, "forged", sku.priceKrw, T0)).toMatchObject({ code: "BAD_RECEIPT" });
    expect(s.orderPaid("ord_none", mockPaymentReceipt("ord_none"), 1, T0)).toMatchObject({ code: "NO_ORDER" });
    expect(s.ownedItems(U).size).toBe(0);
  });
  it("a refund takes the items back and a refunded order cannot be paid again", () => {
    const s = store();
    const o = s.orderCreate(U, sku.id, "req-00000001", T0, adult);
    if (!o.ok) throw new Error(o.code);
    s.orderPaid(o.order.orderId, mockPaymentReceipt(o.order.orderId), sku.priceKrw, T0);
    expect(s.orderRefund(o.order.orderId, T0 + 1000)).toMatchObject({ ok: true, duplicate: false, revoked: [...sku.items] });
    expect(s.ownedItems(U).size).toBe(0);
    expect(s.orderRefund(o.order.orderId, T0 + 2000)).toMatchObject({ ok: true, duplicate: true });
    expect(s.orderPaid(o.order.orderId, mockPaymentReceipt(o.order.orderId), sku.priceKrw, T0 + 3000)).toMatchObject({ code: "REFUNDED" });
    // after a refund the account can buy it again with a new request
    expect(s.orderCreate(U, sku.id, "req-00000002", T0 + 4000, adult)).toMatchObject({ ok: true });
  });
  it("a payment with the wrong amount grants nothing", () => {
    const s = store();
    const o = s.orderCreate(U, sku.id, "req-00000001", T0, adult);
    if (!o.ok) throw new Error(o.code);
    expect(s.orderPaid(o.order.orderId, mockPaymentReceipt(o.order.orderId), 1, T0)).toMatchObject({ code: "AMOUNT_MISMATCH" });
    expect(s.orderPaid(o.order.orderId, mockPaymentReceipt(o.order.orderId), String(sku.priceKrw), T0)).toMatchObject({ code: "AMOUNT_MISMATCH" });
    expect(s.ownedItems(U).size).toBe(0);
    expect(s.orderPaid(o.order.orderId, mockPaymentReceipt(o.order.orderId), sku.priceKrw, T0)).toMatchObject({ ok: true });
  });
  it("a second checkout of the same product is blocked while one is open", () => {
    const s = store();
    expect(s.orderCreate(U, sku.id, "req-00000001", T0, adult)).toMatchObject({ ok: true });
    expect(s.orderCreate(U, sku.id, "req-00000002", T0 + 1, adult)).toMatchObject({ code: "ORDER_PENDING" });
    expect(s.orderCreate(V, sku.id, "req-00000003", T0 + 1, adult)).toMatchObject({ ok: true });
  });
  it("a late duplicate payment is marked for refund and never grants twice", () => {
    const s = store();
    const a = s.orderCreate(U, sku.id, "req-00000001", T0, adult);
    if (!a.ok) throw new Error(a.code);
    s.orderPaid(a.order.orderId, mockPaymentReceipt(a.order.orderId), sku.priceKrw, T0);
    // an order row that slipped past ORDER_PENDING (e.g. created before the first was paid, by an older build)
    const db = (s as unknown as { sql: EconSql }).sql;
    db.exec("INSERT INTO orders (order_id, request_id, user_id, sku, price_krw, status, created_at, updated_at, provider) VALUES ('ord_dup', 'req-dup00001', ?, ?, ?, 'created', ?, ?, 'mock')", U, sku.id, sku.priceKrw, T0, T0);
    expect(s.orderPaid("ord_dup", mockPaymentReceipt("ord_dup"), sku.priceKrw, T0 + 5)).toMatchObject({ code: "DUPLICATE_PAID" });
    expect(s.orderPaid("ord_dup", mockPaymentReceipt("ord_dup"), sku.priceKrw, T0 + 6)).toMatchObject({ code: "NEEDS_REFUND" });
    expect([...s.ownedItems(U)].sort()).toEqual([...sku.items].sort());
    // refunding the duplicate leaves the original purchase intact
    expect(s.orderRefund("ord_dup", T0 + 7)).toMatchObject({ ok: true, revoked: [] });
    expect([...s.ownedItems(U)].sort()).toEqual([...sku.items].sort());
  });
  it("the database itself allows one active entitlement per account and item", () => {
    const s = store();
    const db = (s as unknown as { sql: EconSql }).sql;
    db.exec("INSERT INTO entitlements (order_id, item_id, user_id, granted_at) VALUES ('o1', 'mock.dice.aurora', ?, 1)", U);
    expect(() => db.exec("INSERT INTO entitlements (order_id, item_id, user_id, granted_at) VALUES ('o2', 'mock.dice.aurora', ?, 2)", U)).toThrow();
  });
  it("a bundle with part of it owned is refused at checkout, not at payment", () => {
    const s = store();
    const db = (s as unknown as { sql: EconSql }).sql;
    db.exec("INSERT INTO entitlements (order_id, item_id, user_id, granted_at) VALUES ('o1', 'mock.dice.night', ?, 1)", U);
    expect(s.orderCreate(U, sku.id, "req-00000001", T0, adult)).toMatchObject({ code: "PARTIAL_OWNED" });
    expect(s.orderCreate(V, sku.id, "req-00000002", T0, adult)).toMatchObject({ ok: true });
  });
  it("an unpaid order expires after the payment window and a new checkout works", () => {
    const s = store();
    const a = s.orderCreate(U, sku.id, "req-00000001", T0, adult);
    if (!a.ok) throw new Error(a.code);
    expect(s.orderCreate(U, sku.id, "req-00000002", T0 + ORDER_TTL_MS - 1, adult)).toMatchObject({ code: "ORDER_PENDING" });
    const b = s.orderCreate(U, sku.id, "req-00000002", T0 + ORDER_TTL_MS, adult);
    expect(b).toMatchObject({ ok: true, duplicate: false });
    // the expired order's late payment is still honoured once, and the newer one then becomes a duplicate
    expect(s.orderPaid(a.order.orderId, mockPaymentReceipt(a.order.orderId), sku.priceKrw, T0 + ORDER_TTL_MS + 5)).toMatchObject({ ok: true, duplicate: false });
    if (!b.ok) throw new Error(b.code);
    expect(s.orderPaid(b.order.orderId, mockPaymentReceipt(b.order.orderId), sku.priceKrw, T0 + ORDER_TTL_MS + 6)).toMatchObject({ code: "DUPLICATE_PAID" });
    expect([...s.ownedItems(U)].sort()).toEqual([...sku.items].sort());
  });
  it("a buyer can cancel an unpaid order; a late payment of it still grants once", () => {
    const s = store();
    const a = s.orderCreate(U, sku.id, "req-00000001", T0, adult);
    if (!a.ok) throw new Error(a.code);
    expect(s.orderCancel(V, a.order.orderId, T0 + 1)).toMatchObject({ code: "NO_ORDER" });
    expect(s.orderCancel(U, a.order.orderId, T0 + 1)).toEqual({ ok: true, cancelled: true });
    expect(s.orderCancel(U, a.order.orderId, T0 + 2)).toEqual({ ok: true, cancelled: false });
    expect(s.orderCreate(U, sku.id, "req-00000002", T0 + 3, adult)).toMatchObject({ ok: true });
    expect(s.orderPaid(a.order.orderId, mockPaymentReceipt(a.order.orderId), sku.priceKrw, T0 + 4)).toMatchObject({ ok: true, duplicate: false });
  });
  it("a paid order cannot be cancelled", () => {
    const s = store();
    const a = s.orderCreate(U, sku.id, "req-00000001", T0, adult);
    if (!a.ok) throw new Error(a.code);
    s.orderPaid(a.order.orderId, mockPaymentReceipt(a.order.orderId), sku.priceKrw, T0);
    expect(s.orderCancel(U, a.order.orderId, T0 + 1)).toEqual({ ok: true, cancelled: false });
    expect(s.ownedItems(U).size).toBe(sku.items.length);
  });
  it("does not sell what the account already owns", () => {
    const s = store();
    const o = s.orderCreate(U, sku.id, "req-00000001", T0, adult);
    if (!o.ok) throw new Error(o.code);
    s.orderPaid(o.order.orderId, mockPaymentReceipt(o.order.orderId), sku.priceKrw, T0);
    expect(s.orderCreate(U, sku.id, "req-00000002", T0 + 1, adult)).toMatchObject({ code: "ALREADY_OWNED" });
  });
});

describe("product list rules (D-681)", () => {
  it("mock products are valid and none can come out of the coin draw", () => {
    expect(validateSkus(MOCK_SKUS)).toEqual([]);
    expect(drawPoolConflicts(MOCK_SKUS, ITEMS)).toEqual([]);
  });
  it("a product with a currency field, no price or a draw-pool item is caught", () => {
    expect(validateSkus([{ id: "a", items: ["i"], priceKrw: 0, mock: true }])).toHaveLength(1);
    expect(validateSkus([{ id: "a", items: [], priceKrw: 100, mock: true }])).toHaveLength(1);
    expect(validateSkus([{ id: "a", items: ["i"], priceKrw: 100, mock: true, bonusCoins: 50 } as never])).toHaveLength(1);
    expect(validateSkus([MOCK_SKUS[0], MOCK_SKUS[0]])).toHaveLength(1);
    const pooled = ITEMS.find((i) => (i.acquisition === "coins" || i.acquisition === "either") && !i.drawExcluded && !i.retired)!;
    expect(drawPoolConflicts([{ id: "x", items: [pooled.id], priceKrw: 1000, mock: true }], ITEMS)).toEqual([pooled.id]);
  });
  it("the constructor refuses a product whose item is in the coin draw pool", () => {
    const pooled = ITEMS.find((i) => (i.acquisition === "coins" || i.acquisition === "either") && !i.drawExcluded && !i.retired)!;
    expect(() => new MonetizationStore(sql(), monetizationFlags({}), { skus: [{ id: "x", items: [pooled.id], priceKrw: 1000, mock: true }] })).toThrow(/draw pool/);
  });
  it("the constructor refuses an invalid product list", () => {
    expect(() => new MonetizationStore(sql(), monetizationFlags({}), { skus: [{ id: "a", items: [], priceKrw: 1, mock: true }] })).toThrow();
  });
});
