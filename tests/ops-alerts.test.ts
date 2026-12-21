import { describe, expect, it } from "vitest";
import { evaluateAlerts } from "../worker/src/ops-alerts";

/** OPS-ALERTS-1: anomaly rules over the existing day counters. */
const day = (d: string, c: Record<string, number> = {}) => ({ day: d, basis: "kst", ...c });
const quiet = [day("2026-12-14", { "econ.coins": 1500, "worker.error": 1 }), day("2026-12-15", { "econ.coins": 1800 }), day("2026-12-16", { "econ.coins": 1200 })];
const codes = (days: ReturnType<typeof day>[]) => evaluateAlerts(days).alerts.map((a) => a.code);

describe("evaluateAlerts", () => {
  it("is silent on a quiet service and with no data", () => {
    expect(codes([...quiet, day("2026-12-17", { "econ.coins": 300 })])).toEqual([]);
    expect(codes([])).toEqual([]);
    expect(codes([day("2026-12-17")])).toEqual([]);
  });
  it("flags a server error spike but not a handful", () => {
    expect(codes([...quiet, day("2026-12-17", { "worker.error": 4 })])).toEqual([]);
    const r = evaluateAlerts([...quiet, day("2026-12-17", { "worker.error": 25 })]);
    expect(r.alerts[0]).toMatchObject({ code: "worker-error-spike", severity: "high" });
  });
  it("flags matchmaking failures and forfeit storms only with enough samples", () => {
    expect(codes([...quiet, day("2026-12-17", { "match.fail": 2, "match.random": 1 })])).toEqual([]);
    expect(codes([...quiet, day("2026-12-17", { "match.fail": 6, "match.random": 10 })])).toContain("match-failure-rate");
    expect(codes([...quiet, day("2026-12-17", { "finished.friend.forfeit": 8, "finished.friend.completed": 4 })])).toContain("forfeit-rate-friend");
    expect(codes([...quiet, day("2026-12-17", { "finished.friend.forfeit": 3, "finished.friend.completed": 1 })])).toEqual([]);
  });
  it("flags abnormal currency issuance against the earlier peak, needing a baseline", () => {
    expect(codes([...quiet, day("2026-12-17", { "econ.coins": 9000 })])).toContain("coin-issuance-spike");
    expect(codes([day("2026-12-16", { "econ.coins": 500 }), day("2026-12-17", { "econ.coins": 9000 })])).toEqual([]);
    expect(codes([...quiet, day("2026-12-17", { "econ.gems": 400 })])).toContain("gem-issuance-spike");
    expect(codes([...quiet, day("2026-12-17", { "econ.maxCoinsOneAccount": 2000 })])).toContain("coin-one-account-spike");
  });
  it("ignores legacy utc-basis days as a baseline", () => {
    const old = [{ day: "2026-12-10", basis: "utc", "econ.coins": 1 }, { day: "2026-12-11", basis: "utc", "econ.coins": 1 }, { day: "2026-12-12", basis: "utc", "econ.coins": 1 }];
    expect(evaluateAlerts([...old, day("2026-12-17", { "econ.coins": 9000 })]).alerts).toEqual([]);
  });
  it("flags one reward key that explodes", () => {
    expect(codes([...quiet, day("2026-12-17", { "reward.friend.paid": 80 })])).toEqual(["grant-spike:reward.friend.paid"]);
  });
});

import { createAlertsCache } from "../worker/src/ops-alerts";
describe("createAlertsCache", () => {
  it("reads the hub once per TTL, shares a concurrent read, and retries a failed read soon", async () => {
    let calls = 0;
    const cache = createAlertsCache(async () => { calls++; return [day("2026-12-17")]; }, 300_000);
    const [a, b] = await Promise.all([cache(1000), cache(1001)]);
    expect(calls).toBe(1);
    expect(a).toEqual(b);
    await cache(200_000);
    expect(calls).toBe(1);
    await cache(400_000);
    expect(calls).toBe(2);
    let fails = 0;
    const bad = createAlertsCache(async () => { fails++; return null; }, 300_000);
    expect((await bad(0)).status).toBe("unavailable");
    await bad(10_000);
    expect(fails).toBe(1);
    await bad(40_000);
    expect(fails).toBe(2);
  });
});
