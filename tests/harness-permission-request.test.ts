import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM scripts without types
import { checkPermissionRequest, renderRequest, EXAMPLE } from "../scripts/harness/permission-request.mjs";
// @ts-expect-error plain ESM scripts without types
import { classifyPr, loadPolicy } from "../scripts/harness/engine.mjs";

/** HARNESS-ENGINEERING-1 follow-up (D-1348, OWNER 12-14): permission expansion only as the narrowest read-only request. */
const codes = (patch: Record<string, any>) => checkPermissionRequest({ ...EXAMPLE, ...patch }).problems.map((p: any) => p.code);

describe("least-permission request check", () => {
  it("the example (one official host, read-only, end date, recovery, alternatives tried) is valid and renders for the OWNER", () => {
    expect(checkPermissionRequest(EXAMPLE)).toEqual({ ok: true, problems: [] });
    const t = renderRequest(EXAMPLE);
    for (const part of ["www.law.go.kr", "읽기 전용", "까지", "다른 작업 영향", "복구 방법", "먼저 시도한 대체 경로"]) expect(t).toContain(part);
  });
  it("requires an alternative that was tried first", () => {
    expect(codes({ alternativesTried: [] })).toContain("alternatives");
    expect(codes({ alternativesTried: [{ what: "x", result: "" }] })).toContain("alternatives");
  });
  it.each([["*"], ["*.com"], ["*.go.kr"], ["https://www.law.go.kr/x"], ["10.0.0.1"], ["localhost"]])("refuses the domain %s", (d) => {
    expect(checkPermissionRequest({ ...EXAMPLE, domains: [d] }).ok).toBe(false);
  });
  it("accepts a bounded wildcard of three labels and refuses more than eight hosts", () => {
    expect(checkPermissionRequest({ ...EXAMPLE, domains: ["*.law.go.kr"] }).ok).toBe(true);
    expect(codes({ domains: Array.from({ length: 9 }, (_, i) => `h${i}.law.go.kr`) })).toContain("domain-count");
  });
  it("refuses blanket scope, sandbox switch-off and anything but read-only", () => {
    expect(codes({ purpose: "전체 인터넷 허용으로 조사 속도를 높임" })).toContain("blanket");
    expect(codes({ recovery: "disable sandbox 후 되돌리기 위해 설정 삭제" })).toContain("blanket");
    expect(codes({ access: "read-write" })).toContain("access");
  });
  it("needs an end, an impact statement and a recovery path", () => {
    expect(codes({ until: "" })).toContain("duration");
    expect(codes({ until: "someday" })).toContain("duration");
    expect(checkPermissionRequest({ ...EXAMPLE, until: "session" }).ok).toBe(true);
    expect(codes({ impact: "없음" })).toContain("impact");
    expect(codes({ recovery: "" })).toContain("recovery");
  });
  it("a secret or repository request names a narrow scope", () => {
    const base = { ...EXAMPLE, kind: "repository", domains: undefined };
    expect(codes({ ...base })).toContain("scope");
    expect(codes({ ...base, scope: "all repositories, admin" })).toContain("scope-wide");
    expect(checkPermissionRequest({ ...base, scope: "oyueo-mm/YachtLab contents:read" }).ok).toBe(true);
  });
});

describe("repository side of the principle", () => {
  it("the principle is in the single source and widening the Claude Code network/sandbox settings needs the permission-expansion gate", () => {
    const policy = loadPolicy();
    expect(policy.principles.map((p: any) => p.id)).toContain("least-permission-expansion");
    const files = [{ filename: ".claude/settings.json", patch: '@@\n+  "sandbox": { "network": { "allowedDomains": ["*"] } }' }];
    expect(classifyPr(files, policy).ownerGates.map((g: any) => g.gate)).toContain("permission-expansion");
  });
});
