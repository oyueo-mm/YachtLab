import { afterEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { GRANT_SOURCES, RewardGrants } from "../worker/src/grants";
import { DRAW_COMBINATIONS, DRAW_COST, HANDS, drawHand, drawItems, drawOdds, separateSeasonPools, type DrawHand, type DrawPool } from "../src/economy/live/draw";
import { ITEMS } from "../src/economy/live/catalog";
import { SEASONS } from "../src/economy/live/seasons";
import { HAND_PRIORITY, formatChance, oddsView } from "../src/shell/draw/odds-view";

/**
 * DRAW-UI (D-270~272): the odds the draw screen shows are the ones the server draws with. The view is
 * read from the versioned table the Worker reports and checks, recomputed here from scratch over all
 * 7,776 rolls, and finally compared with what the real EconomyStore hands out for every reachable
 * (roll, item index) pair. Nothing here changes odds, prices or pools.
 */
// the pools a player can draw from: the standard pool and the seasons that keep a pool of their own (none since GACHA-POOL-2: one pool, one screen).
// A season pool alone would hold only that season's dice and boards since GACHA-POOL-3, so it is not a drawable table.
const POOLS: DrawPool[] = ["standard", ...separateSeasonPools()];

describe("뽑기 확률 표시 = 서버 확률표", () => {
  it("화면 확률표의 버전·조합 수·상품 목록이 서버가 쓰는 drawOdds와 같다", () => {
    for (const pool of POOLS) {
      const table = drawOdds(pool), view = oddsView(pool);
      expect(view.version).toBe(table.version);
      expect(view.tiers.map((t) => [t.tier, t.combos])).toEqual(table.tiers.map((t) => [t.tier, t.combos]));
      for (const t of view.tiers) {
        expect(t.items.map((i) => i.id).sort()).toEqual(drawItems(pool, t.tier).map((i) => i.id).sort());
        expect(t.items.length).toBeGreaterThan(0);
      }
    }
  });

  it("7,776가지 굴림을 직접 세어 계산한 족보·등급·상품 확률과 같고, 상품 확률의 합은 1", () => {
    const counts = Object.fromEntries(Object.keys(HANDS).map((h) => [h, 0])) as Record<DrawHand, number>;
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) for (let d = 1; d <= 6; d++) for (let e = 1; e <= 6; e++) counts[drawHand([a, b, c, d, e])]++;
    for (const pool of POOLS) {
      const view = oddsView(pool);
      for (const h of view.hands) expect(h.combos).toBe(counts[h.hand]);
      for (const t of view.tiers) {
        const combos = (Object.keys(HANDS) as DrawHand[]).filter((h) => HANDS[h].tier === t.tier).reduce((s, h) => s + counts[h], 0);
        expect(t.chance).toBeCloseTo(combos / DRAW_COMBINATIONS, 12);
        for (const item of t.items) expect(item.chance).toBeCloseTo(combos / DRAW_COMBINATIONS / t.items.length, 14);
      }
      expect(view.tiers.flatMap((t) => t.items).reduce((s, i) => s + i.chance, 0)).toBeCloseTo(1, 12);
      expect(view.hands.reduce((s, h) => s + h.combos, 0)).toBe(DRAW_COMBINATIONS);
    }
  });

  it("판정 순서는 서버 drawHand가 먼저 인정하는 순서와 같다", () => {
    expect([...HAND_PRIORITY].sort()).toEqual(Object.keys(HANDS).sort());
    // A roll that also fits a later hand is judged as the earlier one.
    expect(HAND_PRIORITY.indexOf(drawHand([3, 3, 3, 3, 3]))).toBeLessThan(HAND_PRIORITY.indexOf("four"));
    expect(drawHand([2, 2, 2, 5, 5])).toBe("full");
    expect(HAND_PRIORITY.indexOf("full")).toBeLessThan(HAND_PRIORITY.indexOf("triple"));
    expect(drawHand([1, 2, 3, 4, 5])).toBe("large");
    expect(HAND_PRIORITY.indexOf("large")).toBeLessThan(HAND_PRIORITY.indexOf("small"));
  });

  it("극히 낮은 확률도 0%로 보이지 않는다", () => {
    for (const pool of POOLS) for (const t of oddsView(pool).tiers) {
      expect(formatChance(t.chance)).not.toMatch(/^0(\.0+)?%$/);
      for (const i of t.items) expect(formatChance(i.chance)).not.toMatch(/^0(\.0+)?%$/);
    }
    expect(formatChance(6 / 7776)).toBe("0.077%");
    expect(formatChance(6 / 7776 / 11)).toBe("0.007%");
    expect(formatChance(1e-9)).toBe("0.0001% 미만");
    expect(formatChance(0.9999)).toBe("99.9%");
    expect(formatChance(0.4629)).toBe("46.3%");
    expect(formatChance(390 / 7776)).toBe("5.0%");
    expect(formatChance(0)).toBe("0%");
    expect(formatChance(1)).toBe("100%");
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
const U = "u_" + "d".repeat(22);
function store(at: number, coins: number) {
  const db = sql();
  const econ = new EconomyStore(db);
  econ.init();
  econ.welcome(U, at, null);
  const grants = new RewardGrants(db, econ, { enabled: new Set(GRANT_SOURCES) });
  grants.init();
  for (let n = 0; coins > 0; n++, coins -= 5000)
    grants.issue(U, { txId: `op:draw-ui-${n}`, source: "operator", coins: Math.min(coins, 5000), gems: 0, policyVersion: "TEST", label: "테스트 잔액", actor: "admin:test", delivery: "direct" }, at, { operator: true });
  return econ;
}
/** Feed the server's crypto RNG a fixed sequence of values (each already below its bound). */
function forceRandom(values: number[]) {
  const queue = [...values];
  vi.spyOn(crypto, "getRandomValues").mockImplementation(((array: Uint32Array) => { array[0] = queue.shift() ?? 0; return array; }) as never);
}
afterEach(() => vi.restoreAllMocks());
const DAY = 86_400_000;
const sample: Record<string, number[]> = { mythic: [4, 4, 4, 4, 4], legendary: [1, 2, 3, 4, 5], epic: [2, 2, 2, 5, 5], rare: [1, 1, 1, 4, 6], common: [1, 1, 3, 5, 6] };

describe("실제 서버 추첨(EconomyStore)이 내는 상품 = 화면 상품별 확률표", () => {
  // GACHA-POOL-2 (D-1064): one pool; the Christmas items are in it only while the season is on sale (the Worker's clock decides)
  const CASES = [{ name: "standard (시즌 중)", pool: "standard" as DrawPool, start: Date.parse("2026-12-02T12:00:00+09:00") },
    { name: "standard (시즌 밖)", pool: "standard" as DrawPool, start: Date.parse("2027-01-05T12:00:00+09:00") }];
  for (const { name, pool, start } of CASES) it(`${name}: 모든 등급의 모든 칸이 표에 있는 상품을 내고, 표의 모든 상품이 나올 수 있다`, () => {
    const view = oddsView(pool, false, start);
    const total = view.tiers.reduce((s, t) => s + t.items.length, 0);
    const econ = store(start, (total + 1) * DRAW_COST);
    let n = 0;
    for (const t of view.tiers) {
      const dice = sample[t.tier];
      expect(HANDS[drawHand(dice)].tier).toBe(t.tier);
      const seen = new Set<string>();
      for (let k = 0; k < t.items.length; k++) {
        const at = start + n * 60_000; // no daily limit: stay inside one day (the Christmas window ends at a fixed time)
        n++;
        forceRandom([...dice.map((v) => v - 1), k]);
        const result = econ.draw(U, pool, `req-draw-ui-${pool}-${n}`, at, { oddsVersion: view.version, expectedPrice: DRAW_COST });
        vi.restoreAllMocks();
        expect(result.ok, JSON.stringify(result)).toBe(true);
        if (!result.ok) continue;
        expect(result.receipt.dice).toEqual(dice);
        expect(HANDS[result.receipt.hand].tier).toBe(t.tier);
        seen.add(result.receipt.itemId);
      }
      expect([...seen].sort()).toEqual(t.items.map((i) => i.id).sort());
    }
    expect(econ.verify().ok).toBe(true);
  });

  it("화면 표에 은퇴·뽑기 제외·보석 전용 상품은 없다", () => {
    for (const pool of POOLS) for (const t of oddsView(pool).tiers) for (const i of t.items) {
      const item = ITEMS.find((x) => x.id === i.id)!;
      expect(item.retired).toBeFalsy();
      expect(item.drawExcluded).toBeFalsy();
      expect(["either", "coins"]).toContain(item.acquisition);
    }
  });
});
