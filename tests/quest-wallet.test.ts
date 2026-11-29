import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { LEDGER_DEFAULT, LEDGER_MAX, ledgerLimit } from "../worker/src/accounts-api";

/**
 * QUEST-WALLET (D-273): the wallet sheet's "전체 내역" asks the snapshot for more ledger rows. Read only: the
 * requested count is validated (whole number 1..200, else the default 30) and the ledger itself is unchanged.
 */
const U = "u_" + "w".repeat(22);
const T0 = Date.UTC(2026, 10, 29, 3, 0, 0);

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

describe("지갑 전체 내역 요청 수 검사", () => {
  it("1..200 정수만 받고 나머지는 기본 30", () => {
    expect(LEDGER_DEFAULT).toBe(30);
    expect(LEDGER_MAX).toBe(200);
    expect(ledgerLimit(undefined)).toBe(30);
    expect(ledgerLimit(null)).toBe(30);
    expect(ledgerLimit("200")).toBe(200);
    expect(ledgerLimit(200)).toBe(200);
    expect(ledgerLimit("1")).toBe(1);
    for (const bad of ["0", "201", "999", "-1", "1e2", "12.5", "abc", "", " 50", 0, 201, 12.5, Number.NaN, Infinity, {}, [], true])
      expect(ledgerLimit(bad)).toBe(30);
  });
});

describe("스냅샷 원장 행 수 (node:sqlite, DO와 같은 SQL)", () => {
  it("기본 30행, 요청하면 최대 200행, 원장과 잔액은 그대로", () => {
    const db = sql();
    const store = new EconomyStore(db);
    store.init();
    store.welcome(U, T0, null);
    const post = (store as unknown as { post: (e: unknown[], n: number) => unknown }).post.bind(store);
    for (let i = 0; i < 44; i++) db.transaction(() => post([{ id: "t" + i, kind: "test", coins: i % 2 ? -1 : 2, gems: 0, label: "시험 " + i }], T0 + i));
    const before = store.verify();
    expect(before.ok).toBe(true);
    expect(before.rows).toBe(45);
    const dflt = store.snapshot(U, T0 + 100);
    expect(dflt.ledger).toHaveLength(30);
    const all = store.snapshot(U, T0 + 100, ledgerLimit("200"));
    expect(all.ledger).toHaveLength(45);
    expect(all.ledger[0].id).toBe("t43"); // newest first
    expect(all.ledger.at(-1)!.id).toBe("welcome");
    expect(all.wallet).toEqual(dflt.wallet);
    // reading never writes
    expect(store.verify()).toEqual(before);
  });
});
