#!/usr/bin/env node
/**
 * SEO-GSC-1 (D-1160~): collect Search Console data with a short-lived OAuth access token and write
 * `search-console.json` (schema yachtlab-search-console-v1).
 *
 *   SC_ACCESS_TOKEN=… node scripts/seo/search-console.mjs --out seo-state/search-console.json [--site https://yachtdicelab.app/] [--sitemap public/sitemap.xml]
 *   node scripts/seo/search-console.mjs --verify-only          # connection check only, nothing written
 *
 * The token comes from google-github-actions/auth (Workload Identity Federation, scope webmasters.readonly) and is
 * read from the environment only. It is never printed, never written to the output and never part of an error text:
 * errors carry the section name and the HTTP status, nothing else. Read-only API calls.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export const SCHEMA = "yachtlab-search-console-v1";
const API = "https://www.googleapis.com/webmasters/v3";
const INSPECT = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";
export const READ_OK = new Set(["siteOwner", "siteFullUser", "siteRestrictedUser"]);
const LAG_DAYS = 2; // Search Console data is final about two days late
const WINDOW_DAYS = 28;

const day = (t) => new Date(t).toISOString().slice(0, 10);
const num = (v, d = 4) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);

export class ApiError extends Error {
  constructor(section, status) { super(`${section}: HTTP ${status}`); this.name = "ApiError"; this.status = status; }
}

/** One authenticated call. Errors never contain the response body or the token. */
export async function call(fetchFn, token, section, url, body) {
  let r;
  try {
    r = await fetchFn(url, {
      method: body ? "POST" : "GET",
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch { throw new ApiError(section, "network"); }
  if (!r.ok) throw new ApiError(section, r.status);
  return r.json();
}

const siteUrlOf = (site) => `${API}/sites/${encodeURIComponent(site)}`;

/** Connection check: the property must be readable by the service account. */
export async function verifyAccess(fetchFn, token, site) {
  const j = await call(fetchFn, token, "site", siteUrlOf(site));
  if (!READ_OK.has(j.permissionLevel)) throw new ApiError("site-permission", 403);
  return { permission: j.permissionLevel };
}

export const sitemapUrls = (xml) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);

const rowOut = (r) => ({ clicks: r.clicks ?? 0, impressions: r.impressions ?? 0, ctr: num(r.ctr), position: num(r.position, 2) });
const query = (fetchFn, token, site, body) => call(fetchFn, token, "searchanalytics", `${siteUrlOf(site)}/searchAnalytics/query`, body);

export async function collectPerformance(fetchFn, token, site, now) {
  const endDate = day(now - LAG_DAYS * 864e5);
  const startDate = day(now - (LAG_DAYS + WINDOW_DAYS - 1) * 864e5);
  const base = { startDate, endDate, type: "web" };
  const [total, daily, queries, pages, devices] = await Promise.all([
    query(fetchFn, token, site, { ...base }),
    query(fetchFn, token, site, { ...base, dimensions: ["date"], rowLimit: 100 }),
    query(fetchFn, token, site, { ...base, dimensions: ["query"], rowLimit: 25 }),
    query(fetchFn, token, site, { ...base, dimensions: ["page"], rowLimit: 25 }),
    query(fetchFn, token, site, { ...base, dimensions: ["device"], rowLimit: 5 }),
  ]);
  const keyed = (res, name) => (res.rows ?? []).map((r) => ({ [name]: r.keys[0], ...rowOut(r) }));
  return {
    range: { from: startDate, to: endDate, days: WINDOW_DAYS },
    totals: total.rows?.[0] ? rowOut(total.rows[0]) : { clicks: 0, impressions: 0, ctr: null, position: null },
    daily: keyed(daily, "date"), queries: keyed(queries, "query"), pages: keyed(pages, "page"), devices: keyed(devices, "device"),
  };
}

export async function collectSitemaps(fetchFn, token, site) {
  const j = await call(fetchFn, token, "sitemaps", `${siteUrlOf(site)}/sitemaps`);
  return (j.sitemap ?? []).map((s) => ({
    path: s.path, type: s.type ?? null, lastSubmitted: s.lastSubmitted ?? null, lastDownloaded: s.lastDownloaded ?? null,
    pending: !!s.isPending, errors: Number(s.errors ?? 0), warnings: Number(s.warnings ?? 0),
    contents: (s.contents ?? []).map((c) => ({ type: c.type, submitted: Number(c.submitted ?? 0), indexed: Number(c.indexed ?? 0) })),
  }));
}

/** URL inspection for each sitemap URL (quota 2,000/day per property; this uses ~10). Failures are per URL. */
export async function inspectUrls(fetchFn, token, site, urls) {
  const out = [];
  for (const url of urls) {
    try {
      const j = await call(fetchFn, token, "urlInspection", INSPECT, { inspectionUrl: url, siteUrl: site, languageCode: "ko" });
      const s = j.inspectionResult?.indexStatusResult ?? {};
      out.push({
        url, verdict: s.verdict ?? null, coverageState: s.coverageState ?? null, indexingState: s.indexingState ?? null,
        robotsTxtState: s.robotsTxtState ?? null, pageFetchState: s.pageFetchState ?? null, lastCrawlTime: s.lastCrawlTime ?? null,
        crawledAs: s.crawledAs ?? null, googleCanonical: s.googleCanonical ?? null, userCanonical: s.userCanonical ?? null,
        canonicalMatches: s.googleCanonical && s.userCanonical ? s.googleCanonical === s.userCanonical : null,
      });
    } catch (e) { out.push({ url, error: e instanceof ApiError ? String(e.status) : "error" }); }
  }
  return out;
}

export function summarizeIndex(inspections) {
  const ok = inspections.filter((i) => !i.error);
  return {
    inspected: ok.length, failed: inspections.length - ok.length,
    indexed: ok.filter((i) => i.verdict === "PASS").length,
    notIndexed: ok.filter((i) => i.verdict && i.verdict !== "PASS").length,
    canonicalMismatch: ok.filter((i) => i.canonicalMatches === false).length,
  };
}

/** Whole collection. Sections fail independently: a failed section is `null` plus an entry in `errors`. */
export async function collect({ fetchFn = fetch, token, site, urls, now = Date.now() }) {
  const errors = [];
  const guard = async (name, f) => { try { return await f(); } catch (e) { errors.push(e instanceof ApiError ? e.message : `${name}: error`); return null; } };
  const access = await verifyAccess(fetchFn, token, site); // a failed connection stops everything
  const [performance, sitemaps, inspections] = await Promise.all([
    guard("performance", () => collectPerformance(fetchFn, token, site, now)),
    guard("sitemaps", () => collectSitemaps(fetchFn, token, site)),
    guard("inspection", () => inspectUrls(fetchFn, token, site, urls)),
  ]);
  return {
    schema: SCHEMA, generatedAt: new Date(now).toISOString(), site: new URL(site).hostname, permission: access.permission,
    performance, sitemaps, index: inspections ? { summary: summarizeIndex(inspections), urls: inspections } : null, errors,
  };
}

function arg(argv, name, fallback) { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : fallback; }

async function main(argv) {
  const token = process.env.SC_ACCESS_TOKEN;
  if (!token) { console.error("SC_ACCESS_TOKEN is not set"); return 2; }
  const site = arg(argv, "--site", "https://yachtdicelab.app/");
  if (argv.includes("--verify-only")) {
    const a = await verifyAccess(fetch, token, site);
    console.log(`Search Console connection OK: ${new URL(site).hostname}, permission ${a.permission}`);
    return 0;
  }
  const urls = sitemapUrls(readFileSync(arg(argv, "--sitemap", "public/sitemap.xml"), "utf8"));
  const data = await collect({ token, site, urls });
  const out = arg(argv, "--out", "seo-state/search-console.json");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(data, null, 2) + "\n");
  const p = data.performance;
  console.log(`Search Console: ${p ? `${p.totals.clicks} clicks / ${p.totals.impressions} impressions (${p.range.from}..${p.range.to})` : "performance unavailable"}; ` +
    `${data.index ? `${data.index.summary.indexed}/${data.index.summary.inspected} URLs indexed` : "inspection unavailable"}; ` +
    `${data.sitemaps ? `${data.sitemaps.length} sitemap(s)` : "sitemaps unavailable"}; ${data.errors.length} section error(s)`);
  for (const e of data.errors) console.log(`::warning::${e}`);
  return data.errors.length === 3 ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error(e instanceof ApiError ? e.message : "Search Console collection failed"); process.exit(1); });
}
