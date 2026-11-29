#!/usr/bin/env node
/**
 * D-219 (owner 2026-11-29T06:27Z): stop asking the owner to confirm Workers Free on every manual release, without ever
 * treating an unchecked plan as checked. Two sources, in this order:
 *
 *  1. Machine check (when the owner adds the read-only token): `node scripts/ci/workers-plan.mjs billing`
 *     reads GET /accounts/{id}/subscriptions with CLOUDFLARE_BILLING_READ_TOKEN (Account > Billing > Read only).
 *     Confirmed only when the call succeeds and no active subscription is a Workers plan (rate plan id containing
 *     WORKER, e.g. WORKERS_PAID). Any error, unknown shape or Workers subscription ⇒ NOT confirmed (exit 1, before any
 *     write). It runs in the credentialed deploy job, so the verify job only knows it WILL run
 *     (repository variable WORKER_BILLING_CHECK = on).
 *  2. Owner confirmation with a validity period: `node scripts/ci/workers-plan.mjs attestation`
 *     finds the newest manual release run on main whose title says the operator confirmed Workers Free
 *     (input free_plan_confirmed = true, shown in the run name) AND that the owner approved in
 *     worker-production-approval (GitHub's approval record). Valid for ATTESTATION_DAYS after that approval.
 *     After that, the next manual release asks for the confirmation again (one tick of the input).
 *
 * The summary always says which source confirmed the plan, or that it was not confirmed.
 */
import { appendFileSync } from "node:fs";

export const ATTESTATION_DAYS = 30;
export const CONFIRMED_TITLE = "Workers Free confirmed by the operator";
const MANUAL_WORKFLOW = "deploy-online-worker.yml";
/** Only these states mean a subscription no longer bills (PR #171 verification F-1); any other or unknown state counts as active. */
const ENDED = new Set(["Cancelled", "Expired"]);

/** @param body the parsed JSON of GET /accounts/{id}/subscriptions */
export function billingVerdict(body) {
  if (!body || body.success !== true || !Array.isArray(body.result)) return { ok: false, reason: "the subscriptions list could not be read" };
  const workers = body.result.filter((s) => /WORKER/i.test(String(s?.rate_plan?.id ?? "")) && !ENDED.has(s?.state));
  if (workers.length) return { ok: false, reason: `a Workers subscription is active (${workers.map((s) => `${s.rate_plan.id}${s.state ? ` ${s.state}` : ""}`).join(", ")})` };
  const malformed = body.result.filter((s) => typeof s?.rate_plan?.id !== "string");
  if (malformed.length) return { ok: false, reason: "a subscription without a rate plan id (unknown shape)" };
  // F-3: list every rate plan so the owner can compare the first machine check with the dashboard
  const plans = body.result.map((s) => `${s.rate_plan.id}${s.state ? ` ${s.state}` : ""}`).join(", ") || "none";
  return { ok: true, reason: `no active Workers subscription among ${body.result.length} account subscription(s) (rate plans: ${plans})` };
}

/**
 * @param get  async (path) => GitHub API JSON under /repos/<repo>; throws on errors
 * @param now  ms epoch
 * @returns {{ ok: boolean, reason: string, run?: number, until?: string }}
 */
export async function attestation(get, now = Date.now(), currentRunId = 0) {
  try {
    const body = await get(`/actions/workflows/${MANUAL_WORKFLOW}/runs?branch=main&event=workflow_dispatch&per_page=50`);
    const since = now - ATTESTATION_DAYS * 86_400_000;
    for (const run of (body?.workflow_runs ?? []).slice().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))) {
      if (run.id === currentRunId || Date.parse(run.created_at) < since) continue;
      if (run.run_attempt !== 1 || run.path !== `.github/workflows/${MANUAL_WORKFLOW}` || !String(run.display_title ?? "").includes(CONFIRMED_TITLE)) continue;
      const approvals = await get(`/actions/runs/${run.id}/approvals`);
      const approval = (Array.isArray(approvals) ? approvals : []).find((a) => a?.state === "approved" && (a.environments ?? []).some((e) => e?.name === "worker-production-approval"));
      if (!approval) continue;
      const at = Date.parse(approval.created_at ?? run.created_at);
      if (!Number.isFinite(at) || at < since) continue;
      return { ok: true, run: run.id, until: new Date(at + ATTESTATION_DAYS * 86_400_000).toISOString(), reason: `confirmed by the operator in manual release run ${run.id}, approved ${new Date(at).toISOString()}` };
    }
    return { ok: false, reason: `no owner-approved Workers Free confirmation in the last ${ATTESTATION_DAYS} days` };
  } catch (error) {
    return { ok: false, reason: `the confirmation history could not be read (${error.message})` };
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const mode = process.argv[2];
  const summary = (lines) => {
    const text = ["### Workers Free (D-219)", "", ...lines, ""].join("\n");
    console.log(text);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + "\n");
  };
  const json = async (url, token) => {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(20_000) });
    return r.json().catch(() => null);
  };
  let verdict;
  if (mode === "billing") {
    const token = process.env.CLOUDFLARE_BILLING_READ_TOKEN ?? "", account = process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
    verdict = !token || !/^[0-9a-f]{32}$/.test(account)
      ? { ok: false, reason: "the read-only billing token or the account id is missing" }
      : billingVerdict(await json(`https://api.cloudflare.com/client/v4/accounts/${account}/subscriptions`, token).catch(() => null));
    summary([verdict.ok ? `- Machine-checked with Billing Read: ${verdict.reason}.` : `- **Not confirmed (machine check):** ${verdict.reason}. Nothing was written. Fix the plan or the token, or dispatch with free_plan_confirmed.`]);
  } else if (mode === "attestation") {
    const repo = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN ?? "";
    const get = async (path) => {
      const r = await fetch(`https://api.github.com/repos/${repo}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`GitHub ${r.status}`);
      return r.json();
    };
    verdict = await attestation(get, Date.now(), Number(process.env.GITHUB_RUN_ID ?? 0));
    summary([verdict.ok ? `- Operator confirmation still valid: ${verdict.reason} (valid until ${verdict.until}). Not machine-checked.` : `- **Not confirmed:** ${verdict.reason}. Dispatch with free_plan_confirmed after checking the Cloudflare dashboard.`]);
  } else {
    console.error("usage: workers-plan.mjs billing|attestation");
    process.exit(2);
  }
  process.exit(verdict.ok ? 0 : 1);
}
