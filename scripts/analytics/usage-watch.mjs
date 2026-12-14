#!/usr/bin/env node
/**
 * COMMERCIALIZATION-1 track D: free-plan usage watch. Reads today's (UTC) Workers and Durable Object request counts
 * from the Cloudflare GraphQL Analytics API with the existing read-only analytics token and compares them to the
 * Workers Free daily limits. Exit code: 0 = below 50%, 0 + ::notice = 50%, ::warning = 75% (or projected > 100%),
 * 1 = 90% or more (a failed scheduled run is the free alert: GitHub e-mails the owner). Nothing is written or stored.
 *
 *   CF_ANALYTICS_TOKEN=… CF_ACCOUNT_ID=… node scripts/analytics/usage-watch.mjs [--introspect]
 *
 * Limits (developers.cloudflare.com/workers/platform/limits, durable-objects/platform/pricing, 2026-12): Worker
 * requests 100,000/day, Durable Object requests 100,000/day, SQLite rows written 100,000/day. Rows written come from
 * `durableObjectsPeriodicGroups.sum.rowsWritten` (field confirmed by `--introspect` against the live API 2026-12-14). The token is never printed.
 */
const ENDPOINT = "https://api.cloudflare.com/client/v4/graphql";
const DAY = 864e5;
export const LIMITS = { workerRequests: 100000, doRequests: 100000, doRowsWritten: 100000 };
export const LEVELS = [{ at: 0.9, level: "critical" }, { at: 0.75, level: "warning" }, { at: 0.5, level: "notice" }];

/** Level of one metric: the highest threshold crossed by the used share, or by the end-of-day projection. */
export function evaluate(used, limit, now = Date.now()) {
  if (!Number.isFinite(used)) return { used: null, share: null, projected: null, level: "unmeasured" };
  const elapsed = Math.max((now % DAY) / DAY, 1 / 24); // do not extrapolate from the first minutes of the UTC day
  const share = used / limit;
  const projected = used / elapsed / limit;
  let level = LEVELS.find((l) => share >= l.at)?.level ?? "ok";
  if (level === "ok" && projected > 1) level = "warning";
  return { used, share: Math.round(share * 1e4) / 1e4, projected: Math.round(projected * 1e4) / 1e4, level };
}

export const worst = (levels) => ["critical", "warning", "notice", "ok", "unmeasured"].find((l) => levels.includes(l)) ?? "ok";

async function gql(fetchFn, token, query) {
  const r = await fetchFn(ENDPOINT, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ query }) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  if (j.errors?.length) throw new Error(String(j.errors[0]?.message ?? "graphql").replace(/[0-9a-f]{32}/gi, "<id>").slice(0, 160));
  return j.data?.viewer?.accounts?.[0] ?? {};
}

const sumOf = (rows, field) => (Array.isArray(rows) ? rows.reduce((a, r) => a + Number(r?.sum?.[field] ?? 0), 0) : NaN);

/** Today's counts. Each metric fails on its own (unknown dataset -> NaN -> "unmeasured"). */
export async function collect(fetchFn, token, account, now = Date.now()) {
  const date = new Date(now).toISOString().slice(0, 10);
  const q = (node, f) => `{ viewer { accounts(filter:{accountTag:"${account}"}) { rows: ${node}(filter:{date_geq:"${date}"}, limit:1000) { sum { ${f} } } } } }`;
  const one = async (node, f) => { try { return sumOf((await gql(fetchFn, token, q(node, f))).rows, f); } catch { return NaN; } };
  return {
    date,
    workerRequests: await one("workersInvocationsAdaptive", "requests"),
    doRequests: await one("durableObjectsInvocationsAdaptiveGroups", "requests"),
    doRowsWritten: await one("durableObjectsPeriodicGroups", "rowsWritten"),
  };
}

export function report(counts, now = Date.now()) {
  const rows = Object.keys(LIMITS).map((k) => ({ key: k, limit: LIMITS[k], ...evaluate(counts[k], LIMITS[k], now) }));
  return { date: counts.date, rows, level: worst(rows.map((r) => r.level)) };
}

async function main() {
  const token = process.env.CF_ANALYTICS_TOKEN, account = process.env.CF_ACCOUNT_ID;
  if (!token || !/^[0-9a-f]{32}$/i.test(account ?? "")) { console.log("::notice::usage-watch: CF_ANALYTICS_TOKEN / CF_ACCOUNT_ID not set, nothing checked"); return 0; }
  if (process.argv.includes("--introspect")) {
    for (const t of ["durableObjectsPeriodicGroups", "durableObjectsInvocationsAdaptiveGroups", "durableObjectsStorageGroups"]) {
      try {
        const d = await (await fetch(ENDPOINT, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ query: `{ __schema { types { name fields { name } } } }` }) })).json();
        const names = (d.data?.__schema?.types ?? []).filter((x) => x.name.toLowerCase().startsWith(t.toLowerCase().slice(0, 30)) || /^accountDurableObjects.*(Sum|Max)$/i.test(x.name)).flatMap((x) => (x.fields ?? []).map((f) => `${x.name}.${f.name}`)).filter((n) => /row|read|written|storage|duration|request/i.test(n));
        console.log(t, names.slice(0, 40).join(" "));
        break;
      } catch { console.log("introspect failed"); }
    }
    return 0;
  }
  const rep = report(await collect(fetch, token, account));
  for (const r of rep.rows) console.log(`${r.key}: ${r.used === null ? "not measured" : `${r.used} / ${r.limit} (${(r.share * 100).toFixed(1)}%, projected ${(r.projected * 100).toFixed(0)}%)`} -> ${r.level}`);
  if (rep.level === "critical") { console.log("::error::Workers Free daily usage is at 90% or more (UTC day " + rep.date + ")"); return 1; }
  if (rep.level === "warning") console.log("::warning::Workers Free daily usage is at 75% or projected to exceed the limit (UTC day " + rep.date + ")");
  if (rep.level === "notice") console.log("::notice::Workers Free daily usage reached 50% (UTC day " + rep.date + ")");
  if (rep.rows.every((r) => r.level === "unmeasured")) { console.log("::warning::no usage metric could be read: check the token's account scope (run with --introspect)"); }
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) main().then((c) => process.exit(c), () => { console.log("::warning::usage-watch failed"); process.exit(0); });
