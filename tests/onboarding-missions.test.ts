import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { AccountStore } from "../worker/src/account";
import { COMPLETION_TX_ID, MISSIONS, MISSION_IDS, ONBOARDING_POLICY, applyMission, maxPayout, newOnboardingState } from "../src/economy/onboarding/policy";
import { APPROVED_SOURCES, RewardGrants, type GrantSource } from "../worker/src/grants";
import { OnboardingStore } from "../worker/src/onboarding";

/**
 * C5-CORE in the account object (approved 2026-11-28): attendance ATT-150, activity streak ACT-REST1,
 * weekly best streak WS-15-30-50 — over real SQLite, with the same order as UserStore.recordMatch
 * (record + live settlement + retention in ONE transaction).
 */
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
      // joins an outer transaction like the Worker's econSql (no savepoints there either)
      if (depth > 0) return fn();
      depth++;
      db.exec("BEGIN");
      try {
        const r = fn();
        db.exec("COMMIT");
        return r;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      } finally {
        depth--;
      }
    },
  };
}
const U = "u_" + "n".repeat(22);
const DAY = 86_400_000;
const T0 = Date.parse("2026-12-21T00:00:00Z");

function setup(on = true) {
  const db = sql();
  const account = new AccountStore(db);
  account.init();
  account.ensureUser(U, "google", T0);
  const econ = new EconomyStore(db);
  econ.init();
  econ.welcome(U, T0, null);
  const enabled: ReadonlySet<GrantSource> = on ? new Set([...APPROVED_SOURCES, "onboarding"] as GrantSource[]) : APPROVED_SOURCES;
  const grants = new RewardGrants(db, econ, { enabled });
  grants.init();
  const store = new OnboardingStore(db, grants);
  store.init();
  return { db, econ, grants, store };
}

describe("ONBOARDING-1 정책 (순수 규칙)", () => {
  it("총 지급 한도는 320코인·10보석이고, 이미 보상이 있는 단계는 새 코인이 없다", () => {
    expect(maxPayout()).toEqual({ coins: 320, gems: 10 });
    for (const id of ["match", "daily", "puzzle", "starter"] as const) expect(MISSIONS.find((m) => m.id === id)).toMatchObject({ coins: 0, gems: 0 });
    expect(MISSIONS.filter((m) => m.coins === 0 && !m.existing)).toEqual([]);
  });
  it("같은 미션은 한 번만 반영하고, 14일 창 밖이거나 가입 전 시각이면 아무것도 하지 않는다", () => {
    const s = newOnboardingState();
    const a = applyMission(s, "tutorial", T0, T0 + 1000);
    expect(a.changed).toBe(true);
    expect(a.grants).toEqual([{ txId: "onboarding:tutorial", coins: 30, gems: 0, label: "신규 미션: 실전 튜토리얼 끝내기" }]);
    expect(applyMission(a.state, "tutorial", T0, T0 + 2000)).toMatchObject({ changed: false, grants: [] });
    expect(applyMission(s, "friend", T0, T0 + ONBOARDING_POLICY.windowMs + 1).changed).toBe(false);
    expect(applyMission(s, "friend", T0, T0 - 1).changed).toBe(false);
  });
});

describe("ONBOARDING-1 Worker 저장소", () => {
  it("전부 달성하면 미션 보상 170코인 + 완료 보너스 150코인·10보석, 정확히 한 번", () => {
    const { store, econ, grants } = setup();
    const before = econ.balance();
    for (const id of MISSION_IDS) store.event(U, T0, id, T0 + 1000);
    expect(econ.balance()).toEqual({ coins: before.coins + 320, gems: before.gems + 10 });
    // repeated delivery of every event (retries, two devices) pays nothing more
    for (const id of MISSION_IDS) expect(store.event(U, T0, id, T0 + 2000)).toEqual([]);
    expect(econ.balance()).toEqual({ coins: before.coins + 320, gems: before.gems + 10 });
    expect(store.view(T0, T0 + 3000).completion.paid).toBe(true);
    expect(econ.verify().ok && grants.verify().ok).toBe(true);
  });
  it("완료 보너스는 마지막 미션을 달성한 그 이벤트에서만 나간다", () => {
    const { store } = setup();
    for (const id of MISSION_IDS.slice(0, -1)) expect(store.event(U, T0, id, T0 + 1000).some((g) => g.txId === COMPLETION_TX_ID)).toBe(false);
    const last = store.event(U, T0, MISSION_IDS[MISSION_IDS.length - 1], T0 + 1000);
    expect(last.map((g) => g.txId)).toContain(COMPLETION_TX_ID);
  });
  it("꺼져 있으면(기본) 아무것도 지급·기록하지 않고 목록만 보여 준다", () => {
    const { store, econ } = setup(false);
    const before = econ.balance();
    expect(store.event(U, T0, "tutorial", T0 + 1000)).toEqual([]);
    expect(econ.balance()).toEqual(before);
    const v = store.view(T0, T0 + 2000);
    expect(v.enabled).toBe(false);
    expect(v.missions.every((m) => !m.done)).toBe(true);
  });
  it("창이 지난 계정은 지급되지 않는다(기존 회원 보호)", () => {
    const { store, econ } = setup();
    const before = econ.balance();
    expect(store.event(U, T0 - 30 * DAY, "friend", T0)).toEqual([]);
    expect(econ.balance()).toEqual(before);
    expect(store.view(T0 - 30 * DAY, T0).eligible).toBe(false);
  });
  it("지급은 원장 `g:onboarding:*`로만 남고 합계가 한도를 넘지 않는다", () => {
    const { store, econ } = setup();
    for (const id of MISSION_IDS) store.event(U, T0, id, T0 + 1000);
    const rows = econ.snapshot(U, T0, 200).ledger.filter((l) => l.id.startsWith("g:onboarding:"));
    expect(rows.reduce((a, l) => a + l.coins, 0)).toBe(maxPayout().coins);
    expect(rows.reduce((a, l) => a + l.gems, 0)).toBe(maxPayout().gems);
  });
});
