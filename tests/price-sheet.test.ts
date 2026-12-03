import { afterEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { GRANT_SOURCES, RewardGrants } from "../worker/src/grants";
import { ECONOMY, SLOTS } from "../src/economy/live/config";
import { ITEMS, itemById, priceOf, slotPrice, upgradeCost } from "../src/economy/live/catalog";
import { DRAW_COST, drawOdds, separateSeasonPools, type DrawPool } from "../src/economy/live/draw";
import {
  adoptPriceSheet, buildPriceSheet, parsePriceSheet, serverPriceSheet,
  shopDrawCost, shopPrice, shopSlotPrice, shopSlotRange, shopUpgradeCost, type PriceSheet,
} from "../src/economy/live/price-sheet";

/**
 * PRICE-SNAP (D-242): the server's price list rides on every snapshot, so the page shows and quotes what
 * the Worker charges even when Pages and the Worker run different releases. The sheet is a copy of the
 * charging code (no price changes); the page falls back to the bundle without one.
 */
afterEach(() => adoptPriceSheet(undefined));

/** ACHIEVE-2: buying, upgrading and drawing can unlock achievements; their grants are separate ledger rows. */
const achCoins = (s: { ledger: { kind: string; coins: number }[] }) => s.ledger.filter((l) => l.kind === "achievement").reduce((n, l) => n + l.coins, 0);
const achGems = (s: { ledger: { kind: string; gems: number }[] }) => s.ledger.filter((l) => l.kind === "achievement").reduce((n, l) => n + l.gems, 0);

describe("서버 가격표 = 서버가 청구하는 가격", () => {
  it("항목별 코인·보석 가격, 강화 비용, 슬롯 가격, 뽑기 비용과 확률표 버전이 계산 코드와 같다", () => {
    const sheet = JSON.parse(JSON.stringify(buildPriceSheet())) as PriceSheet; // as sent over the wire
    expect(sheet.config).toBe(ECONOMY.version);
    for (const item of ITEMS) {
      const e = sheet.items[item.id];
      expect(e?.c ?? null, item.id).toBe(priceOf(item, "coins"));
      expect(e?.g ?? null, item.id).toBe(priceOf(item, "gems"));
      for (let lv = 1; lv < item.maxLevel; lv++) expect(e?.u?.[lv - 1] ?? null, `${item.id} Lv.${lv}`).toBe(upgradeCost(item, lv));
    }
    expect(sheet.slots.emote).toEqual(SLOTS.emote);
    expect(sheet.slots.chat).toEqual(SLOTS.chat);
    expect(sheet.draw.cost).toBe(DRAW_COST);
    // the sheet lists the base table of the standard pool and the separately drawn seasons (none today); the live standard version comes with the draw status (Christmas items join it during the window)
    for (const pool of ["standard", ...separateSeasonPools()] as DrawPool[]) expect(sheet.draw.odds?.[pool]).toBe(drawOdds(pool).version);
    expect(JSON.stringify(sheet).length).toBeLessThan(16_000) // 92 shop chat/emote items joined in rev 5 (≈1.3 KB);
  });

  it("서버 가격표를 받으면 화면 가격(shop*)이 번들 계산과 같다", () => {
    adoptPriceSheet(JSON.parse(JSON.stringify(buildPriceSheet())));
    expect(serverPriceSheet()).not.toBeNull();
    for (const item of ITEMS) {
      expect(shopPrice(item, "coins")).toBe(priceOf(item, "coins"));
      expect(shopPrice(item, "gems")).toBe(priceOf(item, "gems"));
      for (let lv = 0; lv <= item.maxLevel + 1; lv++) expect(shopUpgradeCost(item, lv)).toBe(upgradeCost(item, lv));
    }
    for (const kind of ["emote", "chat"] as const) for (let n = 0; n <= SLOTS[kind].max + 1; n++)
      for (const cur of ["coins", "gems"] as const) expect(shopSlotPrice(kind, n, cur)).toBe(slotPrice(kind, n, cur));
    expect(shopDrawCost()).toBe(DRAW_COST);
  });

  it("다른 릴리스의 서버 가격표를 받으면 그 값을 표시·견적에 쓰고, 서버가 안 파는 상품은 구매 불가로 둔다", () => {
    const mint = itemById("dice.mint")!;
    const sheet = structuredClone(buildPriceSheet());
    sheet.items["dice.mint"] = { c: 777, u: [1234, null] };
    delete sheet.items["dice.ink"];
    sheet.slots.prices = [{ coins: 11, gems: 2 }];
    sheet.slots.emote = { base: SLOTS.emote.base, max: SLOTS.emote.base + 1 };
    sheet.draw.cost = 300;
    adoptPriceSheet(sheet);
    expect(shopPrice(mint, "coins")).toBe(777);
    expect(shopPrice(mint, "gems")).toBeNull();
    expect(shopUpgradeCost(mint, 1)).toBe(1234);
    expect(shopUpgradeCost(mint, 2)).toBeNull();
    expect(shopPrice(itemById("dice.ink")!, "coins")).toBeNull();
    expect(shopSlotPrice("emote", SLOTS.emote.base, "coins")).toBe(11);
    expect(shopSlotPrice("emote", SLOTS.emote.base + 1, "coins")).toBeNull();
    expect(shopSlotRange("emote").max).toBe(SLOTS.emote.base + 1);
    expect(shopDrawCost()).toBe(300);
  });

  it("가격표가 없거나 형식이 틀리면 번들 가격을 쓴다 (이전 Worker 호환)", () => {
    const mint = itemById("dice.mint")!;
    for (const raw of [undefined, null, 1, {}, { v: 2 }, { ...buildPriceSheet(), draw: { cost: 0 } }, { ...buildPriceSheet(), slots: { emote: {}, chat: {}, prices: "x" } }]) {
      expect(parsePriceSheet(raw)).toBeNull();
      adoptPriceSheet(raw);
      expect(shopPrice(mint, "coins")).toBe(priceOf(mint, "coins"));
      expect(shopDrawCost()).toBe(DRAW_COST);
    }
    // A later snapshot without a sheet (an older Worker after a rollback) goes back to the bundle.
    adoptPriceSheet({ ...structuredClone(buildPriceSheet()), draw: { cost: 999 } });
    expect(shopDrawCost()).toBe(999);
    adoptPriceSheet(undefined);
    expect(shopDrawCost()).toBe(DRAW_COST);
  });
});

function sql(): EconSql {
  const db = new DatabaseSync(":memory:");
  let depth = 0;
  return {
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*(select|pragma)/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
    transaction<T>(fn: () => T): T {
      const name = `sp${depth++}`;
      db.exec(`SAVEPOINT ${name}`);
      try { const r = fn(); db.exec(`RELEASE ${name}`); return r; } catch (e) { db.exec(`ROLLBACK TO ${name}`); db.exec(`RELEASE ${name}`); throw e; } finally { depth--; }
    },
  };
}
const U = "u_" + "p".repeat(22);
const T0 = Date.parse("2026-12-02T12:00:00+09:00");

describe("Worker snapshot이 가격표를 싣고, 그 가격으로 보낸 견적은 그대로 청구된다", () => {
  it("snapshot.prices로 견적한 구매·강화·슬롯·뽑기가 성공하고 정확히 그 금액이 빠진다", () => {
    const db = sql();
    const econ = new EconomyStore(db);
    econ.init();
    econ.welcome(U, T0, null);
    const grants = new RewardGrants(db, econ, { enabled: new Set(GRANT_SOURCES) });
    grants.init();
    for (let n = 0; n < 6; n++) grants.issue(U, { txId: `op:price-${n}`, source: "operator", coins: 5000, gems: 200, policyVersion: "TEST", label: "테스트 잔액", actor: "admin:test", delivery: "direct" }, T0, { operator: true });

    let snap = econ.snapshot(U, T0);
    expect(snap.prices).toEqual(buildPriceSheet());
    adoptPriceSheet(JSON.parse(JSON.stringify(snap)).prices);
    expect(serverPriceSheet()).not.toBeNull();
    const quote = { configVersion: snap.config };

    const mint = itemById("dice.mint")!;
    const price = shopPrice(mint, "coins")!;
    let before = snap.wallet.coins;
    const bought = econ.buy(U, mint.id, "coins", "req-sheet-buy", T0, { ...quote, expectedPrice: price });
    expect(bought.ok, JSON.stringify(bought)).toBe(true);
    if (!bought.ok) return;
    expect(before - bought.snapshot.wallet.coins).toBe(price);

    const cost = shopUpgradeCost(mint, 1)!;
    before = bought.snapshot.wallet.coins;
    const up = econ.upgrade(U, mint.id, "req-sheet-upg", T0, { ...quote, expectedLevel: 1, expectedPrice: cost });
    expect(up.ok, JSON.stringify(up)).toBe(true);
    if (!up.ok) return;
    expect(before - up.snapshot.wallet.coins + achCoins(up.snapshot) - achCoins(bought.snapshot)).toBe(cost);

    const slot = shopSlotPrice("emote", up.snapshot.slots.emote, "coins")!;
    before = up.snapshot.wallet.coins;
    const s = econ.buySlot(U, "emote", "coins", "req-sheet-slot", T0, { ...quote, expectedPrice: slot });
    expect(s.ok, JSON.stringify(s)).toBe(true);
    if (!s.ok) return;
    expect(before - s.snapshot.wallet.coins).toBe(slot);

    before = s.snapshot.wallet.coins;
    const d = econ.draw(U, "standard", "req-sheet-draw", T0, { ...quote, expectedPrice: shopDrawCost(), oddsVersion: drawOdds("standard", undefined, { now: T0 }).version });
    expect(d.ok, JSON.stringify(d)).toBe(true);
    if (!d.ok) return;
    expect(before - d.snapshot.wallet.coins + achCoins(d.snapshot) - achCoins(s.snapshot) + d.receipt.duplicateCoins).toBe(shopDrawCost());
    snap = d.snapshot;
    expect(snap.prices).toEqual(buildPriceSheet());
    expect(econ.verify().ok).toBe(true);
  });

  it("화면 가격과 다른 견적은 여전히 청구하지 않는다(409)", () => {
    const db = sql();
    const econ = new EconomyStore(db);
    econ.init();
    econ.welcome(U, T0, null);
    const before = econ.snapshot(U, T0).wallet;
    const mint = itemById("dice.mint")!;
    expect(econ.buy(U, mint.id, "coins", "req-sheet-bad", T0, { expectedPrice: priceOf(mint, "coins")! + 1 })).toMatchObject({ ok: false, code: "PRICE_CHANGED" });
    expect(econ.snapshot(U, T0).wallet).toEqual(before);
  });
});
