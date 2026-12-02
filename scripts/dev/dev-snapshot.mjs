#!/usr/bin/env node
/**
 * DEV-DASHBOARD-1 (D-900): one machine-readable snapshot of the repository's EXISTING development records, read by the
 * admin console's 개발 현황 screens. It adds no status system of its own: every value is copied or derived by a stated
 * rule from
 *   docs/context/tasks/*.json          task records (docs/context/tasks/README.md)
 *   docs/context/MASTER-ROADMAP.md     roadmap tables (§0.5 snapshot first, then the older ID tables)
 *   docs/context/decisions/D-*.md      decisions since D-679 (older ones: docs/context/DECISIONS.md headings)
 *   tests/ui/layout/known-issues.json  VISUAL-QA-1 known layout defects (only when the file exists)
 * A value that no record states is `null` — never a guessed progress percentage or agent activity.
 *
 *   node scripts/dev/dev-snapshot.mjs            print the snapshot JSON
 *   node scripts/dev/dev-snapshot.mjs --write    write docs/context/_generated/dev-snapshot.json (Context sync does this)
 *
 * The file is public like the records it summarises (D-098): nothing private goes into a record, so nothing private is here.
 */
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SNAPSHOT_SCHEMA = "yachtlab-dev-snapshot-v1";
export const SNAPSHOT_PATH = "docs/context/_generated/dev-snapshot.json";
const ACTIVE = new Set(["planned", "in_progress", "blocked", "review"]);

/* ------------------------------------------------------------------ stage ------------------------------------------------------------------ */
/**
 * Pipeline stage of one task, from its own record only. `basis` says which field decided, so the screen can show it.
 * The live GitHub overlay (PR merged? CI? deployed?) is applied by the Worker and only ever moves a stage to what
 * GitHub itself reports.
 */
export const STAGES = ["plan", "research", "dev", "verify", "merge", "deploy", "live", "done", "abandoned"];
export function stageOf(r) {
  if (r.status === "abandoned") return { stage: "abandoned", basis: "status=abandoned" };
  const d = r.delivery;
  if (d?.deploy?.live_check === "pass") return { stage: "live", basis: "delivery.deploy.live_check=pass" };
  if (d?.deploy?.state === "deployed") return { stage: "deploy", basis: "delivery.deploy.state=deployed (운영 검증 미기록)" };
  if (r.status === "done") return { stage: "done", basis: "status=done (배포·운영 검증 기록 없음)" };
  if (d?.merge?.state === "merged") return { stage: "merge", basis: "delivery.merge.state=merged (배포 대기)" };
  if (d?.merge && ["ready", "auto_merge", "waiting"].includes(d.merge.state) && r.prs?.length) return { stage: "merge", basis: `delivery.merge.state=${d.merge.state}` };
  if (d?.verification && ["pending", "passed", "failed"].includes(d.verification.status) && r.prs?.length) return { stage: "verify", basis: `delivery.verification.status=${d.verification.status}` };
  if (r.status === "planned") return { stage: "plan", basis: "status=planned" };
  if (r.status === "review") return { stage: "verify", basis: "status=review" };
  if (!r.prs?.length && /연구|조사|비교|설계|리서치/.test(r.goal ?? "")) return { stage: "research", basis: "PR 없음 + 목표 문구(추정)" };
  return { stage: "dev", basis: r.prs?.length ? "status=in_progress, PR 있음" : "status=in_progress" };
}

/* ------------------------------------------------------------------ OWNER to-do ------------------------------------------------------------------ */
export const OWNER_CATEGORIES = [
  ["worker", "Worker 배포 승인", /Worker.{0,12}(승인|배포)|수동 배포|worker-production-approval/i],
  ["admin-auth", "관리자 인증 확인", /패스키|관리자 (화면|로그인|버튼)|원장 대조/],
  ["device", "실기기 검증", /실기기|휴대폰|태블릿|iPhone|Safari|S21|Android/i],
  ["external", "외부 서비스·시크릿 설정", /시크릿|secret|토큰|token|LAB_KEY|Cloudflare|도메인|소유권|인증 태그|개발자 계정|네이버|Search Console|Gmail/i],
  ["legal", "법률·사업 절차", /법률|사업자|등급|처리방침|게임물|실명|LEGAL|통신판매/],
  ["decision", "디자인·제품 정책 결정", /결정|정책|디자인|채택|보상|가격|활성화|확정/],
];
export function ownerCategory(text) {
  for (const [id, , re] of OWNER_CATEGORIES) if (re.test(text)) return id;
  return "other";
}
const norm = (s) => String(s).replace(/\s+/g, " ").replace(/[“”"'`]/g, "").trim().toLowerCase();

/** Records → OWNER actions. One item per (task, action text); identical text from several sources collapses to one. */
export function ownerTodos(tasks, roadmapRows) {
  const items = new Map();
  const add = (it) => {
    const key = it.category + "|" + norm(it.action).slice(0, 80);
    const prev = items.get(key);
    if (prev) { prev.sources = [...new Set([...prev.sources, ...it.sources])]; prev.tasks = [...new Set([...prev.tasks, ...it.tasks])]; if (it.state === "now") prev.state = "now"; return; }
    items.set(key, it);
  };
  for (const t of tasks) {
    if (!ACTIVE.has(t.status)) continue;
    const w = t.wait;
    if (w?.kind === "user_action") add({ state: "now", category: ownerCategory(w.action + " " + w.detail), action: w.action, detail: w.detail, tasks: [t.id], sources: [`tasks/${t.id}.json wait`], since: w.since ?? null });
    for (const a of t.approvals ?? []) {
      if (a.state !== "pending") continue;
      add({ state: w?.kind === "user_action" ? "now" : "prep", category: ownerCategory(a.item), action: a.item, detail: a.ref ?? null, tasks: [t.id], sources: [`tasks/${t.id}.json approvals`], since: null });
    }
  }
  for (const r of roadmapRows) {
    // only the newest sync snapshot (§0.5): the older ID tables are dated and list items that are long done
    if (!r.section.startsWith("0.5")) continue;
    const o = r.ownerNeeded;
    if (!o || /^(없음|—|-|\s*)$/.test(o)) continue;
    // ⑨ = OWNER 조작 대기 (MASTER-ROADMAP §0.5 class); other rows list what the OWNER will need later → 준비 대기
    add({ state: /⑨/.test(r.class ?? "") ? "now" : "prep", category: ownerCategory(o), action: o.replace(/^●\s*/, ""), detail: r.title, tasks: [], sources: ["MASTER-ROADMAP §" + r.section], since: null });
  }
  const done = [];
  for (const t of tasks) for (const a of t.approvals ?? []) if (a.state === "approved" && a.ref && /OWNER|승인/.test(a.item + (a.ref ?? ""))) done.push({ task: t.id, item: a.item, ref: a.ref, at: t.updated_at });
  done.sort((a, b) => (a.at < b.at ? 1 : -1));
  return { open: [...items.values()].sort((a, b) => (a.state === b.state ? 0 : a.state === "now" ? -1 : 1)), doneRecent: done.slice(0, 12) };
}

/* ------------------------------------------------------------------ MASTER-ROADMAP parsing ------------------------------------------------------------------ */
const cells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
// e-mail addresses are masked even when a document names one (the snapshot is a summary, not a contact list)
const stripMd = (s) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[`*]/g, "").replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[이메일]").trim();
/** Normalised roadmap rows. Table kinds are recognised by their header cells; unknown tables are skipped, never guessed. */
export function parseRoadmap(md) {
  const rows = [];
  let section = "", header = null;
  for (const line of md.split("\n")) {
    const h = /^#{2,4}\s+(\S+)/.exec(line);
    if (h) { section = h[1].replace(/\.$/, ""); header = null; continue; }
    if (!line.startsWith("|")) { header = null; continue; }
    const c = cells(line);
    if (/^-+$/.test(c[0].replace(/[:\s]/g, ""))) continue;
    if (!header) { header = c; continue; }
    const row = Object.fromEntries(header.map((k, i) => [k, stripMd(c[i] ?? "").slice(0, 280)]));
    if (header.includes("ID") && header.includes("목표")) {
      rows.push({ section, id: row.ID, title: row["목표"], class: null, status: row["상태"], priority: row["우선"], deps: row["의존"], current: row["현황·기존 자산"] ?? row["현황(결과·검증·배포)"] ?? "", next: row["다음·미해결"] ?? row["다음"] ?? "", ownerNeeded: row["승인"] === "●" ? "● 실행·활성화 승인" : null });
    } else if (header.includes("트랙") && header.includes("분류") && header.includes("완료 조건")) {
      rows.push({ section, id: null, title: row["트랙"], class: row["분류"], status: row["현재 상태"], priority: row["우선"], deps: row["의존"], current: row["현재 상태"], next: row["완료 조건"], ownerNeeded: /⑨/.test(row["분류"]) ? "● " + row["완료 조건"] : null });
    } else if (header.includes("트랙") && header.includes("분류") && header.includes("OWNER 필요")) {
      rows.push({ section, id: null, title: row["트랙"], class: row["분류"], status: row["현재 상태"], priority: null, deps: null, current: row["현재 상태"], next: row["다음 실행 작업"], ownerNeeded: row["OWNER 필요"] });
    }
  }
  return rows;
}

/* ------------------------------------------------------------------ decisions ------------------------------------------------------------------ */
export function readDecisions(root) {
  const out = [];
  const dir = path.join(root, "docs/context/decisions");
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) {
      const m = /^D-(\d+)\.md$/.exec(f);
      if (!m) continue;
      const first = readFileSync(path.join(dir, f), "utf8").split("\n")[0];
      out.push({ n: Number(m[1]), id: "D-" + m[1], title: stripMd(first.replace(/^##\s*D-\d+\.\s*/, "")).slice(0, 160), file: `docs/context/decisions/${f}` });
    }
  }
  const legacy = path.join(root, "docs/context/DECISIONS.md");
  let legacyCount = 0;
  if (existsSync(legacy)) {
    for (const line of readFileSync(legacy, "utf8").split("\n")) {
      const m = /^##\s*D-(\d+)\.\s*(.*)/.exec(line);
      if (!m) continue;
      legacyCount++;
      out.push({ n: Number(m[1]), id: "D-" + m[1], title: stripMd(m[2]).slice(0, 160), file: "docs/context/DECISIONS.md" });
    }
  }
  out.sort((a, b) => b.n - a.n);
  return { total: out.length, latest: out.slice(0, 40), legacyCount };
}

/* ------------------------------------------------------------------ build ------------------------------------------------------------------ */
const cut = (s, n) => (typeof s === "string" && s.length > n ? s.slice(0, n - 1) + "…" : s ?? null);
const slim = (r) => {
  const st = stageOf(r);
  const d = r.delivery ?? null;
  return {
    id: r.id, goal: cut(r.goal, 240), cycle: r.cycle, track: r.track, status: r.status, stage: st.stage, stageBasis: st.basis,
    priority: d?.priority ?? null, risk: d?.risk ?? r.model_assignment?.risk ?? null,
    thread: r.thread, branch: r.branch, prs: r.prs ?? [], head: r.head ?? null, updatedAt: r.updated_at,
    lastStep: cut(r.last_success_step, 200), nextStep: cut(r.next_steps?.[0] ?? null, 240),
    remaining: (r.remaining ?? []).length, remainingFirst: (r.remaining ?? []).slice(0, 3).map((x) => cut(x, 160)),
    dependsOn: r.depends_on ?? [],
    wait: r.wait ? { kind: r.wait.kind, detail: cut(r.wait.detail, 240), action: cut(r.wait.action ?? null, 300), since: r.wait.since ?? null } : null, blockedBy: r.blocked_by ?? null,
    verification: d?.verification ? { status: d.verification.status, sha: d.verification.sha ?? null } : null,
    merge: d?.merge ? { state: d.merge.state, blockedBy: d.merge.blocked_by ?? null } : null,
    deploy: d?.deploy ? { path: d.deploy.path, state: d.deploy.state, liveCheck: d.deploy.live_check ?? null, blockedBy: d.deploy.blocked_by ?? null } : null,
    approvals: (r.approvals ?? []).filter((a) => a.state !== "not_needed").map((a) => ({ item: cut(a.item, 160), state: a.state })),
    tests: { pass: (r.tests ?? []).filter((t) => t.result === "pass").length, fail: (r.tests ?? []).filter((t) => t.result === "fail").length, total: (r.tests ?? []).length },
    agent: r.model_assignment ? { tier: r.model_assignment.tier, model: r.model_assignment.model, effort: r.model_assignment.effort, verified: r.model_assignment.verified } : null,
    milestone: r.milestone ?? null, targetDate: r.target_date ?? null,
    decisions: (r.decisions ?? []).map((x) => x.what.slice(0, 100)).slice(0, 4),
  };
};

export function buildSnapshot(root = process.cwd()) {
  const dir = path.join(root, "docs/context/tasks");
  const records = !existsSync(dir) ? [] : readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")));
  const tasks = records.map(slim);
  const roadmapFile = path.join(root, "docs/context/MASTER-ROADMAP.md");
  const roadmap = existsSync(roadmapFile) ? parseRoadmap(readFileSync(roadmapFile, "utf8")) : [];
  const issuesFile = path.join(root, "tests/ui/layout/known-issues.json");
  let quality = null;
  if (existsSync(issuesFile)) {
    const k = JSON.parse(readFileSync(issuesFile, "utf8"));
    const byRule = {};
    const byOwner = {};
    let scenarios = 0;
    for (const [, rules] of Object.entries(k.scenarios ?? {})) { scenarios++; for (const ru of rules) { byRule[ru] = (byRule[ru] ?? 0) + 1; const o = k.owners?.[ru] ?? "미지정"; byOwner[o] = (byOwner[o] ?? 0) + 1; } }
    quality = { source: "tests/ui/layout/known-issues.json (VISUAL-QA-1)", scenarios, byRule, byOwner, owners: k.owners ?? {} };
  }
  const counts = {};
  for (const t of tasks) counts[t.stage] = (counts[t.stage] ?? 0) + 1;
  return {
    schema: SNAPSHOT_SCHEMA,
    // no clock and no commit here: the file only changes when a record changes, so Context sync does not churn
    counts: { tasks: tasks.length, active: tasks.filter((t) => ACTIVE.has(t.status)).length, byStage: counts },
    tasks,
    roadmap,
    owner: ownerTodos(records, roadmap),
    decisions: readDecisions(root),
    quality,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.cwd();
  const json = JSON.stringify(buildSnapshot(root), null, 1) + "\n";
  if (process.argv.includes("--write")) {
    const file = path.join(root, SNAPSHOT_PATH);
    mkdirSync(path.dirname(file), { recursive: true });
    const prev = existsSync(file) ? readFileSync(file, "utf8") : null;
    if (prev !== json) { writeFileSync(file, json); console.log("CONTEXT_UPDATED " + SNAPSHOT_PATH); } else console.log("CONTEXT_UNCHANGED " + SNAPSHOT_PATH);
  } else process.stdout.write(json);
}
