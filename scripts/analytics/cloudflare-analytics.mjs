#!/usr/bin/env node
/**
 * CF-ANALYTICS-1 (D-1170~): read Cloudflare Web Analytics (RUM) and zone HTTP analytics through the official
 * GraphQL Analytics API and write `cloudflare-analytics.json` (schema yachtlab-cloudflare-analytics-v1).
 *
 *   CF_ANALYTICS_TOKEN=… CF_ACCOUNT_ID=… CF_ZONE_ID=… node scripts/analytics/cloudflare-analytics.mjs --out out/cloudflare-analytics.json
 *   … --verify-only     # which datasets this token can read (names and HTTP/GraphQL classes only, nothing written)
 *   … --introspect      # field names of the nodes used here (public Cloudflare schema)
 *
 * The token is a read-only API token (Account Analytics:Read, Zone Analytics:Read). It is read from the environment
 * only and is never printed, written to the output or part of an error text. Counts are the API's own estimates:
 * adaptive datasets are sampled and each group carries `sampleInterval`, which is stored, never hidden.
 * Nothing here adds tracking: it reads aggregates Cloudflare already collects. Sections fail independently.
 */
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

export const SCHEMA = "yachtlab-cloudflare-analytics-v1";
const ENDPOINT = "https://api.cloudflare.com/client/v4/graphql";
const DAY = 864e5;
/** The longest window first. The adaptive datasets answer up to 30 days on every plan; older docs allowed less. */
const WINDOWS = [28, 7, 1];
const HOURLY_DAYS = 14;
const ID_RE = /^[0-9a-f]{32}$/i;
const HOST_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;

export class ApiError extends Error {
  constructor(section, kind, detail = "") { super(`${section}: ${kind}`); this.name = "ApiError"; this.kind = kind; this.detail = detail; }
}

/** A short message that is safe to keep in the private snapshot: ids and tokens are masked. */
export const safeMessage = (m) => String(m ?? "").replace(/[0-9a-f]{32}/gi, "<id>").replace(/(Bearer\s+)\S+/gi, "$1<redacted>").slice(0, 160);

/**
 * One safe line for the PUBLIC Actions log (the snapshot keeps the longer masked text). Newlines become spaces (no workflow
 * command can start a line), only letters, digits and `_ . " ' : , -` plus spaces survive, long token-like runs and 32-hex ids
 * are masked, `::` is collapsed, and the line is cut at 100 characters.
 */
export function logLine(text) {
  return String(text ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/(Bearer\s+)\S+/gi, "$1<redacted>")
    .replace(/[0-9a-f]{32}/gi, "<id>")
    .replace(/[A-Za-z0-9_-]{24,}/g, "<x>")
    .replace(/[^A-Za-z0-9_.\"':, <>-]/g, "")
    .replace(/:{2,}/g, ":")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

export function classify(messages) {
  const text = messages.join(" ").toLowerCase();
  if (/not authorized|does not have access|permission|unauthor/.test(text)) return "no-access";
  if (/unknown field|cannot query field|unknown argument|unknown type/.test(text)) return "unsupported-field";
  if (/time range|exceeds|too (wide|large|long)|maximum|limit|start date|window/.test(text)) return "range";
  if (/rate|too many|quota/.test(text)) return "rate-limit";
  return "graphql";
}

/** One GraphQL call. Errors carry a class and a masked message, never the token. */
export async function gql(fetchFn, token, section, query) {
  let r;
  try {
    r = await fetchFn(ENDPOINT, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ query }) });
  } catch { throw new ApiError(section, "network"); }
  if (r.status === 401 || r.status === 403) throw new ApiError(section, "no-access", `HTTP ${r.status}`);
  if (r.status === 429) throw new ApiError(section, "rate-limit", "HTTP 429");
  if (!r.ok) throw new ApiError(section, "http", `HTTP ${r.status}`);
  let j;
  try { j = await r.json(); } catch { throw new ApiError(section, "http", "not JSON"); }
  const errs = (j.errors ?? []).map((e) => e?.message ?? "");
  if (errs.length) throw new ApiError(section, classify(errs), safeMessage(errs[0]));
  return j.data;
}

/** GraphQL literal for values this script builds itself (strings, numbers, nested objects and arrays). */
export function lit(v) {
  if (Array.isArray(v)) return `[${v.map(lit).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.entries(v).map(([k, x]) => `${k}:${lit(x)}`).join(",")}}`;
  return typeof v === "number" ? String(v) : JSON.stringify(String(v));
}

const iso = (t) => new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z");
const utcMidnight = (now) => Math.floor(now / DAY) * DAY;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round = (v, d = 4) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);

export function windowOf(now, days) {
  const to = utcMidnight(now); // today 00:00 UTC, exclusive: only complete UTC days
  const from = to - days * DAY;
  return { from: iso(from), to: iso(to), days, fromDate: iso(from).slice(0, 10), toDate: iso(to - DAY).slice(0, 10) };
}

const timeFilter = (w) => [{ datetime_geq: w.from }, { datetime_lt: w.to }];

/** Paths can carry ids (room codes, tokens). Keep a few segments and mask id-like ones before anything is stored. */
export function normalizePath(p) {
  const clean = String(p ?? "").split(/[?#]/)[0] || "/";
  const segs = clean.split("/").filter(Boolean).slice(0, 4);
  const mask = (s) => (/^[0-9a-f]{8,}$/i.test(s) || /\d{4,}/.test(s) || (s.length >= 12 && /\d/.test(s)) || /^[A-Z0-9]{4,8}$/.test(s) && /\d/.test(s) ? ":id" : s.slice(0, 40));
  const out = segs.map(mask);
  if (out[0] === "api" && out.length > 3) out.splice(3);
  return "/" + out.join("/");
}

/** Paths of 404 answers are typed by anyone (mostly scanners), so a segment that is not a plain file or folder name is masked too. */
export const notFoundPath = (p) => normalizePath(p).split("/").map((s) => (s === "" || s === ":id" || /^[A-Za-z0-9._-]+$/.test(s) ? s : ":other")).join("/");
/** Fewer estimated requests than this are not kept: a path seen once or twice says nothing about a scan. */
export const NOT_FOUND_MIN = 20;

const unwrap = (t) => (t?.name ? t.name : t?.ofType ? unwrap(t.ofType) : null);
const TYPE_Q = (n) => `{ __type(name: ${lit(n)}) { fields { name type { name kind ofType { name kind ofType { name kind ofType { name kind } } } } } } }`;

/** Field names (and each field's named type) of a schema type. */
export async function fieldsOf(fetchFn, token, typeName) {
  const d = await gql(fetchFn, token, `introspect ${typeName}`, TYPE_Q(typeName));
  return (d.__type?.fields ?? []).map((f) => ({ name: f.name, type: unwrap(f.type) }));
}

/** The public schema names its root types in lower case (`account`, `zone`), so try that spelling when the capitalised one is unknown. */
async function typeOfField(fetchFn, token, parent, field) {
  for (const name of [parent, parent.charAt(0).toLowerCase() + parent.slice(1)]) {
    const hit = (await fieldsOf(fetchFn, token, name)).find((f) => f.name === field)?.type;
    if (hit) return hit;
  }
  return null;
}

const rowsOf = (data, scope, alias = "rows") => data?.viewer?.[scope]?.[0]?.[alias] ?? [];

/** Run one grouped query: the filter, the dimensions in `dimensions {}` and the metric blocks. */
async function grouped(fetchFn, token, section, ctx, { node, filter, dims, order, limit, metrics, extra = "" }) {
  const scope = ctx.scope === "account" ? `accounts(filter:{accountTag:${lit(ctx.id)}})` : `zones(filter:{zoneTag:${lit(ctx.id)}})`;
  const dimBlock = dims.length ? `dimensions { ${dims.join(" ")} }` : "";
  const q = `{ viewer { ${scope} { rows: ${node}(filter:${lit(filter)}, limit:${limit}${order ? `, orderBy:[${order}]` : ""}) { count ${metrics} ${extra} ${dimBlock} } } } }`;
  const data = await gql(fetchFn, token, section, q);
  return rowsOf(data, ctx.scope === "account" ? "accounts" : "zones");
}

const si = (r) => (Number.isFinite(Number(r.avg?.sampleInterval)) ? Number(r.avg.sampleInterval) : null);
const metricRow = (r, dim) => ({ key: dim ? String(r.dimensions?.[dim] ?? "") : "", count: num(r.count), visits: r.sum?.visits === undefined ? null : num(r.sum.visits), bytes: r.sum?.edgeResponseBytes === undefined ? null : num(r.sum.edgeResponseBytes), sampleInterval: si(r) });

/** Merge rows whose key is the same after a transform (counts add up, the largest sampling interval is kept). */
function mergeBy(rows, keyOf) {
  const m = new Map();
  for (const r of rows) {
    const k = keyOf(r);
    const prev = m.get(k);
    if (!prev) { m.set(k, { ...r, key: k }); continue; }
    prev.count += r.count;
    if (prev.visits !== null || r.visits !== null) prev.visits = (prev.visits ?? 0) + (r.visits ?? 0);
    if (prev.bytes !== null || r.bytes !== null) prev.bytes = (prev.bytes ?? 0) + (r.bytes ?? 0);
    prev.sampleInterval = Math.max(prev.sampleInterval ?? 0, r.sampleInterval ?? 0) || null;
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}

const top = (rows, n) => rows.filter((r) => r.key !== "").slice(0, n);
const weightedSi = (rows) => { const w = rows.reduce((a, r) => a + r.count, 0); return w ? round(rows.reduce((a, r) => a + (r.sampleInterval ?? 1) * r.count, 0) / w, 2) : null; };

/** Try the longest window first; a range error falls back to a shorter one. */
async function withWindow(now, run) {
  let last;
  for (const days of WINDOWS) {
    const w = windowOf(now, days);
    try { return { w, value: await run(w) }; } catch (e) {
      last = e;
      if (!(e instanceof ApiError) || e.kind !== "range") throw e;
    }
  }
  throw last;
}

/* ---------- Web Analytics (RUM) ---------- */

const RUM = "rumPageloadEventsAdaptiveGroups";
const rumScope = (cfg, w) => ({ AND: [...timeFilter(w), cfg.siteTag ? { siteTag: cfg.siteTag } : { requestHost: cfg.host }] });

export const RUM_RETRIES = 2;
export const RUM_RETRY_MS = 20_000;
/** Pure. Page views in the hourly series but no daily rows: the API returned a partial answer. */
export function rumInconsistent(rum) {
  return !!rum && (rum.daily?.length ?? 0) === 0 && (rum.hourly ?? []).some((h) => h.pageviews > 0);
}

export const LIVE_HOURS = 48;
/** Hourly page views of the last 48 hours up to `now`; the final hour is incomplete (`partialHour`). */
export async function collectLive(fetchFn, token, cfg, now, ctx, metrics) {
  const hour = 3600_000;
  const end = Math.floor(now / hour) * hour + hour; // exclusive: the end of the running hour
  const from = end - LIVE_HOURS * hour;
  const w = { from: iso(from), to: iso(end) };
  const rows = await grouped(fetchFn, token, "rum.live", ctx, { node: RUM, filter: rumScope(cfg, w), dims: ["datetimeHour"], order: "datetimeHour_ASC", limit: LIVE_HOURS + 2, metrics });
  const hours = rows.map((r) => ({ hour: String(r.dimensions?.datetimeHour ?? ""), pageviews: num(r.count), visits: r.sum?.visits === undefined ? null : num(r.sum.visits), sampleInterval: si(r) }));
  return {
    from: w.from, to: iso(now), partialHour: iso(end - hour), hours,
    totals: { pageviews: hours.reduce((a, h) => a + h.pageviews, 0), visits: hours.reduce((a, h) => a + (h.visits ?? 0), 0) },
  };
}

export async function collectRum(fetchFn, token, cfg, now, errors) {
  const ctx = { scope: "account", id: cfg.account };
  const metrics = "sum { visits } avg { sampleInterval }";
  const guard = async (name, f) => { try { return await f(); } catch (e) { errors.push(`rum.${name}: ${e instanceof ApiError ? `${e.kind}${e.detail ? ` (${e.detail})` : ""}` : "error"}`); return null; } };
  const dailyRun = await withWindow(now, (w) => grouped(fetchFn, token, "rum.daily", ctx, { node: RUM, filter: rumScope(cfg, w), dims: ["date"], order: "date_ASC", limit: 100, metrics }));
  const w = dailyRun.w;
  const dim = (field, n) => guard(field, async () => top(mergeBy((await grouped(fetchFn, token, `rum.${field}`, ctx, { node: RUM, filter: rumScope(cfg, w), dims: [field], order: "count_DESC", limit: 200, metrics })).map((r) => metricRow(r, field)), (r) => r.key), n));
  const hourW = windowOf(now, Math.min(HOURLY_DAYS, w.days));
  const [referers, paths, countries, devices, browsers, os, hourly] = await Promise.all([
    dim("refererHost", 25), guard("requestPath", async () => top(mergeBy((await grouped(fetchFn, token, "rum.requestPath", ctx, { node: RUM, filter: rumScope(cfg, w), dims: ["requestPath"], order: "count_DESC", limit: 500, metrics })).map((r) => metricRow(r, "requestPath")), (r) => normalizePath(r.key)), 25)),
    dim("countryName", 30), dim("deviceType", 8), dim("userAgentBrowser", 12), dim("userAgentOS", 12),
    guard("hourly", async () => (await grouped(fetchFn, token, "rum.hourly", ctx, { node: RUM, filter: rumScope(cfg, hourW), dims: ["datetimeHour"], order: "datetimeHour_ASC", limit: HOURLY_DAYS * 24 + 24, metrics })).map((r) => ({ hour: String(r.dimensions?.datetimeHour ?? ""), pageviews: num(r.count), visits: r.sum?.visits === undefined ? null : num(r.sum.visits), sampleInterval: si(r) }))),
  ]);
  // HOURLY-LIVE-1: the daily series holds complete UTC days only, so it trails by one to two days. The last 48 hours,
  // including the hour still running, are collected on their own and shown as in-progress (never added to the daily totals).
  const live = await guard("live", () => collectLive(fetchFn, token, cfg, now, ctx, metrics));
  const daily = dailyRun.value.map((r) => { const m = metricRow(r, "date"); return { date: m.key.slice(0, 10), pageviews: m.count, visits: m.visits, sampleInterval: m.sampleInterval }; });
  const sampled = daily.map((d) => ({ count: d.pageviews, sampleInterval: d.sampleInterval }));
  return {
    range: { from: w.fromDate, to: w.toDate, days: w.days, timezone: "UTC" },
    hourlyRange: hourly ? { from: hourW.fromDate, to: hourW.toDate, days: hourW.days } : null,
    totals: { pageviews: daily.reduce((a, d) => a + d.pageviews, 0), visits: daily.reduce((a, d) => a + (d.visits ?? 0), 0), sampleInterval: weightedSi(sampled) },
    daily, hourly, live, referers, paths, countries, devices, browsers, os,
    vitals: await guard("vitals", () => collectQuantiles(fetchFn, token, cfg, w, "rumWebVitalsEventsAdaptiveGroups", /^(lcp|inp|cls|largestContentfulPaint|interactionToNextPaint|cumulativeLayoutShift)/i)),
    performance: await guard("performance", () => collectQuantiles(fetchFn, token, cfg, w, "rumPerformanceEventsAdaptiveGroups", /./)),
  };
}

const MAX_QUANTILE_FIELDS = 24;
const KEY_QUANTILES = /^(largestContentfulPaint|interactionToNextPaint|cumulativeLayoutShift|firstContentfulPaint|timeToFirstByte|pageLoadTime|responseTime|requestTime|dnsTime|lcp|inp|cls)P(50|75|90)$/;

/** Quantile fields differ by dataset, so they are discovered from the schema instead of guessed. P50/P75/P90 only. */
async function collectQuantiles(fetchFn, token, cfg, w, node, pick) {
  const nodeType = await typeOfField(fetchFn, token, "Account", node);
  if (!nodeType) throw new ApiError(node, "unsupported-field");
  const qType = await typeOfField(fetchFn, token, nodeType, "quantiles");
  if (!qType) throw new ApiError(node, "unsupported-field", "no quantiles");
  const all = (await fieldsOf(fetchFn, token, qType)).map((f) => f.name).filter((n) => /P(50|75|90)$/.test(n) && pick.test(n));
  // The API rejects a selection of more than 30 fields per account query (seen on the first real run), so keep the headline
  // metrics (Core Web Vitals, load timing) and cap the rest.
  const headline = all.filter((n) => KEY_QUANTILES.test(n));
  const names = (headline.length ? headline : all).slice(0, MAX_QUANTILE_FIELDS);
  if (!names.length) throw new ApiError(node, "unsupported-field", "no matching quantile fields");
  const ctx = { scope: "account", id: cfg.account };
  const rows = await grouped(fetchFn, token, node, ctx, { node, filter: rumScope(cfg, w), dims: [], limit: 1, metrics: "", extra: `quantiles { ${names.join(" ")} } avg { sampleInterval }` });
  const r = rows[0];
  if (!r) return { events: 0, sampleInterval: null, quantiles: {} };
  return { events: num(r.count), sampleInterval: si(r), quantiles: Object.fromEntries(names.map((n) => [n, Number.isFinite(Number(r.quantiles?.[n])) ? round(Number(r.quantiles[n]), 4) : null])) };
}

/** Channel ids of the marketing registry (the file is checked out with the workflow); empty set = nothing is attributed. */
export function registryChannelIds(path = new URL("../../docs/growth/marketing/CHANNELS.json", import.meta.url)) {
  try { return new Set(JSON.parse(readFileSync(path, "utf8")).channels.map((c) => c.id)); } catch { return new Set(); }
}

/* ---------- HTTP analytics (zone) ---------- */

/**
 * GROWTH-MEASURE-1: campaign inflow at the edge. Cloudflare already holds the request query string; this reads it as an
 * AGGREGATE and keeps only closed-vocabulary utm values (the same lists as the client contract, src/analytics/play-stats-contract.ts;
 * tests/cloudflare-analytics.test.ts compares them). Free text, challenge ids, room codes and every other parameter are
 * never stored: a value outside the lists is counted as "other". No visitor level data, no new collection, no PLAY_STATS.
 */
export const CAMPAIGN_SOURCES = [
  "google", "naver", "daum", "bing", "kakao", "instagram", "facebook", "x", "threads", "youtube", "tiktok", "discord", "reddit",
  "everytime", "dcinside", "boardlife", "geeknews", "band", "blog", "cafe", "community", "dreamboat", "slowden", "disquiet", "hackernews", "email", "qr", "friend", "invite", "share", "other", "none",
];
export const CAMPAIGN_MEDIUMS = ["cpc", "ad", "social", "post", "invite", "referral", "email", "qr", "organic", "video", "result_card", "daily_card", "other", "none"];
const CAMPAIGN_ID = /^(?:c\d{3}|none|other)$/;
const CREATIVE_ID = /^(?:k\d{3}|none|other)$/;

/** `?utm_source=…` → "source|medium|campaign|content", or null when the query holds no utm parameter at all. */
export function campaignKey(query) {
  let params;
  try { params = new URLSearchParams(String(query ?? "").replace(/^\?/, "")); } catch { return null; }
  if (!["utm_source", "utm_medium", "utm_campaign", "utm_content"].some((k) => params.has(k))) return null;
  const pick = (name, ok) => { const v = (params.get(name) ?? "").trim().toLowerCase(); if (!v) return "none"; return ok(v) ? v : "other"; };
  return [
    pick("utm_source", (v) => CAMPAIGN_SOURCES.includes(v)),
    pick("utm_medium", (v) => CAMPAIGN_MEDIUMS.includes(v)),
    pick("utm_campaign", (v) => CAMPAIGN_ID.test(v)),
    pick("utm_content", (v) => CREATIVE_ID.test(v)),
  ].join("|");
}

/**
 * Short entry paths /go/<channel id>/<creative>/ (docs/growth/marketing/CHANNELS.json). A plain path is counted at the edge without
 * any query access, so this works where `clientRequestQuery` is not readable. Only channel ids listed in the registry and
 * creative codes of the form k### are kept (anyone can request any path: unknown ids are dropped, not stored).
 */
export function goLinkKey(path, channelIds) {
  const m = /^\/go\/([a-z0-9-]{2,30})\/(k\d{3})\/?$/.exec(String(path ?? "").split(/[?#]/)[0]);
  return m && channelIds.has(m[1]) ? `${m[1]}|${m[2]}` : null;
}

/**
 * Challenge links /c/<number>/<score>/ (X13, D-1557): the player-made link of the daily challenge. Each one is its own path, so
 * the page of 1,000 rows (largest first) may leave out single requests of a busy week: the figures are a lower bound.
 * Only the shape is kept (a random 6-12 character number and a score), never a path that does not match it.
 */
export function challengeLinkId(path) {
  const m = /^\/c\/([a-z2-9]{6,12})\/\d{1,3}\/?$/.exec(String(path ?? "").split(/[?#]/)[0]);
  return m ? m[1] : null;
}

export async function collectGoLinksByDay(fetchFn, token, ctx, w, metrics, channelIds) {
  const raw = await grouped(fetchFn, token, "http.goLinks", ctx, { node: HTTP, filter: httpScope(null, w), dims: ["date", "clientRequestPath"], order: "count_DESC", limit: 1000, metrics });
  const rows = [];
  const challenge = new Map();
  for (const r of raw) {
    const cid = challengeLinkId(r.dimensions?.clientRequestPath);
    if (cid) challenge.set(cid, (challenge.get(cid) ?? 0) + num(r.count) * (si(r) ?? 1));
    const key = goLinkKey(r.dimensions?.clientRequestPath, channelIds);
    const date = String(r.dimensions?.date ?? "").slice(0, 10);
    if (key) rows.push({ ...metricRow(r, ""), key, date });
  }
  return {
    // distinct links entered and requests across them (edge requests, no dedupe, no bot exclusion; a lower bound, see challengeLinkId)
    challenge: { links: challenge.size, requests: [...challenge.values()].reduce((a, b) => a + b, 0) },
    total: mergeBy(rows, (r) => r.key).slice(0, 100),
    // one row per day and link: the harness counts a channel only from the day it was posted, so test requests before that never reach its result
    daily: mergeBy(rows.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date)).map((r) => ({ ...r, key: `${r.date}|${r.key}` })), (r) => r.key).slice(0, 500).map(({ date, ...r }) => r),
  };
}

export async function collectGoLinks(fetchFn, token, ctx, w, metrics, channelIds) {
  return (await collectGoLinksByDay(fetchFn, token, ctx, w, metrics, channelIds)).total;
}

/** Campaign requests by key. `_like` is tried first; an unsupported filter falls back to "any non-empty query". */
export async function collectCampaigns(fetchFn, token, ctx, w, metrics) {
  const run = (more) => grouped(fetchFn, token, "http.campaigns", ctx, { node: HTTP, filter: httpScope(null, w, more), dims: ["clientRequestQuery"], order: "count_DESC", limit: 1000, metrics });
  let raw;
  try { raw = await run({ clientRequestQuery_like: "%utm_%" }); } catch (e) {
    if (!(e instanceof ApiError) || e.kind !== "unsupported-field") throw e;
    raw = await run({ clientRequestQuery_neq: "" });
  }
  const rows = [];
  for (const r of raw) {
    const key = campaignKey(r.dimensions?.clientRequestQuery);
    if (key) rows.push({ ...metricRow(r, ""), key });
  }
  return mergeBy(rows, (r) => r.key).slice(0, 100);
}

const HTTP = "httpRequestsAdaptiveGroups";
const httpScope = (cfg, w, ...more) => ({ AND: [...timeFilter(w), ...more] });

export async function collectHttp(fetchFn, token, cfg, now, errors) {
  const ctx = { scope: "zone", id: cfg.zone };
  const metrics = "sum { edgeResponseBytes visits } avg { sampleInterval }";
  const guard = async (name, f) => { try { return await f(); } catch (e) { errors.push(`http.${name}: ${e instanceof ApiError ? `${e.kind}${e.detail ? ` (${e.detail})` : ""}` : "error"}`); return null; } };
  const dailyRun = await withWindow(now, (w) => grouped(fetchFn, token, "http.daily", ctx, { node: HTTP, filter: httpScope(cfg, w), dims: ["date"], order: "date_ASC", limit: 100, metrics }));
  const w = dailyRun.w;
  const dim = (field, n, norm = (k) => k, more = []) => guard(field, async () => top(mergeBy((await grouped(fetchFn, token, `http.${field}`, ctx, { node: HTTP, filter: httpScope(cfg, w, ...more), dims: [field], order: "count_DESC", limit: 500, metrics })).map((r) => metricRow(r, field)), (r) => norm(r.key)), n));
  const [status, cache, source, hosts, paths, countries, devices, errorPaths, notFound] = await Promise.all([
    dim("edgeResponseStatus", 30), dim("cacheStatus", 12), dim("requestSource", 8), dim("clientRequestHTTPHost", 10),
    dim("clientRequestPath", 25, normalizePath), dim("clientCountryName", 30), dim("clientDeviceType", 8),
    dim("clientRequestPath", 15, normalizePath, [{ edgeResponseStatus_geq: 500 }]),
    dim("clientRequestPath", 30, notFoundPath, [{ edgeResponseStatus: 404 }]),
  ]);
  const daily = dailyRun.value.map((r) => { const m = metricRow(r, "date"); return { date: m.key.slice(0, 10), requests: m.count, bytes: m.bytes, sampleInterval: m.sampleInterval }; });
  const total = daily.reduce((a, d) => a + d.requests, 0);
  const sumBy = (rows, pred) => (rows ?? []).filter(pred).reduce((a, r) => a + r.count, 0);
  const cls = (n) => (rows) => sumBy(rows, (r) => Math.floor(Number(r.key) / 100) === n);
  const hit = cache ? sumBy(cache, (r) => /^(hit|stale|revalidated|updating)$/i.test(r.key)) : null;
  const cacheTotal = cache ? sumBy(cache, () => true) : null;
  return {
    range: { from: w.fromDate, to: w.toDate, days: w.days, timezone: "UTC" },
    totals: {
      requests: total, bytes: daily.reduce((a, d) => a + (d.bytes ?? 0), 0), sampleInterval: weightedSi(daily.map((d) => ({ count: d.requests, sampleInterval: d.sampleInterval }))),
      status2xx: status ? cls(2)(status) : null, status3xx: status ? cls(3)(status) : null, status4xx: status ? cls(4)(status) : null, status5xx: status ? cls(5)(status) : null,
      cacheHitRatio: cacheTotal ? round(hit / cacheTotal) : null,
    },
    daily, status, cache, source, hosts, paths, countries, devices, errorPaths, notFoundPaths: notFound?.filter((r) => r.count >= NOT_FOUND_MIN) ?? null,
    bots: await guard("bots", () => probeBots(fetchFn, token, cfg, w, ctx, metrics)),
    campaigns: await guard("campaigns", () => collectCampaigns(fetchFn, token, ctx, w, metrics)),
    ...(await (async () => { const g = await guard("goLinks", () => collectGoLinksByDay(fetchFn, token, ctx, w, metrics, registryChannelIds())); return { goLinks: g?.total ?? null, goLinksDaily: g?.daily ?? null, challengeLinks: g?.challenge ?? null }; })()),
  };
}

/** Bot fields exist only on some plans. They are looked up in the schema and each is tried once; none is assumed. */
async function probeBots(fetchFn, token, cfg, w, ctx, metrics) {
  const dimType = await typeOfField(fetchFn, token, await typeOfField(fetchFn, token, "Zone", HTTP), "dimensions");
  const candidates = dimType ? (await fieldsOf(fetchFn, token, dimType)).map((f) => f.name).filter((n) => /bot/i.test(n)).slice(0, 4) : [];
  const out = { supported: [], unsupported: [] };
  for (const field of candidates) {
    try {
      const rows = await grouped(fetchFn, token, `http.bot.${field}`, ctx, { node: HTTP, filter: httpScope(cfg, w), dims: [field], order: "count_DESC", limit: 20, metrics });
      out.supported.push({ field, rows: top(mergeBy(rows.map((r) => metricRow(r, field)), (r) => r.key), 20) });
    } catch (e) { out.unsupported.push({ field, reason: e instanceof ApiError ? e.kind : "error" }); }
  }
  if (!candidates.length) out.note = "no bot dimension in this plan's schema";
  return out;
}

/* ---------- whole collection ---------- */

export function validateConfig(cfg) {
  if (!ID_RE.test(cfg.account ?? "")) throw new ApiError("config", "bad-account-id");
  if (!ID_RE.test(cfg.zone ?? "")) throw new ApiError("config", "bad-zone-id");
  if (!HOST_RE.test(cfg.host ?? "")) throw new ApiError("config", "bad-host");
  if (cfg.siteTag && !ID_RE.test(cfg.siteTag)) throw new ApiError("config", "bad-site-tag");
}

/** Which datasets the token can read: one tiny query each. Names and error classes only. */
export async function verifyAccess(fetchFn, token, cfg, now = Date.now()) {
  validateConfig(cfg);
  const w = windowOf(now, 1);
  const probes = {
    rum: () => grouped(fetchFn, token, "rum", { scope: "account", id: cfg.account }, { node: RUM, filter: rumScope(cfg, w), dims: [], limit: 1, metrics: "" }),
    http: () => grouped(fetchFn, token, "http", { scope: "zone", id: cfg.zone }, { node: HTTP, filter: httpScope(cfg, w), dims: [], limit: 1, metrics: "" }),
    vitals: () => grouped(fetchFn, token, "vitals", { scope: "account", id: cfg.account }, { node: "rumWebVitalsEventsAdaptiveGroups", filter: rumScope(cfg, w), dims: [], limit: 1, metrics: "" }),
  };
  const result = {};
  for (const [name, f] of Object.entries(probes)) {
    try { await f(); result[name] = "ok"; } catch (e) { result[name] = e instanceof ApiError ? e.kind : "error"; }
  }
  return result;
}

export async function collect({ fetchFn = fetch, token, cfg, now = Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  validateConfig(cfg);
  const errors = [];
  const section = async (name, f) => { try { return await f(); } catch (e) { errors.push(`${name}: ${e instanceof ApiError ? `${e.kind}${e.detail ? ` (${e.detail})` : ""}` : "error"}`); return null; } };
  // A run on 12-15 got HTTP 200 and no error but an EMPTY daily series (and empty device/OS/vitals lists) while the hourly series
  // held 140 rows; a rerun two minutes later was complete. Such a result is not published as "zero visits": the RUM
  // collection is repeated (RUM_RETRIES, `sleep` between), and if it stays inconsistent it is dropped with a recorded reason so
  // the stored snapshot (and its daily history) is never overwritten with zeros.
  const rumOnce = async () => { const e = []; const r = await section("rum", () => collectRum(fetchFn, token, cfg, now, e)); return { r, e }; };
  const httpP = section("http", () => collectHttp(fetchFn, token, cfg, now, errors));
  let got = await rumOnce();
  for (let i = 0; i < RUM_RETRIES && got.r && rumInconsistent(got.r); i += 1) { await sleep(RUM_RETRY_MS); got = await rumOnce(); }
  let rum = got.r;
  errors.push(...got.e);
  if (rum && rumInconsistent(rum)) { errors.push("rum: inconsistent (daily series empty while hourly has page views)"); rum = null; }
  const http = await httpP;
  return {
    schema: SCHEMA, generatedAt: new Date(now).toISOString(), host: cfg.host,
    source: { rum: "Cloudflare Web Analytics (GraphQL rumPageloadEventsAdaptiveGroups)", http: "Cloudflare zone analytics (GraphQL httpRequestsAdaptiveGroups)" },
    notes: [
      "Counts are estimates: adaptive datasets are sampled and each series carries its sampleInterval.",
      "Dates are UTC days; the daily series holds complete days only. `rum.live` adds the last 48 hours including the running hour (in progress, not part of the daily totals).",
      "Web Analytics (RUM) does not log query strings; `http.campaigns` counts zone requests whose query holds utm parameters (closed lists only, other values become \"other\"). It is an upper bound of visits: one visit can request more than one document.",
      "Cloudflare data cannot separate the owner, tests or CI from other visitors.",
    ],
    rum, http, errors,
  };
}

function arg(argv, name, fallback) { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : fallback; }
const configFrom = (argv) => ({ account: process.env.CF_ACCOUNT_ID, zone: process.env.CF_ZONE_ID, siteTag: process.env.CF_SITE_TAG || "", host: arg(argv, "--host", "yachtdicelab.app") });

async function main(argv) {
  const token = process.env.CF_ANALYTICS_TOKEN;
  const cfg = configFrom(argv);
  if (!token || !cfg.account || !cfg.zone) { console.log("::notice::Cloudflare analytics is not configured (CF_ANALYTICS_TOKEN, CF_ACCOUNT_ID, CF_ZONE_ID). Nothing collected."); return argv.includes("--require") ? 2 : 0; }
  if (argv.includes("--introspect")) {
    for (const [parent, field] of [["Account", "rumPageloadEventsAdaptiveGroups"], ["Account", "rumWebVitalsEventsAdaptiveGroups"], ["Account", "rumPerformanceEventsAdaptiveGroups"], ["Zone", "httpRequestsAdaptiveGroups"]]) {
      const t = await typeOfField(fetch, token, parent, field);
      const kids = t ? await fieldsOf(fetch, token, t) : [];
      console.log(`${field} -> ${t}: ${kids.map((k) => k.name).join(", ")}`);
      for (const k of kids.filter((x) => ["dimensions", "quantiles", "sum", "avg"].includes(x.name) && x.type)) console.log(`  ${k.name} (${k.type}): ${(await fieldsOf(fetch, token, k.type)).map((f) => f.name).join(", ")}`);
    }
    return 0;
  }
  if (argv.includes("--verify-only")) {
    const r = await verifyAccess(fetch, token, cfg);
    for (const [k, v] of Object.entries(r)) console.log(`${k}: ${v}`);
    return Object.values(r).every((v) => v === "ok") ? 0 : 1;
  }
  const data = await collect({ token, cfg });
  const out = arg(argv, "--out", "out/cloudflare-analytics.json");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(data, null, 2) + "\n");
  console.log(`Cloudflare analytics collection finished: rum ${data.rum ? "ok" : "missing"}, http ${data.http ? "ok" : "missing"}, ${data.errors.length} error(s)`);
  console.log(`campaign groups: ${data.http?.campaigns ? data.http.campaigns.length : "missing"}, go-link groups: ${data.http?.goLinks ? data.http.goLinks.length : "missing"}`);
  // Campaign section only: the masked API message (plan limits show up here) so a field the zone plan cannot read is visible in the run log.
  for (const e of data.errors) console.log(`::warning::${e.startsWith("http.campaigns") ? logLine(e) : e.split(" (")[0]}`);
  return !data.rum && !data.http ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error(e instanceof ApiError ? e.message : "Cloudflare analytics collection failed"); process.exit(1); });
}
