/**
 * Merge queue planning (DEVOPS-6, D-830~D-833). Pure functions, no network: they take what merge-readiness.evaluate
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
import { SELF_RESOLVING, OWNER_WAIT } from "./merge-readiness.mjs";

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
  owner: "OWNER 승인 대기",
  ready: "병합 가능",
};

const CODE_CAUSE = {
  conflict: "fix", "ci-failed": "fix", "verification-failed": "fix", "open-blockers": "fix",
  closed: "hold", draft: "hold", "hold-label": "hold",
  "verification-missing": "verify", "verification-stale": "verify", "verification-weaker": "verify",
  [OWNER_WAIT]: "owner",
  behind: "update", "ci-missing": "ci", "ci-running": "ci", "ci-stale-quick": "ci", "mergeable-unknown": "github",
};
const PRIORITY = ["fix", "hold", "verify", "update", "ci", "github", "owner"];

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

/**
 * D-1346: a PR that waits ONLY on an OWNER approval (plus things that resolve themselves). The approval is bound to one
 * head, so such a PR goes last, is requested only on its final head, and while its request is open late arrivals wait.
 */
export function isOwnerGated(r) {
  if (r.automation) return false;
  const w = r.waiting ?? [];
  return (r.blockers ?? []).length === 0 && w.some((x) => x.code === OWNER_WAIT) && w.every((x) => SELF_RESOLVING.has(x.code) || x.code === OWNER_WAIT);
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
export function planQueue(results, filesByPr = {}, { now = Date.now(), windowMin = 120 } = {}) {
  const queueable = results.filter(isQueueable).map((r) => ({ ...r, light: isLight(r, filesByPr[r.number] ?? []), ...primaryCause(r) }));
  const gated = results.filter(isOwnerGated).map((r) => ({ ...r, light: false, ...primaryCause(r) })).sort(order);
  const attention = results
    .filter((r) => !isQueueable(r) && !isOwnerGated(r))
    .map((r) => ({ number: r.number, title: r.title ?? "", ...primaryCause(r), risk: r.risk }))
    .sort((a, b) => PRIORITY.indexOf(a.cause) - PRIORITY.indexOf(b.cause) || a.number - b.number);

  // D-1346 owner window: the first OWNER-gated PR whose head is final (verified, CI green, up to date, only the OWNER's
  // approval missing). Everything that became mergeable before it goes first (and moves main, so the request waits);
  // once nothing is ahead, the request is open and later arrivals wait until it merges, or until windowMin passes.
  const ownerHead = gated[0] ?? null;
  const sinceOf = (r) => (r.since ? Date.parse(r.since) : Infinity);
  const windowOpenFor = Boolean(ownerHead?.ownerRequestReady) && now - (Number.isFinite(sinceOf(ownerHead)) ? sinceOf(ownerHead) : now) < windowMin * 60000;
  const pool = windowOpenFor ? queueable.filter((r) => sinceOf(r) < sinceOf(ownerHead)) : queueable;
  const late = queueable.filter((r) => !pool.includes(r));
  const ownerWindow = windowOpenFor && pool.length === 0;

  // A PR whose own head is up to date and already testing/ready is the current one; never displace it.
  const upToDate = (r) => !r.waiting.some((w) => w.code === "behind" || w.code === "mergeable-unknown");
  const heavy = pool.filter((r) => !r.light).sort(order);
  const light = pool.filter((r) => r.light).sort(order);
  const currentHeavy = heavy.find(upToDate);
  const currentLight = light.find(upToDate);

  let head = null, mode = "idle";
  if (ownerWindow) { head = ownerHead; mode = "owner-window"; }
  else if (currentHeavy) { head = currentHeavy; mode = "heavy-in-flight"; }
  else if (light.length) { head = currentLight ?? light[0]; mode = "light-slot"; }
  else if (heavy.length) { head = heavy[0]; mode = "heavy-next"; }
  else if (ownerHead) { head = ownerHead; mode = "owner-gated"; }

  const poolOrder = mode === "light-slot" ? [...light.filter((r) => r !== head), ...heavy] : [...heavy.filter((r) => r !== head), ...light.filter((r) => r !== head)];
  const sequence = [head, ...poolOrder, ...late.sort(order), ...gated].filter((r, i, all) => r && all.indexOf(r) === i);
  const overlap = fileOverlap(Object.fromEntries(results.filter((r) => !(r.blockers ?? []).some((b) => b.code === "closed")).map((r) => [r.number, filesByPr[r.number] ?? []])));
  const shares = (n, m) => overlap.pairs.find((p) => (p.a === n && p.b === m) || (p.a === m && p.b === n))?.files ?? [];

  const queue = sequence.map((r, i) => {
    const waitsBehind = r.waiting.some((w) => w.code === "behind");
    const waitsCi = r.waiting.some((w) => CI_CODES.has(w.code));
    let action;
    const isGated = gated.includes(r);
    if (r === head && r.manualWorkerRelease) action = "manual-worker-gate";
    else if (r === head && isGated) action = waitsBehind ? "update-branch" : waitsCi ? "wait-ci" : "request-owner-approval";
    else if (r === head) action = waitsBehind ? "update-branch" : waitsCi ? "wait-ci" : r.autoMerge ? "wait-auto-merge" : "enable-auto-merge";
    else if (ownerWindow && !isGated) action = "hold-owner-window";
    else action = "hold";
    const clash = head && r !== head ? shares(head.number, r.number) : [];
    return { position: i + 1, number: r.number, title: r.title ?? "", risk: r.risk, light: r.light, ownerGated: isGated, manualWorkerRelease: r.manualWorkerRelease, since: r.since, action, codes: r.codes, clashWithHead: clash };
  });
  return { head: head?.number ?? null, mode, queue, attention, overlap, ownerWindow: ownerWindow ? { number: ownerHead.number, since: ownerHead.since, windowMin } : null };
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
  if (plan.ownerWindow) lines.push("", `**OWNER 승인 창 열림: #${plan.ownerWindow.number}** — 최종 커밋·검증·CI가 확정됐다. 이 PR이 병합되거나 ${plan.ownerWindow.windowMin}분이 지날 때까지 이후 도착한 PR은 갱신·병합하지 않는다(승인 표식은 head에 묶여 main이 움직이면 무효가 된다). 이 PR의 'OWNER 승인 필요' 안내문이 정확한 입력값이다.`);
  if (plan.attention.length) {
    lines.push("", "**먼저 해결할 PR** (큐 밖):", "");
    const by = {};
    for (const a of plan.attention) (by[a.cause] ??= []).push(a);
    for (const c of PRIORITY) if (by[c]) lines.push(`- ${CAUSES[c]}: ${by[c].map((a) => `#${a.number}(${a.codes.join("/")})`).join(", ")}`);
  }
  if (plan.overlap.hot.length) lines.push("", `여러 PR이 함께 바꾸는 파일: ${plan.overlap.hot.slice(0, 5).map((h) => `${h.file} ← ${h.prs.map((n) => "#" + n).join(",")}`).join("; ")}`);
  return lines.join("\n");
}
