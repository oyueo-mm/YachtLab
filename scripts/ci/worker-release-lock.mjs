/**
 * SEC-1-03 (D-102): the automatic Worker release stops after any unsafe release outcome and resumes only after an
 * operator's manual release succeeds. "Succeeds" means the manual workflow's `deploy` job concluded success (the
 * Worker was written and checked), not merely that the run ended green.
 *
 * Lock evidence, among release runs (automatic + manual) created after that manual release:
 *  - conclusion failure, timed_out or startup_failure;
 *  - any re-run (run_attempt > 1): releases are never retried, so a re-run is itself a reason to stop;
 *  - cancelled after the release/deploy job started a step past its setup (a write may have begun).
 *    A run cancelled before that (e.g. replaced while queued) is not evidence.
 * Run history is read completely (every page since the recovery point); more than MAX_PAGES pages, or any read
 * error, stops the release (fail closed).
 *
 * D-219: a failed run that provably wrote nothing (its NO_WRITE_STEP succeeded, or a manual run whose deploy job
 * never reached its release step) is not evidence. Only a run that reached its Cloudflare write and failed, a
 * re-run, a time-out or a cancellation during the release step locks.
 *
 * D-215 additions:
 *  - Recovery point = the newer of the last manual release and the last automatic run that passed its own lock
 *    check (LOCK_STEP) and then concluded success. Such a run proves that nothing before it was unresolved evidence;
 *    the concurrency group runs releases in creation order, so nothing older can still write after it.
 *  - An automatic run that failed AT its lock check, before the release step started, wrote nothing and only
 *    repeats the existing evidence: it is not new evidence (otherwise one failure would multiply forever).
 *  - `reconcilable()`: a single evidence run whose own deployment is provably live (the active 100% deployment
 *    carries its complete annotation `git:<its commit> r:<its id>/1`, not a rollback) may be treated as released
 *    when the public checks pass now. The caller must run those checks. A run that then concludes success is a new
 *    recovery point, so the reconciliation is durable; anything else keeps the lock.
 */
import { deployedCommit, releaseRun } from "./worker-release-plan.mjs";

export const AUTO_WORKFLOW = "deploy-online-worker-auto.yml";
export const MANUAL_WORKFLOW = "deploy-online-worker.yml";
export const PER_PAGE = 100;
export const MAX_PAGES = 10;
export const ANCHOR_CANDIDATES = 20;
const LOCKING = new Set(["failure", "timed_out", "startup_failure"]);
/** The job and the step that write to Cloudflare in each workflow (names must match the workflow files). */
export const RELEASE_JOBS = { [AUTO_WORKFLOW]: "release", [MANUAL_WORKFLOW]: "deploy" };
export const RELEASE_STEPS = { [AUTO_WORKFLOW]: "Plan, release and record the yachtlab-online Worker", [MANUAL_WORKFLOW]: "Release and record the existing yachtlab-online Worker" };
/** D-215: the automatic workflow's lock check, a step of its own before the release step. */
export const LOCK_STEP = "Check the release lock";
/**
 * D-219: a step both workflows run only when the job failed and the release step had NOT reached its Cloudflare write
 * (the release script sets `wrote=true` right before calling wrangler). Its success proves the run wrote nothing.
 */
export const NO_WRITE_STEP = "Stopped before any write";
const RECONCILABLE = new Set(["failure", "timed_out", "cancelled"]);

export class LockReadError extends Error {}

/**
 * @param get   async (path) => parsed JSON of https://api.github.com/repos/<repo><path>; throws on HTTP errors
 * @returns { locked, reason?, run?, evidence: [{ workflow, run, reason }], recovery, manual }
 *          recovery = the run evidence is counted after; manual = the last owner-approved manual release (or null)
 */
export async function releaseLock(get, currentRunId) {
  const manual = await lastManualRelease(get);
  const anchor = await lastCheckedAutoRun(get, manual, currentRunId);
  const recovery = anchor ?? manual;
  const since = recovery ? `&created=${encodeURIComponent(">" + recovery.created_at)}` : "";
  const evidence = [];
  for (const workflow of [AUTO_WORKFLOW, MANUAL_WORKFLOW]) {
    for (const run of await allRuns(get, workflow, since)) {
      if (run.id === currentRunId || (recovery && run.id === recovery.id)) continue;
      const reason = await lockReason(get, workflow, run);
      if (reason) evidence.push({ workflow, run, reason });
    }
  }
  if (!evidence.length) return { locked: false, evidence, recovery, manual };
  return { locked: true, reason: evidence[0].reason, run: evidence[0].run, evidence, recovery, manual };
}

/**
 * The single evidence run whose own deployment is the active one, or null. `active` is
 * { version, message, trigger } of the one Cloudflare deployment serving 100%.
 */
export function reconcilable(lock, active) {
  if (!lock?.locked || lock.evidence.length !== 1) return null;
  const [{ workflow, run }] = lock.evidence;
  const made = releaseRun(active?.message);
  if (!made || active.trigger === "rollback") return null;
  if (run.run_attempt !== 1 || run.status !== "completed" || !RECONCILABLE.has(run.conclusion)) return null;
  if (made.run !== run.id || made.attempt !== 1 || !/^[0-9a-f]{40}$/.test(run.head_sha ?? "") || !run.head_sha.startsWith(made.commit)) return null;
  return { workflow, run, commit: run.head_sha, version: active.version };
}

/**
 * D-303: automatic lock diagnosis. An evidence run made NO production change when the active 100% deployment was
 * created before that run even started (Cloudflare `created_on` at least DIAGNOSIS_MARGIN_MS before the run's
 * `created_at`): the latest deployment predates the run, so nothing the run did reached Cloudflare's deployments
 * (a version upload without a deployment serves no traffic, and any rollback or later write would be a NEWER
 * deployment). The active deployment must also be a recorded release of this pipeline (not a dashboard deploy or a
 * rollback), and the run must be completed. Such runs are dropped from the evidence; the rest of the lock is kept
 * and may still be reconciled by `reconcilable()`. Unreadable times keep the evidence (fail closed).
 * @param lock    result of releaseLock()
 * @param active  { version, message, trigger, created_on } of the one deployment serving 100%
 * @returns {{ lock, cleared: Array<{ workflow, run, reason }> }}
 */
export const DIAGNOSIS_MARGIN_MS = 60_000;
export function diagnoseLock(lock, active) {
  if (!lock?.locked) return { lock, cleared: [] };
  const made = Date.parse(active?.created_on ?? "");
  if (!Number.isFinite(made) || active?.trigger === "rollback" || !deployedCommit(active?.message)) return { lock, cleared: [] };
  const cleared = [], kept = [];
  for (const e of lock.evidence) {
    const created = Date.parse(e.run?.created_at ?? "");
    const unchanged = e.run?.status === "completed" && Number.isFinite(created) && made + DIAGNOSIS_MARGIN_MS <= created;
    (unchanged ? cleared : kept).push(e);
  }
  if (!cleared.length) return { lock, cleared };
  const next = kept.length
    ? { ...lock, evidence: kept, reason: kept[0].reason, run: kept[0].run }
    : { locked: false, evidence: [], recovery: lock.recovery, manual: lock.manual };
  return { lock: next, cleared };
}

async function allRuns(get, workflow, filter) {
  const runs = [];
  for (let page = 1; ; page++) {
    if (page > MAX_PAGES) throw new LockReadError(`More than ${MAX_PAGES * PER_PAGE} ${workflow} runs to check since the last recovery point.`);
    const body = await get(`/actions/workflows/${workflow}/runs?branch=main&per_page=${PER_PAGE}&page=${page}${filter}`);
    const list = body?.workflow_runs;
    if (!Array.isArray(list)) throw new LockReadError(`Unexpected ${workflow} run list.`);
    runs.push(...list);
    if (list.length < PER_PAGE) return runs;
  }
}

/** The newest manual run whose deploy job succeeded (the operator recovery point). */
export async function lastManualRelease(get) {
  for (let page = 1; page <= MAX_PAGES; page++) {
    const body = await get(`/actions/workflows/${MANUAL_WORKFLOW}/runs?branch=main&status=success&per_page=${PER_PAGE}&page=${page}`);
    const list = body?.workflow_runs;
    if (!Array.isArray(list)) throw new LockReadError("Unexpected manual run list.");
    for (const run of list.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))) {
      if (run.run_attempt !== 1) continue; // a re-run is never a recovery
      const job = (await jobs(get, run.id)).find((j) => j.name === RELEASE_JOBS[MANUAL_WORKFLOW]);
      if (job?.conclusion === "success") return run;
    }
    if (list.length < PER_PAGE) return null;
  }
  throw new LockReadError("Could not find the last manual release within the readable history.");
}

/** The newest automatic run after `manual` that passed its lock check and concluded success (D-215), or null. */
async function lastCheckedAutoRun(get, manual, currentRunId) {
  const since = manual ? `&created=${encodeURIComponent(">" + manual.created_at)}` : "";
  // only the newest page: the anchor search must not depend on how much history has piled up since `manual`
  const body = await get(`/actions/workflows/${AUTO_WORKFLOW}/runs?branch=main&status=success&per_page=${ANCHOR_CANDIDATES}&page=1${since}`);
  if (!Array.isArray(body?.workflow_runs)) throw new LockReadError(`Unexpected ${AUTO_WORKFLOW} run list.`);
  const runs = body.workflow_runs.slice().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  // Normally the newest successful run qualifies. Look at a bounded number (each costs a jobs request); none of
  // them qualifying (e.g. a long emergency stop) falls back to the manual release, which only widens the window.
  for (const run of runs) {
    if (run.id === currentRunId || run.run_attempt !== 1 || run.status !== "completed" || run.conclusion !== "success") continue;
    const job = (await jobs(get, run.id)).find((j) => j.name === RELEASE_JOBS[AUTO_WORKFLOW]);
    const step = (job?.steps ?? []).find((s) => s.name === LOCK_STEP);
    if (job?.conclusion === "success" && step?.conclusion === "success") return run;
  }
  return null;
}

async function jobs(get, runId) {
  const body = await get(`/actions/runs/${runId}/jobs?filter=all&per_page=100`);
  if (!Array.isArray(body?.jobs)) throw new LockReadError("Unexpected job list.");
  return body.jobs;
}

const stepStarted = (job, name) => (job?.steps ?? []).some((s) => s.name === name && s.started_at && s.conclusion !== "skipped");

export async function lockReason(get, workflow, run) {
  if (run.run_attempt > 1) return `run ${run.id} was re-run (attempt ${run.run_attempt}); releases are not retried`;
  if (run.status !== "completed") return null; // the concurrency group keeps releases from overlapping
  if (LOCKING.has(run.conclusion)) {
    if (run.conclusion === "failure") {
      // D-219: a failure that provably wrote nothing is not lock evidence: every later run re-checks everything
      const job = (await jobs(get, run.id)).find((j) => j.name === RELEASE_JOBS[workflow]);
      if ((job?.steps ?? []).some((s) => s.name === NO_WRITE_STEP && s.conclusion === "success")) return null;
      // a manual run that failed before its deploy job ran (inputs, tests, approval) never held the credentials;
      // a missing deploy job (unexpected job list) is evidence (fail closed, PR #171 verification L-1)
      if (workflow === MANUAL_WORKFLOW && job && (job.conclusion === "skipped" || !stepStarted(job, RELEASE_STEPS[workflow]))) return null;
    }
    if (workflow === AUTO_WORKFLOW && run.conclusion === "failure") {
      // D-215: stopped at its own lock check, before the release step: it only repeats the existing evidence
      const job = (await jobs(get, run.id)).find((j) => j.name === RELEASE_JOBS[workflow]);
      const lockStep = (job?.steps ?? []).find((s) => s.name === LOCK_STEP);
      if (lockStep?.conclusion === "failure" && !stepStarted(job, RELEASE_STEPS[workflow])) return null;
    }
    return `run ${run.id} ended ${run.conclusion}`;
  }
  if (run.conclusion !== "cancelled") return null;
  const job = (await jobs(get, run.id)).find((j) => j.name === RELEASE_JOBS[workflow]);
  return stepStarted(job, RELEASE_STEPS[workflow]) ? `run ${run.id} was cancelled during its release step` : null;
}
