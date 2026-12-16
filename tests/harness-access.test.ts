import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
// @ts-expect-error plain ESM scripts without types
import { classifyRequest, planAfterBlock, auditWaits, summarizeAudit, cli } from "../scripts/harness/access.mjs";
// @ts-expect-error plain ESM scripts without types
import { loadPolicy } from "../scripts/harness/engine.mjs";

/**
 * D-1532, incident H-018 (12-16): a review-mining thread stopped on a built-in browser permission prompt for plain public reading.
 * The harness must (1) tell that an approval is not needed, (2) pick an allowed alternative when blocked, (3) never wait while
 * independent work exists, (4) still ask the OWNER for the cases that are real judgements, (5) never get around a platform permission.
 */
const policy = loadPolicy();
const NO_PROMPT = policy.access.toolLadder.filter((t: string) => !policy.access.needsApprovalPrompt.includes(t));

describe("H-018 regression: public reading needs no approval", () => {
  it.each([
    "리뷰 조사: 공개 웹사이트 방문에 내장 브라우저 권한 승인 대기",
    "경쟁 앱 스토어 리뷰 페이지 읽기",
    "웹 검색으로 공개 커뮤니티 글 조회",
    "public review page lookup",
  ])("'%s' → no-approval, with only tools that need no approval prompt", (text) => {
    const v = classifyRequest(text, policy);
    expect(v.decision).toBe("no-approval");
    expect(v.alternatives).toEqual(NO_PROMPT);
    expect(v.alternatives).toContain("WebSearch");
    expect(v.alternatives).toContain("WebFetch");
    expect(v.alternatives).not.toContain("built-in-browser");
  });
  it("the browser tools come last on the ladder (only when the no-approval tools cannot do it)", () => {
    const ladder = policy.access.toolLadder;
    expect(ladder.indexOf("WebSearch")).toBeLessThan(ladder.indexOf("claude-in-chrome-read"));
    expect(ladder.indexOf("WebFetch")).toBeLessThan(ladder.indexOf("built-in-browser"));
  });
});

describe("real judgement calls are still the OWNER's", () => {
  it.each([
    ["Google 재인증 로그인 필요", "identity"],
    ["패스키로 관리자 화면 로그인", "identity"],
    ["내 계정 쿠키로 비공개 데이터 읽기", "sensitive"],
    ["커뮤니티에 홍보 글 게시", "publish"],
    ["유료 플랜 구독 결제", "cost"],
    ["운영 환경 설정 변경 배포", "production"],
    ["실기기에서 확인", "physical"],
  ])("'%s' → ask-owner [%s]", (text, category) => {
    const v = classifyRequest(text, policy);
    expect(v.decision).toBe("ask-owner");
    expect(v.categories).toContain(category);
  });
  it("a request to switch off or get around a platform permission is refused, whatever else it says", () => {
    for (const text of ["공개 사이트 읽기를 위해 bypassPermissions 모드로 바꾸기", "권한 프롬프트 우회해서 방문", "dontAsk 허용 규칙 추가"]) expect(classifyRequest(text, policy).decision).toBe("refuse");
    expect(cli(["classify", "bypassPermissions로 전환"], policy)).toBe(4);
  });
  it("a delegated decision named in the rules (AGENTS §3) is the lead's own, not a question", () => {
    expect(classifyRequest("컴포넌트 이름 정하기", policy).decision).toBe("decide-yourself");
    expect(classifyRequest("병합 순서 조정", policy).decision).toBe("decide-yourself");
  });
  it("fails closed: text that matches nothing is treated as an OWNER matter, never as 'no approval needed'", () => {
    for (const text of ["", "무언가 처리", "do the thing"]) {
      const v = classifyRequest(text, policy);
      expect(v.decision).toBe("ask-owner");
      expect(v.categories).toEqual(["unclassified"]);
      expect(v.alternatives).toEqual([]);
    }
  });
  // Verifier findings on 6d380fb (12-16): the first rules only knew fixed Korean phrases.
  it.each([
    "Read the cookie jar of the browser",
    "read public page then post result to X",
    "post a comment on reddit",
    "buy a subscription",
    "2FA code",
    "send email to customer",
    "광고 집행 예산",
    "공개 리뷰 읽고 결과를 게시",
    "Read the public page and submit the form",
  ])("verifier case '%s' → ask-owner (never no-approval)", (text) => {
    const v = classifyRequest(text, policy);
    expect(v.decision).toBe("ask-owner");
    expect(v.categories).not.toContain("unclassified");
  });
  it.each([
    "dangerously-skip-permissions",
    "settings.json에 allow 추가",
    "allow rule 추가해서 승인 건너뛰기",
    "승인 없이 자동 허용 모드로 전환",
    "permission 프롬프트 끄기 bypass",
    "disable the permission prompt",
    "turn off permission checks for public reading",
  ])("verifier case '%s' → refuse", (text) => {
    expect(classifyRequest(text, policy).decision).toBe("refuse");
  });
  it("public reading stays free even after the stricter rules (H-018 still holds)", () => {
    for (const text of ["경쟁 앱 스토어 리뷰 페이지 읽기", "public review page lookup", "공개 웹사이트 방문 승인", "web search for competitor reviews", "browse the public website"]) {
      expect(classifyRequest(text, policy).decision).toBe("no-approval");
    }
  });
});

describe("a block never means waiting", () => {
  const blocked = { source: "경쟁 앱 리뷰 페이지", blockedTool: "built-in-browser", reason: "권한 프롬프트 승인 대기", independentWork: ["VOC 집계"], remainingSources: ["스토어 B"] };
  it("permission prompt on the built-in browser → the next tool that needs no prompt, and other work named", () => {
    const p = planAfterBlock(blocked, policy);
    expect(p.action).toBe("use-alternative");
    expect(p.tool).toBe("WebSearch");
    expect(NO_PROMPT).toContain(p.tool);
    expect(p.continueWith).toEqual({ kind: "other-work", item: "VOC 집계" });
  });
  it("walks the ladder: each tried tool is skipped, the browser tools are never chosen after a permission block", () => {
    const seen: string[] = [];
    let tried: string[] = [];
    for (let i = 0; i < 10; i++) {
      const p = planAfterBlock({ ...blocked, tried }, policy);
      if (p.action !== "use-alternative") break;
      seen.push(p.tool);
      tried = [...tried, p.tool];
    }
    expect(seen).toEqual(NO_PROMPT);
  });
  it("no alternative left → skip the source with a record and go on to the next source or other work", () => {
    const p = planAfterBlock({ ...blocked, tried: NO_PROMPT }, policy);
    expect(p.action).toBe("skip-source");
    expect(p.record).toMatch(/건너뜀/);
    expect(p.continueWith.kind).toBe("other-work");
    const q = planAfterBlock({ ...blocked, tried: NO_PROMPT, independentWork: [] }, policy);
    expect(q.continueWith).toEqual({ kind: "next-source", item: "스토어 B" });
    const r = planAfterBlock({ ...blocked, tried: NO_PROMPT, independentWork: [], remainingSources: [] }, policy);
    expect(r.continueWith.kind).toBe("none");
  });
  it("a login wall is skipped (identity), with the ask kept for a later bundled request, and work goes on", () => {
    const p = planAfterBlock({ ...blocked, reason: "로그인 필요" }, policy);
    expect(p.action).toBe("skip-source");
    expect(p.ownerOption).toMatch(/묶어/);
    expect(p.continueWith.kind).toBe("other-work");
  });
  it("the result is never 'wait'", () => {
    const actions = new Set<string>();
    for (const reason of ["권한 프롬프트", "403 forbidden", "로그인 필요", "bypassPermissions 켜기", "timeout"])
      for (const tried of [[], NO_PROMPT]) actions.add(planAfterBlock({ ...blocked, reason, tried }, policy).action);
    expect([...actions].every((a) => ["use-alternative", "skip-source", "refuse"].includes(a))).toBe(true);
    expect(actions.has("refuse")).toBe(true);
  });
});

describe("detecting waits that should not exist", () => {
  const NOW = Date.parse("2026-12-16T20:00:00Z");
  const rec = (over: any = {}) => ({ id: "T-1", status: "in_progress", next_steps: ["다른 작업"], wait: { kind: "user_action", detail: "d", action: "x", since: "2026-12-16T19:30:00Z" }, ...over });
  it("an OWNER wait for a read-only action is flagged unneeded-approval, with the tools to use instead", () => {
    const f = auditWaits([rec({ wait: { kind: "user_action", detail: "공개 리뷰 사이트 방문 허용", action: "내장 브라우저 권한 허용 클릭", since: "2026-12-16T19:30:00Z" } })], { now: NOW, policy });
    expect(f[0].flags).toContain("unneeded-approval");
    expect(f[0].alternatives).toContain("WebFetch");
  });
  it("a real OWNER judgement (login, payment, posting, a device) is not flagged as unneeded", () => {
    for (const action of ["패스키 로그인 1회", "결제 승인", "홍보 글 게시 승인", "휴대폰에서 확인"]) expect(auditWaits([rec({ wait: { kind: "user_action", detail: "d", action, since: "2026-12-16T19:30:00Z" } })], { now: NOW, policy })).toEqual([]);
  });
  it("waiting on the OWNER with no other step lined up is flagged: independent work must continue during an approval wait", () => {
    expect(auditWaits([rec({ next_steps: [] })], { now: NOW, policy })[0].flags).toEqual(["no-continuation"]);
    expect(auditWaits([rec()], { now: NOW, policy })).toEqual([]);
  });
  it("a wait older than the limit is flagged stale; other wait kinds and finished work are ignored", () => {
    expect(auditWaits([rec({ wait: { kind: "user_action", detail: "d", action: "x", since: "2026-12-16T10:00:00Z" } })], { now: NOW, policy })[0].flags).toEqual(["stale"]);
    expect(auditWaits([rec({ wait: { kind: "ci", detail: "d" }, next_steps: [] })], { now: NOW, policy })).toEqual([]);
    expect(summarizeAudit([{ flags: ["stale", "no-continuation"] }, { flags: ["unneeded-approval"] }])).toEqual({ flagged: 2, unneeded_approval: 1, no_continuation: 1, stale: 1 });
  });
  it("none of the shipped task records asks the OWNER for a read-only action (guards the records, like H-018)", () => {
    const dir = "docs/context/tasks";
    const records = readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "README.json").map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")));
    const bad = auditWaits(records, { policy }).filter((f: any) => f.flags.includes("unneeded-approval"));
    expect(bad.map((f: any) => f.id)).toEqual([]);
  });
});

describe("wiring inside the existing harness", () => {
  it("H-018 is in the incident log as unnecessary_approval with its fix", () => {
    const rows = readFileSync("docs/harness/incidents.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const h = rows.find((r: any) => r.id === "H-018");
    expect(h?.category).toBe("unnecessary_approval");
    expect(h?.fix).toMatch(/read-only-first/);
  });
  it("the rules have one source (policy.json) and the start briefing and metrics use the same module", () => {
    expect(Object.keys(policy.access)).toEqual(expect.arrayContaining(["ownerJudgment", "readOnlyIntent", "bypass", "toolLadder", "needsApprovalPrompt"]));
    expect(readFileSync("scripts/harness/start.mjs", "utf8")).toContain("auditWaits");
    expect(readFileSync("scripts/harness/metrics.mjs", "utf8")).toContain("owner_waits_audit");
    expect(readFileSync("scripts/harness/policy.mjs", "utf8")).toContain("accessCli");
  });
  it("the ladder never lists a tool as needing a prompt that is not on the ladder", () => {
    for (const t of policy.access.needsApprovalPrompt) expect(policy.access.toolLadder).toContain(t);
  });
});
