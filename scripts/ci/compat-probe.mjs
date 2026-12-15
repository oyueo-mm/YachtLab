#!/usr/bin/env node
/**
 * HARNESS-ENGINEERING-1 follow-up (OWNER 12-15, incident H-016): does the web client that is about to be (or has just been)
 * published still work against the Worker that is live RIGHT NOW?
 *
 * Background: Pages deploys automatically on every main merge, the Worker of a manual-approval PR waits for an OWNER click.
 * A client that needs something only the new Worker has (credentialed CORS, a feature flag) breaks login, online play and the
 * shop for everyone until the click (12-14 production outage, hotfix #672). D-1349 makes the author declare an order; this
 * file checks the declaration against reality, read-only, on every Pages deploy:
 *
 *   gate    BEFORE the deploy: the built client's contract (`client-contract.json` in the Pages build) against the live servers.
 *           Definite incompatibility ⇒ exit 1 ⇒ the deploy step never runs (no outage, nothing to roll back).
 *   verify  AFTER the deploy: wait until the live site serves this build, then probe the same contract again. Definite
 *           incompatibility ⇒ exit 1 ⇒ the workflow restores the last verified build (pages-last-good).
 *   stamp   build step: writes the build id into `client-contract.json` (--build <id>, or --from-version to take the
 *           "build" of the site's own version.json) so "which build is live" can be checked.
 *
 * Two deploy paths carry the client (found 12-15 on the first real run): GitHub Pages (deploy.yml, the old address) and the
 * official domain's static-assets Worker (deploy-site.yml). Both run gate → deploy → verify, each against its own site URL.
 *   check   no network: validates a contract file's shape (used by tests).
 *
 * Verdicts: compatible | incompatible (definite: wrong CORS header, missing feature, unexpected value) | inconclusive
 * (network error, timeout, 5xx: the probe could not decide; it never blocks a deploy and never triggers a rollback, it prints
 * a warning). The probe only sends GET and OPTIONS requests with an Origin header; it holds no secret and creates nothing.
 *
 * Contract tokens (`requires`): `credentialedCors` (the page sends credentials: "include"), `feature:<name>` (the server's
 * /api/features must say <name> is true). The healthz, preflight and /api/features baseline is always checked.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const CONTRACT_FILE = "client-contract.json";
const TOKEN = /^(credentialedCors|feature:[A-Za-z][A-Za-z0-9]{0,40})$/;
// The Pages build is stamped with the commit sha, the official site's version.json carries "<sha7>-<base36 time>".
const BUILD_ID = /^[0-9a-f]{7,40}(-[a-z0-9]{1,16})?$/;
const REQUEST_HEADERS = "content-type, authorization";

/** Is the contract file well formed? Returns a list of problems (empty = fine). */
export function contractProblems(contract) {
  const out = [];
  if (!contract || typeof contract !== "object" || Array.isArray(contract)) return ["contract is not an object"];
  if (contract.schema !== 1) out.push("schema must be 1");
  if (!Array.isArray(contract.requires)) out.push("requires must be an array");
  else for (const t of contract.requires) if (typeof t !== "string" || !TOKEN.test(t)) out.push(`unknown requirement token: ${JSON.stringify(t)}`);
  if (contract.build !== undefined && !BUILD_ID.test(String(contract.build))) out.push("build must be a commit sha or the site's build id (<sha>-<suffix>)");
  return out;
}

export function readContract(dir) {
  const file = join(dir, CONTRACT_FILE);
  if (!existsSync(file)) return { contract: null, problems: [`${CONTRACT_FILE} is missing from the build`] };
  let contract;
  try {
    contract = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return { contract: null, problems: [`${CONTRACT_FILE} is not valid JSON`] };
  }
  return { contract, problems: contractProblems(contract) };
}

const lower = (headers) => {
  const get = (name) => (typeof headers?.get === "function" ? headers.get(name) : headers?.[name.toLowerCase()]) ?? null;
  return get;
};
const list = (v) => String(v ?? "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);

/** The browser's preflight check, as the page's origin would see it. `credentialed` = the contract needs credentialed CORS. */
export function preflightProblems({ status, headers }, origin, credentialed) {
  const get = lower(headers);
  const out = [];
  if (status !== 200 && status !== 204) return [`preflight answered ${status}`];
  if (get("access-control-allow-origin") !== origin) out.push(`Access-Control-Allow-Origin is ${JSON.stringify(get("access-control-allow-origin"))}, the page origin is ${origin}`);
  const methods = list(get("access-control-allow-methods"));
  for (const m of ["get", "post"]) if (!methods.includes(m)) out.push(`Access-Control-Allow-Methods lacks ${m.toUpperCase()}`);
  const allowed = list(get("access-control-allow-headers"));
  for (const h of list(REQUEST_HEADERS)) if (!allowed.includes(h) && !allowed.includes("*")) out.push(`Access-Control-Allow-Headers lacks ${h}`);
  if (credentialed && get("access-control-allow-credentials") !== "true") out.push("Access-Control-Allow-Credentials is not true but the page sends credentials: \"include\" (every call would be blocked by the browser)");
  return out;
}

/** /api/features against the baseline expectation and the contract's feature tokens. */
export function featureProblems(body, expect, requires) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return ["/api/features did not return an object"];
  const out = [];
  for (const [k, v] of Object.entries(expect ?? {})) if (body[k] !== v) out.push(`/api/features ${k} is ${JSON.stringify(body[k])}, expected ${JSON.stringify(v)}`);
  for (const t of requires ?? []) {
    const m = /^feature:(.+)$/.exec(t);
    if (m && body[m[1]] !== true) out.push(`the client needs server feature ${m[1]} but /api/features does not offer it`);
  }
  return out;
}

class Inconclusive extends Error {}

async function call(fetchImpl, url, init) {
  let res;
  try {
    res = await fetchImpl(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(10_000) });
  } catch (e) {
    throw new Inconclusive(`${init?.method ?? "GET"} ${url}: ${e?.name === "TimeoutError" ? "timed out" : (e?.cause?.code ?? e?.message ?? "network error")}`);
  }
  if (res.status >= 500 || res.status === 429) throw new Inconclusive(`${init?.method ?? "GET"} ${url}: HTTP ${res.status}`);
  return res;
}

/** Probe one API server. Returns { server, problems, inconclusive } (problems = definite, inconclusive = could not tell). */
export async function probeServer({ fetchImpl = fetch, server, origin, contract, expect }) {
  const base = server.replace(/\/$/, "");
  const credentialed = (contract?.requires ?? []).includes("credentialedCors");
  const problems = [];
  const inconclusive = [];
  const step = async (label, fn) => {
    try {
      for (const p of await fn()) problems.push(`${label}: ${p}`);
    } catch (e) {
      if (e instanceof Inconclusive) inconclusive.push(`${label}: ${e.message}`);
      else problems.push(`${label}: ${e?.message ?? e}`);
    }
  };
  await step("healthz", async () => {
    const res = await call(fetchImpl, `${base}/healthz`, { headers: { origin } });
    if (res.status !== 200) return [`HTTP ${res.status}`];
    const body = await res.json().catch(() => null);
    return body?.ok === true ? [] : ["did not answer { ok: true }"];
  });
  await step("preflight", async () => {
    const res = await call(fetchImpl, `${base}/api/rooms`, { method: "OPTIONS", headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": REQUEST_HEADERS } });
    return preflightProblems({ status: res.status, headers: res.headers }, origin, credentialed);
  });
  await step("features", async () => {
    const res = await call(fetchImpl, `${base}/api/features`, { headers: { origin } });
    if (res.status !== 200) return [`HTTP ${res.status}`];
    const get = lower(res.headers);
    const out = get("access-control-allow-origin") === origin ? [] : [`Access-Control-Allow-Origin is ${JSON.stringify(get("access-control-allow-origin"))}`];
    if (credentialed && get("access-control-allow-credentials") !== "true") out.push("Access-Control-Allow-Credentials is not true");
    return [...out, ...featureProblems(await res.json().catch(() => null), expect, contract?.requires)];
  });
  return { server: base, problems, inconclusive };
}

/** compatible | incompatible | inconclusive, from the per-server results. */
export function verdictOf(results) {
  if (results.some((r) => r.problems.length)) return "incompatible";
  if (results.some((r) => r.inconclusive.length)) return "inconclusive";
  return "compatible";
}

export function renderReport(verdict, results, extra = []) {
  const lines = [`compat-probe: ${verdict}`];
  for (const r of results) {
    lines.push(`- ${r.server}: ${r.problems.length ? "INCOMPATIBLE" : r.inconclusive.length ? "inconclusive" : "ok"}`);
    for (const p of r.problems) lines.push(`    ✗ ${p}`);
    for (const p of r.inconclusive) lines.push(`    ? ${p}`);
  }
  for (const e of extra) lines.push(e);
  return lines.join("\n");
}

export const loadConfig = (file) => {
  const c = JSON.parse(readFileSync(file, "utf8"));
  if (!/^https:\/\/[a-z0-9.-]+$/.test(c.origin ?? "") || !Array.isArray(c.servers) || !c.servers.length || !c.servers.every((s) => /^https:\/\/[a-z0-9.-]+$/.test(s)) || !/^https:\/\/[a-z0-9.-]+\/$/.test(c.site ?? "")) throw new Error("harness/server-compat.json: origin, servers and site must be https hosts");
  return c;
};

/** Poll the live site until it serves this build's contract (Pages needs a moment). Returns { contract } or { problems }. */
export async function waitForBuild({ fetchImpl = fetch, site, build, tries = 12, delayMs = 15_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let last = "no answer";
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetchImpl(`${site}${CONTRACT_FILE}?probe=${Date.now()}`, { headers: { "cache-control": "no-cache" }, signal: AbortSignal.timeout(10_000) });
      if (res.status === 200) {
        const contract = await res.json().catch(() => null);
        const problems = contractProblems(contract);
        if (!problems.length && (!build || contract.build === build)) return { contract };
        last = problems.length ? problems.join("; ") : `live build is ${contract.build}, expected ${build}`;
      } else last = `HTTP ${res.status}`;
    } catch (e) {
      last = e?.message ?? "network error";
    }
    if (i < tries - 1) await sleep(delayMs);
  }
  return { problems: [`the live site did not serve build ${build ?? "(any)"}: ${last}`] };
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  const opt = (name, def) => {
    const i = rest.indexOf(`--${name}`);
    return i >= 0 ? rest[i + 1] : def;
  };
  const here = fileURLToPath(new URL("../../", import.meta.url));
  if (cmd === "stamp") {
    const dir = opt("dir");
    const build = rest.includes("--from-version") ? JSON.parse(readFileSync(join(dir, "version.json"), "utf8")).build : opt("build");
    if (!BUILD_ID.test(String(build))) throw new Error(`not a build id: ${JSON.stringify(build)}`);
    const { contract, problems } = readContract(dir);
    if (problems.length) throw new Error(problems.join("; "));
    writeFileSync(join(dir, CONTRACT_FILE), JSON.stringify({ ...contract, build }, null, 2) + "\n");
    console.log(`stamped ${CONTRACT_FILE} with ${build}`);
    return 0;
  }
  if (cmd === "check") {
    const { problems } = readContract(opt("dir", "public"));
    console.log(problems.length ? problems.join("\n") : "contract ok");
    return problems.length ? 1 : 0;
  }
  if (cmd !== "gate" && cmd !== "verify") {
    console.error("usage: compat-probe.mjs gate --dir <build dir> | verify --dir <build dir> --build <id> [--site <url>] | stamp --dir <dir> (--build <id> | --from-version) | check [--dir public]");
    return 2;
  }
  const config = loadConfig(opt("config", join(here, "harness/server-compat.json")));
  if (opt("site") && !/^https:\/\/[A-Za-z0-9._\/-]+\/$/.test(opt("site"))) throw new Error("--site must be an https URL ending in /");
  const { contract: local, problems: shape } = readContract(opt("dir"));
  if (shape.length) {
    console.log(renderReport("incompatible", [], shape.map((p) => `    ✗ ${p}`)));
    return 1;
  }
  let contract = local;
  const extra = [];
  if (cmd === "verify") {
    const live = await waitForBuild({ site: opt("site", config.site), build: opt("build"), tries: Number(opt("tries", 12)), delayMs: Number(opt("delay-ms", 15_000)) });
    if (live.problems) {
      // The site never showed this build: the deploy may be slow or the CDN stale. Not a compatibility finding.
      console.log(renderReport("inconclusive", [], live.problems.map((p) => `    ? ${p}`)));
      return 0;
    }
    contract = live.contract;
    extra.push(`live site serves build ${contract.build}`);
  }
  const results = [];
  for (const server of config.servers) results.push(await probeServer({ server, origin: config.origin, contract, expect: config.expect }));
  const verdict = verdictOf(results);
  console.log(renderReport(verdict, results, extra));
  return verdict === "incompatible" ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e) => {
    console.error(e?.message ?? e);
    process.exit(2);
  });
}
