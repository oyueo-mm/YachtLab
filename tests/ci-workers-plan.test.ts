import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error plain ESM script without types
import { ATTESTATION_DAYS, CONFIRMED_TITLE, attestation, billingVerdict } from "../scripts/ci/workers-plan.mjs";

const ROOT = join(__dirname, "..");
const DAY = 86_400_000;

describe("Workers Free confirmation (D-219)", () => {
  it("machine check: confirmed only when the list is readable and no Workers plan is active", () => {
    expect(billingVerdict({ success: true, result: [] }).ok).toBe(true);
    expect(billingVerdict({ success: true, result: [{ rate_plan: { id: "CF_FREE" }, state: "Paid" }] }).ok).toBe(true);
    expect(billingVerdict({ success: true, result: [{ rate_plan: { id: "WORKERS_PAID" }, state: "Paid" }] })).toMatchObject({ ok: false });
    expect(billingVerdict({ success: true, result: [{ rate_plan: { id: "workers_paid" } }] }).ok).toBe(false);
    expect(billingVerdict({ success: true, result: [{ rate_plan: { id: "WORKERS_PAID" }, state: "Cancelled" }] }).ok).toBe(true);
    expect(billingVerdict({ success: true, result: [{ rate_plan: { id: "WORKERS_PAID" }, state: "Expired" }] }).ok).toBe(true);
    // F-1: any other or unknown state of a Workers plan is not "free"
    for (const state of ["Failed", "Active", "Something", "AwaitingPayment", "Trial"]) expect(billingVerdict({ success: true, result: [{ rate_plan: { id: "workers_paid" }, state }] }).ok, state).toBe(false);
    expect(billingVerdict({ success: true, result: [{ rate_plan: { id: "CF_FREE" }, state: "Paid" }] }).reason).toContain("CF_FREE Paid");
    // unknown shapes and errors are never "confirmed"
    for (const bad of [null, {}, { success: false, result: [] }, { success: true }, { success: true, result: [{ state: "Paid" }] }]) expect(billingVerdict(bad).ok).toBe(false);
  });

  const now = Date.parse("2026-11-29T06:00:00Z");
  const run = (id: number, daysAgo: number, extra: object = {}) => ({ id, created_at: new Date(now - daysAgo * DAY).toISOString(), run_attempt: 1, path: ".github/workflows/deploy-online-worker.yml", display_title: `Deploy YachtLab Online Worker (manual) · ${CONFIRMED_TITLE}`, ...extra });
  const fake = (runs: object[], approvals: Record<number, object[]>) => async (path: string) => {
    if (path.startsWith("/actions/workflows/")) return { workflow_runs: runs };
    const m = /^\/actions\/runs\/(\d+)\/approvals$/.exec(path);
    if (m) return approvals[Number(m[1])] ?? [];
    throw new Error("unexpected " + path);
  };
  const ok = [{ state: "approved", environments: [{ name: "worker-production-approval" }] }];

  it("owner confirmation stays valid for 30 days after an owner-approved release that confirmed it", async () => {
    expect(await attestation(fake([run(1, 3)], { 1: ok }), now)).toMatchObject({ ok: true, run: 1 });
    expect((await attestation(fake([run(1, ATTESTATION_DAYS + 1)], { 1: ok }), now)).ok).toBe(false);
    // not approved, approved elsewhere, not confirmed, a re-run, another workflow, the current run: no
    expect((await attestation(fake([run(1, 3)], { 1: [] }), now)).ok).toBe(false);
    expect((await attestation(fake([run(1, 3)], { 1: [{ state: "rejected", environments: [{ name: "worker-production-approval" }] }] }), now)).ok).toBe(false);
    expect((await attestation(fake([run(1, 3)], { 1: [{ state: "approved", environments: [{ name: "policy-approval" }] }] }), now)).ok).toBe(false);
    expect((await attestation(fake([run(1, 3, { display_title: "Deploy YachtLab Online Worker (manual)" })], { 1: ok }), now)).ok).toBe(false);
    expect((await attestation(fake([run(1, 3, { run_attempt: 2 })], { 1: ok }), now)).ok).toBe(false);
    expect((await attestation(fake([run(1, 3, { path: ".github/workflows/other.yml" })], { 1: ok }), now)).ok).toBe(false);
    expect((await attestation(fake([run(1, 3)], { 1: ok }), now, 1)).ok).toBe(false);
    // read errors are not a confirmation
    expect((await attestation(async () => { throw new Error("403"); }, now)).ok).toBe(false);
  });

  it("the manual workflow titles a confirming run and no longer requires the input every time", () => {
    const wf = readFileSync(join(ROOT, ".github/workflows/deploy-online-worker.yml"), "utf8");
    expect(wf).toContain(CONFIRMED_TITLE);
    expect(wf).toContain("node scripts/ci/workers-plan.mjs attestation");
    expect(wf).toMatch(/Check Workers Free with the read-only billing token\n(\s+#.*\n)?\s+if: needs\.verify\.outputs\.billing_check == 'required' \|\| vars\.WORKER_BILLING_CHECK == 'on'/);
    expect(wf).toMatch(/verify:\n\s+runs-on: ubuntu-24.04\n\s+outputs:\n\s+billing_check: \$\{\{ steps\.free\.outputs\.billing_check \}\}/);
    expect(wf).not.toContain("inputs.free_plan_confirmed\n");
  });
});
