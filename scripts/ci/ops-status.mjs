#!/usr/bin/env node
/**
 * D-215 (4-F): scheduled, credential-free operations status. Reads only public endpoints and this repository's
 * Actions history (GITHUB_TOKEN, actions:read); it never uses the Cloudflare production token and never writes.
 *
 * Checked: Worker health, sign-in/economy/login flags and the public feature switches, room usage, the live Pages
 * build against main, the latest main pipeline run, the latest automatic and manual release runs, and the release
 * lock (evidence only; reconciliation needs Cloudflare and happens in the release workflow).
 * Not checked here (needs credentials the owner has not granted to a scheduled job): see NOT_CHECKED.
 * Exit 1 when the live service fails its public checks or Pages cannot be read, so the run turns red.
 */
import { appendFileSync } from "node:fs";
import { AUTO_WORKFLOW, MANUAL_WORKFLOW, releaseLock } from "./worker-release-lock.mjs";
import { WORKER_URL, livePagesBuild, publicChecks, readJson } from "./worker-public-checks.mjs";

export const NOT_CHECKED = [
  "Active Worker version, traffic split, deployment history and rollback candidates: Cloudflare Workers Scripts Read. The production token has it, but only the release workflows may use it; a separate read-only token (or allowing this schedule to use the production Environment) is the owner's choice.",
  "Workers Free plan and paid billing state: Cloudflare Billing Read, which no token has. The owner confirms it in the dashboard.",
  "Error rate, request count and CPU usage: Cloudflare Account Analytics Read (GraphQL), which no token has.",
];

const repo = process.env.GITHUB_REPOSITORY;
const github = async (path) => {
  const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json" },
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status}`);
  return response.json();
};
const latest = async (workflow) => (await github(`/actions/workflows/${workflow}/runs?branch=main&per_page=1`))?.workflow_runs?.[0] ?? null;
const describe = (run) => (run ? `run ${run.id} \`${String(run.head_sha).slice(0, 12)}\` ${run.status === "completed" ? run.conclusion : run.status} (${run.created_at})` : "none");

const lines = ["### YachtLab operations status", ""];
let red = false;
const checks = await publicChecks();
if (checks.ok) lines.push("- Worker public checks: **ok** (health, sign-in, economy, Google login).");
else { red = true; lines.push(`- Worker public checks: **FAILED** (${checks.problems.join("; ")}).`); }
if (checks.features) {
  const flags = Object.entries(checks.features).filter(([, v]) => typeof v === "boolean").map(([k, v]) => `${k}=${v ? "on" : "off"}`);
  lines.push(`- Public feature switches: ${flags.join(", ") || "none reported"}`);
}
const usage = await readJson(WORKER_URL + "/usage");
lines.push(`- Room usage: ${usage ? `\`${JSON.stringify(usage).slice(0, 300)}\`` : "unreadable"}`);

// OPS-ALERTS-1: anomaly codes derived from the Worker's existing counters (public, codes only). A high alert turns the run red.
const ops = await readJson(WORKER_URL + "/api/ops/alerts");
if (!ops || typeof ops.status !== "string") lines.push("- Anomaly alerts: not available (endpoint not deployed or unreadable).");
else if (ops.status === "ok") lines.push("- Anomaly alerts: **none**.");
else {
  const list = Array.isArray(ops.alerts) ? ops.alerts : [];
  lines.push(`- Anomaly alerts: **${ops.status}** — ${list.map((x) => `${x.severity}:${x.code}`).join(", ") || "unavailable"}`);
  if (ops.status === "alert") red = true;
}

const pages = await livePagesBuild();
let mainSha = "";
try {
  mainSha = (await github("/commits/main"))?.sha ?? "";
} catch (error) {
  lines.push(`- main: unreadable (${error.message}).`);
}
if (!pages) { red = true; lines.push("- Live Pages build: **unreadable**."); }
else lines.push(`- Live Pages build: \`${pages}\`${mainSha ? (mainSha.startsWith(pages.split("-")[0]) ? " (main tip)" : ` (main is \`${mainSha.slice(0, 12)}\`: Pages is behind or still deploying)`) : ""}.`);

try {
  lines.push(`- Latest main pipeline: ${describe(await latest("deploy.yml"))}`);
  lines.push(`- Latest automatic release run: ${describe(await latest(AUTO_WORKFLOW))}`);
  lines.push(`- Latest manual release run: ${describe(await latest(MANUAL_WORKFLOW))}`);
  const lock = await releaseLock(github, 0);
  lines.push(lock.locked
    ? `- Release lock: **stopped** (${lock.evidence.map((e) => e.reason).join("; ")}). The next automatic run reconciles it when the active deployment is that run's own; otherwise one manual release is needed.`
    : `- Release lock: open (counted after run ${lock.recovery?.id ?? "none"}).`);
  lines.push(`- Last owner-approved manual release: ${lock.manual ? describe(lock.manual) : "none found"}`);
} catch (error) {
  lines.push(`- Actions history: unreadable (${error.message}).`);
}
lines.push("", "Not checked by this credential-free job:", ...NOT_CHECKED.map((t) => `- ${t}`), "");

const text = lines.join("\n");
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + "\n");
console.log(text);
if (red) process.exitCode = 1;
