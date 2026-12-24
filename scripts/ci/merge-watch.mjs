#!/usr/bin/env node
/**
 * Merge queue helper for agents and the scheduled report (DEVOPS-5, D-671~D-674).
 *
 *   report [--stale-min N]   every open PR: ready / waiting / blocked with concrete codes, plus PRs that have waited
 *                            longer than N minutes (default 30) since they became mergeable on their own merits
 *   enable <pr>              turn on GitHub auto-merge (merge commit) once the PR has no blocker and only
 *                            self-resolving waits (CI running, branch behind). Needs a current verification record
 *                            when the risk class asks for one. DEVOPS-10: auto-merge is only armed for screen-only PRs (strict main
 *                            is off, so GitHub would otherwise merge a PR untested with the latest main); a ready PR is merged here.
 *   update-branch <pr>       merge main into the PR branch with the caller's own identity so CI re-runs (a push made
 *                            with the Actions GITHUB_TOKEN does not start workflows, so the scheduled job never does this)
 *   guard <pr>               (used by merge-guard.yml) disable auto-merge when the PR no longer meets the rules
 *   plan [--json]            DEVOPS-6: who must act on each open PR (cause) and the order verified PRs should go
 *                            through the strict main ruleset; exactly one PR is "current" (see merge-queue.mjs)
 *                            OWNER-gated PRs (only an OWNER approval missing) go last; when one's head is final the
 *                            "owner window" opens and later arrivals are held (D-1346). --owner-window-min N (default 120)
 *   drain [--apply] [--loop SEC] [--max-minutes M]
 *                            do the one safe step for the current PR (update-branch, or enable auto-merge) and
 *                            nothing else. Without --apply it only prints. --loop repeats every SEC seconds (min 120)
 *                            until the queue is empty or M minutes (default 120) have passed; no AI tokens are used.
 *
 * Repository: --repo owner/name, else $GITHUB_REPOSITORY, else oyueo-mm/YachtLab.
 */
import { evaluate, SELF_RESOLVING, MERGE_METHOD } from "./merge-readiness.mjs";
import { ghGet, ghGetAsync, ghWrite, loadPr, mapPool } from "./delivery-api.mjs";
import { planQueue, renderPlan, primaryCause, CAUSES } from "./merge-queue.mjs";
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

/** PRs that were mergeable on their own merits for longer than `staleMin` and still are not merged, with the reason. */
export function longWaits(results, now = Date.now(), staleMin = 30) {
  return results
    .filter((r) => r.since && (now - Date.parse(r.since)) / 60000 >= staleMin)
    .map((r) => ({ number: r.number, minutes: Math.round((now - Date.parse(r.since)) / 60000), state: r.state, reasons: [...r.blockers, ...r.waiting].map((x) => x.code), autoMerge: r.autoMerge === true }));
}

export function canEnable(r) {
  return r.blockers.length === 0 && r.waiting.every((w) => SELF_RESOLVING.has(w.code));
}

function enableAutoMerge(repo, n) {
  try { ghWrite("PUT", `repos/${repo}/pulls/${n}/ccr/auto_merge`, { merge_method: MERGE_METHOD }); return "rest"; }
  catch {
    const id = ghGet(`repos/${repo}/pulls/${n}`).node_id;
    execFileSync("gh", ["api", "graphql", "-f", `query=mutation($id:ID!){enablePullRequestAutoMerge(input:{pullRequestId:$id,mergeMethod:MERGE}){clientMutationId}}`, "-f", `id=${id}`], { encoding: "utf8" });
    return "graphql";
  }
}

/**
 * DEVOPS-10: auto-merge only for screen-only PRs. With the ruleset's strict check off, GitHub would merge an armed normal PR
 * even after main gained a change it was not tested with, so a normal PR is merged here, for this exact head, only once ready.
 */
export function mergeStep(r) {
  if (r.screen && !(r.blockers.length === 0 && r.waiting.length === 0)) return "arm";
  return r.state === "ready" ? "merge" : "wait";
}

function mergeOrArm(repo, r) {
  const step = mergeStep(r);
  if (step === "arm") return `auto-merge on via ${enableAutoMerge(repo, r.number)}`;
  if (step === "wait") return `waiting (${r.waiting.map((w) => w.code).join(",")}): merged once ready, not armed`;
  ghWrite("PUT", `repos/${repo}/pulls/${r.number}/merge`, { sha: r.head, merge_method: MERGE_METHOD });
  return "merged";
}

function disableAutoMerge(repo, n) {
  const id = ghGet(`repos/${repo}/pulls/${n}`).node_id;
  execFileSync("gh", ["api", "graphql", "-f", `query=mutation($id:ID!){disablePullRequestAutoMerge(input:{pullRequestId:$id}){clientMutationId}}`, "-f", `id=${id}`], { encoding: "utf8" });
}

/** Every open PR evaluated, six at a time (the sequential version took ~2.5 min for 24 PRs). */
export async function loadOpen(repo) {
  const open = await ghGetAsync(`repos/${repo}/pulls?state=open`, { maxPages: 2 });
  const loaded = await mapPool(open, 6, (p) => loadPr(repo, p.number));
  const filesByPr = {};
  const results = loaded.map((l, i) => {
    const r = evaluate(l);
    r.autoMerge = open[i].auto_merge != null;
    r.title = open[i].title;
    r.automation = /^automation\//.test(open[i].head?.ref ?? "");
    filesByPr[r.number] = (l.files ?? []).map((f) => f.filename);
    return r;
  });
  return { results, filesByPr };
}

/** One safe step for the current PR. Returns a one-line description of what was (or would be) done. */
export async function drainStep(repo, apply, opts = {}) {
  const { results, filesByPr } = await loadOpen(repo);
  const plan = planQueue(results, filesByPr, opts);
  const head = plan.queue.find((q) => q.number === plan.head);
  if (!head) return { line: `queue empty (${plan.attention.length} PR(s) need action elsewhere)`, idle: true, plan };
  const tag = `#${head.number} [${plan.mode}] ${head.action}`;
  if (head.action === "update-branch") {
    if (!apply) return { line: `${tag} (dry run)`, plan };
    const pr = ghGet(`repos/${repo}/pulls/${head.number}`);
    ghWrite("PUT", `repos/${repo}/pulls/${head.number}/update-branch`, { expected_head_sha: pr.head.sha });
    return { line: `${tag} done from ${pr.head.sha.slice(0, 7)}; ${plan.queue.length - 1} PR(s) held`, plan };
  }
  if (head.action === "request-owner-approval") {
    const r = results.find((x) => x.number === head.number);
    return { line: `${tag}: 최종 head ${r?.head} — OWNER 승인 요청 가능(승인 창 열림: 이후 도착한 PR은 갱신·병합 보류, 창 ${plan.ownerWindow?.windowMin}분)`, plan };
  }
  if (head.action === "enable-auto-merge") {
    if (!apply) return { line: `${tag} (dry run)`, plan };
    return { line: `${tag}: ${mergeOrArm(repo, results.find((x) => x.number === head.number))}`, plan };
  }
  return { line: `${tag}${head.action === "manual-worker-gate" ? ": needs the merge thread's manual Worker release decision, not automated" : ""}`, plan };
}

const args = process.argv.slice(2);
const cmd = args[0];
const repo = args.includes("--repo") ? args[args.indexOf("--repo") + 1] : process.env.GITHUB_REPOSITORY ?? "oyueo-mm/YachtLab";
const windowOpts = args.includes("--owner-window-min") ? { windowMin: Number(args[args.indexOf("--owner-window-min") + 1]) || 120 } : {};
const num = Number(args.find((a, i) => i > 0 && /^\d+$/.test(a) && args[i - 1] !== "--stale-min" && args[i - 1] !== "--owner-window-min"));

if (import.meta.url === `file://${process.argv[1]}`) {
  if (cmd === "report") {
    const staleMin = args.includes("--stale-min") ? Number(args[args.indexOf("--stale-min") + 1]) : 30;
    const { results, filesByPr } = await loadOpen(repo);
    const lines = ["### 병합 대기 점검 (DEVOPS-5)", "", "| PR | 상태 | 위험도 | 사유 | 자동 병합 | Worker 수동 |", "|---|---|---|---|---|---|"];
    for (const r of results) lines.push(`| #${r.number} ${String(r.title).slice(0, 48).replace(/\|/g, "/")} | ${r.state} | ${r.risk} | ${[...r.blockers, ...r.waiting].map((x) => x.code).join(", ") || "—"} | ${r.autoMerge ? "켜짐" : "—"} | ${r.manualWorkerRelease ? "필요" : "—"} |`);
    const guarded = results.filter((r) => r.manualWorkerRelease && r.state !== "blocked");
    if (guarded.length) lines.push("", `**보호 입력 PR(병합 뒤 수동 Worker 승인 필요): ${guarded.map((r) => "#" + r.number).join(", ")}.** 병합하면 승인 전까지 이후의 Worker 변경 자동 배포가 모두 멈춘다. 병합 직후 Pages 반영을 확인하고 곧바로 수동 배포 승인을 요청한다(여러 개면 한 번에 묶어 승인, D-676).`);
    const stale = longWaits(results, Date.now(), staleMin);
    lines.push("", stale.length ? `**${staleMin}분 넘게 대기:** ${stale.map((s) => `#${s.number} (${s.minutes}분, ${s.reasons.join("/") || "병합 가능"})`).join(", ")}` : `${staleMin}분 넘게 병합 가능한 채 대기한 PR 없음`);
    const counts = {};
    for (const r of results) { const c = primaryCause(r).cause; counts[c] = (counts[c] ?? 0) + 1; }
    lines.push("", `원인 분류: ${Object.entries(counts).map(([c, n]) => `${CAUSES[c]} ${n}`).join(" · ")}`, "", renderPlan(planQueue(results, filesByPr, windowOpts)));
    console.log(lines.join("\n"));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
    for (const s of stale) console.log(`::warning::PR #${s.number} ${s.minutes}분째 병합 대기(${s.reasons.join(", ") || "병합 가능"})`);
  } else if (cmd === "plan") {
    const { results, filesByPr } = await loadOpen(repo);
    const plan = planQueue(results, filesByPr, windowOpts);
    console.log(args.includes("--json") ? JSON.stringify(plan, null, 2) : renderPlan(plan));
  } else if (cmd === "drain") {
    const apply = args.includes("--apply");
    const loopSec = args.includes("--loop") ? Math.max(120, Number(args[args.indexOf("--loop") + 1]) || 180) : 0;
    const maxMin = args.includes("--max-minutes") ? Number(args[args.indexOf("--max-minutes") + 1]) : 120;
    const until = Date.now() + maxMin * 60000;
    let idle = 0;
    for (;;) {
      const step = await drainStep(repo, apply, windowOpts);
      console.log(`${new Date().toISOString().slice(11, 19)} ${step.line}`);
      idle = step.idle ? idle + 1 : 0;
      if (!loopSec || idle >= 2 || Date.now() + loopSec * 1000 > until) break;
      await new Promise((r) => setTimeout(r, loopSec * 1000));
    }
  } else if (cmd === "enable" && num) {
    const r = evaluate(await loadPr(repo, num));
    if (!canEnable(r)) { console.error(`#${num} not eligible: ${[...r.blockers, ...r.waiting].map((x) => `${x.code}(${x.text})`).join("; ")}`); process.exit(1); }
    console.log(`#${num} ${mergeOrArm(repo, r)} (risk=${r.risk}, head=${r.head.slice(0, 7)}, waiting=${r.waiting.map((w) => w.code).join(",") || "none"})`);
  } else if (cmd === "update-branch" && num) {
    const pr = ghGet(`repos/${repo}/pulls/${num}`);
    ghWrite("PUT", `repos/${repo}/pulls/${num}/update-branch`, { expected_head_sha: pr.head.sha });
    console.log(`#${num} branch update requested from ${pr.head.sha.slice(0, 7)}; CI starts on the new head`);
  } else if (cmd === "guard" && num) {
    const pr = ghGet(`repos/${repo}/pulls/${num}`);
    if (!pr.auto_merge) { console.log(`#${num}: auto-merge is off, nothing to guard`); process.exit(0); }
    const r = evaluate(await loadPr(repo, num));
    // DEVOPS-10: with strict main off, only a screen-only PR may keep GitHub auto-merge (GitHub would not wait for an update)
    if (canEnable(r) && r.screen) { console.log(`#${num}: still eligible for auto-merge (risk=${r.risk})`); process.exit(0); }
    disableAutoMerge(repo, num);
    console.log(`#${num}: auto-merge disabled: ${[...(r.screen ? [] : [{ code: "not-screen-only", text: "병합 담당이 ready를 확인한 뒤 직접 병합" }]), ...r.blockers, ...r.waiting].map((x) => `${x.code}: ${x.text}`).join("; ")}`);
  } else { console.error("usage: merge-watch.mjs report [--stale-min N] | plan [--json] | drain [--apply] [--loop SEC] [--max-minutes M] | enable <pr> | update-branch <pr> | guard <pr> [--repo owner/name]"); process.exit(2); }
}
