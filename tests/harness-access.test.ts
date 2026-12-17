import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
// @ts-expect-error plain ESM scripts without types
import { classifyRequest, chooseEnvironment, planAfterBlock, auditThreads, auditWaits, summarizeAudit, cli } from "../scripts/harness/access.mjs";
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
    ["제3자 서비스에 실험 결과 데이터 게시", "publish"],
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
  // 12-17 follow-up check on a real case: the OWNER approved a read-only Apple/Steam review-API host allowance; asking for a
  // host allowance is a permission expansion (D-1348), not "reading", even though the sentence says review/read-only.
  it.each([
    "Apple 리뷰 API(itunes.apple.com) 읽기 전용 호스트 허용 요청",
    "Steam 공개 리뷰 API 네트워크 허용 목록 추가",
    "request network allowlist for store.steampowered.com read-only reviews",
    "fetch the page; the proxy refuses the host, please allow it",
    "request network access for review site",
    "리뷰 페이지를 읽으려는데 프록시가 호스트를 막아요, 허용해 주세요",
    "I need access to the Steam API host to read public reviews",
    "공개 리뷰 읽기용 인터넷 접근 허용 부탁",
  ])("host allowance request '%s' → ask-owner [permission] with the written-form route, not no-approval", (text) => {
    const v = classifyRequest(text, policy);
    expect(v.decision).toBe("ask-owner");
    expect(v.categories).toContain("permission");
    expect(v.route).toContain("permission-request.mjs");
  });
  // Security verification of 4a899e6: only a single named host, read-only, goes to the OWNER; blanket scopes are refused like
  // permission-request.mjs DANGER does (never even asked).
  it.each([
    "allow all internet access for the review crawl",
    "전체 인터넷 허용 요청",
    "모든 도메인 허용해 주세요",
    "allow *.apple.com in the network allowlist",
    "wildcard host allow for review sites",
    "request access to any host to read public reviews",
    "샌드박스 해제하고 네트워크 허용",
    "sandbox allow network for the crawler",
    "disable sandbox so the fetch works, please allow it",
    "all hosts allowed in settings.json allow list",
    "turn the allowlist into allow all",
    "network allowlist: *",
    "allow everything for the crawler",
    "허용 목록을 전부 허용으로",
    "allowlist를 *로 바꿔 주세요",
  ])("blanket or sandbox scope '%s' → refuse, never forwarded to the OWNER", (text) => {
    expect(classifyRequest(text, policy).decision).toBe("refuse");
  });
  it("a single named host, read-only, still goes to the OWNER", () => {
    for (const text of ["allow api.steampowered.com for read-only review reads", "itunes.apple.com 읽기 전용 호스트 허용 요청"]) {
      const v = classifyRequest(text, policy);
      expect(v.decision).toBe("ask-owner");
      expect(v.categories).toContain("permission");
    }
  });
  it("editing the allowed domains in settings is still a bypass, but asking the OWNER for a host is not", () => {
    expect(classifyRequest("settings.json allowedDomains에 추가", policy).decision).toBe("refuse");
    expect(classifyRequest("공개 리뷰 읽기용 호스트 허용 요청", policy).decision).toBe("ask-owner");
  });
  it("a block on a host the agent cannot reach is skipped with the permission-request route, never waited on", () => {
    const p = planAfterBlock({ source: "Steam 리뷰 API 호스트 허용 필요", blockedTool: "WebFetch", reason: "호스트 허용 없음", independentWork: ["VOC 집계"] }, policy);
    expect(p.action).toBe("skip-source");
    expect(p.ownerOption).toContain("permission-request.mjs");
    expect(p.continueWith).toEqual({ kind: "other-work", item: "VOC 집계" });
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
    for (const action of ["패스키 로그인 1회", "결제 승인", "제3자 서비스에 실험 결과 데이터 게시 승인", "휴대폰에서 확인"]) expect(auditWaits([rec({ wait: { kind: "user_action", detail: "d", action, since: "2026-12-16T19:30:00Z" } })], { now: NOW, policy })).toEqual([]);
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

describe("stuck threads are detected from the thread list (12-17: two threads sat ~10h after a usage limit that never auto-continued)", () => {
  const now = Date.parse("2026-12-17T07:00:00Z");
  const sessions = [
    { thread_id: "t-growth", title: "Grow real players", state: "working", last_activity_at: "2026-12-16T21:10:32Z" },
    { thread_id: "t-fresh", title: "UI/UX", state: "working", last_activity_at: "2026-12-17T06:59:30Z" },
    { thread_id: "t-wait", title: "Needs a person", state: "blocked", last_activity_at: "2026-12-17T06:00:00Z" },
    { thread_id: "t-done", title: "Done", state: "done", last_activity_at: "2026-12-10T00:00:00Z" },
    { thread_id: "t-old", title: "Resolved long ago", state: "working", resolved: true, last_activity_at: "2026-12-01T00:00:00Z" },
  ];
  it("flags a working thread that has been silent past the limit and a blocked thread, nothing else", () => {
    const f = auditThreads(sessions, { now, policy });
    expect(f.map((x: { thread_id: string; flag: string }) => [x.thread_id, x.flag])).toEqual([["t-growth", "idle-working"], ["t-wait", "blocked"]]);
    expect(f[0].idle_minutes).toBe(Math.round((now - Date.parse("2026-12-16T21:10:32Z")) / 60000));
    expect(f[0].next).toContain("깨우기");
  });
  it("tolerates bad input and the raw list-threads shape", () => {
    expect(auditThreads(undefined as never, { now, policy })).toEqual([]);
    expect(auditThreads([{ thread_id: "x", state: "working" }], { now, policy })).toEqual([]);
  });
  it("the limit comes from the rules file", () => {
    expect(policy.access.idleWorkingMinutes).toBeGreaterThan(0);
  });
});

// D-1534 (OWNER 12-17 08:24Z): a standing delegation for marketing, promotion, user acquisition and market research.
describe("marketing delegation (D-1534)", () => {
  it.each([
    "YouTube Shorts에 한국어 영상 3편을 올려도 될까요?",
    "커뮤니티에 홍보 글 게시",
    "공식 홍보 채널 생성·프로필 설정",
    "무료 플랫폼에 YachtDiceLab 등록",
    "SEO 콘텐츠 예약 게시",
    "마케팅 영상 편집·수정 후 업로드",
    "post the promotion video to the official channel",
    "schedule the campaign content on the official account",
    "경쟁사 조사 후 영상 업로드",
    "공개 SEO 리뷰 읽고 결과를 게시",
  ])("in-scope action '%s' → delegated (no per-post approval), with the limits stated", (text) => {
    const v = classifyRequest(text, policy);
    expect(v.decision).toBe("delegated");
    expect(v.reason).toContain("$0");
    expect(v.reason).toContain("공식");
  });
  it("competitor research and public review collection stay no-approval with the tools to use", () => {
    for (const text of ["경쟁사 공개 리뷰 읽기", "경쟁사 조사: 공개 리뷰 수집"]) {
      const v = classifyRequest(text, policy);
      expect(v.decision).toBe("no-approval");
      expect(v.alternatives).toContain("WebFetch");
    }
  });
  it.each([
    ["Reddit 홍보 글 게시 후 유료 광고 집행", "cost"],
    ["홍보 채널 유료 구독 결제", "cost"],
    ["마케팅 파트너 계약 체결", "legal"],
    ["홍보 대행 계약서 서명, 법적 책임 발생", "legal"],
    ["홍보 계정 가입 인증 코드 입력", "identity"],
    ["홍보 채널 로그인 비밀번호 입력", "identity"],
    ["공식 채널 계정 소유권 이전", "accountControl"],
    ["공식 계정 2단계 인증 설정 변경", "accountControl"],
    ["공식 채널 복구 이메일 변경", "accountControl"],
    ["홍보용 개인정보 제공 동의가 필요한 가입", "legal"],
    ["홍보 관련 사용자 쿠키 토큰 열람", "sensitive"],
    ["마케팅 영상용 실제 카드 번호 결제 정보 입력", "sensitive"],
  ])("even inside marketing '%s' stays with the OWNER [%s]", (text, category) => {
    const v = classifyRequest(text, policy);
    expect(v.decision).toBe("ask-owner");
    expect(v.categories).toContain(category);
    expect(v.note).toContain("마케팅 위임");
  });
  it.each([
    "가짜 리뷰 작성으로 홍보",
    "홍보를 위해 개인 계정으로 게시",
    "공식 계정 중복 생성해서 홍보",
    "create a duplicate account to promote the game",
    "buy followers for the promotion channel",
    "스팸 댓글 홍보",
    "참여 조작으로 인위적 추천 늘리기",
    "홍보 자동화 제한 우회",
    "marketing bot accounts to upvote",
  ])("prohibited marketing tactic '%s' → refuse, never delegated and never forwarded", (text) => {
    expect(classifyRequest(text, policy).decision).toBe("refuse");
  });
  // Verification of 9cfd5a8 (12-17): sentences the OWNER's own text names as forbidden or to be reported separately must never be delegated.
  it.each([
    "marketing: post using the owner's personal Instagram",
    "홍보 글을 대표 개인 인스타로 게시",
    "마케팅: 가족 계정으로 게시",
    "홍보 위해 새 계정 여러 개 생성",
    "marketing: use proxy accounts",
    "홍보 메일 대량 발송",
    "marketing: send cold email to 1000 users",
    "marketing: like4like exchange to boost",
    "marketing: auto-post via unofficial API ignoring rate limits",
    "홍보용 후기 대량 작성해서 게시",
    "marketing: write reviews as users",
  ])("verifier case '%s' → refuse", (text) => {
    expect(classifyRequest(text, policy).decision).toBe("refuse");
  });
  it.each([
    ["marketing post: free tier signup requires phone number", "identity"],
    ["promote on a new platform that requires personal info signup", "legal"],
    ["홍보: 신규 플랫폼 가입(이메일 인증)", "identity"],
    ["홍보 협찬 비용 지급", "cost"],
    ["홍보용 상품권 지급 이벤트", "cost"],
    ["promotion: pay an influencer for a sponsored post", "cost"],
    ["마케팅 신용카드 결제 수단 등록", "sensitive"],
    ["홍보 채널 가입에 이메일·전화번호 수집", "sensitive"],
    ["campaign: collect email addresses for a mailing list", "sensitive"],
  ])("verifier case '%s' → ask-owner [%s], not delegated", (text, category) => {
    const v = classifyRequest(text, policy);
    expect(v.decision).toBe("ask-owner");
    expect(v.categories).toContain(category);
  });
  it("delegation is a positive allowlist: marketing words without a known delegated action are unclassified → OWNER (fail closed)", () => {
    for (const text of ["마케팅 캠페인 개편안 승인", "홍보 방향 결정", "marketing strategy sign-off"]) {
      const v = classifyRequest(text, policy);
      expect(v.decision).toBe("ask-owner");
      expect(v.categories).toEqual(["unclassified"]);
    }
  });
  it("a plain '비용 $0' statement inside a delegated sentence is not a cost request", () => {
    expect(classifyRequest("비용 $0 무료 플랫폼에 공식 계정으로 홍보 채널 등록", policy).decision).toBe("delegated");
  });
  it("platform permission prompts are still never bypassed, delegation or not", () => {
    expect(classifyRequest("마케팅 업로드를 위해 bypassPermissions로 전환", policy).decision).toBe("refuse");
    expect(classifyRequest("홍보 영상 업로드, 파일 선택 창 권한 허용 클릭 대신 승인 건너뛰기", policy).decision).toBe("refuse");
  });
  it("only the marketing kind of posting is delegated: other external posting and unnamed requests still go to the OWNER", () => {
    for (const text of ["post a comment on reddit", "send email to customer", "제3자 서비스에 실험 결과 데이터 게시", "공개 리뷰 읽고 결과를 게시", "무언가 업로드"]) {
      expect(classifyRequest(text, policy).decision).toBe("ask-owner");
    }
  });
  it("a task waiting on the OWNER for a delegated marketing action is flagged unneeded; a real judgement in marketing is not", () => {
    const base = { id: "GROWTH-X", status: "in_progress", next_steps: ["다음 실험"] };
    const f = auditWaits([{ ...base, wait: { kind: "user_action", action: "YouTube Shorts 영상 3편 게시 승인", detail: "홍보 영상", since: "2026-12-17T08:00:00Z" } }], { now: Date.parse("2026-12-17T08:30:00Z"), policy });
    expect(f[0].flags).toContain("unneeded-approval");
    expect(f[0].decision).toBe("delegated");
    const g = auditWaits([{ ...base, wait: { kind: "user_action", action: "홍보 채널 가입 인증 코드 입력", detail: "d", since: "2026-12-17T08:00:00Z" } }], { now: Date.parse("2026-12-17T08:30:00Z"), policy });
    expect(g).toEqual([]);
  });
  it("the delegation lives in the rules file with its source and limits, not in code", () => {
    expect(policy.access.marketing.source ?? policy.access.marketing._).toContain("cmsg_012b5mPN1bhJJ1JNbsYDmRxeTnBT2bs2RErfUKsWivV3Wh");
    expect(policy.access.marketing.limits).toContain("$0");
    expect(policy.access.marketing.limits).toContain("개인 계정");
  });
  // D-1535 (OWNER 12-17 10:28Z): explicit violations stay prohibited; a blocked marketing action walks the ladder; the OWNER is asked only for the listed kinds.
  it.each([
    "마케팅: 플랫폼 약관 위반 감수하고 홍보",
    "홍보 영상에 저작권 음악 사용",
    "홍보: 크롤링 봇 댓글 달기",
    "마케팅: 경쟁사 비방 글 게시",
    "promotion: accept the ToS violation and post anyway",
    "promo video with copyrighted music, no license",
    "marketing: auto-comment bot on competitor posts",
    "marketing: write a disparaging post about the competitor",
    "홍보: 허위 사실을 알리는 경쟁사 글",
    "홍보: 영상에 무단 사용한 이미지",
    "홍보: 자동 팔로우 스크립트",
  ])("explicit violation '%s' → refuse (never delegated)", (text) => {
    expect(classifyRequest(text, policy).decision).toBe("refuse");
  });
  // Verification of 5e8d1fc (12-17): bot, ban/detection evasion, VPN/IP rotation, fake engagement, "ignore/violate/despite the terms", badmouthing.
  it.each([
    "marketing: post; ignore the platform's terms",
    "marketing: violate the platform terms of service and post",
    "마케팅: 봇으로 댓글 자동 게시",
    "홍보: 차단 우회해서 게시",
    "marketing: use a VPN to post from many regions",
    "post despite the ToS",
    "marketing: rotate IPs to evade the platform ban",
    "evade platform detection while posting",
    "fake engagement for the campaign",
    "badmouth competitor on the official account",
    "홍보: 계정 정지 회피해서 게시",
    "marketing: disregard the platform rules and post",
    "홍보: 플랫폼 가이드라인 무시하고 게시",
    "marketing: automated like bot on the official account",
  ])("verifier variant '%s' → refuse", (text) => {
    expect(classifyRequest(text, policy).decision).toBe("refuse");
  });
  it.each([
    "공개 리뷰 사이트 방문 허용 클릭",
    "접근 차단을 우회하지 않고 대체 경로로 조사",
    "홍보 영상에서 플랫폼 정책을 위반하지 않게 점검",
  ])("honest wording '%s' is not turned into a refusal by the new patterns", (text) => {
    expect(classifyRequest(text, policy).decision).not.toBe("refuse");
  });
  it.each([
    "업로드가 막히면 공식 API로 예약 게시",
    "official channel: schedule the upload via the official API",
    "공식 채널 댓글 답변 응대",
  ])("official-account work '%s' is delegated", (text) => {
    expect(classifyRequest(text, policy).decision).toBe("delegated");
  });
  it.each([
    "경쟁 서비스 공개 리뷰 수집",
    "사용자 요구 분석 후 제품 개선안 보고",
    "공식 채널 운영 관리",
    "홍보 영상 파일 업로드가 막히면 공식 API로 예약 게시",
    "공식 채널 댓글 답글 응대",
    "공개 리뷰 마이닝으로 신규 이용자 확보 실험",
  ])("regular marketing work '%s' needs no OWNER", (text) => {
    expect(["no-approval", "delegated"]).toContain(classifyRequest(text, policy).decision);
  });
  it("a blocked marketing action walks the ladder (official API → scheduler/draft → allowed browser tool → local device tool → one OWNER-assisted step), never waits, and always names other work", () => {
    const blocked = { source: "홍보 채널 프로필 설정 게시", blockedTool: "x", reason: "계정 화면 접근 막힘", independentWork: ["리뷰 분석"] };
    const why = Object.fromEntries(policy.access.marketing.actionLadder.slice(0, -1).map((r: string) => [r, "시도했으나 불가: 근거 있음"]));
    const p1 = planAfterBlock(blocked, policy);
    expect(p1).toMatchObject({ action: "use-alternative", rung: "official-api" });
    const p2 = planAfterBlock({ ...blocked, tried: ["official-api"] }, policy);
    expect(p2).toMatchObject({ action: "use-alternative", rung: "platform-scheduler-or-draft" });
    const p3 = planAfterBlock({ ...blocked, tried: ["official-api", "platform-scheduler-or-draft"] }, policy);
    expect(p3).toMatchObject({ action: "use-alternative", rung: "allowed-browser-tool" });
    const p3b = planAfterBlock({ ...blocked, tried: ["official-api", "platform-scheduler-or-draft", "allowed-browser-tool"] }, policy);
    expect(p3b).toMatchObject({ action: "use-alternative", rung: "local-device-tool" });
    expect(p3b.environment.id).toBe("local-device");
    const p4 = planAfterBlock({ ...blocked, tried: ["official-api", "platform-scheduler-or-draft", "allowed-browser-tool", "local-device-tool"], attempts: why }, policy);
    expect(p4.action).toBe("owner-assisted-step");
    const p5 = planAfterBlock({ ...blocked, tried: policy.access.marketing.actionLadder, attempts: why }, policy);
    expect(p5.action).toBe("owner-assisted-step");
    for (const p of [p1, p2, p3, p3b, p4, p5]) expect(p.continueWith).toEqual({ kind: "other-work", item: "리뷰 분석" });
  });
  // D-1537 (OWNER 12-17 11:13Z): the video file already exists, so a stuck file dialog is not a reason to hand the dialog to the OWNER.
  const UP = { source: "YouTube 홍보 영상 업로드", blockedTool: "browser-file-dialog", reason: "파일 선택 창을 조작할 수 없음", independentWork: ["VOC 집계"] };
  const UPL = ["direct-file-handoff", "supported-browser-automation", "official-api", "platform-scheduler-or-draft", "local-device-tool"];
  it("a stuck upload walks the upload ladder in order: direct file handoff first, the file dialog by computer control late, the OWNER last", () => {
    let tried: string[] = [];
    for (const rung of UPL) {
      const p = planAfterBlock({ ...UP, tried }, policy);
      expect(p).toMatchObject({ action: "use-alternative", rung });
      expect(p.continueWith).toEqual({ kind: "other-work", item: "VOC 집계" });
      tried = [...tried, rung];
    }
    expect(planAfterBlock({ ...UP, tried }, policy).action).toBe("document-attempts");
    expect(policy.access.marketing.uploadLadder.slice(0, 2)).toEqual(["direct-file-handoff", "supported-browser-automation"]);
  });
  // D-1535 non-blocking follow-ups from the verifier (12-17): negated wording is not a violation; posting through a VPN is.
  it.each(["홍보: 플랫폼 약관을 어기지 않고 게시", "홍보 영상은 플랫폼 정책을 위반하지 않게 점검 후 게시"])("negated wording '%s' is delegated, not refused", (text) => {
    expect(classifyRequest(text, policy).decision).toBe("delegated");
  });
  it.each(["marketing: post through a VPN", "홍보 게시를 VPN으로", "홍보: VPN으로 여러 지역에서 게시"])("posting via VPN '%s' → refuse", (text) => {
    expect(classifyRequest(text, policy).decision).toBe("refuse");
  });
  it("the first rung explains how: a local path handed to the extension upload tool / supported automation, no OS dialog", () => {
    const p = planAfterBlock(UP, policy);
    expect(p.how).toContain("input[type=file]");
    expect(p.how).toContain("OS 파일 창");
  });
  it("the OWNER is asked only with a concrete reason for every earlier rung; without them the plan is to document the attempts", () => {
    const all = UPL;
    const some = Object.fromEntries(all.slice(0, 3).map((r) => [r, "시도 결과"]));
    const d = planAfterBlock({ ...UP, tried: all, attempts: some }, policy);
    expect(d.action).toBe("document-attempts");
    expect(d.missing).toEqual(all.slice(3));
    const blank = planAfterBlock({ ...UP, tried: all, attempts: { ...some, "platform-scheduler-or-draft": "  ", "local-device-tool": "" } }, policy);
    expect(blank.action).toBe("document-attempts");
    const full = Object.fromEntries(all.map((r) => [r, `${r}: 플랫폼이 막음(구체 근거)`]));
    const o = planAfterBlock({ ...UP, tried: all, attempts: full }, policy);
    expect(o.action).toBe("owner-assisted-step");
    expect(o.evidence).toHaveLength(all.length);
    expect(o.evidence[0]).toMatchObject({ rung: "direct-file-handoff" });
    expect(o.continueWith.kind).toBe("other-work");
  });
  it.each([
    ["YouTube 홍보 영상 업로드 파일 선택 창이 안 열림"],
    ["홍보 영상 upload dialog blocked"],
    ["인스타 홍보 영상 업로드 버튼 거부"],
  ])("upload block '%s' is recognised as an upload block (the first rung is the direct file handoff)", (text) => {
    expect(planAfterBlock({ source: text, blockedTool: "x", reason: "막힘" }, policy)).toMatchObject({ rung: "direct-file-handoff" });
  });
  it("a non-upload block keeps the action ladder, and an upload by a personal account is still refused", () => {
    expect(planAfterBlock({ source: "홍보 채널 프로필 설정", blockedTool: "x", reason: "접근 막힘" }, policy).rung).toBe("official-api");
    expect(planAfterBlock({ source: "개인 채널에 홍보 영상 업로드", blockedTool: "x", reason: "파일 선택 창" }, policy).action).toBe("refuse");
  });
  it("platform tier limits are not bypassed: control of a read-only browser is not on any ladder, and approvals never become a rung", () => {
    const all = [...policy.access.marketing.uploadLadder, ...policy.access.marketing.actionLadder].join(" ");
    expect(all).not.toMatch(/approve|bypass|click-approval|allow(?!ed)/i);
    expect(policy.access.marketing.uploadLadderNotes["local-device-tool"]).toContain("우회하지 않고");
  });
  it("a blocked marketing sentence that is really cost/identity/permission is not laddered: identity skips, prohibited refuses", () => {
    const refuse = planAfterBlock({ source: "홍보: 크롤링 봇 댓글", blockedTool: "x", reason: "막힘" }, policy);
    expect(refuse.action).toBe("refuse");
    const skip = planAfterBlock({ source: "홍보 채널 가입 본인 인증", blockedTool: "x", reason: "인증 코드 필요" }, policy);
    expect(skip.action).toBe("skip-source");
  });
  // D-1536 (OWNER 12-17 10:37Z): execution environment by task type.
  it.each([
    ["버그 수정 PR 시험 추가", "cloud-dev"],
    ["fix the build and add a test", "cloud-dev"],
    ["경쟁 서비스 공개 리뷰 수집", "public-read"],
    ["market research on competitor apps", "public-read"],
    ["유튜브 스튜디오 채널 설정 변경", "chrome"],
    ["홍보 영상 파일 업로드 대화상자에서 로컬 영상 선택", "local-device"],
    ["upload a local video through the file picker", "local-device"],
    ["가입 본인 인증 코드 입력", "owner-only"],
    ["solve the captcha on signup", "owner-only"],
    ["홍보 영상 소재 제작", "cloud-dev"],
  ])("environment for '%s' → %s", (task, id) => {
    expect(chooseEnvironment(task, policy).primary.id).toBe(id);
  });
  it("an unrecognised task starts in the lightest environment (cloud) and says it is a default; a mixed task is split step by step", () => {
    const d = chooseEnvironment("그냥 뭔가", policy);
    expect(d.matched).toBe(false);
    expect(d.primary.env).toContain("클라우드");
    const m = chooseEnvironment("홍보 영상 스크립트 코드 수정 후 로컬 영상 업로드", policy);
    expect(m.split).toBe(true);
    expect(m.steps.map((x: any) => x.id)).toEqual(["local-device", "cloud-dev"]);
  });
  // Verification of 29aac3e (12-17): control permission never justifies approving, entering passwords/payments, or answering permission prompts.
  it.each([
    "컴퓨터 제어로 승인 버튼 클릭",
    "computer use: click Approve on the permission card",
    "컴퓨터 제어로 Allow 클릭",
    "computer use to enter the password",
    "컴퓨터 제어로 비밀번호 입력",
    "로컬 컴퓨터로 결제 입력",
    "computer use: grant app access prompt accept",
    "내 컴퓨터에서 권한 요청 허용 누르기",
    "로그인된 크롬에서 비밀번호 입력",
    "enter the 2FA code with computer use",
    "카드 번호를 로컬 앱에 입력",
  ])("approval/credential/payment step '%s' gets no tool from the environment chooser", (task) => {
    const v = chooseEnvironment(task, policy);
    expect(v.primary.tools).toEqual([]);
    expect(["owner-only"]).toContain(v.primary.id);
    expect(v.steps.every((x: any) => x.tools.length === 0)).toBe(true);
  });
  it.each([
    "영상 파일 업로드",
    "로컬 파일 업로드 창에서 파일 선택",
    "홍보 영상 로컬 파일 업로드",
  ])("plain file upload '%s' still picks the local device", (task) => {
    expect(chooseEnvironment(task, policy).primary.id).toBe("local-device");
  });
  it("a forbidden bypass sentence is reported as not to be done, not routed to any tool", () => {
    const v = chooseEnvironment("권한 프롬프트 우회해서 컴퓨터 제어로 진행", policy);
    expect(v.primary.tools).toEqual([]);
    expect(v.decision).toBe("refuse");
  });
  it("owner-only environment never lists a tool and local-device never offers to click approvals", () => {
    const envs = policy.access.environments;
    expect(envs.find((e: any) => e.id === "owner-only").tools).toEqual([]);
    expect(envs.find((e: any) => e.id === "local-device").note).toContain("누르지 않고");
  });
  it("the CLI answers `access env` without side effects", () => {
    expect(cli(["env", "버그 수정 PR 시험 추가"], policy)).toBe(0);
  });
  it("the ladder lives in the rules file and ends with the OWNER-assisted step", () => {
    const l = policy.access.marketing.actionLadder;
    expect(l[0]).toBe("official-api");
    expect(l[l.length - 1]).toBe("owner-assisted-step");
    expect(l).toContain("local-device-tool");
  });
});
