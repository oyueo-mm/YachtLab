import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { HubCore, HUB_LIMITS, kstDayOf, type HubSql } from "../worker/src/hub";
import { handleAdminRoute, statsRange } from "../worker/src/admin/api";
import { economyStats, ledgerStats, quality } from "../worker/src/admin/stats";
import { reply, req, uid, world } from "./helpers/admin-fakes";

/** ANALYTICS-1 (D-605–D-607): counters that survive eviction, KST day ranges, match de-duplication, ledger reconciliation. */
function hubSql(): HubSql {
  const db = new DatabaseSync(":memory:");
  return {
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*select/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
  };
}
function hubHarness(start: number) {
  let t = start;
  const sql = hubSql();
  const deps = { now: () => t, sockets: () => [], sql, auth: async () => null, createMatch: async () => ({ ok: false as const, message: "x" }) };
  let hub = new HubCore(deps);
  hub.init();
  return {
    hub: () => hub,
    /** Memory gone (eviction or a new deployment) before the 10-minute flush alarm ran. */
    evict: () => { hub = new HubCore(deps); hub.init(); },
    set: (at: number) => void (t = at),
  };
}
const at = (iso: string) => Date.parse(iso);

describe("MatchHub counters (ANALYTICS-1)", () => {
  it("keeps counts written before an eviction (the old day rows lost them until the flush alarm)", () => {
    const h = hubHarness(at("2026-11-30T03:00:00Z"));
    h.set(at("2026-11-30T04:10:00Z"));
    h.hub().count("queue.join", 3);
    h.evict();
    h.hub().count("queue.join");
    const day = kstDayOf(at("2026-11-30T04:10:00Z"));
    const r = h.hub().reportRange(day, day);
    expect(r.days.at(-1)).toMatchObject({ day: "2026-11-30", "queue.join": 4 });
    // the old 10-minute-buffered day row lost the first 3
    expect((h.hub().report(1).days.at(-1) as Record<string, unknown>)["queue.join"]).toBe(1);
    expect(HUB_LIMITS.metricsFlushMs).toBeGreaterThan(0);
  });

  it("sums hours into KST days (15:00 UTC starts the next KST day) and marks the first day partial", () => {
    const h = hubHarness(at("2026-11-28T05:30:00Z")); // hourly rows start 06:00 UTC = 15:00 KST of 11-28
    h.set(at("2026-11-28T14:59:00Z")); h.hub().count("shop.draw"); // 23:59 KST 11-28
    h.set(at("2026-11-28T15:00:00Z")); h.hub().count("shop.draw", 2); // 00:00 KST 11-29
    h.set(at("2026-11-29T14:00:00Z")); h.hub().count("shop.draw"); // 23:00 KST 11-29
    h.set(at("2026-11-30T01:00:00Z"));
    const r = h.hub().reportRange(kstDayOf(at("2026-11-27T12:00:00Z")), kstDayOf(at("2026-11-30T01:00:00Z")));
    const byDay = Object.fromEntries(r.days.map((d) => [d.day, d]));
    expect(byDay["2026-11-28"]).toMatchObject({ basis: "kst-partial", "shop.draw": 1 });
    expect(byDay["2026-11-29"]).toMatchObject({ basis: "kst", "shop.draw": 3 });
    // a day without events after the hourly start is a measured 0 (present, no key)
    expect(byDay["2026-11-30"]).toMatchObject({ basis: "kst" });
    expect(byDay["2026-11-30"]["shop.draw"]).toBeUndefined();
    expect(r.hourlySince).toBe("2026-11-29");
    expect(quality(r.days as never, 4)).toMatchObject({ exactDays: 2, partialDays: 1, unknownDays: 1, basis: "mixed" });
  });

  it("counts a finished match once even when the room reports it again, with its end reason and player count", () => {
    const h = hubHarness(at("2026-11-30T00:00:00Z"));
    h.set(at("2026-11-30T02:00:00Z"));
    const info = { matchId: "m_1", at: Date.now(), kind: "friend", completed: false, end: "timeout", durationMs: 90_000, players: 3 };
    expect(h.hub().finished(info)).toBe(true);
    h.evict();
    expect(h.hub().finished(info)).toBe(false);
    h.hub().finished({ matchId: "m_2", at: Date.now(), kind: "random", completed: true, end: "completed", durationMs: 300_000, players: 2 });
    const d = kstDayOf(at("2026-11-30T02:00:00Z"));
    const day = h.hub().reportRange(d, d).days.at(-1)!;
    expect(day).toMatchObject({ "finished.friend.forfeit": 1, "end.friend.timeout": 1, "players.friend.3": 1, "players.3": 1, "finished.random.completed": 1, "end.random.completed": 1, "duration.random.totalSec": 300 });
  });

  it("moves the exact-hours start past a day that a rolled-back version wrote to the day rows only", () => {
    const h = hubHarness(at("2026-11-29T00:30:00Z"));
    h.set(at("2026-11-29T05:00:00Z")); h.hub().count("shop.draw", 2);
    // rollback: the old version only writes the legacy day row for 11-30 (UTC); simulate it directly
    h.set(at("2026-11-30T05:00:00Z"));
    (h.hub() as unknown as { deps: { sql: HubSql } }).deps.sql.exec("INSERT INTO metrics (day, data) VALUES (?, ?)", Math.floor(at("2026-11-30T05:00:00Z") / 86_400_000), JSON.stringify({ "shop.draw": 5 }));
    h.evict(); // redeploy
    h.set(at("2026-12-01T05:00:00Z")); h.hub().count("shop.draw");
    const r = h.hub().reportRange(kstDayOf(at("2026-11-29T05:00:00Z")), kstDayOf(at("2026-12-01T05:00:00Z")));
    const by = Object.fromEntries(r.days.map((d) => [d.day, d]));
    // 11-30 (gap) is no longer reported as exact hours; it is the legacy day row
    expect(by["2026-11-30"]?.basis).not.toBe("kst");
    expect(by["2026-12-01"]?.basis).toBeDefined();
  });

  it("keeps the per-day peak by KST day", () => {
    const h = hubHarness(at("2026-11-29T00:00:00Z"));
    h.set(at("2026-11-30T02:00:00Z"));
    h.hub().peak("econ.maxCoinsOneAccount", 300);
    h.hub().peak("econ.maxCoinsOneAccount", 120);
    const d = kstDayOf(Date.parse("2026-11-30T02:00:00Z"));
    expect(h.hub().reportRange(d, d).days.at(-1)).toMatchObject({ "econ.maxCoinsOneAccount": 300 });
  });
});

describe("statistics period (KST)", () => {
  const now = at("2026-11-30T16:00:00Z"); // 01:00 KST 12-01
  it("uses KST dates, clamps to today and builds the previous period of the same length", () => {
    const r = statsRange(new URL("https://w/x?from=2026-11-24&to=2026-12-31"), now);
    expect(new Date(r.to * 86_400_000).toISOString().slice(0, 10)).toBe("2026-12-01");
    expect(r.len).toBe(8);
    expect(r.prevTo).toBe(r.from - 1);
    expect(r.prevFrom).toBe(r.from - 8);
    const d = statsRange(new URL("https://w/x?days=7"), now);
    expect(d.len).toBe(7);
    expect(new Date(d.from * 86_400_000).toISOString().slice(0, 10)).toBe("2026-11-25");
    expect(statsRange(new URL("https://w/x?from=bad&to=2026-11-01&days=3"), now).len).toBe(3);
  });
});

describe("economy counters (ANALYTICS-1)", () => {
  it("reads operator / suggestion / redeem payouts from their real grant source keys", () => {
    const s = economyStats([{ day: "2026-11-30", "grant.operator": 1, "grant.operator.coins": 300, "grant.suggestion.coins": 50, "grant.redeem-code": 2, "grant.redeem-code.coins": 200 }]);
    expect(s.issued).toMatchObject({ adminCoins: 350, adminGems: 0, redeemCoins: 200 });
  });
  it("DAILY-REWARD-1: daily puzzle / challenge coins and clears are counted without any account id", () => {
    const none = economyStats([{ day: "2026-12-01", "econ.coins": 5 }]);
    expect(none.issued.dailyContentCoins).toBeNull();
    expect(none.dailyContent).toBeNull();
    const s = economyStats([
      { day: "2026-12-01", "grant.daily-content": 3, "grant.daily-content.coins": 65, "daily.puzzle.clear.intro": 1, "daily.puzzle.miss.advanced": 2, "daily.puzzle.allclear": 1, "daily.challenge.reward.official": 4 },
      { day: "2026-12-02", "grant.daily-content.coins": 10, "daily.puzzle.clear.intro": 2 },
    ]);
    expect(s.issued.dailyContentCoins).toBe(75);
    expect(s.dailyContent).toEqual({ puzzleClears: { intro: 3, normal: 0, advanced: 0 }, puzzleMisses: { intro: 0, normal: 0, advanced: 2 }, allClears: 1, challengeRewards: { official: 4, extra1: 0, extra2: 0 } });
  });
});

describe("ledger reconciliation (ANALYTICS-1, D-607)", () => {
  const A = uid("A"), V = uid("V"), U = uid("U"), W = uid("W");
  const ADMINS = `${A}:owner,${V}:viewer`;
  const route = async (w: ReturnType<typeof world>, path: string, token: string | null, body?: unknown) => {
    const r = await handleAdminRoute(req(path, token, body), new URL("https://w.example" + path), w.backends(), reply);
    return { status: r.status, body: (await r.json()) as Record<string, any> };
  };

  it("sums every indexed account's ledger by KST day and kind, read only, without per-account rows", async () => {
    const w = world({ ADMIN_ACCOUNTS: ADMINS, ADMIN_WRITES: "off" });
    const t = (await w.adminLogin(w.account(V).session)).token!;
    const day = kstDayOf(w.clock());
    for (const [id, coins] of [[U, 100], [W, 40]] as const) {
      const a = w.account(id).account;
      a.econ.welcome(id, w.clock(), null);
      a.econ.grantCredit(id, { id: "t:" + id, kind: "operator", coins, gems: 1, label: "운영", config: "AR-2" }, [], w.clock());
      w.admin.activity({ userId: id, nickname: "n", createdAt: w.clock(), day, gapDays: null, firstInWeek: true, firstInMonth: true } as never);
    }
    const before = JSON.stringify([...w.accounts.values()].map((a) => a.econ.ledgerSummary()));
    let r = await route(w, "/api/admin/stats/ledger-scan", t, { restart: true });
    expect(r.status).toBe(200);
    while (!r.body.done) r = await route(w, "/api/admin/stats/ledger-scan", t, { job: r.body.job });
    // only accounts in the member index (reported activity) are read
    expect(r.body.scan).toMatchObject({ total: 2, accounts: 2, failed: 0 });
    expect(JSON.stringify([...w.accounts.values()].map((a) => a.econ.ledgerSummary()))).toBe(before);
    const s = await route(w, "/api/admin/stats?days=7", t);
    expect(ledgerStats(null)).toBeNull();
    expect(s.body.ledger.accounts).toBe(2);
    expect(s.body.ledger.byKind.operator).toMatchObject({ n: 2, coinsIn: 140, gemsIn: 2 });
    expect(s.body.ledger.byKind.welcome.n).toBe(2);
    expect(s.body.range).toMatchObject({ days: 7 });
    expect(w.admin.auditLog({ action: "stats.ledgerScan" }).entries.map((e: any) => e.result).sort()).toEqual(["ok", "started"]);
  });

  it("joins a scan that is already running instead of resetting it, and restarts one that stalled", async () => {
    const w = world({ ADMIN_ACCOUNTS: ADMINS });
    const t = (await w.adminLogin(w.account(A).session)).token!;
    const v = (await w.adminLogin(w.account(V).session)).token!;
    w.account(U);
    w.admin.activity({ userId: U, nickname: "n", createdAt: w.clock(), day: kstDayOf(w.clock()), gapDays: null, firstInWeek: true, firstInMonth: true } as never);
    const first = await route(w, "/api/admin/stats/ledger-scan", t, { restart: true });
    const again = await route(w, "/api/admin/stats/ledger-scan", v, { restart: true });
    expect(again.body.job ?? first.body.job).toBe(first.body.job);
    // 15+ minutes without finishing: a new run replaces it and the old job id is refused
    w.advance(16 * 60_000);
    const fresh = await route(w, "/api/admin/stats/ledger-scan", t, { restart: true });
    expect(fresh.body.job).not.toBe(first.body.job);
    expect((await route(w, "/api/admin/stats/ledger-scan", t, { job: first.body.job })).status).toBe(409);
  });
});

describe("client-reported play counters route (ANALYTICS-1 ↔ ANALYTICS-2)", () => {
  const A = uid("A");
  it("says off while PLAY_STATS is off, and labels rows client-reported when on", async () => {
    const w = world({ ADMIN_ACCOUNTS: `${A}:owner` });
    const t = (await w.adminLogin(w.account(A).session)).token!;
    const call = async (b: ReturnType<typeof w.backends>) => {
      const r = await handleAdminRoute(req("/api/admin/stats/play?days=7", t), new URL("https://w.example/api/admin/stats/play?days=7"), b, reply);
      return (await r.json()) as Record<string, any>;
    };
    expect(await call(w.backends())).toMatchObject({ status: "off", trust: "client-reported" });
    const on = { ...w.backends(), playStats: async (from: string, to: string) => ({ trust: "client-reported", timezone: "Asia/Seoul", from, to, keptFrom: from, rows: [{ day: to, key: "game.finish|ai|2|4|win|guest", n: 3 }] }) };
    expect(await call(on)).toMatchObject({ status: "ok", trust: "client-reported", rows: [{ n: 3 }] });
    const bad = { ...w.backends(), playStats: async () => { throw new Error("x"); } };
    expect(await call(bad)).toMatchObject({ status: "failed" });
  });
});
