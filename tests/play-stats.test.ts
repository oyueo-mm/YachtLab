import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { idPart, CAMPAIGN_ID, CREATIVE_ID, kstDay, sanitizeBatch, scoreBucket, statKey, utmPart, validKey, STAT_LIMITS, UTM_MEDIUMS } from "../src/analytics/play-stats-contract";
import { INTAKE_LIMITS, PlayStatsCore, oldestKept, type StatsSql } from "../worker/src/play-stats";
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
  it("counts share-card and invite-link first visits as their own channels (GROWTH-ANALYTICS-1)", () => {
    expect(validKey("utm|share|result_card")).toBe(true);
    expect(validKey("utm|share|daily_card")).toBe(true);
    expect(validKey("utm|invite|invite")).toBe(true);
    expect(utmPart("share")).toBe("share");
    expect(utmPart("result_card", UTM_MEDIUMS)).toBe("result_card");
    expect(validKey("utm|share|01012345678")).toBe(false);
  });
  it("keeps the invite and share funnel keys valid (GROWTH-EXECUTION-1)", () => {
    for (const f of ["invite.sent", "invite.opened", "game.first", "share.share.ok", "share.copy.ok", "share.copy.fail"]) expect(validKey(statKey("feature", f, "guest"))).toBe(true);
  });
  it("accepts only closed-vocabulary keys", () => {
    expect(validKey(statKey("game.finish", "ai", "2", "3", "win", "guest"))).toBe(true);
    expect(validKey("game.finish|ai|2|3|win|홍길동")).toBe(false);
    expect(validKey("game.finish|ai|2|3|win")).toBe(false);
    expect(validKey("visit.country|KR")).toBe(false); // server-only metric
    expect(validKey("utm|kakao|post")).toBe(true);
    expect(validKey("utm|boardlife|post")).toBe(true);
    expect(utmPart("GeekNews")).toBe("geeknews");
    expect(utmPart("Dreamboat")).toBe("dreamboat");
    expect(utmPart("slowden")).toBe("slowden");
    // M-1: campaign values are closed lists — a phone number, an IP or a name never becomes a key
    expect(validKey("utm|01012345678|none")).toBe(false);
    expect(validKey("utm|192.168.0.1|none")).toBe(false);
    expect(validKey("utm|hong.gildong|kakao")).toBe(false);
    expect(utmPart("01012345678")).toBe("other");
    expect(utmPart("Twitter")).toBe("x");
    expect(utmPart("(none)")).toBe("none");
    expect(utmPart("Post", UTM_MEDIUMS)).toBe("post");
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
    const db = sqlite();
    let writes = 0;
    const counted = {
      exec: (q: string, ...p: unknown[]) => {
        if (!/^\s*select/i.test(q) && !/^\s*create/i.test(q)) writes++;
        return db.exec(q, ...p);
      },
      transaction: <T,>(fn: () => T) => db.transaction(fn),
    };
    const c = new PlayStatsCore(counted as unknown as StatsSql);
    c.init();
    return { c, writes: () => writes };
  };
  const day = kstDay(t0);
  it("queues a batch as one write, counts it once, adds the edge country once per visit batch, stores no identifier", () => {
    const { c, writes } = core();
    const batch = { id: id(3), days: { [day]: { "visit|guest|new|0|phone|ko": 1, "game.finish|ai|2|4|loss|guest": 2 } } };
    expect(c.ingest(batch, t0, "KR", "k1")).toEqual({ status: "counted", keys: 2 });
    expect(writes()).toBe(1);
    expect(c.ingest(batch, t0 + 1000, "KR", "k1")).toEqual({ status: "duplicate", keys: 0 });
    c.ingest({ id: id(4), days: { [day]: { "game.finish|ai|2|4|loss|guest": 1 } } }, t0, "JP", "k2");
    const rows = c.summary(day, day, null, t0)!.rows;
    expect(rows).toEqual([
      { day, key: "game.finish|ai|2|4|loss|guest", n: 3 },
      { day, key: "visit.country|KR", n: 1 },
      { day, key: "visit|guest|new|0|phone|ko", n: 1 },
    ]);
    expect(c.summary(day, day, ["visit"], t0)!.rows).toHaveLength(1);
    expect(c.summary(day, day, null, t0)!.trust).toBe("client-reported");
  });
  it("M-2: the fold writes each distinct key once, however many batches repeat it", () => {
    const { c, writes } = core();
    const keys = Object.fromEntries(["0", "25", "50", "75", "100", "125", "150", "175", "200", "225"].map((b) => ["score|ai|" + b, 3]));
    for (let i = 0; i < 6; i++) c.ingest({ id: id(100 + i), days: { [day]: keys } }, t0, null, "k" + i);
    expect(writes()).toBe(6);
    c.purge(t0); // the daily purge stamp is fresh, so this fold is the plain cost
    const before = writes();
    expect(c.fold(t0)).toMatchObject({ batches: 6, keys: 10, dropped: 0 });
    expect(writes() - before).toBeLessThanOrEqual(10 + 4); // 10 keys + key counter + batch counter + cursor + fold budget
    expect(c.summary(day, day, null, t0)!.rows.find((r) => r.key === "score|ai|0")?.n).toBe(18);
  });
  it("M-2b: drops days older than the 6-day window and stops folding at the daily write budget", () => {
    const { c } = core();
    c.ingest({ id: id(300), days: { [kstDay(t0 - 10 * DAY_MS)]: { "rolls|solo": 4 }, [day]: { "rolls|ai": 1 } } }, t0, null, "a");
    expect(c.fold(t0)).toMatchObject({ batches: 1, keys: 1 });
    expect(c.summary(kstDay(t0 - 10 * DAY_MS), day, null, t0)!.rows).toEqual([{ day, key: "rolls|ai", n: 1 }]);
    const sql = (c as unknown as { sql: { exec(q: string, ...p: unknown[]): unknown } }).sql;
    sql.exec("INSERT INTO stat_meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", "foldWrites:" + day, INTAKE_LIMITS.foldWritesPerDay);
    c.ingest({ id: id(301), days: { [day]: { "rolls|solo": 1 } } }, t0, null, "b");
    expect(c.fold(t0).batches).toBe(0);
    expect(c.pending()).toBe(true);
    expect(c.fold(t0 + DAY_MS).batches).toBe(1);
  });
  it("M-2b: one fold never writes past the daily budget", () => {
    const { c } = core();
    const sql = (c as unknown as { sql: { exec(q: string, ...p: unknown[]): unknown } }).sql;
    sql.exec("INSERT INTO stat_meta (k, v) VALUES (?, ?)", "foldWrites:" + day, INTAKE_LIMITS.foldWritesPerDay - 6);
    const keys = Object.fromEntries(["0", "25", "50", "75", "100", "125", "150", "175"].map((b) => ["score|ai|" + b, 1]));
    c.ingest({ id: id(310), days: { [day]: keys } }, t0, null, "a");
    const r = c.fold(t0);
    expect(r.keys).toBeLessThanOrEqual(3);
    expect(r.dropped).toBeGreaterThanOrEqual(5);
  });
  it("rejects malformed bodies", () => {
    expect(core().c.ingest({ id: id(5), days: { [day]: { "x|y": 1 } } }, t0, null)).toBeNull();
    expect(core().c.ingest("nope", t0, null)).toBeNull();
  });
  it("limits requests per client and per minute in memory", () => {
    const { c } = core();
    const b = (n: number) => ({ id: id(200 + n), days: { [day]: { "rolls|solo": 1 } } });
    for (let i = 0; i < INTAKE_LIMITS.perClientMinute; i++) expect(c.ingest(b(i), t0, null, "same")?.status).toBe("counted");
    expect(c.ingest(b(99), t0, null, "same")?.status).toBe("limited");
    expect(c.ingest(b(98), t0 + 60_000, null, "same")?.status).toBe("counted");
  });
  it("caps distinct keys per day (meta counter, no scans) and utm keys separately, existing keys still count", () => {
    const { c } = core();
    const sql = (c as unknown as { sql: { exec(q: string, ...p: unknown[]): unknown } }).sql;
    sql.exec("INSERT INTO stat_meta (k, v) VALUES (?, ?)", "keys:" + day, STAT_LIMITS.serverKeysPerDay);
    sql.exec("INSERT INTO stat_counts (day, key, n) VALUES (?, 'rolls|ai', 1)", day);
    c.ingest({ id: id(6), days: { [day]: { "rolls|solo": 5, "rolls|ai": 2 } } }, t0, null, "a");
    expect(c.fold(t0)).toMatchObject({ batches: 1, keys: 1, dropped: 1 });
    const { c: c2 } = core();
    const sql2 = (c2 as unknown as { sql: { exec(q: string, ...p: unknown[]): unknown } }).sql;
    sql2.exec("INSERT INTO stat_meta (k, v) VALUES (?, ?)", "utm:" + day, INTAKE_LIMITS.utmKeysPerDay);
    c2.ingest({ id: id(7), days: { [day]: { "utm|kakao|post": 1, "rolls|solo": 1 } } }, t0, null, "a");
    expect(c2.fold(t0)).toMatchObject({ keys: 1, dropped: 1 });
    // GROWTH-ANALYTICS-2: campaign keys share the utm budget instead of bypassing it
    const { c: c3 } = core();
    const sql3 = (c3 as unknown as { sql: { exec(q: string, ...p: unknown[]): unknown } }).sql;
    sql3.exec("INSERT INTO stat_meta (k, v) VALUES (?, ?)", "utm:" + day, INTAKE_LIMITS.utmKeysPerDay);
    c3.ingest({ id: id(8), days: { [day]: { "utm.cmp|kakao|c001|k001": 1, "acq.first_game|kakao|c001": 1, "rolls|solo": 1 } } }, t0, null, "a");
    expect(c3.fold(t0)).toMatchObject({ keys: 1, dropped: 2 });
  });
  it("deletes rows older than 90 days and folded batches older than 3 days (keeping the newest row id)", () => {
    const { c } = core();
    c.ingest({ id: id(7), days: { [day]: { "rolls|solo": 5 } } }, t0, null);
    c.ingest({ id: id(8), days: { [day]: { "rolls|ai": 5 } } }, t0, null);
    c.fold(t0);
    const later = t0 + 90 * DAY_MS;
    expect(oldestKept(later) > day).toBe(true);
    expect(c.purge(later)).toEqual({ days: 2, batches: 1 });
    expect(c.summary(day, day, null, later)!.rows).toEqual([]);
    // a batch after the purge still gets a row id above the cursor and is folded
    c.ingest({ id: id(9), days: { [kstDay(later)]: { "rolls|solo": 1 } } }, later, null);
    expect(c.summary(kstDay(later), kstDay(later), null, later)!.rows).toEqual([{ day: kstDay(later), key: "rolls|solo", n: 1 }]);
  });
});

describe("device queue", () => {
  beforeEach(() => {
    store.clear();
    vi.resetModules();
    // The queue's own load/sanitize reads the real clock (inflight batches older than 14 days are dropped), while these cases pass t0 as `now`.
    // With a hardcoded t0 the suite went red once the real date passed t0 + 14 days. Pin only Date to t0 so the window is relative, not wall-clock.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(t0);
  });
  afterEach(() => { vi.useRealTimers(); });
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
  it("opt-in: nothing is recorded before consent, a decline or a withdrawal; recording starts only after agreeing", async () => {
    const m = await load();
    const c = await import("../src/analytics/consent");
    let decision: "granted" | "declined" | null = null;
    m.setOptOutSource(() => c.statsOptedOut(true, "opt-in", decision));
    m.setServerEnabled(true);
    m.trackVisit(t0);
    m.trackFeature("review.open", t0);
    expect(JSON.stringify(store.get("yachtlab.playstats.v1") ?? "")).not.toContain("review.open");
    decision = "declined";
    m.trackFeature("review.open", t0);
    expect(JSON.stringify(store.get("yachtlab.playstats.v1") ?? "")).not.toContain("review.open");
    decision = "granted";
    m.setServerEnabled(true);
    m.trackFeature("review.open", t0);
    expect(store.get("yachtlab.playstats.v1")).toContain("review.open");
    decision = null; // withdrawn: the device queue is cleared
    m.setServerEnabled(true);
    expect(store.get("yachtlab.playstats.v1") ?? "").not.toContain("review.open");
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
  it("drops a frozen batch older than 2 days instead of risking a double count", async () => {
    const m = await load();
    m.setServerEnabled(true);
    m.trackFeature("signup", t0);
    const fail = (async () => new Response("{}", { status: 503 })) as unknown as typeof fetch;
    expect(await m.flushStats("https://w.example", { now: t0, fetcher: fail, force: true })).toBe("failed");
    expect(await m.flushStats("https://w.example", { now: t0 + 3 * DAY_MS, fetcher: fail, force: true })).toBe("empty");
  });
  it("counts a browser's first game once and clears the flag with everything else (GROWTH-ANALYTICS-1)", async () => {
    const m = await load();
    m.setServerEnabled(true);
    m.trackStart({ mode: "solo", players: 1 }, t0);
    m.trackStart({ mode: "solo", players: 1 }, t0 + 1000);
    const day = JSON.parse(store.get("yachtlab.playstats.v1")!).pending[kstDay(t0)];
    expect(day["feature|game.first|guest"]).toBe(1);
    expect(day["game.start|solo|1|-|guest"]).toBe(2);
    m.count("cosmetic.preview|dice.classic|guest", 1, t0);
    m.count("cosmetic.equip|board.volcano|on", 1, t0);
    m.count("cosmetic.equip|emote.x|on", 1, t0); // not a dice / board id: refused
    const d2 = JSON.parse(store.get("yachtlab.playstats.v1")!).pending[kstDay(t0)];
    expect(d2["cosmetic.preview|dice.classic|guest"]).toBe(1);
    expect(d2["cosmetic.equip|board.volcano|on"]).toBe(1);
    expect(d2["cosmetic.equip|emote.x|on"]).toBeUndefined();
  });
  it("counts a browser's first finished game once, from a device boolean only", async () => {
    const m = await load();
    m.setServerEnabled(true);
    const fin = { mode: "solo" as const, players: 1, outcome: "-" as const, startedAt: t0 - 60000, cards: [], scores: [100] };
    m.trackFinish(fin, t0);
    m.trackFinish(fin, t0 + 1000);
    const st = JSON.parse(store.get("yachtlab.playstats.v1")!);
    expect(st.pending[kstDay(t0)]["feature|game.first.finish|guest"]).toBe(1);
    expect(st.pending[kstDay(t0)]["game.finish|solo|1|-|-|guest"]).toBe(2);
    expect(st.finishedFirst).toBe(true);
    expect(validKey("feature|game.first.finish|guest")).toBe(true);
  });
  it("keeps only opaque registry codes for campaign and creative (GROWTH-ANALYTICS-2)", () => {
    expect(idPart("C001", CAMPAIGN_ID)).toBe("c001");
    expect(idPart("k012", CREATIVE_ID)).toBe("k012");
    expect(idPart("01012345678", CAMPAIGN_ID)).toBe("other");
    expect(idPart("hong.gildong@mail.com", CREATIVE_ID)).toBe("other");
    expect(idPart("organic", CAMPAIGN_ID)).toBe("other");
    expect(idPart("(none)", CAMPAIGN_ID)).toBe("none");
    expect(idPart(undefined, CREATIVE_ID)).toBe("none");
    expect(validKey("utm.cmp|everytime|c001|k002")).toBe(true);
    expect(validKey("utm.cmp|everytime|summer-sale|k002")).toBe(false);
    expect(validKey("acq.first_game|none|none")).toBe(true);
    expect(validKey("acq.first_game|google|c01")).toBe(false);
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
