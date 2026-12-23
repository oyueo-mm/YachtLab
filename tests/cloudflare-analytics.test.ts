import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM module
import * as cf from "../scripts/analytics/cloudflare-analytics.mjs";
// @ts-expect-error plain ESM module
import { mergeDaily, publishCloudflareAnalytics, warningsFor, withHistory } from "../scripts/analytics/publish-cloudflare-analytics.mjs";
import { CF_SCHEMA, loadWebAnalytics, resetWebAnalyticsCache, webAnalyticsRoutes } from "../worker/src/admin/web-analytics";
import { buildReport } from "../worker/src/admin/report";
import { groupQuantiles, kstHeat, kstHourLabel, snapshotAgeHours } from "../src/admin/screens/WebAnalytics";

/** CF-ANALYTICS-1: collection with a stubbed GraphQL API, sections failing independently, no credential in any output. */
const TOKEN = "cfut_SECRET_TOKEN_VALUE_123";
const ACCOUNT = "a".repeat(32);
const ZONE = "b".repeat(32);
const CFG = { account: ACCOUNT, zone: ZONE, siteTag: "", host: "yachtdicelab.app" };
const NOW = Date.parse("2026-12-06T08:00:00Z");
const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
const gqlErr = (message: string) => new Response(JSON.stringify({ data: null, errors: [{ message }] }), { status: 200 });

function api(over: (q: string) => Response | undefined = () => undefined) {
  const queries: { q: string; auth: string | null }[] = [];
  const f = async (_url: string, init?: RequestInit) => {
    const q = JSON.parse(init!.body as string).query as string;
    queries.push({ q, auth: (init!.headers as Record<string, string>).authorization });
    const o = over(q);
    if (o) return o;
    if (q.includes("__type")) {
      if (q.includes('"Account"')) return ok({ __type: { fields: [{ name: "rumWebVitalsEventsAdaptiveGroups", type: { name: "AccW", kind: "OBJECT" } }, { name: "rumPerformanceEventsAdaptiveGroups", type: { name: "AccP", kind: "OBJECT" } }] } });
      if (q.includes('"AccW"') || q.includes('"AccP"')) return ok({ __type: { fields: [{ name: "quantiles", type: { name: "Q", kind: "OBJECT" } }] } });
      if (q.includes('"Q"')) return ok({ __type: { fields: [{ name: "lcpP75", type: { name: "Float" } }, { name: "inpP75", type: { name: "Float" } }, { name: "clsP75", type: { name: "Float" } }, { name: "pageLoadTimeP50", type: { name: "Float" } }] } });
      if (q.includes('"Zone"')) return ok({ __type: { fields: [{ name: "httpRequestsAdaptiveGroups", type: { name: "ZH", kind: "OBJECT" } }] } });
      if (q.includes('"ZH"')) return ok({ __type: { fields: [{ name: "dimensions", type: { name: "ZHD", kind: "OBJECT" } }] } });
      return ok({ __type: { fields: [{ name: "date", type: { name: "Date" } }, { name: "botScore", type: { name: "Int" } }] } });
    }
    const rum = q.includes("accounts(");
    const dim = /dimensions \{ (\w+) \}/.exec(q)?.[1];
    const row = (key: string | null, count: number) => ({ count, sum: { visits: Math.floor(count / 2), edgeResponseBytes: count * 1000 }, avg: { sampleInterval: 10 }, ...(key === null ? {} : { dimensions: { [dim!]: key } }) });
    let rows: unknown[];
    if (q.includes("quantiles")) rows = [{ count: 40, avg: { sampleInterval: 1 }, quantiles: { lcpP75: 1800, inpP75: 120, clsP75: 0.05 } }];
    else if (dim === "date") rows = [row("2026-12-04", 100), row("2026-12-05", 200)];
    else if (dim === "datetimeHour") rows = [row("2026-12-05T15:00:00Z", 30), row("2026-12-05T16:00:00Z", 70)];
    else if (dim === "clientRequestPath" || dim === "requestPath") rows = [row("/room/AB12CD?x=1", 5), row("/room/ZZ99YY", 7), row("/faq/", 3)];
    else if (dim === "clientRequestQuery") rows = [row("utm_source=share&utm_medium=referral&utm_campaign=c006&utm_content=k013&ch=ABCD1234&t=212", 30), row("?utm_source=share&utm_medium=referral&utm_campaign=c006&utm_content=k013", 10), row("utm_source=reddit&utm_medium=post&utm_campaign=my%20own%20text", 6), row("utm_source=freetext&utm_medium=zzz", 2), row("page=2&token=SECRETSECRET", 4)];
    else if (dim === "edgeResponseStatus") rows = [row("200", 90), row("304", 5), row("404", 3), row("503", 2)];
    else if (dim === "cacheStatus") rows = [row("hit", 60), row("miss", 20), row("dynamic", 20)];
    else if (dim) rows = [row("x", 4)];
    else rows = [row(null, 1)];
    return ok({ viewer: rum ? { accounts: [{ rows }] } : { zones: [{ rows }] } });
  };
  return { f: f as unknown as typeof fetch, queries };
}

describe("cloudflare analytics collector", () => {
  it("keeps a quantile query under the API's 30-field limit by selecting the headline metrics only", async () => {
    const bases = ["largestContentfulPaint", "interactionToNextPaint", "cumulativeLayoutShift", "firstContentfulPaint", "timeToFirstByte", "inpInputDelay", "inpProcessingDuration", "lcpElementRenderDelay", "lcpResourceLoadTime", "firstInputDelay", "inpPresentationDelay", "lcpResourceLoadDelay"];
    const fields = bases.flatMap((b) => ["P25", "P50", "P75", "P90", "P95", "P99", "P999"].map((s) => ({ name: b + s, type: { name: "Float" } })));
    const a = api((q) => (q.includes("__type") && q.includes('"Q"') ? ok({ __type: { fields } }) : undefined));
    const out = await cf.collect({ fetchFn: a.f, token: TOKEN, cfg: CFG, now: NOW });
    expect(out.errors).toEqual([]);
    const sel = a.queries.map((c) => /quantiles \{ ([^}]*) \}/.exec(c.q)?.[1]).filter(Boolean) as string[];
    expect(sel.length).toBeGreaterThan(0);
    for (const names of sel) {
      const list = names.split(" ");
      expect(list.length).toBeLessThanOrEqual(24);
      expect(list.every((n) => /^(largestContentfulPaint|interactionToNextPaint|cumulativeLayoutShift|firstContentfulPaint|timeToFirstByte)P(50|75|90)$/.test(n))).toBe(true);
    }
  });

  it("counts campaign inflow from closed utm vocabularies only and never stores free text or other parameters", async () => {
    const a = api();
    const out = await cf.collect({ fetchFn: a.f, token: TOKEN, cfg: CFG, now: NOW });
    expect(out.errors).toEqual([]);
    const byKey = Object.fromEntries(out.http.campaigns.map((r: { key: string; count: number }) => [r.key, r.count]));
    expect(byKey).toEqual({ "share|referral|c006|k013": 40, "reddit|post|other|none": 6, "other|other|none|none": 2 });
    const text = JSON.stringify(out.http.campaigns);
    for (const leak of ["ABCD1234", "SECRETSECRET", "my%20own", "freetext", "token"]) expect(text).not.toContain(leak);
    expect(a.queries.some((c) => c.q.includes("clientRequestQuery_like"))).toBe(true);
  });

  it("collects short-path campaign entries (/go/<channel>/<k###>/) without any query access", async () => {
    const row = (path: string, count: number, date = "2026-12-16") => ({ count, sum: { visits: 1, edgeResponseBytes: 10 }, avg: { sampleInterval: 4 }, dimensions: { date, clientRequestPath: path } });
    const a = api((q) => (q.includes("dimensions { date clientRequestPath }") ? ok({ viewer: { zones: [{ rows: [row("/go/youtube-shorts/k023/", 5), row("/go/youtube-shorts/k023", 2), row("/go/youtube-shorts/k023/", 4, "2026-12-17"), row("/go/not-a-channel/k023/", 9), row("/go/tiktok/free%20text/", 3), row("/faq/", 50)] }] } }) : undefined));
    const out = await cf.collect({ fetchFn: a.f, token: TOKEN, cfg: CFG, now: NOW });
    expect(out.errors).toEqual([]);
    expect(out.http.goLinks).toHaveLength(1);
    expect(out.http.goLinks[0]).toMatchObject({ key: "youtube-shorts|k023", count: 11, sampleInterval: 4 });
    // per day, so the harness can leave out requests from before a channel was posted (tests)
    expect(out.http.goLinksDaily.map((r: { key: string; count: number }) => [r.key, r.count])).toEqual([["2026-12-16|youtube-shorts|k023", 7], ["2026-12-17|youtube-shorts|k023", 4]]);
    expect(JSON.stringify(out.http.goLinks)).not.toMatch(/not-a-channel|free/);
  });

  it("counts challenge links (/c/<number>/<score>/) as distinct links and requests, keeping only the right shape", async () => {
    const row = (path: string, count: number) => ({ count, sum: { visits: 1, edgeResponseBytes: 10 }, avg: { sampleInterval: 2 }, dimensions: { date: "2026-12-17", clientRequestPath: path } });
    const rows = [row("/c/abcd2345/187/", 3), row("/c/abcd2345/187", 1), row("/c/wxyz9876/40/", 2), row("/c/ab/1/", 9), row("/c/abcd2345/187/x", 9), row("/c/ABCD2345/1/", 9), row("/c/abcd2345/1000/", 9)];
    const a = api((q) => (q.includes("dimensions { date clientRequestPath }") ? ok({ viewer: { zones: [{ rows }] } }) : undefined));
    const out = await cf.collect({ fetchFn: a.f, token: TOKEN, cfg: CFG, now: NOW });
    expect(out.http.challengeLinks).toEqual({ links: 2, requests: 12 });
    expect(JSON.stringify(out.http)).not.toMatch(/abcd2345|wxyz9876/);
  });

  it("falls back to a non-empty-query filter when _like is not supported, and keeps the other sections", async () => {
    const a = api((q) => (q.includes("clientRequestQuery_like") ? gqlErr("unknown field clientRequestQuery_like") : undefined));
    const out = await cf.collect({ fetchFn: a.f, token: TOKEN, cfg: CFG, now: NOW });
    expect(out.http.campaigns.length).toBeGreaterThan(0);
    expect(a.queries.some((c) => c.q.includes("clientRequestQuery_neq"))).toBe(true);
  });

  it("keeps the campaign lists identical to the client contract", async () => {
    const c = await import("../src/analytics/play-stats-contract");
    expect(cf.CAMPAIGN_SOURCES).toEqual([...c.UTM_SOURCES]);
    expect(cf.CAMPAIGN_MEDIUMS).toEqual([...c.UTM_MEDIUMS]);
    expect(cf.campaignKey("page=1")).toBeNull();
    expect(cf.campaignKey("utm_campaign=c012&utm_source=INSTAGRAM")).toBe("instagram|none|c012|none");
  });

  it("makes one safe public log line from an API message (newlines, workflow commands, token-like strings, ids)", () => {
    const nasty = `http.campaigns: no-access (zone ${ZONE} denied\n::add-mask::hunter2\r\n##[error]boom cfut_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789 Bearer abc.def)`;
    const line = cf.logLine(nasty);
    expect(line).not.toMatch(/[\r\n]/);
    expect(line).not.toContain("::");
    expect(line).not.toContain(ZONE);
    expect(line).not.toContain("cfut_AbCdEf");
    expect(line).not.toContain("abc.def");
    expect(line).not.toMatch(/[\[\]#()]/);
    expect(line.length).toBeLessThanOrEqual(100);
    expect(cf.logLine("http.campaigns: unsupported-field (Cannot query field clientRequestQuery_like)")).toContain("clientRequestQuery_like");
  });

  it("collects RUM and HTTP sections with sampling and never leaks the token", async () => {
    const a = api();
    const out = await cf.collect({ fetchFn: a.f, token: TOKEN, cfg: CFG, now: NOW });
    expect(out.schema).toBe("yachtlab-cloudflare-analytics-v1");
    expect(out.errors).toEqual([]);
    expect(out.rum.range).toEqual({ from: "2026-11-08", to: "2026-12-05", days: 28, timezone: "UTC" });
    expect(out.rum.totals).toMatchObject({ pageviews: 300, visits: 150, sampleInterval: 10 });
    expect(out.http.totals).toMatchObject({ requests: 300, status2xx: 90, status3xx: 5, status4xx: 3, status5xx: 2, cacheHitRatio: 0.6 });
    expect(out.rum.vitals.quantiles).toEqual({ lcpP75: 1800, inpP75: 120, clsP75: 0.05 });
    expect(out.rum.performance.quantiles).toMatchObject({ lcpP75: 1800 }); // same stubbed row, filtered by the pick regex /./
    expect(out.http.bots.supported[0].field).toBe("botScore");
    expect(a.queries.every((c) => c.auth === `Bearer ${TOKEN}`)).toBe(true);
    expect(JSON.stringify(out)).not.toContain(TOKEN);
    expect(JSON.stringify(out)).not.toContain(ACCOUNT);
    expect(JSON.stringify(out)).not.toContain(ZONE);
    // complete UTC days only: the filter ends at today's midnight, exclusive
    expect(a.queries.some((c) => c.q.includes('datetime_lt:"2026-12-06T00:00:00Z"'))).toBe(true);
  });

  it("adds the last 48 hours including the running hour without touching the daily totals (HOURLY-LIVE-1)", async () => {
    const a = api();
    const now = Date.parse("2026-12-06T08:25:00Z");
    const out = await cf.collect({ fetchFn: a.f, token: TOKEN, cfg: CFG, now });
    expect(out.errors).toEqual([]);
    expect(out.rum.live).toMatchObject({ from: "2026-12-04T09:00:00Z", to: "2026-12-06T08:25:00Z", partialHour: "2026-12-06T08:00:00Z" });
    expect(out.rum.live.hours).toHaveLength(2);
    expect(out.rum.live.totals).toEqual({ pageviews: 100, visits: 50 });
    // the live window ends with the running hour, the daily one still ends at midnight
    expect(a.queries.some((c) => c.q.includes('datetime_geq:"2026-12-04T09:00:00Z"') && c.q.includes('datetime_lt:"2026-12-06T09:00:00Z"'))).toBe(true);
    expect(out.rum.totals.pageviews).toBe(300);
  });

  it("repeats a partial RUM answer (empty daily series while hourly has views) and never publishes it as zero visits", async () => {
    let dailyCalls = 0;
    const flaky = api((q) => {
      if (q.includes("accounts(") && q.includes("dimensions { date }")) { dailyCalls += 1; if (dailyCalls === 1) return ok({ viewer: { accounts: [{ rows: [] }] } }); }
      return undefined;
    });
    const slept: number[] = [];
    const out = await cf.collect({ fetchFn: flaky.f, token: TOKEN, cfg: CFG, now: NOW, sleep: async (ms: number) => { slept.push(ms); } });
    expect(slept).toEqual([cf.RUM_RETRY_MS]);
    expect(out.rum.daily).toHaveLength(2);
    expect(out.rum.totals.pageviews).toBe(300);
    expect(out.errors).toEqual([]);

    const broken = api((q) => (q.includes("accounts(") && q.includes("dimensions { date }") ? ok({ viewer: { accounts: [{ rows: [] }] } }) : undefined));
    const bad = await cf.collect({ fetchFn: broken.f, token: TOKEN, cfg: CFG, now: NOW, sleep: async () => undefined });
    expect(bad.rum).toBeNull();
    expect(bad.errors).toContain("rum: inconsistent (daily series empty while hourly has page views)");
    expect(bad.http).not.toBeNull();
  });

  it("a section that was not collected keeps the previous snapshot's values and says so", () => {
    const previous = { schema: CF_SCHEMA, host: "yachtdicelab.app", generatedAt: "2026-12-05T08:00:00Z", errors: [], rum: { daily: [{ date: "2026-12-04", pageviews: 9 }] }, http: { daily: [] } };
    const current = { schema: CF_SCHEMA, host: "yachtdicelab.app", generatedAt: "2026-12-06T08:00:00Z", errors: ["rum: inconsistent"], rum: null, http: { daily: [{ date: "2026-12-05", requests: 1 }] } };
    const merged = withHistory(current, previous);
    expect(merged.rum).toBe(previous.rum);
    expect(merged.carriedOver).toEqual(["rum"]);
    expect(merged.history.rum.map((r: { date: string }) => r.date)).toEqual(["2026-12-04"]);
    expect(withHistory({ ...current, rum: { daily: [] } }, previous).carriedOver).toBeUndefined();
  });

  it("keeps the daily data when the live window cannot be read", async () => {
    const a = api((q) => (q.includes("datetimeHour") && q.includes('datetime_lt:"2026-12-06T09:00:00Z"') ? gqlErr("unknown field") : undefined));
    const out = await cf.collect({ fetchFn: a.f, token: TOKEN, cfg: CFG, now: Date.parse("2026-12-06T08:25:00Z") });
    expect(out.rum.live).toBeNull();
    expect(out.rum.daily).toHaveLength(2);
    expect(out.errors.some((e: string) => e.startsWith("rum.live"))).toBe(true);
  });

  it("masks ids in paths before they are stored and merges the masked rows", async () => {
    const out = await cf.collect({ fetchFn: api().f, token: TOKEN, cfg: CFG, now: NOW });
    const keys = out.http.paths.map((p: { key: string }) => p.key);
    expect(keys).toContain("/room/:id");
    expect(keys).not.toContain("/room/AB12CD");
    expect(out.http.paths.find((p: { key: string }) => p.key === "/room/:id").count).toBe(12);
    expect(cf.normalizePath("/api/rooms/0123456789abcdef/seat?token=x")).toBe("/api/rooms/:id");
    expect(cf.normalizePath("/")).toBe("/");
  });

  it("keeps 404 answers as path totals only: no address, no query string, masked free text, rare paths dropped", async () => {
    const row = (key: string, count: number) => ({ count, sum: { visits: 0, edgeResponseBytes: 10 }, avg: { sampleInterval: 1 }, dimensions: { clientRequestPath: key } });
    const a = api((q) => (q.includes("edgeResponseStatus: 404") || q.includes("edgeResponseStatus:404") ? ok({ viewer: { zones: [{ rows: [row("/wp-login.php?user=me", 40), row("/wp-login.php", 5), row("/.env", 25), row("/hong%40example.com/x", 30), row("/홍길동", 21), row("/once.php", 19)] }] } }) : undefined));
    const out = await cf.collect({ fetchFn: a.f, token: TOKEN, cfg: CFG, now: NOW });
    expect(out.http.notFoundPaths.map((p: { key: string; count: number }) => [p.key, p.count])).toEqual([["/wp-login.php", 45], ["/:id/x", 30], ["/.env", 25], ["/:other", 21]]);
    const asked = a.queries.filter((c) => /edgeResponseStatus: ?404/.test(c.q));
    expect(asked).toHaveLength(1);
    expect(asked[0].q).not.toMatch(/clientIP|userAgent|clientRequestQuery|clientCountry|clientASN/i);
    expect(JSON.stringify(out.http.notFoundPaths)).not.toMatch(/user=me|example|홍길동/);
  });

  it("fails sections independently and records a class, not the response body", async () => {
    const a = api((q) => (q.includes("rumPageloadEventsAdaptiveGroups") && q.includes("datetimeHour") ? gqlErr(`zone ${ZONE} does not have access to the path`) : q.includes("referer") ? gqlErr("unknown field refererHost") : undefined));
    const out = await cf.collect({ fetchFn: a.f, token: TOKEN, cfg: CFG, now: NOW });
    expect(out.rum.hourly).toBeNull();
    expect(out.rum.referers).toBeNull();
    expect(out.rum.paths).not.toBeNull();
    expect(out.errors).toEqual(expect.arrayContaining([expect.stringMatching(/^rum\.hourly: no-access/), expect.stringMatching(/^rum\.refererHost: unsupported-field/)]));
    expect(JSON.stringify(out)).not.toContain(ZONE);
  });

  it("falls back to a shorter window on a range error and records the real range", async () => {
    const a = api((q) => (q.includes("rumPageloadEventsAdaptiveGroups") && /datetime_geq:"2026-11-08/.test(q) ? gqlErr("query time range exceeds the maximum") : undefined));
    const out = await cf.collect({ fetchFn: a.f, token: TOKEN, cfg: CFG, now: NOW });
    expect(out.rum.range).toEqual({ from: "2026-11-29", to: "2026-12-05", days: 7, timezone: "UTC" });
  });

  it("returns null for a section the token cannot read without stopping the other", async () => {
    const a = api((q) => (q.includes("zones(") ? new Response("{}", { status: 403 }) : undefined));
    const out = await cf.collect({ fetchFn: a.f, token: TOKEN, cfg: CFG, now: NOW });
    expect(out.http).toBeNull();
    expect(out.rum).not.toBeNull();
    expect(out.errors).toEqual(["http: no-access (HTTP 403)"]);
  });

  it("rejects malformed identifiers before any request", async () => {
    const a = api();
    await expect(cf.collect({ fetchFn: a.f, token: TOKEN, cfg: { ...CFG, account: 'x"}' }, now: NOW })).rejects.toThrow("bad-account-id");
    await expect(cf.collect({ fetchFn: a.f, token: TOKEN, cfg: { ...CFG, host: "a b" }, now: NOW })).rejects.toThrow("bad-host");
    expect(a.queries).toHaveLength(0);
  });

  it("verifies dataset access with names and classes only", async () => {
    const a = api((q) => (q.includes("rumWebVitals") ? gqlErr("not authorized") : undefined));
    expect(await cf.verifyAccess(a.f, TOKEN, CFG, NOW)).toEqual({ rum: "ok", http: "ok", vitals: "no-access" });
  });
});

describe("cloudflare analytics publisher", () => {
  const snap = (daily: { date: string; pageviews: number }[], extra: object = {}) => ({ schema: CF_SCHEMA, host: "yachtdicelab.app", generatedAt: "2026-12-06T08:00:00Z", errors: [], rum: { daily }, http: null, ...extra });

  it("keeps a growing daily history where the newest value of a date wins", () => {
    const prev = snap([{ date: "2026-12-01", pageviews: 1 }, { date: "2026-12-02", pageviews: 2 }]);
    const cur = snap([{ date: "2026-12-02", pageviews: 20 }, { date: "2026-12-03", pageviews: 3 }]);
    expect(withHistory(cur, prev).history.rum).toEqual([{ date: "2026-12-01", pageviews: 1 }, { date: "2026-12-02", pageviews: 20 }, { date: "2026-12-03", pageviews: 3 }]);
    expect(mergeDaily([{ date: "bad", n: 1 }])).toEqual([]);
  });

  it("emits fixed warning texts only", () => {
    const w = warningsFor(snap([], { rum: null, errors: ["rum: no-access"] }), snap([], { generatedAt: "2026-12-01T00:00:00Z" }));
    expect(w.join(" ")).toMatch(/Web Analytics data was not collected/);
    expect(w.join(" ")).not.toMatch(/no-access/);
  });

  function github(opts: { private?: boolean; existing?: unknown } = {}) {
    const calls: { url: string; method: string; body?: string }[] = [];
    const f = async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? "GET", body: init?.body as string | undefined });
      if (url.endsWith("/contents/seo-state/cloudflare-analytics.json")) {
        if (init?.method === "PUT") return new Response("{}", { status: 200 });
        if (!opts.existing) return new Response("{}", { status: 404 });
        return new Response(JSON.stringify({ type: "file", sha: "c".repeat(40), encoding: "base64", size: 100, content: Buffer.from(JSON.stringify(opts.existing)).toString("base64") }), { status: 200 });
      }
      return new Response(JSON.stringify({ private: opts.private ?? true, visibility: opts.private === false ? "public" : "private", full_name: "oyueo-mm/data" }), { status: 200 });
    };
    return { f: f as unknown as typeof fetch, calls };
  }

  it("writes only to a private repository and merges the stored history", async () => {
    const g = github({ existing: snap([{ date: "2026-12-01", pageviews: 1 }]) });
    await publishCloudflareAnalytics({ repository: "oyueo-mm/data", token: "t", payload: Buffer.from(JSON.stringify(snap([{ date: "2026-12-02", pageviews: 2 }]))), fetchFn: g.f });
    const put = g.calls.find((c) => c.method === "PUT")!;
    const saved = JSON.parse(Buffer.from(JSON.parse(put.body!).content, "base64").toString());
    expect(saved.history.rum.map((r: { date: string }) => r.date)).toEqual(["2026-12-01", "2026-12-02"]);
    const pub = github({ private: false });
    await expect(publishCloudflareAnalytics({ repository: "oyueo-mm/data", token: "t", payload: Buffer.from(JSON.stringify(snap([]))), fetchFn: pub.f })).rejects.toThrow("private repository");
    expect(pub.calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("refuses a snapshot that contains a credential-looking string", async () => {
    const g = github();
    await expect(publishCloudflareAnalytics({ repository: "oyueo-mm/data", token: "t", payload: Buffer.from(JSON.stringify(snap([], { errors: ["Bearer abc"] }))), fetchFn: g.f })).rejects.toThrow("Invalid");
  });
});

describe("admin web analytics route and report", () => {
  const data = { schema: CF_SCHEMA, host: "yachtdicelab.app", generatedAt: "2026-12-06T08:00:00Z", notes: [], errors: [], rum: null, http: null };
  const deps = (over: Partial<{ repoPrivate: boolean; status: number }> = {}) => ({
    repo: "oyueo-mm/data", readToken: "r", now: () => 1,
    fetch: (async (url: string) => (String(url).endsWith("/contents/seo-state/cloudflare-analytics.json")
      ? new Response(over.status === 404 ? "" : JSON.stringify(data), { status: over.status ?? 200 })
      : new Response(JSON.stringify({ private: over.repoPrivate ?? true, visibility: over.repoPrivate === false ? "public" : "private", full_name: "oyueo-mm/data" }), { status: 200 }))) as unknown as typeof fetch,
  });

  it("reads the private snapshot, refuses a public repository and answers null when nothing was collected", async () => {
    resetWebAnalyticsCache();
    expect(await loadWebAnalytics(deps())).toMatchObject({ schema: CF_SCHEMA });
    resetWebAnalyticsCache();
    await expect(loadWebAnalytics(deps({ repoPrivate: false }))).rejects.toThrow("접근할 수 없어요");
    resetWebAnalyticsCache();
    expect(await loadWebAnalytics(deps({ status: 404 }))).toBeNull();
    expect(await loadWebAnalytics({ ...deps(), repo: undefined, readToken: undefined })).toBeNull();
  });

  it("is a read-only stats.read route", () => {
    const [r] = webAnalyticsRoutes(deps());
    expect(r).toMatchObject({ method: "GET", permission: "stats.read", write: false });
    expect(r!.path.test("/api/admin/web-analytics")).toBe(true);
  });

  it("puts Cloudflare values in the export as external-report estimates, or marks them not collected", () => {
    const base = { now: Date.parse("2026-12-06T00:00:00Z"), sections: ["growth"], compare: false, range: { from: "2026-11-29", to: "2026-12-05", days: 7 }, prev: { from: "2026-11-22", to: "2026-11-28" }, hub: [], hubPrev: null, hourlySince: null, act: [], actPrev: [], indexed: null, actSince: null, ledger: null, ledgerPrev: null, play: { status: "off", rows: [] }, usage: null } as never;
    type Rep = { metrics: { id: string; status: string; value: number | null; basis: string }[] };
    const find = (rep: Rep, id: string) => rep.metrics.find((m) => m.id === id);
    const none = buildReport(base) as unknown as Rep;
    expect(find(none, "growth.web")?.status).toBe("not_collected");
    const full = { ...data, rum: { range: { from: "2026-11-08", to: "2026-12-05", days: 28, timezone: "UTC" }, totals: { pageviews: 300, visits: 150, sampleInterval: 10 }, vitals: { events: 4, sampleInterval: 1, quantiles: { lcpP75: 1800 } } }, http: { range: { from: "2026-11-08", to: "2026-12-05", days: 28, timezone: "UTC" }, totals: { requests: 900, bytes: 5000, sampleInterval: 10, status5xx: 0, cacheHitRatio: 0.6 } } };
    const rep = buildReport({ ...(base as object), web: full } as never) as unknown as Rep;
    expect(find(rep, "growth.web.pageviews")).toMatchObject({ value: 300, basis: "external-report" });
    expect(find(rep, "growth.web.status5xx")?.status).toBe("zero");
    expect(find(rep, "growth.web.lcp")).toMatchObject({ value: 1800 });
    expect(find(rep, "growth.web.inp")?.status).toBe("not_collected");
  });
});

describe("web analytics screen helpers", () => {
  it("labels live hours in KST and measures how stale a snapshot is", () => {
    expect(kstHourLabel("2026-12-14T16:00:00Z")).toBe("12-15 01시");
    expect(snapshotAgeHours("2026-12-14T08:46:23.434Z", Date.parse("2026-12-15T14:46:23Z"))).toBeCloseTo(30, 0);
    expect(snapshotAgeHours("not a date", 0)).toBeNull();
  });
  it("maps UTC hours to KST weekday and hour", () => {
    const g = kstHeat([{ hour: "2026-12-05T15:00:00Z", pageviews: 30 }]); // Sat 15:00 UTC = Sun 00:00 KST
    expect(g[6]![0]).toBe(30);
    expect(g.flat().reduce((a, b) => a + b, 0)).toBe(30);
  });
  it("groups quantile fields by metric", () => {
    expect(groupQuantiles({ lcpP50: 1, lcpP75: 2, lcpP90: 3, clsP75: 0.1 })).toEqual([{ metric: "lcp", p50: 1, p75: 2, p90: 3 }, { metric: "cls", p50: null, p75: 0.1, p90: null }]);
  });
});
