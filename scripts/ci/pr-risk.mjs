#!/usr/bin/env node
/**
 * PR risk class for the delivery path (DEVOPS-5, D-670). Prints `risk=<low|medium|high>` and the reasons.
 *
 * It decides how much INDEPENDENT VERIFICATION a PR needs before it may merge. It never lowers what CI runs:
 * scripts/ci/classify-changes.mjs (the release-control file) and scripts/ci/impact.mjs keep deciding the test scope.
 *
 * Inputs are the changed files WITH their patches (GitHub `GET /pulls/{n}/files`), because the class is set by what
 * changed, not by the title or only by the file name:
 *   - path level from impact.mjs (0 docs · 1 style · 2 feature · 3 core game/online · 4 auth/security/economy/deploy)
 *   - a source file whose changed lines are only comments or whitespace counts as no behaviour change
 *   - changed lines in worker code that touch payouts, wallets, sessions, credentials or destructive storage raise to high
 *   - unknown paths and a missing patch (GitHub omits big diffs) are never treated as low
 *
 *   low    docs, wording, pure style/asset, comment/whitespace-only, tests-only
 *   medium ordinary features, game UI/animation, mobile, ordinary server code, stats/admin UI
 *   high   auth, permissions, admin writes, personal data, payouts/economy policy, abuse, payments, server-authoritative
 *          state, migrations/deletion, deploy and CI controls
 *
 * Usage: node scripts/ci/pr-risk.mjs <files.json | -> [--json]   (files.json = array of {filename, patch?, status?})
 */
import { readFileSync } from "node:fs";
import { impact } from "./impact.mjs";

export const RISKS = ["low", "medium", "high"];
const rank = (r) => RISKS.indexOf(r);
const max = (a, b) => (rank(a) >= rank(b) ? a : b);

/** Changed-line content that makes worker/server code high risk whatever its path (payouts, identity, destructive storage). */
export const HIGH_CONTENT = /\b(grant|payout|reward|wallet|ledger|coins?|passkey|webauthn|oidc|oauth|session|token|secret|password|credential|isAdmin|adminWrite|DELETE\s+FROM|DROP\s+TABLE|deleteAll|new_classes|deleted_classes|renamed_classes|migrations?)\b/i;
/** Paths that are always high whatever the diff says: deploy trust boundary, approvals, dependencies. */
export const HIGH_PATHS = /^(\.github\/|scripts\/ci\/|docs\/operations\/policy-approvals\.json$|worker\/wrangler\.toml$|package(-lock)?\.json$|harness\/|scripts\/harness\/|\.claude\/|AGENTS\.md$|CLAUDE\.md$)/;
// HARNESS-ENGINEERING-1 (D-1340): the automation's own rules (harness/, scripts/harness/, .claude/, AGENTS.md, CLAUDE.md)
// are trust-boundary files too. An agent that edits its own policy needs an independent verifier; harness/policy.json
// (protectedPaths) lists the same set for the engine.

const COMMENT_ONLY = /^\s*(\/\/|\/\*|\*\/?(\s|$))/; // code and CSS block/line comments (not `#id` selectors)

/** Added/removed lines of a unified-diff patch (without the +/- marker and file headers). */
export function changedLines(patch) {
  return String(patch ?? "").split("\n").filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l)).map((l) => l.slice(1));
}

/** True when every changed line is blank or a comment: the file's behaviour cannot have changed. */
export function isNoBehaviourChange(file) {
  if (typeof file.patch !== "string" || !file.patch) return false; // unknown diff ⇒ not low
  if (!/\.(m?[jt]sx?|css)$/i.test(file.filename)) return false; // comment syntax is only known for code and CSS
  return changedLines(file.patch).every((l) => !l.trim() || COMMENT_ONLY.test(l));
}

const isDocPath = (p) => (/^docs\//.test(p) && p !== "docs/operations/policy-approvals.json") || (/\.md$/i.test(p) && !/^(src|public|worker|server)\//.test(p));
const isStyleAsset = (p) => /\.(css|svg|png|webp|jpe?g|woff2?|ico)$/i.test(p);
const isTestOnly = (p) => /^tests\//.test(p);

/**
 * @param {{filename: string, patch?: string, status?: string}[]} files
 * @returns {{risk: "low"|"medium"|"high", reasons: string[], files: number, workerInput: boolean, level: number}}
 */
export function classifyRisk(files) {
  const list = (files ?? []).filter((f) => f && typeof f.filename === "string");
  if (list.length === 0) return { risk: "high", reasons: ["변경 목록을 읽지 못함(빈 목록은 높음으로 처리)"], files: 0, workerInput: false, level: 4 };
  const reasons = [];
  let risk = "low";
  const raise = (r, why) => { if (rank(r) > rank(risk)) risk = r; if (!reasons.includes(why)) reasons.push(why); };
  // Path levels only for files that can change behaviour; docs, styles, tests and comment-only edits are judged above.
  const behaviour = list.filter((f) => HIGH_PATHS.test(f.filename) || !(isDocPath(f.filename) || isStyleAsset(f.filename) || isTestOnly(f.filename) || isNoBehaviourChange(f)));
  const imp = behaviour.length ? impact(behaviour.map((f) => f.filename), []) : { level: 0, domains: new Set(), unmapped: [] };
  if (imp.level >= 4) raise("high", `경로 위험도 4(${[...imp.domains].filter((d) => ["deploy-ci", "build-config", "auth-admin", "economy"].includes(d)).join(", ") || "인증·경제·배포"})`);
  for (const f of list) {
    const p = f.filename;
    if (HIGH_PATHS.test(p)) { raise("high", `신뢰 경계 파일: ${p}`); continue; }
    if (f.status === "removed" && /^(worker|server)\//.test(p)) raise("high", `서버 파일 삭제: ${p}`);
    if (isDocPath(p) || isStyleAsset(p) || isTestOnly(p)) {
      if (isStyleAsset(p) && /^src\//.test(p)) raise("low", `스타일·자원: ${p}`);
      continue;
    }
    if (isNoBehaviourChange(f)) { reasons.includes("주석·공백만 바뀐 파일 있음") || reasons.push("주석·공백만 바뀐 파일 있음"); continue; }
    if (typeof f.patch !== "string") { raise("medium", `차이를 읽지 못해 낮음으로 보지 않음: ${p}`); }
    if (/^(worker|server)\//.test(p) && changedLines(f.patch).some((l) => !COMMENT_ONLY.test(l) && HIGH_CONTENT.test(l))) raise("high", `서버 코드의 지급·인증·삭제 관련 줄 변경: ${p}`);
    else raise("medium", `동작 변경: ${p}`);
  }
  // Levels from impact.mjs for the remaining (non-doc, non-style) paths: core game/online is at least medium.
  if (imp.level >= 2 && rank(risk) < rank("medium")) raise("medium", `경로 위험도 ${imp.level}`);
  if (imp.unmapped.length && rank(risk) < rank("medium")) raise("medium", `분류 규칙에 없는 경로: ${imp.unmapped[0]}`);
  const workerInput = list.some((f) => /^worker\//.test(f.filename));
  if (risk === "low" && reasons.length === 0) reasons.push("문서·스타일·시험 전용");
  return { risk, reasons, files: list.length, workerInput, level: imp.level };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let files = [];
  try { files = JSON.parse(readFileSync(process.argv[2] && process.argv[2] !== "-" ? process.argv[2] : 0, "utf8")); } catch { files = []; }
  const r = classifyRisk(files);
  if (process.argv.includes("--json")) console.log(JSON.stringify(r));
  else { console.log(`risk=${r.risk}`); console.log(`worker_input=${r.workerInput}`); for (const why of r.reasons) console.log(`reason=${why}`); }
}
