import { beforeEach, describe, expect, it, vi } from "vitest";
import { kstDay, sanitizeBatch, scoreBucket, statKey, validKey, STAT_LIMITS } from "../src/analytics/play-stats-contract";
import { PlayStatsCore, oldestKept } from "../worker/src/play-stats";
import { sqlite } from "./helpers/admin-fakes";

/**
 * ANALYTICS-2 (D-610~D-619): anonymous client-reported counters. Contract, device queue (14-day window, opt-out,
 * idempotent retry) and the PlayStats core (dedup by batch id, per-day key cap, 90-day purge). Real SQLite (node:sqlite).
 */
const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
const DAY_MS = 86_400_000;
const t0 = Date.UTC(2026, 10, 30, 3); // 2026-11-30 12:00 KST
const id = (n: number) => ("batch" + String(n).padStart(4, "0")).padEnd(22, "x");

describe("contract", () => {
  it("accepts only closed-vocabulary keys", () => {
    expect(validKey(statKey("game.finish", "ai", "2", "3", "win", "guest"))).toBe(true);
    expect(validKey("game.finish|ai|2|3|win|홍길동")).toBe(false);
    expect(validKey("game.finish|ai|2|3|win")).toBe(false);
    expect(validKey("visit.country|KR")).toBe(false); // server-only metric
    expect(validKey("utm|kakao|post")).toBe(true);
    expect(validKey("utm|Kakao Talk|post")).toBe(false);
  });
  it("buckets scores by 25 and uses KST days", () => {
    expect(scoreBucket(0)).toBe("0");
    expect(scoreBucket(149)).toBe("125");
    expect(scoreBucket(320)).toBe("300+");
    expect(kstDay(Date.UTC(2026, 10, 30, 15, 30))).toBe("2026-12-01");
  });
  it("refuses a whole batch on any bad counter, a stale day or too many keys", () => {
    const ok = { id: id(1), days: { [kstDay(t0)]: { "rolls|solo": 30 } } };
    expect(sanitizeBatch(ok, t0)).toEqual(ok);
    expect(sanitizeBatch({ id: id(1), days: { [kstDay(t0)]: { "rolls|solo": 30, "nickname|x": 1 } } }, t0)).toBeNull();
    expect(sanitizeBatch({ id: id(1), days: { [kstDay(t0)]: { "feature|signup|guest": STAT_LIMITS.perKey + 1 } } }, t0)).toBeNull();
    expect(sanitizeBatch({ id: id(1), days: { [kstDay(t0 - 20 * DAY_MS)]: { "rolls|solo": 1 } } }, t0)).toBeNull();
    expect(sanitizeBatch({ id: "short", days: { [kstDay(t0)]: { "rolls|solo": 1 } } }, t0)).toBeNull();
    const many = Object.fromEntries(Array.from({ length: 11 }, (_, d) => [kstDay(t0 - d * DAY_MS), Object.fromEntries(["0", "25", "50", "75", "100", "125", "150", "175", "200", "225", "250", "275", "300+"].flatMap((b) => ["solo", "ai", "local"].map((m) => ["score|" + m + "|" + b, 1])))]));
    expect(sanitizeBatch({ id: id(2), days: many }, t0)).toBeNull();
  });
});

describe("PlayStats core", () => {
  const core = () => {
    const c = new PlayStatsCore(sqlite());
    c.init();
    return c;
  };
  const day = kstDay(t0);
  it("counts a batch once, adds the edge country once per visit batch and stores no identifier", () => {
    const c = core();
    const batch = { id: id(3), days: { [day]: { "visit|guest|new|0|phone|ko": 1, "game.finish|ai|2|4|loss|guest": 2 } } };
    expect(c.ingest(batch, t0, "KR")).toEqual({ status: "counted", keys: 3, dropped: 0 });
    expect(c.ingest(batch, t0 + 1000, "KR")).toEqual({ status: "duplicate", keys: 0, dropped: 0 });
    c.ingest({ id: id(4), days: { [day]: { "game.finish|ai|2|4|loss|guest": 1 } } }, t0, "JP");
    const rows = c.summary(day, day, null, t0)!.rows;
    expect(rows).toEqual([
      { day, key: "game.finish|ai|2|4|loss|guest", n: 3 },
      { day, key: "visit.country|KR", n: 1 },
      { day, key: "visit|guest|new|0|phone|ko", n: 1 },
    ]);
    expect(c.summary(day, day, ["visit"], t0)!.rows).toHaveLength(1);
    expect(c.summary(day, day, null, t0)!.trust).toBe("client-reported");
  });
  it("rejects malformed bodies", () => {
    expect(core().ingest({ id: id(5), days: { [day]: { "x|y": 1 } } }, t0, null)).toBeNull();
    expect(core().ingest("nope", t0, null)).toBeNull();
  });
  it("caps distinct keys per day but keeps counting existing keys", () => {
    const c = core();
    const sql = (c as unknown as { sql: { exec(q: string, ...p: unknown[]): unknown } }).sql;
    for (let i = 0; i < STAT_LIMITS.serverKeysPerDay; i++) sql.exec("INSERT INTO stat_counts (day, key, n) VALUES (?, ?, 1)", day, "junk" + i);
    expect(c.ingest({ id: id(6), days: { [day]: { "rolls|solo": 5 } } }, t0, null)).toEqual({ status: "counted", keys: 0, dropped: 1 });
  });
  it("deletes rows older than 90 days and batch ids older than 3 days", () => {
    const c = core();
    c.ingest({ id: id(7), days: { [day]: { "rolls|solo": 5 } } }, t0, null);
    const later = t0 + 90 * DAY_MS;
    expect(oldestKept(later) > day).toBe(true);
    expect(c.purge(later)).toEqual({ days: 1, batches: 1 });
    expect(c.summary(day, day, null, later)!.rows).toEqual([]);
  });
});

describe("device queue", () => {
  beforeEach(() => {
    store.clear();
    vi.resetModules();
  });
  const load = async () => {
    const m = await import("../src/analytics/play-stats");
    m.setOptOutSource(() => false);
    return m;
  };
  it("records nothing while the server flag is off", async () => {
    const m = await load();
    m.setServerEnabled(false);
    m.trackFeature("review.open", t0);
    expect(store.get("yachtlab.playstats.v1")).toBeUndefined();
  });
  it("folds events into counters, drops days older than 14, and clears on opt-out", async () => {
    const m = await load();
    m.setServerEnabled(true);
    m.trackFeature("review.open", t0 - 15 * DAY_MS);
    m.trackFeature("review.open", t0);
    m.trackFeature("review.open", t0);
    const s = JSON.parse(store.get("yachtlab.playstats.v1")!);
    expect(s.pending).toEqual({ [kstDay(t0)]: { "feature|review.open|guest": 2 } });
    m.setOptOutSource(() => true);
    m.setServerEnabled(true);
    expect(JSON.parse(store.get("yachtlab.playstats.v1")!).pending).toEqual({});
  });
  it("retries with the same batch id after a failure, then clears it on success", async () => {
    const m = await load();
    m.setServerEnabled(true);
    m.trackFinish({ mode: "solo", players: 1, outcome: "-", startedAt: t0 - 5 * 60_000, cards: [{ yacht: 50, aces: 3 }], scores: [53], rolls: 30 }, t0);
    const bodies: { id: string; days: Record<string, Record<string, number>> }[] = [];
    let status = 503;
    const fetcher = (async (_u: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return new Response("{}", { status });
    }) as unknown as typeof fetch;
    expect(await m.flushStats("https://w.example", { now: t0, fetcher, force: true })).toBe("failed");
    m.trackFeature("rematch", t0 + 1000); // arrives while the frozen batch is pending: goes to the next batch
    status = 200;
    expect(await m.flushStats("https://w.example", { now: t0 + 40_000, fetcher, force: true })).toBe("sent");
    expect(bodies[0].id).toBe(bodies[1].id);
    expect(bodies[0].days[kstDay(t0)]).toMatchObject({ "game.finish|solo|1|-|-|guest": 1, "score|solo|50": 1, "hand|solo|yacht": 1, "rolls|solo": 30, "game.duration|solo|3-6m": 1 });
    expect(await m.flushStats("https://w.example", { now: t0 + 80_000, fetcher, force: true })).toBe("sent");
    expect(bodies[2].id).not.toBe(bodies[0].id);
    expect(bodies[2].days[kstDay(t0)]).toEqual({ "feature|rematch|guest": 1 });
  });
  it("stops and clears when the server answers 404 (flag off)", async () => {
    const m = await load();
    m.setServerEnabled(true);
    m.trackFeature("signup", t0);
    const fetcher = (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch;
    expect(await m.flushStats("https://w.example", { now: t0, fetcher, force: true })).toBe("off");
    expect(JSON.parse(store.get("yachtlab.playstats.v1")!)).toMatchObject({ enabled: false, pending: {}, inflight: null });
  });
});
