#!/usr/bin/env node
/**
 * Start-of-work brief (HARNESS-ENGINEERING-1, D-1340). Prints what every new or resumed thread must know before it
 * acts, from the repository itself (the single source), so the permanent principles cannot be forgotten:
 *   principles · active task records and who owns which branch · open incidents · where to look next
 *
 *   node scripts/harness/start.mjs                  full brief (offline)
 *   node scripts/harness/start.mjs --compact        short principles and no task list (AGENTS.md §16 already loads the full text)
 *   node scripts/harness/start.mjs --overlap a b    also list open PRs that touch the same files (needs `gh`)
 *   node scripts/harness/start.mjs --remote         also run task-state remote (needs a fetched checkout)
 *   node scripts/harness/start.mjs --principles     only the principles, as Markdown (used to refresh AGENTS.md)
 *
 * It is wired as the SessionStart hook where hooks run, and as the first step of the harness-start skill where they do
 * not (cloud threads inside a Project).
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPolicy } from "./engine.mjs";
import { auditWaits, summarizeAudit } from "./access.mjs";
import { summarizeJudgments } from "./judgment.mjs";
import { decide as decideArt, readReviews } from "../gfx/critic.mjs";
import { coverage as shardCoverage, readMeasured } from "../ci/shard-health.mjs";
import { readTimings, specFiles } from "../ci/shard-plan.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const ACTIVE = new Set(["planned", "in_progress", "blocked", "review"]);

export function principlesMarkdown(policy = loadPolicy()) {
  return policy.principles.map((p, i) => `${i + 1}. \`${p.id}\` — ${p.text}`).join("\n");
}

export function readTasks(dir = path.join(ROOT, "docs/context/tasks")) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    try { out.push(JSON.parse(readFileSync(path.join(dir, f), "utf8"))); } catch { /* the task-state check reports malformed records */ }
  }
  return out;
}

export function readIncidents(file = path.join(ROOT, "docs/harness/incidents.jsonl")) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

const sh = (cmd, args) => { try { return execFileSync(cmd, args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60000 }); } catch { return null; } };

/** Open PRs whose changed files overlap `files` (best effort, needs gh). */
export function overlappingPrs(files, repo = process.env.GITHUB_REPOSITORY || "oyueo-mm/YachtLab") {
  const list = sh("gh", ["api", `repos/${repo}/pulls?state=open&per_page=50`, "--jq", ".[] | [.number, .head.ref, .draft, .title] | @tsv"]);
  if (list === null) return null;
  const want = new Set(files);
  const hits = [];
  for (const line of list.split("\n").filter(Boolean)) {
    const [num, ref, draft, title] = line.split("\t");
    const fl = sh("gh", ["api", `repos/${repo}/pulls/${num}/files?per_page=100`, "--jq", ".[].filename"]);
    if (fl === null) continue;
    const shared = fl.split("\n").filter((f) => want.has(f));
    if (shared.length) hits.push({ number: Number(num), branch: ref, draft: draft === "true", title, shared });
  }
  return hits;
}

/** D-1344: point git at .githooks (pre-commit/pre-push guard). Returns a status line; never touches user.name/email. */
export function installGitGuard() {
  if (!existsSync(path.join(ROOT, ".githooks"))) return null;
  const cur = sh("git", ["config", "--get", "core.hooksPath"])?.trim();
  if (cur === ".githooks") return "git 가드 설치됨(.githooks: 비밀 값·main push·force push 차단)";
  return sh("git", ["config", "core.hooksPath", ".githooks"]) !== null ? "git 가드 설치함(.githooks)" : "git 가드 설치 실패";
}

export function brief({ compact = false, hook = false, overlap = null, remote = false } = {}) {
  const policy = loadPolicy();
  const L = [];
  L.push("## YachtLab 하네스 브리핑 (작업 시작 전 필독, 원본: harness/policy.json · AGENTS.md §16)");
  L.push("영구 원칙:");
  for (const p of policy.principles) L.push(`- ${p.id}: ${compact ? p.short : p.text}`);
  L.push("");
  L.push("행동 판정: node scripts/harness/policy.mjs command '<명령>' | edit <경로> | pr <번호>   (low=자동, medium=독립 검증 뒤 진행, high=필수 승인 준수)");
  L.push("브라우저 관리 작업은 OWNER에게 안내하기 전에 Claude in Chrome(skill chrome-admin-task)으로 처리한다. 비밀 값 입력·로그인·보안 인증만 OWNER 몫.");
  const branch = sh("git", ["branch", "--show-current"])?.trim();
  const tasks = readTasks().filter((t) => ACTIVE.has(t.status));
  const mine = branch ? tasks.filter((t) => t.branch === branch) : [];
  L.push("");
  L.push(`현재 브랜치: ${branch || "?"}${mine.length ? ` · 작업 기록 ${mine.map((t) => t.id).join(", ")}` : " · 이 브랜치의 작업 기록 없음(docs/context/tasks/<ID>.json 만들기)"}`);
  L.push(`진행 중 작업 기록 ${tasks.length}건(이 체크아웃 기준). 전체 원격 대조: node scripts/context/task-state.mjs remote · 재개: task-state.mjs resume <ID>`);
  if (!compact) {
    for (const t of tasks.slice(0, 25)) L.push(`  - ${t.id} [${t.status}] ${t.branch ?? "-"} PR ${((t.prs ?? []).join(",")) || "-"}`);
    if (tasks.length > 25) L.push(`  … ${tasks.length - 25}건 더(task-state.mjs list)`);
  }
  const open = readIncidents().filter((i) => i.status === "open");
  L.push(`열린 하네스 사건 ${open.length}건` + (open.length ? `: ${open.slice(0, 5).map((i) => `${i.id} ${i.category}`).join(", ")}` : "") + " · 기록: node scripts/harness/incident.mjs add …");
  try {
    // D-1532 (H-018): OWNER waits that were not needed, left nothing else lined up, or are stale. Detection only; the fix is in the record.
    const waits = auditWaits(tasks, { policy });
    if (waits.length) {
      const c = summarizeAudit(waits);
      L.push(`OWNER 대기 점검: ${c.flagged}건 (불필요한 승인 ${c.unneeded_approval} · 이어갈 작업 없음 ${c.no_continuation} · 오래됨 ${c.stale})` + ` · ${waits.slice(0, 4).map((w) => `${w.id}[${w.flags.join("/")}]`).join(", ")} · 상세: node scripts/harness/policy.mjs access audit`);
    }
  } catch { /* the brief never fails on a side check */ }
  try {
    // D-1538 (H-021): judgments written before an "impossible"/hand-to-OWNER call; flag the ones that would not survive a re-check.
    const j = summarizeJudgments(readTasks(), { policy });
    L.push(`판단 점검: 기록 ${j.judgments}건 · 불가능 판단 ${j.infeasible}건 중 중단 근거로 건전한 것 ${j.may_stop}건` + (j.flagged.length ? ` · 재검토 필요 ${j.flagged.slice(0, 3).map((f) => `${f.task}/${f.judgment ?? "?"}[${f.codes.join("/")}]`).join(", ")}` : "") + " · 불가능·OWNER 요청 전: policy.mjs judgment template → check");
  } catch { /* the brief never fails on a side check */ }
  try {
    // CI shard time table (DEVOPS-7, D-1207): offline coverage/age check so a stale table is seen at the start of every thread
    const c = shardCoverage(specFiles(), readTimings(), readMeasured());
    L.push(`CI 샤드 시간표: spec ${c.files}개 중 ${c.covered}개 등록${c.ageDays !== null ? `, 측정 ${c.ageDays}일 전` : ""}` + (c.refresh ? ` · 갱신 필요(${c.reasons.join("; ")}): node scripts/ci/shard-health.mjs refresh --apply 를 다음 제품 PR에 묶는다` : " · 정상") + " · 전후 비교: node scripts/ci/shard-health.mjs check|compare");
  } catch { /* the brief never fails on a side check */ }
  try {
    // D-1720: graphics work whose independent visual review has not passed yet, so a thread does not call it done or keep tuning values
    const open = readReviews().map((d) => ({ work: d.work, ...decideArt(d.records) })).filter((d) => d.next !== "pass");
    L.push(`그래픽 평가: 통과 전 ${open.length}건` + (open.length ? `(${open.slice(0, 6).map((d) => `${d.work}: ${d.next}`).join(", ")})` : "") + " · 그래픽 작업 전: artwork-craft skill, 평가·기록: node scripts/gfx/critic.mjs pack|record|status");
  } catch { /* the brief never fails on a side check */ }
  L.push("읽을 곳: CONTEXT.md → docs/context/STATUS.md → POLICIES.md(결정 번호 예약 §3) → LESSONS.md · 하네스 문서 docs/operations/HARNESS-ENGINEERING-1.md");
  if (remote) { const r = sh("node", ["scripts/context/task-state.mjs", "remote"]); L.push("", r ?? "(task-state remote 실행 실패: git fetch 필요)"); }
  if (overlap?.length) {
    const hits = overlappingPrs(overlap);
    L.push("", hits === null ? "열린 PR 겹침 조회 실패(gh 없음)" : hits.length ? "겹치는 열린 PR(조율 필요):" : "겹치는 열린 PR 없음");
    for (const h of hits ?? []) L.push(`  - #${h.number} ${h.branch}${h.draft ? " (draft)" : ""}: ${h.shared.join(", ")}`);
  }
  if (hook) L.push("", "(이 브리핑은 SessionStart Hook 출력. Project 스레드에서는 Hook이 돌지 않으니 harness-start skill로 같은 명령을 직접 실행한다.)");
  return L.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2);
  if (a.includes("--principles")) console.log(principlesMarkdown());
  else {
    const i = a.indexOf("--overlap");
    const g = installGitGuard();
    if (g) console.log(g);
    console.log(brief({ compact: a.includes("--compact"), overlap: i >= 0 ? a.slice(i + 1).filter((x) => !x.startsWith("--")) : null, remote: a.includes("--remote") }));
  }
}
