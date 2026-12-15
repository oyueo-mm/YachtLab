import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM scripts without types
import { checkReleaseOrder, isClientFile } from "../scripts/ci/release-order.mjs";
// @ts-expect-error plain ESM scripts without types
import { evaluate } from "../scripts/ci/merge-readiness.mjs";

/** HARNESS-ENGINEERING-1 follow-up (D-1349, incident H-015): the 12-14 cookie-session outage, #664 — client ahead of a manual Worker release. */
const f = (filename: string, patch = "@@\n+const a = 1;") => ({ filename, patch });
const workerManual = f("worker/src/accounts-api.ts");
const cookieClient = f("src/identity/session-mode.ts", '@@\n+  const res = await fetch(url, { credentials: "include" });');
const plainClient = f("src/ui/Card.tsx");
const check = (files: any[], body = "", manualWorkerRelease = true) => checkReleaseOrder({ files, body, manualWorkerRelease });
const codes = (r: any) => r.problems.map((p: any) => p.code);

describe("release order: a manual Worker release and a client change in one PR", () => {
  it("the outage: client cookie requests + guarded Worker file, nothing declared → waits for a declaration", () => {
    const r = check([workerManual, cookieClient]);
    expect(r.needed).toBe(true);
    expect(codes(r)).toEqual(["release-order-missing"]);
    expect(r.hazards.map((h: any) => h.id)).toContain("credentials-include");
  });
  it("'gated' (new behaviour off until a follow-up after the Worker release) passes, also with credentialed requests", () => {
    expect(codes(check([workerManual, cookieClient], "설명\n\nRelease-order: gated\n"))).toEqual([]);
  });
  it("'server-compatible' passes for a plain client change but not for a change that needs the new server", () => {
    expect(codes(check([workerManual, plainClient], "Release-order: server-compatible"))).toEqual([]);
    expect(codes(check([workerManual, cookieClient], "Release-order: server-compatible"))).toEqual(["release-order-hazard"]);
  });
  it("is not needed without a manual Worker release or without client files; tests and docs are not client", () => {
    expect(check([cookieClient], "", false).needed).toBe(false);
    expect(check([workerManual, f("worker/src/x.test.ts"), f("tests/a.test.ts"), f("docs/a.md"), f("src/a.test.ts")]).needed).toBe(false);
    expect([isClientFile("src/a.ts"), isClientFile("public/robots.txt"), isClientFile("index.html"), isClientFile("worker/src/a.ts"), isClientFile("src/a.test.tsx")]).toEqual([true, true, true, false, false]);
  });
  it("only ADDED lines are hazards, and the declaration must be its own line", () => {
    expect(check([workerManual, f("src/x.ts", '@@\n-  credentials: "include",\n+  mode: "cors",')], "Release-order: server-compatible").problems).toEqual([]);
    expect(codes(check([workerManual, plainClient], "no Release-order: gated here"))).toEqual(["release-order-missing"]);
    expect(codes(check([workerManual, plainClient], "- Release-order: GATED"))).toEqual([]);
  });
});

describe("merge-readiness carries the check", () => {
  const SHA = "a".repeat(40);
  const pr = (body: string) => ({ number: 9, state: "open", draft: false, merged: false, mergeable: true, mergeable_state: "clean", head: { sha: SHA }, labels: [], body });
  const ci = { name: "ci-result", status: "completed", conclusion: "success", started_at: "2026-12-14T10:00:00Z", completed_at: "2026-12-14T10:10:00Z" };
  const verify = { author_association: "OWNER", created_at: "2026-12-14T10:20:00Z", body: `YACHTLAB-VERIFY sha=${SHA} risk=high result=pass blockers=0` };
  it("waits with release-order-missing, then is ready once the order is declared", () => {
    const files = [workerManual, cookieClient];
    const waiting = evaluate({ pr: pr("no declaration"), files, checkRuns: [ci], comments: [verify] });
    expect(waiting.waiting.map((w: any) => w.code)).toContain("release-order-missing");
    expect(waiting.state).toBe("waiting");
    const ready = evaluate({ pr: pr("Release-order: gated"), files, checkRuns: [ci], comments: [verify] });
    expect(ready.waiting.map((w: any) => w.code)).not.toContain("release-order-missing");
  });
});

describe("H-016: a client that declares a server requirement is not 'server-compatible'", () => {
  const contract = f("public/client-contract.json", '@@\n+  "requires": ["credentialedCors"]');
  it("adding a requirement to the client contract needs 'gated' when a manual Worker release is in the same PR", () => {
    expect(codes(check([workerManual, contract], "Release-order: server-compatible"))).toEqual(["release-order-hazard"]);
    expect(codes(check([workerManual, contract], "Release-order: gated"))).toEqual([]);
  });
});
