/**
 * Merge queue planning (DEVOPS-6, D-715~D-718). Pure functions, no network: they take what merge-readiness.evaluate
 * already decided plus each PR's changed file names, and say WHO has to act next and in WHAT ORDER the verified PRs
 * should go through the strict `main` ruleset.
 *
 * Why an order matters. `main` requires an up-to-date head and a green `ci-result` on that head (strict). Every merge
 * moves main, so every other open PR becomes `behind` and a CI run that was already under way on it is wasted.
 * Measured 11-29..12-01 (120 merged PRs): the merge stage serves about 5 PRs/hour at best (PR full run p50 12 min),
 * while up to 22 authoring branches were open at once, and 30 of 120 PRs needed two or more main-merge commits.
 * So the plan keeps exactly ONE PR "current" (head): only that PR is updated and tested; the others wait without being
 * touched, and cheap docs/task-record PRs go through together in one slot, not between two code PRs' CI runs.
 *
 * Nothing here merges, pushes or changes protection; merge-watch.mjs applies the one safe step per run.
 */
import { SELF_RESOLVING } from "./merge-readiness.mjs";

/** Waiting codes that mean "CI for the current head is on its way". */
const CI_CODES = new Set(["ci-missing", "ci-running", "ci-stale-quick"]);

/** Who has to act: author fixes it, a verifier must record it, a person holds it, or it resolves by itself. */
export const CAUSES = {
  fix: "작성 스레드 수정",
  hold: "보류(Draft·라벨·닫힘)",
  verify: "독립 검증 기록 필요",
  update: "브랜치 갱신 대기(behind)",
  ci: "CI 진행·대기",
  github: "GitHub 계산 중",
  ready: "병합 가능",
};

const CODE_CAUSE = {
  conflict: "fix", "ci-failed": "fix", "verification-failed": "fix", "open-blockers": "fix",
  closed: "hold", draft: "hold", "hold-label": "hold",
  "verification-missing": "verify", "verification-stale": "verify", "verification-weaker": "verify",
  behind: "update", "ci-missing": "ci", "ci-running": "ci", "ci-stale-quick": "ci", "mergeable-unknown": "github",
};
const PRIORITY = ["fix", "hold", "verify", "update", "ci", "github"];

/** The one reason that decides the next action for a PR (the others are listed in `codes`). */
export function primaryCause(r) {
  const codes = [...(r.blockers ?? []), ...(r.waiting ?? [])].map((x) => x.code);
  if (r.automation) return { cause: "hold", codes: ["automation", ...codes] };
  if (!codes.length) return { cause: "ready", codes };
  const causes = new Set(codes.map((c) => CODE_CAUSE[c] ?? "fix"));
  return { cause: PRIORITY.find((c) => causes.has(c)) ?? "fix", codes };
}

/** True when nothing but CI and the branch update stands between the PR and its merge. */
export function isQueueable(r) {
  if (r.automation) return false; // generated PRs (automation/context-sync) are owned by their workflow, not by the queue
  return (r.blockers ?? []).length === 0 && (r.waiting ?? []).every((w) => SELF_RESOLVING.has(w.code));
}

const DOC_PATH = /^(docs\/|[^/]+\.md$)/;
/** Cheap PR: low risk and only documentation or task records. CI for it is the ~1 minute docs mode. */
export function isLight(r, files) {
  return r.risk === "low" && files.length > 0 && files.every((f) => DOC_PATH.test(f));
}

/** Pairs of open PRs that change the same file, and files that three or more PRs change. */
export function fileOverlap(filesByPr) {
  const owners = new Map();
  for (const [pr, files] of Object.entries(filesByPr)) for (const f of files) owners.set(f, [...(owners.get(f) ?? []), Number(pr)]);
  const pairs = new Map();
  for (const [f, prs] of owners) for (let i = 0; i < prs.length; i += 1) for (let j = i + 1; j < prs.length; j += 1) {
    const key = `${Math.min(prs[i], prs[j])}-${Math.max(prs[i], prs[j])}`;
    pairs.set(key, [...(pairs.get(key) ?? []), f]);
  }
  return {
    pairs: [...pairs].map(([k, files]) => ({ a: Number(k.split("-")[0]), b: Number(k.split("-")[1]), files })).sort((x, y) => y.files.length - x.files.length || x.a - y.a),
    hot: [...owners].filter(([, prs]) => prs.length >= 3).map(([file, prs]) => ({ file, prs })).sort((x, y) => y.prs.length - x.prs.length),
  };
}

const order = (a, b) =>
  Number(a.manualWorkerRelease) - Number(b.manualWorkerRelease) || String(a.since ?? "9").localeCompare(String(b.since ?? "9")) || a.number - b.number;

/**
 * @param {object[]} results  merge-readiness.evaluate results (+ optional `title`, `autoMerge`)
 * @param {Record<number,string[]>} filesByPr  changed file names per PR number
 * @returns {{head:number|null, mode:string, queue:object[], attention:object[], overlap:object}}
 */
export function planQueue(results, filesByPr = {}) {
  const queueable = results.filter(isQueueable).map((r) => ({ ...r, light: isLight(r, filesByPr[r.number] ?? []), ...primaryCause(r) }));
  const attention = results
    .filter((r) => !isQueueable(r))
    .map((r) => ({ number: r.number, title: r.title ?? "", ...primaryCause(r), risk: r.risk }))
    .sort((a, b) => PRIORITY.indexOf(a.cause) - PRIORITY.indexOf(b.cause) || a.number - b.number);

  // A PR whose own head is up to date and already testing/ready is the current one; never displace it.
  const current = queueable.filter((r) => !r.waiting.some((w) => w.code === "behind") && !r.waiting.some((w) => w.code === "mergeable-unknown"));
  const heavy = queueable.filter((r) => !r.light).sort(order);
  const light = queueable.filter((r) => r.light).sort(order);
  const currentHeavy = current.filter((r) => !r.light).sort(order)[0];
  const currentLight = current.filter((r) => r.light).sort(order)[0];

  let head = null, mode = "idle";
  if (currentHeavy) { head = currentHeavy; mode = "heavy-in-flight"; }
  else if (light.length) { head = currentLight ?? light[0]; mode = "light-slot"; }
  else if (heavy.length) { head = heavy[0]; mode = "heavy-next"; }

  const sequence = mode === "light-slot" ? [head, ...light.filter((r) => r !== head), ...heavy] : [head, ...heavy.filter((r) => r !== head), ...light].filter(Boolean);
  const overlap = fileOverlap(Object.fromEntries(results.filter((r) => !(r.blockers ?? []).some((b) => b.code === "closed")).map((r) => [r.number, filesByPr[r.number] ?? []])));
  const shares = (n, m) => overlap.pairs.find((p) => (p.a === n && p.b === m) || (p.a === m && p.b === n))?.files ?? [];

  const queue = sequence.map((r, i) => {
    const waitsBehind = r.waiting.some((w) => w.code === "behind");
    const waitsCi = r.waiting.some((w) => CI_CODES.has(w.code));
    let action;
    if (r === head && r.manualWorkerRelease) action = "manual-worker-gate";
    else if (r === head) action = waitsBehind ? "update-branch" : waitsCi ? "wait-ci" : r.autoMerge ? "wait-auto-merge" : "enable-auto-merge";
    else action = "hold";
    const clash = head && r !== head ? shares(head.number, r.number) : [];
    return { position: i + 1, number: r.number, title: r.title ?? "", risk: r.risk, light: r.light, manualWorkerRelease: r.manualWorkerRelease, since: r.since, action, codes: r.codes, clashWithHead: clash };
  });
  return { head: head?.number ?? null, mode, queue, attention, overlap };
}

/**
 * Rough minutes until the queue is empty. ESTIMATE from the 11-29..12-01 sample: full PR run p50 12 min, docs-mode run
 * about 1 min, one update-branch round trip about 1 min. Not a measurement of the current queue.
 */
export function estimateDrainMinutes(queue, { heavyMin = 13, lightMin = 2 } = {}) {
  return queue.reduce((sum, q) => sum + (q.light ? lightMin : heavyMin), 0);
}

/** Markdown for the report and for agents. */
export function renderPlan(plan) {
  const lines = [`### 병합 큐 계획 (DEVOPS-6) — 모드 ${plan.mode}${plan.head ? `, 현재 #${plan.head}` : ""}`, ""];
  if (plan.queue.length) {
    lines.push("| 순서 | PR | 위험도 | 종류 | 다음 조치 | 현재 PR과 겹치는 파일 |", "|---|---|---|---|---|---|");
    for (const q of plan.queue) lines.push(`| ${q.position} | #${q.number} ${String(q.title).slice(0, 40).replace(/\|/g, "/")} | ${q.risk} | ${q.light ? "문서·기록" : "코드"}${q.manualWorkerRelease ? "·Worker 수동" : ""} | ${q.action} | ${q.clashWithHead.length ? q.clashWithHead.slice(0, 2).join(", ") : "—"} |`);
    lines.push("", `예상 소요(추정, 측정 아님): 약 ${estimateDrainMinutes(plan.queue)}분 — 코드 PR 1건 ≈13분(전체 CI 12분 + 갱신), 문서 PR 1건 ≈2분.`);
  } else lines.push("큐에 병합 가능한 PR 없음.");
  if (plan.attention.length) {
    lines.push("", "**먼저 해결할 PR** (큐 밖):", "");
    const by = {};
    for (const a of plan.attention) (by[a.cause] ??= []).push(a);
    for (const c of PRIORITY) if (by[c]) lines.push(`- ${CAUSES[c]}: ${by[c].map((a) => `#${a.number}(${a.codes.join("/")})`).join(", ")}`);
  }
  if (plan.overlap.hot.length) lines.push("", `여러 PR이 함께 바꾸는 파일: ${plan.overlap.hot.slice(0, 5).map((h) => `${h.file} ← ${h.prs.map((n) => "#" + n).join(",")}`).join("; ")}`);
  return lines.join("\n");
}
