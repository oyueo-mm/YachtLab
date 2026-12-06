import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error plain ESM module
import * as sc from "../scripts/seo/search-console.mjs";
// @ts-expect-error plain ESM module
import { publishSearchConsole, searchConsoleWarnings } from "../scripts/seo/publish-search-console.mjs";
import { loadSearchConsole, resetSeoCache, seoRoutes, SEO_SCHEMA } from "../worker/src/admin/seo-dashboard";
import { buildReport } from "../worker/src/admin/report";

/** SEO-GSC-1: collection with a stubbed Google API, sections failing independently, no credential in any output. */
const TOKEN = "ya29.SECRET-TOKEN-VALUE";
const SITE = "https://yachtdicelab.app/";
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

function google(over: Partial<Record<string, () => Response>> = {}) {
  const calls: { url: string; auth: string | null; body?: string }[] = [];
  const f = async (url: string, init?: RequestInit) => {
    calls.push({ url, auth: (init?.headers as Record<string, string>)?.authorization ?? null, body: init?.body as string | undefined });
    const key = url.includes("urlInspection") ? "inspect" : url.endsWith("/sitemaps") ? "sitemaps" : url.includes("searchAnalytics") ? "query" : "site";
    if (over[key]) return over[key]!();
    if (key === "site") return json({ permissionLevel: "siteRestrictedUser" });
    if (key === "sitemaps") return json({ sitemap: [{ path: SITE + "sitemap.xml", errors: "0", warnings: "1", isPending: false, lastDownloaded: "2026-12-03T00:00:00Z", contents: [{ type: "web", submitted: "10", indexed: "7" }] }] });
    if (key === "inspect") return json({ inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed", googleCanonical: SITE, userCanonical: SITE, lastCrawlTime: "2026-12-02T01:00:00Z" } } });
    const dims = JSON.parse(calls[calls.length - 1]!.body!).dimensions;
    return json({ rows: [{ keys: dims ? ["x"] : undefined, clicks: 3, impressions: 120, ctr: 0.025, position: 8.123 }] });
  };
  return { f: f as unknown as typeof fetch, calls };
}

describe("search-console collector", () => {
  it("collects performance, sitemaps and URL inspection and never leaks the token", async () => {
    const g = google();
    const out = await sc.collect({ fetchFn: g.f, token: TOKEN, site: SITE, urls: [SITE, SITE + "faq/"], now: Date.parse("2026-12-05T00:00:00Z") });
    expect(out.schema).toBe("yachtlab-search-console-v1");
    expect(out.site).toBe("yachtdicelab.app");
    expect(out.performance.range).toEqual({ from: "2026-11-06", to: "2026-12-03", days: 28 });
    expect(out.performance.totals).toMatchObject({ clicks: 3, impressions: 120, ctr: 0.025, position: 8.12 });
    expect(out.index.summary).toMatchObject({ inspected: 2, indexed: 2, notIndexed: 0, canonicalMismatch: 0 });
    expect(out.sitemaps[0]).toMatchObject({ errors: 0, warnings: 1 });
    expect(out.errors).toEqual([]);
    expect(JSON.stringify(out)).not.toContain(TOKEN);
    expect(JSON.stringify(out)).not.toMatch(/yachtlab-515703|803376268675/);
    expect(g.calls.every((c) => c.auth === `Bearer ${TOKEN}`)).toBe(true);
    expect(g.calls.some((c) => c.url.includes("sites/https%3A%2F%2Fyachtdicelab.app%2F"))).toBe(true);
  });

  it("stops when the property is not readable", async () => {
    await expect(sc.collect({ fetchFn: google({ site: () => json({ permissionLevel: "siteUnverifiedUser" }) }).f, token: TOKEN, site: SITE, urls: [] })).rejects.toThrow(/site-permission/);
    await expect(sc.collect({ fetchFn: google({ site: () => json({}, 403) }).f, token: TOKEN, site: SITE, urls: [] })).rejects.toThrow("site: HTTP 403");
  });

  it("fails one section without losing the others, and error texts carry no body or token", async () => {
    const out = await sc.collect({ fetchFn: google({ sitemaps: () => new Response(`denied ${TOKEN}`, { status: 500 }) }).f, token: TOKEN, site: SITE, urls: [SITE] });
    expect(out.sitemaps).toBeNull();
    expect(out.performance).not.toBeNull();
    expect(out.errors).toEqual(["sitemaps: HTTP 500"]);
    expect(JSON.stringify(out)).not.toContain(TOKEN);
  });

  it("flags non-indexed URLs and canonical mismatch; per-URL failures do not abort", async () => {
    let n = 0;
    const out = await sc.collect({
      fetchFn: google({ inspect: () => (++n === 1 ? json({ inspectionResult: { indexStatusResult: { verdict: "NEUTRAL", coverageState: "Discovered", googleCanonical: "a", userCanonical: "b" } } }) : json({}, 429)) }).f,
      token: TOKEN, site: SITE, urls: ["u1", "u2"],
    });
    expect(out.index.summary).toMatchObject({ inspected: 1, failed: 1, notIndexed: 1, canonicalMismatch: 1 });
    expect(out.index.urls[1]).toEqual({ url: "u2", error: "429" });
  });

  it("reads sitemap URLs", () => {
    expect(sc.sitemapUrls("<urlset><url><loc>https://a/</loc></url><url><loc> https://a/b/ </loc></url></urlset>")).toEqual(["https://a/", "https://a/b/"]);
  });
});

describe("search-console workflow is not reachable from untrusted code", () => {
  const wf = readFileSync(new URL("../.github/workflows/seo-search-console.yml", import.meta.url), "utf8");
  it("runs only on schedule / manual dispatch from main", () => {
    const on = wf.slice(wf.indexOf("\non:"), wf.indexOf("\npermissions:"));
    expect(on).toMatch(/workflow_dispatch/); expect(on).toMatch(/schedule/);
    expect(on).not.toMatch(/pull_request|workflow_run|push:/);
    expect(wf).toContain("github.ref == 'refs/heads/main'");
  });
  it("uses WIF read-only and sends the snapshot only to the private publisher", () => {
    expect(wf.match(/id-token: write/g)).toHaveLength(1);
    expect(wf).toContain("contents: read");
    expect(wf).not.toMatch(/credentials_json|contents: write|upload-artifact|git push/);
    expect(wf).toContain("create_credentials_file: false");
    expect(wf).toContain("webmasters.readonly");
    const write = wf.indexOf("secrets.SEO_DATA_WRITE_TOKEN");
    expect(write).toBeGreaterThan(wf.indexOf("Save to private search data repository"));
    expect(wf.match(/secrets\.SEO_DATA_WRITE_TOKEN/g)).toHaveLength(1);
  });
});

const repository = "oyueo-mm/YachtLab-seo-data";
const privateRepo = { private: true, visibility: "private", full_name: repository };
const storageSnapshot = { schema: SEO_SCHEMA, site: "yachtdicelab.app", generatedAt: "2026-12-05T00:00:00Z", errors: [] };

describe("private publisher", () => {
  const payload = Buffer.from(JSON.stringify(storageSnapshot));
  it("creates or updates the snapshot using the GitHub Contents API and the current file SHA", async () => {
    const sha = "a".repeat(40);
    for (const existing of [json({}, 404), json({ type: "file", sha })]) {
      const calls: { url: string; options: RequestInit }[] = [];
      const responses = [json(privateRepo), existing, json({}, 201)];
      const fetchFn = async (url: string, options: RequestInit) => {
        calls.push({ url, options });
        return responses.shift();
      };
      await publishSearchConsole({ repository, token: TOKEN, payload, fetchFn });
      expect(calls).toHaveLength(3);
      const [check, lookup, write] = calls;
      expect(check.url).toBe(`https://api.github.com/repos/${repository}`);
      expect(lookup.url).toBe(`${check.url}/contents/seo-state/search-console.json`);
      expect(write).toMatchObject({ url: lookup.url, options: { method: "PUT", redirect: "error" } });
      const body = JSON.parse(write.options.body as string);
      expect(body.sha).toBe(existing.ok ? sha : undefined);
      expect(Buffer.from(body.content, "base64")).toEqual(payload);
    }
  });

  it("fails closed for a public destination, redirected alias, or missing configuration", async () => {
    for (const repo of [{ ...privateRepo, private: false, visibility: "public" }, { ...privateRepo, full_name: "oyueo-mm/other" }]) {
      let calls = 0;
      await expect(publishSearchConsole({ repository, token: TOKEN, payload, fetchFn: async () => { calls++; return json(repo); } })).rejects.toThrow(/private repository/);
      expect(calls).toBe(1);
    }
    await expect(publishSearchConsole({ repository: "oyueo-mm/..", token: TOKEN, payload, fetchFn: () => { throw new Error("Unexpected network call"); } })).rejects.toThrow(/Configure/);
  });
});

describe("private index monitoring", () => {
  const url = "https://yachtdicelab.app/example/";
  const previous = { ...storageSnapshot, index: { urls: [{ url, verdict: "PASS" }] } };
  it("distinguishes lost indexing from unchanged exclusions and inspection errors", () => {
    const current = {
      ...storageSnapshot,
      index: { urls: [{ url, verdict: "NEUTRAL", canonicalMatches: false }] },
      sitemaps: [{ errors: 1, warnings: 0 }],
    };
    const warnings = searchConsoleWarnings(current, previous);
    expect(warnings).toHaveLength(3);
    expect(warnings.join(" ")).not.toContain(url);
    const unchanged = { ...current, sitemaps: [], index: { urls: [{ url, verdict: "NEUTRAL" }] } };
    expect(searchConsoleWarnings(unchanged, unchanged)).toEqual([]);
    const failed = { ...unchanged, index: { urls: [{ url, error: "HTTP 500" }] } };
    expect(searchConsoleWarnings(failed, previous)).toEqual([
      "One or more URL inspections failed. Review the private Search Console report.",
    ]);
  });

  it("uses the previous private version and leaves the published snapshot byte-for-byte intact", async () => {
    const current = { ...storageSnapshot, generatedAt: "2026-12-07T00:00:00Z", performance: { range: { to: "2026-12-02" } } };
    const payload = Buffer.from(JSON.stringify(current));
    const content = Buffer.from(JSON.stringify(previous)).toString("base64");
    const responses = [json(privateRepo), json({ type: "file", sha: "a".repeat(40), encoding: "base64", content }), json({}, 200)];
    const fetchFn = async (_url: string, options: RequestInit) => {
      if (options.method === "PUT") expect(JSON.parse(options.body as string).content).toBe(payload.toString("base64"));
      return responses.shift();
    };
    expect(await publishSearchConsole({ repository, token: TOKEN, payload, fetchFn })).toEqual([
      "Search Console collection resumed after a delay.",
      "Search Console performance data is delayed. Review the private report.",
    ]);
  });
});

describe("admin side", () => {
  const sample = { schema: SEO_SCHEMA, generatedAt: "2026-12-05T00:00:00Z", site: "yachtdicelab.app", permission: "siteRestrictedUser", performance: { range: { from: "2026-11-08", to: "2026-12-03", days: 28 }, totals: { clicks: 3, impressions: 120, ctr: 0.025, position: 8.1 }, daily: [], queries: [], pages: [], devices: [] }, sitemaps: [{ path: "p", type: null, lastSubmitted: null, lastDownloaded: null, pending: false, errors: 0, warnings: 2, contents: [] }], index: { summary: { inspected: 10, failed: 0, indexed: 7, notIndexed: 3, canonicalMismatch: 1 }, urls: [] }, errors: [] };
  const deps = (res: () => Response) => ({
    fetch: (async (url: string) => url.endsWith(repository) ? json(privateRepo) : res()) as typeof fetch,
    repo: repository, readToken: TOKEN, now: () => 1,
  });

  it("loads, validates the schema and caches; 404 = nothing collected yet", async () => {
    resetSeoCache();
    expect(await loadSearchConsole(deps(() => new Response("", { status: 404 })))).toBeNull();
    await expect(loadSearchConsole(deps(() => json({ schema: "other" })), true)).rejects.toThrow();
    expect(await loadSearchConsole(deps(() => json(sample)), true)).toMatchObject({ site: "yachtdicelab.app" });
    // stale copy beats an outage
    expect(await loadSearchConsole(deps(() => new Response("", { status: 500 })), true)).toMatchObject({ site: "yachtdicelab.app" });
    resetSeoCache();
  });

  it("uses server-only credentials with no redirect or public fallback and clears stale data on access denial", async () => {
    resetSeoCache();
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchFn = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return calls.length === 1 ? json(privateRepo) : calls.length === 2 ? json(sample) : json({}, 403);
    }) as typeof fetch;
    const privateDeps = { fetch: fetchFn, repo: repository, readToken: TOKEN, now: () => 1 };
    expect(await loadSearchConsole(privateDeps)).toMatchObject({ site: "yachtdicelab.app" });
    expect(calls).toHaveLength(2);
    expect(calls.every(({ url, init }) => url.startsWith("https://api.github.com/") &&
      init?.redirect === "manual" && new Headers(init.headers).get("authorization") === `Bearer ${TOKEN}`)).toBe(true);
    await expect(loadSearchConsole(privateDeps, true)).rejects.toThrow(/접근할 수 없어요/);
    await expect(loadSearchConsole(privateDeps)).rejects.toThrow(/접근할 수 없어요/);
    expect(await loadSearchConsole({ fetch: fetchFn, now: () => 1 })).toBeNull();
  });

  it("rejects redirects from both API endpoints and drops a cached copy", async () => {
    for (const redirectedEndpoint of [0, 1]) {
      resetSeoCache();
      let calls = 0;
      const fetchFn = (async () => {
        const call = calls++;
        if (call >= 2 && call % 2 === redirectedEndpoint) {
          return new Response(null, { status: 302, headers: { location: "https://example.com/" } });
        }
        return call % 2 === 0 ? json(privateRepo) : json(sample);
      }) as typeof fetch;
      const privateDeps = { fetch: fetchFn, repo: repository, readToken: TOKEN, now: () => 1 };
      expect(await loadSearchConsole(privateDeps)).not.toBeNull();
      await expect(loadSearchConsole(privateDeps, true)).rejects.toThrow(/접근할 수 없어요/);
      expect(calls).toBe(3 + redirectedEndpoint);
    }
    resetSeoCache();
  });

  it("route is GET-only, stats.read, no write", () => {
    const [r] = seoRoutes(deps(() => json(sample)));
    expect(r).toMatchObject({ method: "GET", permission: "stats.read", write: false });
  });

  it("fills the growth search metrics in the export; absent stays not_collected", () => {
    const input = { now: Date.parse("2026-12-05T10:00:00Z"), sections: ["growth"] as never, compare: false, range: { from: "2026-12-01", to: "2026-12-03", days: 3 }, prev: { from: "2026-11-28", to: "2026-11-30" }, hub: [], hubPrev: null, hourlySince: null, act: [], actPrev: [], indexed: null, actSince: null, ledger: null, ledgerPrev: null, play: { status: "off", rows: [] }, usage: null } as never;
    const none = buildReport(input);
    expect(none.metrics.find((m) => m.id === "growth.search")).toMatchObject({ status: "not_collected" });
    const r = buildReport({ ...(input as object), search: sample } as never);
    const by = (id: string) => r.metrics.find((m) => m.id === id)!;
    expect(by("growth.search.clicks")).toMatchObject({ value: 3, status: "measured", basis: "external-report" });
    expect(by("growth.search.indexed")).toMatchObject({ value: 7, denominator: 10 });
    expect(by("growth.search.sitemapIssues").value).toBe(2);
    expect(JSON.stringify(r)).not.toMatch(/515703|803376268675/);
  });
});
