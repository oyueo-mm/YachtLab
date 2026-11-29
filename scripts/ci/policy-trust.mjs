/**
 * D-219: which approval-ledger entries carry OWNER approval evidence. Anyone who can merge can edit the ledger, so an
 * entry alone proves nothing. An entry counts only when
 *  (a) it is unchanged since the ledger of the last owner-approved manual release (the owner's approval click on a
 *      review that showed the ledger diff, release-review.mjs), or
 *  (b) `approval.run` names a run of the Policy approval workflow (policy-approval.yml) on main that concluded
 *      success, on its first attempt, for exactly this policy (run title), and that an Environment reviewer approved
 *      in the `policy-approval` Environment (GitHub's own approval record, read from the API).
 * Every read error counts as "no evidence" (fail closed).
 */
import { canonical } from "./policy-gate.mjs";

export const APPROVAL_WORKFLOW = "policy-approval.yml";
export const APPROVAL_ENVIRONMENT = "policy-approval";
/** The run title the Policy approval workflow gives itself (`run-name`), i.e. what the owner approved. */
export const approvalTitle = (kind, name, entry) => (kind === "group" ? `Policy approval ${name}:${entry.fingerprint}` : `Policy approval var:${name}=${entry.value}`);
/** The workflow input for that title. */
export const approvalInput = (kind, name, entry) => approvalTitle(kind, name, entry).replace(/^Policy approval /, "");

const keyOf = (kind, name, entry) => `${kind}\u0000${name}\u0000${canonical(entry)}`;

/**
 * @param ledger        the candidate's ledger
 * @param manualLedger  the ledger at the last owner-approved manual release commit (or null)
 * @param get           async (path) => GitHub API JSON under /repos/<repo>; throws on errors
 * @param sameWorkflow  (sha) => whether the Policy approval workflow file at `sha` (the approval run's commit) is
 *                      byte-identical to the one of the last owner-approved manual release (PR #171 verification L-4);
 *                      missing ⇒ no run counts (fail closed)
 * @returns {{ trusted: (kind, name, entry) => boolean, evidence: string[] }}
 */
export async function ledgerTrust(ledger, manualLedger, get, sameWorkflow = () => false) {
  const ok = new Set();
  const evidence = [];
  const lists = [...Object.entries(ledger?.groups ?? {}).map(([n, l]) => ["group", n, l]), ...Object.entries(ledger?.vars ?? {}).map(([n, l]) => ["var", n, l])];
  for (const [kind, name, list] of lists) {
    const prior = (kind === "group" ? manualLedger?.groups?.[name] : manualLedger?.vars?.[name]) ?? [];
    for (const entry of Array.isArray(list) ? list : []) {
      if (prior.some((p) => canonical(p) === canonical(entry))) {
        ok.add(keyOf(kind, name, entry));
        continue;
      }
      const run = entry?.approval?.run;
      if (Number.isSafeInteger(run) && (await approvedRun(get, run, approvalTitle(kind, name, entry), sameWorkflow))) {
        ok.add(keyOf(kind, name, entry));
        evidence.push(`${approvalInput(kind, name, entry).slice(0, 40)}… approved in Policy approval run ${run}`);
      }
    }
  }
  return { trusted: (kind, name, entry) => ok.has(keyOf(kind, name, entry)), evidence };
}

export async function approvedRun(get, id, title, sameWorkflow = () => false) {
  try {
    const run = await get(`/actions/runs/${id}`);
    if (run?.path !== `.github/workflows/${APPROVAL_WORKFLOW}` || run.head_branch !== "main" || run.event !== "workflow_dispatch") return false;
    if (run.run_attempt !== 1 || run.status !== "completed" || run.conclusion !== "success" || run.display_title !== title) return false;
    // the run's own workflow must be the approved one (a weakened copy merged later proves nothing)
    if (!/^[0-9a-f]{40}$/.test(run.head_sha ?? "") || sameWorkflow(run.head_sha) !== true) return false;
    const approvals = await get(`/actions/runs/${id}/approvals`);
    return Array.isArray(approvals) && approvals.some((a) => a?.state === "approved" && (a.environments ?? []).some((e) => e?.name === APPROVAL_ENVIRONMENT));
  } catch {
    return false;
  }
}
