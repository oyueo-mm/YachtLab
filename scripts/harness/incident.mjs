#!/usr/bin/env node
/**
 * Harness incident log (HARNESS-ENGINEERING-1, D-1340, task §8). One JSON line per event that should not have needed a
 * human or should not have happened twice, so the cause is classified and the fix is a document, test, script, hook or
 * policy, not a reminder. Log: docs/harness/incidents.jsonl (public repository: no secrets, no personal data).
 *
 *   node scripts/harness/incident.mjs add --track ART-PIPELINE-1 --category chrome_first_missed --cause policy \
 *        --summary "..." [--preventable true|false] [--owner-minutes N] [--fix "..."] [--status open|mitigated|structural] [--ref ...]
 *   node scripts/harness/incident.mjs report          counts by category/cause, preventable share, open items
 *   node scripts/harness/incident.mjs check           validate the log (CI)
 *
 * Self-improvement may add documents, tests, scripts, hooks and policy rules. It may NOT widen permissions or loosen
 * rules: those need the OWNER (gate `permission-expansion` / `policy-weakening`, see engine.mjs).
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadPolicy } from "./engine.mjs";

export const LOG = fileURLToPath(new URL("../../docs/harness/incidents.jsonl", import.meta.url));
export const STATUSES = ["open", "mitigated", "structural"];
const SECRETISH = [/\bgh[pousr]_[A-Za-z0-9]{20,}/, /\bgithub_pat_[A-Za-z0-9_]{20,}/, /\bsk-[A-Za-z0-9-]{20,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\/mnt\/project-files\/private/i];

export function validate(rec, policy = loadPolicy(), prevIds = new Set()) {
  const p = [];
  if (!/^H-\d{3,}$/.test(rec.id ?? "")) p.push("id must look like H-001");
  if (prevIds.has(rec.id)) p.push(`duplicate id ${rec.id}`);
  if (!/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/.test(rec.at ?? "")) p.push("at must be YYYY-MM-DD or ISO UTC");
  if (!rec.track || typeof rec.track !== "string") p.push("track required");
  if (!(rec.category in policy.incidentCategories)) p.push(`category must be one of ${Object.keys(policy.incidentCategories).join(", ")}`);
  if (!(rec.cause in policy.incidentCauses)) p.push(`cause must be one of ${Object.keys(policy.incidentCauses).join(", ")}`);
  if (typeof rec.preventable !== "boolean") p.push("preventable must be true or false");
  if (rec.owner_minutes !== null && !(typeof rec.owner_minutes === "number" && rec.owner_minutes >= 0)) p.push("owner_minutes must be a number or null (null = 미측정)");
  if (typeof rec.summary !== "string" || rec.summary.trim().length < 10) p.push("summary required");
  if (!STATUSES.includes(rec.status)) p.push(`status must be one of ${STATUSES.join(", ")}`);
  if (rec.status !== "open" && !(typeof rec.fix === "string" && rec.fix.trim())) p.push("a mitigated/structural incident needs fix");
  for (const v of Object.values(rec)) if (typeof v === "string" && SECRETISH.some((x) => x.test(v))) p.push("looks like a secret or private path: the repository is public");
  return p;
}

export function readLog(file = LOG) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split("\n").filter(Boolean).map((l, i) => { try { return JSON.parse(l); } catch { return { __bad: i + 1 }; } });
}

export function summarize(records) {
  const by = (k) => records.reduce((m, r) => ((m[r[k]] = (m[r[k]] ?? 0) + 1), m), {});
  const minutes = records.map((r) => r.owner_minutes).filter((x) => typeof x === "number");
  return {
    total: records.length,
    by_category: by("category"),
    by_cause: by("cause"),
    by_status: by("status"),
    preventable: records.filter((r) => r.preventable).length,
    non_preventable: records.filter((r) => !r.preventable).length,
    owner_minutes_known: minutes.length,
    owner_minutes_sum: minutes.reduce((a, b) => a + b, 0),
    open: records.filter((r) => r.status === "open").map((r) => r.id),
  };
}

function arg(a, name) { const i = a.indexOf(name); return i >= 0 ? a[i + 1] : undefined; }

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...a] = process.argv.slice(2);
  const policy = loadPolicy();
  const log = readLog();
  if (cmd === "add") {
    const next = `H-${String(Math.max(0, ...log.map((r) => Number(String(r.id).slice(2)) || 0)) + 1).padStart(3, "0")}`;
    const rec = {
      id: next, at: arg(a, "--at") ?? new Date().toISOString().replace(/\.\d+Z$/, "Z"), track: arg(a, "--track"),
      category: arg(a, "--category"), cause: arg(a, "--cause"), preventable: arg(a, "--preventable") !== "false",
      owner_minutes: arg(a, "--owner-minutes") === undefined ? null : Number(arg(a, "--owner-minutes")),
      summary: arg(a, "--summary"), fix: arg(a, "--fix") ?? null, status: arg(a, "--status") ?? "open", ref: arg(a, "--ref") ?? null,
    };
    const problems = validate(rec, policy, new Set(log.map((r) => r.id)));
    if (problems.length) { console.error(problems.map((x) => `- ${x}`).join("\n")); process.exit(1); }
    appendFileSync(LOG, JSON.stringify(rec) + "\n");
    console.log(`${rec.id} 기록(${rec.category}/${rec.cause}). 다음: 재발 방지(문서·시험·스크립트·Hook·정책)를 만들고 status를 mitigated/structural로 바꾸는 후속 기록을 남긴다.`);
  } else if (cmd === "report") {
    console.log(JSON.stringify(summarize(log), null, 2));
  } else if (cmd === "check") {
    const seen = new Set(); let bad = 0;
    log.forEach((r, i) => { const p = r.__bad ? ["not valid JSON"] : validate(r, policy, seen); if (r.id) seen.add(r.id); if (p.length) { bad++; console.error(`line ${i + 1}: ${p.join("; ")}`); } });
    console.log(bad ? `${bad} invalid` : `incidents ok (${log.length})`);
    process.exit(bad ? 1 : 0);
  } else { console.error("usage: incident.mjs add|report|check"); process.exit(2); }
}
