import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
// @ts-expect-error plain ESM scripts without types
import { gradeEvidence, reviewJudgment, diagnose, summarizeJudgments, cli } from "../scripts/harness/judgment.mjs";
// @ts-expect-error plain ESM scripts without types
import { planAfterBlock } from "../scripts/harness/access.mjs";
// @ts-expect-error plain ESM scripts without types
import { loadPolicy } from "../scripts/harness/engine.mjs";
// @ts-expect-error plain ESM scripts without types
import { problemSolvingMetrics } from "../scripts/harness/metrics.mjs";

/**
 * D-1538, incident H-021 (12-17): a thread called the YouTube upload API "unsuitable" because unverified projects are locked to private.
 * That rule was reversed on 2026-11-02 (revision history) and the quota guide (2026-11-23) says audits are only for more quota.
 * The harness must (1) not let a weak "impossible" judgment stop work or reach the OWNER, (2) accept a sound one, (3) apply the same
 * checks to any claim about a fact that changes, not just this case. The first block replays the real judgment.
 */
const policy = loadPolicy();
const NOW = Date.parse("2026-12-17T12:00:00Z");
const review = (r: any) => reviewJudgment(r, { now: NOW, policy });
const codes = (r: any) => review(r).issues.filter((i: any) => i.level === "block").map((i: any) => i.code);

// What the thread actually relied on: one undated help page and a 2020 policy; no change history; no second reading; nobody re-checked.
const original = {
  id: "J-YT-0", author: "marketing", claim: "미인증 API 프로젝트로 올린 영상은 비공개로 잠겨 YouTube API 업로드는 부적합하다(쿼터·정책)", kind: "fact", verdict: "infeasible",
  evidence: [{ source: "https://support.google.com/youtube/answer/7300965", type: "primary-official", supports: "claim" }],
  alternatives: [{ route: "브라우저 파일 창", status: "tried", result: "막힘" }, { route: "컴퓨터 제어", status: "ruled-out", reason: "브라우저는 읽기 전용 등급" }],
};
// The corrected judgment after reading the current official documents and the revision history.
const corrected = {
  id: "J-YT-1", author: "harness", claim: "미인증 프로젝트의 videos.insert 업로드 제한(비공개 강제)은 2026-11-02에 해제되었다, 기본 쿼터 안에서는 감사가 필요 없다", kind: "fact", verdict: "feasible",
  evidence: [
    { source: "https://developers.google.com/youtube/v3/revision_history", type: "changelog", date: "2026-11-02", retrievedAt: "2026-12-17T11:00:00Z", supports: "claim" },
    { source: "https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits", type: "primary-official", date: "2026-11-23", retrievedAt: "2026-12-17T11:05:00Z", supports: "claim" },
    { source: "https://developers.google.com/youtube/v3/guides/uploading_a_video", type: "primary-official", date: "2026-11-23", retrievedAt: "2026-12-17T11:06:00Z", supports: "claim" },
  ],
};

describe("H-021 replay: the YouTube API judgment", () => {
  it("the original 'impossible' judgment is flagged on every axis the OWNER named and may not stop work", () => {
    const r = review(original);
    expect(r.mayStop).toBe(false);
    expect(codes(original)).toEqual(expect.arrayContaining(["no-changelog-check", "stale-retrieval", "single-source", "no-independent-review", "untried-routes"]));
  });
  it("evidence without a date or read time grades B at best, a community/memory note D", () => {
    expect(gradeEvidence(original.evidence[0], { now: NOW, policy })).toBe("B");
    expect(gradeEvidence({ source: "x", type: "memory" }, { now: NOW, policy })).toBe("D");
  });
  it("the corrected 'feasible' judgment from three official sources with the change history is sound", () => {
    const r = review(corrected);
    expect(r.status).toBe("sound");
    expect(r.grades.every((g: any) => g.grade === "A")).toBe(true);
  });
  it("a newer primary source that contradicts an older 'impossible' judgment makes it unreliable (the actual 2020 vs 2026-11-02 case)", () => {
    const withBoth = { ...original, evidence: [{ source: "https://support.google.com/youtube/answer/7300965", type: "primary-official", date: "2020-07-28", retrievedAt: "2026-12-17T11:00:00Z", supports: "claim" }, { source: "https://developers.google.com/youtube/v3/revision_history", type: "changelog", date: "2026-11-02", retrievedAt: "2026-12-17T11:00:00Z", supports: "contradicts" }] };
    expect(review(withBoth).status).toBe("unreliable");
    expect(codes(withBoth)).toContain("contradicted-by-newer");
  });
  it("diagnosis maps the failure to incident categories without a per-case rule", () => {
    const d = diagnose(review(original), policy);
    expect(d.map((x: any) => x.category)).toEqual(expect.arrayContaining(["stale_evidence"]));
    expect(policy.incidentCategories).toEqual(expect.objectContaining({ wrong_stop: expect.any(String), stale_evidence: expect.any(String) }));
  });
});

describe("general procedure: same checks for any changing fact", () => {
  const sound = (over: any = {}) => ({
    id: "J-1", author: "a", claim: "서비스 X의 API 호출 한도는 하루 100회라 불가능하다", kind: "fact", verdict: "infeasible",
    evidence: [
      { source: "https://docs.example.com/limits", type: "primary-official", date: "2026-12-10", retrievedAt: "2026-12-17T11:00:00Z", supports: "claim" },
      { source: "https://docs.example.com/changelog", type: "changelog", date: "2026-12-10", retrievedAt: "2026-12-17T11:00:00Z", supports: "claim" },
      { source: "https://api.other-vendor.io/status", type: "tool-output", date: "2026-12-17", retrievedAt: "2026-12-17T11:10:00Z", supports: "claim" },
    ],
    alternatives: [{ route: "A", status: "tried", result: "429" }, { route: "B", status: "tried", result: "403" }, { route: "C", status: "ruled-out", reason: "유료" }],
    independentReview: { by: "verifier", at: "2026-12-17T11:30:00Z", result: "confirmed", basis: "원문 재독" },
    ...over,
  });
  it("a fully evidenced impossible verdict passes and may stop", () => { const r = review(sound()); expect(r.status).toBe("sound"); expect(r.mayStop).toBe(true); });
  it.each([
    ["no label", { kind: undefined }, "unlabeled-kind"],
    ["assumption used as the basis for impossible", { kind: "assumption" }, "assumption-as-basis"],
    ["self review", { independentReview: { by: "a", result: "confirmed" } }, "no-independent-review"],
    ["review overturned", { independentReview: { by: "verifier", result: "overturned" } }, "review-overturned"],
    ["review inconclusive", { independentReview: { by: "verifier", result: "inconclusive" } }, "review-inconclusive"],
    ["an untried route left", { alternatives: [{ route: "A", status: "tried", result: "x" }, { route: "B", status: "tried", result: "y" }, { route: "C", status: "untried" }] }, "untried-routes"],
    ["only two routes", { alternatives: [{ route: "A", status: "tried", result: "x" }, { route: "B", status: "tried", result: "y" }] }, "untried-routes"],
  ])("%s → blocked (%s)", (_n, over, code) => { expect(codes(sound(over))).toContain(code); expect(review(sound(over)).mayStop).toBe(false); });
  it("two sources on one domain count as one", () => {
    const one = sound({ evidence: [sound().evidence[0], sound().evidence[1]] });
    expect(codes(one)).toContain("single-source");
  });
  it("evidence read a week ago on a time-sensitive claim is stale", () => {
    const old = sound(); old.evidence = old.evidence.map((e: any) => ({ ...e, retrievedAt: "2026-12-01T00:00:00Z" }));
    expect(codes(old)).toContain("stale-retrieval");
  });
  it("a non-impossible fact that does not change over time may skip the change history, but never an 'impossible' verdict", () => {
    const ev = [{ source: "https://repo.local/a.ts", type: "tool-output", date: "2026-12-17", retrievedAt: "2026-12-17T11:00:00Z", supports: "claim" }];
    expect(codes({ ...sound({ claim: "이 함수는 정렬하지 않는다", timeSensitive: false, verdict: "feasible", evidence: ev }) })).not.toContain("no-changelog-check");
    expect(review(sound({ claim: "이 함수는 정렬하지 않는다", verdict: "feasible", evidence: ev })).issues.some((i: any) => i.code === "no-changelog-check")).toBe(false);
  });
  it("an infeasible verdict needs a primary source", () => { expect(codes(sound({ evidence: [{ source: "https://a.blog.com/x", type: "community", supports: "claim" }, { source: "https://b.forum.org/y", type: "community", supports: "claim" }] }))).toContain("no-primary"); });
});

// Bypass attempts found by the independent verifier on #751 (f1ac1b7): each used to come out "sound / mayStop".
describe("bypass resistance (verifier probes on #751)", () => {
  const stale = (over: any = {}) => ({
    id: "J-B", author: "a", claim: "업로드는 안 됨", kind: "fact", verdict: "infeasible",
    evidence: [
      { source: "https://docs.example.com/limits", type: "primary-official", date: "2020-07-28", retrievedAt: "2020-07-28T00:00:00Z", supports: "claim" },
      { source: "https://api.other-vendor.io/status", type: "tool-output", date: "2020-07-28", retrievedAt: "2020-07-28T00:00:00Z", supports: "claim" },
    ],
    alternatives: [{ route: "A", status: "tried", result: "x" }, { route: "B", status: "tried", result: "y" }, { route: "C", status: "ruled-out", reason: "z" }],
    independentReview: { by: "verifier", result: "confirmed" }, ...over,
  });
  it("① timeSensitive:false cannot switch off the freshness checks of an impossible verdict", () => {
    const r = review(stale({ timeSensitive: false })); expect(r.mayStop).toBe(false);
    expect(codes(stale({ timeSensitive: false }))).toEqual(expect.arrayContaining(["no-changelog-check", "stale-retrieval"]));
  });
  it("② a claim worded to dodge the keyword list is still checked", () => {
    for (const claim of ["업로드는 안 됨", "it cannot be done", "이건 못 한다"]) expect(review(stale({ claim })).mayStop).toBe(false);
  });
  it("③ a future read time, a future document date and an impossible date are rejected", () => {
    const base = stale().evidence;
    const mk = (over: any) => ({ id: "J-F", author: "a", claim: "x", kind: "fact", verdict: "infeasible", evidence: [{ source: "https://docs.example.com/c", type: "changelog", date: "2026-12-10", retrievedAt: "2026-12-17T11:00:00Z", supports: "claim" }, { source: "https://docs.example.com/limits", type: "primary-official", date: "2026-12-10", retrievedAt: "2026-12-17T11:00:00Z", supports: "claim" }, { source: "https://api.other-vendor.io/s", type: "tool-output", date: "2026-12-10", retrievedAt: "2026-12-17T11:00:00Z", supports: "claim" }].map((e) => ({ ...e, ...over })), alternatives: stale().alternatives, independentReview: stale().independentReview });
    expect(base.length).toBe(2);
    expect(mk({}).evidence.length).toBe(3);
    expect(review(mk({})).mayStop).toBe(true);
    expect(codes(mk({ retrievedAt: "2099-01-01T00:00:00Z" }))).toContain("future-date");
    expect(codes(mk({ date: "2099-01-01" }))).toContain("future-date");
    expect(codes(mk({ date: "9999-99-99" }))).toContain("undated-source");
    expect(gradeEvidence({ source: "https://docs.example.com/c", type: "changelog", date: "9999-99-99", retrievedAt: "2026-12-17T11:00:00Z" }, { now: NOW, policy })).toBe("B");
    expect(gradeEvidence({ source: "https://docs.example.com/c", type: "changelog", date: "2026-12-10", retrievedAt: "2099-01-01T00:00:00Z" }, { now: NOW, policy })).toBe("B");
  });
  it("④ a contradicting primary source with no date, or the same date, blocks", () => {
    const sup = { source: "https://docs.example.com/limits", type: "primary-official", date: "2026-12-10", retrievedAt: "2026-12-17T11:00:00Z", supports: "claim" };
    const full = (c: any) => ({ id: "J-C", author: "a", claim: "x", kind: "fact", verdict: "infeasible", evidence: [sup, { source: "https://docs.example.com/c", type: "changelog", date: "2026-12-10", retrievedAt: "2026-12-17T11:00:00Z", supports: "claim" }, { source: "https://api.other-vendor.io/s", type: "tool-output", date: "2026-12-10", retrievedAt: "2026-12-17T11:00:00Z", supports: "claim" }, c], alternatives: stale().alternatives, independentReview: stale().independentReview });
    expect(review(full({ source: "https://developers.other.com/rev", type: "changelog", retrievedAt: "2026-12-17T11:00:00Z", supports: "contradicts" })).status).toBe("unreliable");
    expect(codes(full({ source: "https://developers.other.com/rev", type: "changelog", date: "2026-12-10", retrievedAt: "2026-12-17T11:00:00Z", supports: "contradicts" }))).toContain("contradicted-by-newer");
    expect(codes(full({ source: "https://developers.other.com/rev", type: "changelog", date: "2020-01-01", retrievedAt: "2026-12-17T11:00:00Z", supports: "contradicts" }))).not.toContain("contradicted-by-newer");
  });
  it("⑤ the independent reviewer must differ from the author after normalising case, spaces and width", () => {
    for (const by of ["A", " a ", "ａ"]) expect(codes(stale({ independentReview: { by, result: "confirmed" } }))).toContain("no-independent-review");
  });
  it("⑥ a 'primary' source that is free text, plain http or a blog host does not count as primary", () => {
    const only = (source: string, type = "primary-official") => ({ ...stale(), evidence: [{ source, type, date: "2026-12-10", retrievedAt: "2026-12-17T11:00:00Z", supports: "claim" }] });
    for (const src of ["내가 읽은 공식 문서", "http://docs.example.com/x", "https://someone.medium.com/post", "https://foo.tistory.com/1"]) {
      const c = codes(only(src)); expect(c).toContain("invalid-source"); expect(c).toContain("no-primary");
    }
    expect(codes(only("https://docs.github.com/en/x"))).not.toContain("invalid-source");
  });
});

describe("integration", () => {
  it("planAfterBlock does not hand an upload to the OWNER on a weak judgment, and carries a note when none is given", () => {
    const attempts = { "direct-file-handoff": "확장에 로컬 경로 도구 없음", "supported-browser-automation": "입력 요소 주입 불가", "official-api": "비공개 잠금(낡은 판단)", "platform-scheduler-or-draft": "초안 없음", "local-device-tool": "읽기 전용 등급" };
    const base = { source: "youtube", reason: "영상 업로드가 파일 선택 창에서 막힘", tried: ["direct-file-handoff", "supported-browser-automation", "official-api", "platform-scheduler-or-draft", "local-device-tool"], attempts };
    const none = planAfterBlock(base, policy);
    expect(none.action).toBe("owner-assisted-step"); expect(none.judgmentMissing).toBeTruthy();
    const weak = planAfterBlock({ ...base, judgment: original }, policy);
    expect(weak.action).toBe("recheck-judgment"); expect(weak.issues).toContain("single-source");
  });
  it("problem_solving metrics come from incidents and judgments and say they are a proxy", () => {
    const m = problemSolvingMetrics([{ id: "T", status: "done", judgments: [original, corrected] }, { id: "U", status: "abandoned" }], [{ category: "wrong_stop" }, { category: "stale_evidence" }, { category: "unnecessary_manual_task" }], { policy });
    expect(m.kind).toBe("proxy");
    expect(m).toMatchObject({ wrong_stops_recorded: 1, stale_evidence_recorded: 1, unneeded_owner_interventions_recorded: 1, task_outcomes: { done: 1, abandoned: 1, blocked: 0, of: 2 } });
    expect(m.judgments.judgments).toBe(2);
    expect(summarizeJudgments([{ id: "T", judgments: [original] }], { policy }).flagged[0].task).toBe("T");
  });
  it("CLI check exits non-zero for the original judgment and zero for the corrected one", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "judg-"));
    const f = (n: string, v: any) => { const p = path.join(dir, n); writeFileSync(p, JSON.stringify(v)); return p; };
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(cli(["check", f("o.json", original)], policy)).not.toBe(0);
      expect(cli(["check", f("c.json", { ...corrected, evidence: corrected.evidence.map((e: any) => ({ ...e, retrievedAt: new Date().toISOString() })) })], policy)).toBe(0);
      expect(cli(["check", path.join(dir, "none.json")], policy)).toBe(2);
    } finally { log.mockRestore(); }
  });
});
