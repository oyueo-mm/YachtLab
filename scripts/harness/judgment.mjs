#!/usr/bin/env node
/**
 * Judgment quality (HARNESS-ENGINEERING-1, D-1538, incident H-021, OWNER 12-17 11:24Z).
 *
 * The harness already governed permissions, approvals and merging. This adds the same discipline for the agent's own research,
 * judgement and problem solving, in ONE general procedure instead of a rule per case. Before a task is declared impossible, handed to
 * the OWNER, or built on a fact that changes (an API limit, a platform policy, a price), the agent writes a judgment record and this
 * module reviews it. Nothing here grants a permission; it only refuses to call weak reasoning "sound".
 *
 *   gradeEvidence(e)         A–D grade of one source (A fresh primary · B primary but undated/stale · C secondary · D community/memory)
 *   reviewJudgment(r)        issues (block|warn), status sound|needs-review|unreliable, nextChecks[]; pure
 *   diagnose(review)         why a wrong judgment was wrong → incident category + fix, from policy.judgment.diagnosis
 *   summarizeJudgments(recs) counts for the start briefing and metrics (`problem_solving`)
 *   CLI  policy.mjs judgment check <file.json>   |   policy.mjs judgment template [feasible|infeasible]
 *
 * A record: { id, author, claim, kind: fact|inference|assumption, verdict: feasible|infeasible|unknown, basis?,
 *   evidence: [{ source, type, date?, retrievedAt?, supports: "claim"|"contradicts" }],
 *   alternatives: [{ route, status: tried|ruled-out|untried, result?, reason? }],
 *   independentReview?: { by, at, result: confirmed|overturned|inconclusive, basis } }
 * Why these checks (research folded in, not copied): ground truth from the environment beats self-reflection for FACTUAL errors
 * (Anthropic "Building effective agents"; arXiv 2510.16062 finds external grounding more stable than intrinsic self-correction);
 * evidence freshness needs an explicit check and an explicit stop after a failed re-check (arXiv 2612.05236); prompt-only advice is
 * unreliable, so the procedure is a checkable record plus tests, not another paragraph.
 */
import { readFileSync } from "node:fs";
import { loadPolicy } from "./engine.mjs";

const DAY = 86_400_000;
const host = (src) => { try { return new URL(src).hostname.replace(/^www\./, ""); } catch { return String(src ?? "").trim().toLowerCase(); } };
const rootDomain = (h) => h.split(".").slice(-2).join(".");
const cfg = (policy) => policy.judgment;
const norm = (x) => String(x ?? "").normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
// A valid calendar date (an impossible one like 9999-99-99 parses to NaN) that is not in the future.
const dateMs = (d) => (/^\d{4}-\d{2}-\d{2}/.test(String(d ?? "")) ? Date.parse(d) : NaN);
const COMMUNITY_HOST = /(^|\.)(blogspot|medium|tistory|velog|reddit|stackoverflow|stackexchange|quora|wordpress|substack|brunch\.co|blog\.naver|cafe\.naver|dcinside|fmkorea|ruliweb|discord|twitter|facebook)\.(com|co\.kr|io|net|me|kr)$/i;
const PRIMARY_NEEDS_URL = ["primary-official", "changelog"];
/** Why a claimed primary source cannot count as primary (free text, non-https, a known community/blog host), else null. Heuristic, not proof. */
export function sourceProblem(e) {
  if (!PRIMARY_NEEDS_URL.includes(e?.type)) return null;
  let u; try { u = new URL(e.source); } catch { return "출처가 URL이 아니다(자유 문장은 1차 근거가 못 된다)"; }
  if (u.protocol !== "https:") return "https URL이 아니다";
  if (COMMUNITY_HOST.test(u.hostname.replace(/^www\./, ""))) return `${u.hostname}은 공식 문서가 아니라 블로그·커뮤니티·저장소 호스트로 보인다(유형 불일치)`;
  return null;
}
const effectiveType = (e) => (sourceProblem(e) ? "community" : e?.type);
const isTimeSensitive = (r, policy) => r.timeSensitive === true || (r.timeSensitive !== false && new RegExp(cfg(policy).timeSensitive, "i").test(String(r.claim ?? "")));

/** A–D grade of one piece of evidence at `now`. */
export function gradeEvidence(e, { now = Date.now(), policy = loadPolicy() } = {}) {
  const c = cfg(policy);
  const type = effectiveType(e);
  const primary = c.primaryTypes.includes(type);
  const retrieved = dateMs(e?.retrievedAt);
  const fresh = Number.isFinite(retrieved) && retrieved <= now + 5 * 60_000 && now - retrieved <= c.retrievalFreshDays * DAY;
  const d = dateMs(e?.date);
  const dated = Number.isFinite(d) && d <= now + DAY;
  if (primary && dated && fresh) return "A";
  if (primary) return "B";
  if (type === "secondary") return "C";
  return "D";
}

const issue = (code, level, msg, fix) => ({ code, level, msg, fix });

/** Review one judgment record. Pure. */
export function reviewJudgment(r, { now = Date.now(), policy = loadPolicy() } = {}) {
  const c = cfg(policy);
  const issues = [];
  const evidence = Array.isArray(r?.evidence) ? r.evidence : [];
  const supporting = evidence.filter((e) => e.supports !== "contradicts");
  const contradicting = evidence.filter((e) => e.supports === "contradicts");
  const infeasible = r?.verdict === "infeasible";
  // An "impossible" verdict is always checked as if the facts could change: the record cannot switch the freshness checks off
  // (timeSensitive:false, or a claim worded to dodge the keyword list). Only a non-impossible fact may opt out.
  const sensitive = infeasible || isTimeSensitive(r ?? {}, policy);

  if (!c.kinds.includes(r?.kind)) issues.push(issue("unlabeled-kind", "block", "사실·추정·가정 구분이 없다", "kind를 fact|inference|assumption 중 하나로 적는다"));
  if (!c.verdicts.includes(r?.verdict)) issues.push(issue("unlabeled-kind", "block", "판정(verdict)이 없다", "feasible|infeasible|unknown 중 하나"));
  if (r?.kind === "fact" && supporting.length === 0) issues.push(issue("no-evidence", "block", "사실이라고 적었는데 근거가 없다", "출처·날짜·읽은 시각을 적는다"));
  if (r?.kind === "inference" && !String(r?.basis ?? "").trim()) issues.push(issue("no-evidence", "block", "추정에 근거(basis)가 없다", "추정의 전제를 적는다"));
  if (infeasible && r?.kind === "assumption") issues.push(issue("assumption-as-basis", "block", "가정만으로 불가능을 선언했다", "확인 가능한 사실로 바꾸거나 verdict를 unknown으로 둔다"));

  for (const e of evidence) {
    const sp = sourceProblem(e);
    if (sp) issues.push(issue("invalid-source", infeasible ? "block" : "warn", `${e.source}: ${e.type}라고 적었지만 ${sp}`, "공식 문서·변경 이력의 https 주소를 적거나 type을 secondary·community로 바꾼다"));
    if (!c.sourceTypes.includes(e.type)) issues.push(issue("no-evidence", "warn", `알 수 없는 출처 유형 ${e.type}`, `type은 ${c.sourceTypes.join("|")}`));
  }

  if (sensitive && (infeasible || r?.kind === "fact")) {
    // Facts that change need the CURRENT state of the official source and its change history, read recently.
    const log = supporting.concat(contradicting).filter((e) => effectiveType(e) === "changelog");
    if (log.length === 0) issues.push(issue("no-changelog-check", infeasible ? "block" : "warn", "변하는 사실인데 공식 변경 이력(revision history·릴리스 노트)을 확인한 기록이 없다", "변경 이력 페이지를 읽고 type=changelog 근거로 적는다"));
    for (const e of evidence) {
      if (!c.primaryTypes.includes(effectiveType(e))) continue;
      const t = dateMs(e.retrievedAt);
      if (!Number.isFinite(t) || now - t > c.retrievalFreshDays * DAY) issues.push(issue("stale-retrieval", infeasible ? "block" : "warn", `${e.source}: 읽은 시각이 없거나 올바르지 않거나 ${c.retrievalFreshDays}일보다 오래됐다`, "지금 다시 읽고 retrievedAt을 갱신한다"));
      else if (t > now + 5 * 60_000) issues.push(issue("future-date", "block", `${e.source}: 읽은 시각이 미래다`, "실제로 읽은 시각을 적는다"));
      const d = dateMs(e.date);
      if (!Number.isFinite(d)) issues.push(issue("undated-source", infeasible ? "block" : "warn", `${e.source}: 문서 날짜(최종 수정·게시)가 없거나 올바른 날짜가 아니다`, "문서의 최종 수정일을 YYYY-MM-DD로 적는다"));
      else if (d > now + DAY) issues.push(issue("future-date", "block", `${e.source}: 문서 날짜가 미래다`, "문서의 실제 날짜를 적는다"));
    }
  }

  if (infeasible) {
    const primary = supporting.filter((e) => c.primaryTypes.includes(effectiveType(e)));
    if (primary.length === 0) issues.push(issue("no-primary", "block", "불가능을 뒷받침하는 1차 근거(공식 문서·변경 이력·도구 출력)가 없다", "공식 출처나 실제 시도 결과(tool-output)를 적는다"));
    const roots = new Set(supporting.map((e) => rootDomain(host(e.source))).filter(Boolean));
    if (roots.size < c.minIndependentSources) issues.push(issue("single-source", "block", `독립된 출처가 ${roots.size}곳뿐이다(최소 ${c.minIndependentSources})`, "다른 도메인·다른 종류의 출처로 교차 확인한다"));

    // A newer primary source that says the opposite beats an older one (the YouTube case: a 2026 changelog reversed a 2020 rule).
    // Contradicting primary evidence must be strictly OLDER than every supporting date to be ignored; a missing/invalid date or the same day counts as contradicting.
    const date = (e) => dateMs(e.date);
    const newestSupport = Math.max(0, ...supporting.map((e) => date(e)).filter(Number.isFinite));
    const newer = contradicting.filter((e) => c.primaryTypes.includes(effectiveType(e)) && (!Number.isFinite(date(e)) || date(e) >= newestSupport));
    if (newer.length) issues.push(issue("contradicted-by-newer", "block", `1차 출처가 반대로 말하고 더 새롭거나 같은 날이거나 날짜를 알 수 없다: ${newer.map((e) => e.source).join(", ")}`, "그쪽을 따르고 판단을 철회·갱신한다"));

    const routes = (r.alternatives ?? []).filter((a) => a.route);
    const settled = routes.filter((a) => (a.status === "tried" && String(a.result ?? "").trim()) || (a.status === "ruled-out" && String(a.reason ?? "").trim()));
    const untried = routes.filter((a) => a.status === "untried");
    if (settled.length < c.minRoutesConsidered || untried.length) issues.push(issue("untried-routes", "block", `시도했거나 근거 있게 배제한 경로가 ${settled.length}개${untried.length ? `, 미시도 ${untried.length}개 남음` : ""}(최소 ${c.minRoutesConsidered})`, "남은 경로를 시도하거나 배제 이유를 적는다"));

    const rv = r.independentReview;
    if (!rv || !rv.by || norm(rv.by) === norm(r.author) || !rv.result) issues.push(issue("no-independent-review", "block", "작성자가 아닌 다른 스레드·검증자의 독립 재검토가 없다", "다른 스레드에 근거를 주고 재검토를 받는다"));
    else if (rv.result === "overturned") issues.push(issue("review-overturned", "block", "독립 재검토가 판단을 뒤집었다", "불가능 판단을 철회하고 해당 경로를 시도한다"));
    else if (rv.result === "inconclusive") issues.push(issue("review-inconclusive", "block", "독립 재검토가 결론을 못 냈다", "unknown으로 두고 추가 확인한다"));
  }

  const blocks = issues.filter((x) => x.level === "block");
  const status = blocks.length === 0 ? (issues.length ? "sound-with-notes" : "sound") : blocks.some((x) => ["contradicted-by-newer", "review-overturned", "assumption-as-basis"].includes(x.code)) ? "unreliable" : "needs-review";
  return {
    id: r?.id ?? null, verdict: r?.verdict ?? null, status, issues,
    grades: evidence.map((e) => ({ source: e.source, grade: gradeEvidence(e, { now, policy }) })),
    nextChecks: [...new Set(blocks.concat(issues.filter((x) => x.level === "warn")).map((x) => x.fix))],
    // An "infeasible" verdict may only be acted on (stop the task, ask the OWNER) when it is sound.
    mayStop: infeasible && blocks.length === 0,
  };
}

/** Why a judgment was wrong: incident category + countermeasure for each review issue (no per-case rules). */
export function diagnose(review, policy = loadPolicy()) {
  const d = cfg(policy).diagnosis;
  return [...new Set(review.issues.map((i) => i.code))].map((code) => ({ code, category: d[code]?.category ?? "unverified_completion", fix: d[code]?.fix ?? "" }));
}

/** Counts over records that carry `judgments` (task records) for the briefing and metrics. */
export function summarizeJudgments(records, { now = Date.now(), policy = loadPolicy() } = {}) {
  const out = { records: 0, judgments: 0, infeasible: 0, sound: 0, needs_review: 0, unreliable: 0, may_stop: 0 };
  const flagged = [];
  for (const t of records) {
    const list = Array.isArray(t.judgments) ? t.judgments : [];
    if (list.length) out.records++;
    for (const j of list) {
      const rv = reviewJudgment(j, { now, policy });
      out.judgments++;
      if (j.verdict === "infeasible") out.infeasible++;
      if (rv.status === "sound" || rv.status === "sound-with-notes") out.sound++;
      else if (rv.status === "unreliable") out.unreliable++;
      else out.needs_review++;
      if (rv.mayStop) out.may_stop++;
      if (rv.status === "needs-review" || rv.status === "unreliable") flagged.push({ task: t.id, judgment: j.id ?? null, status: rv.status, codes: rv.issues.filter((x) => x.level === "block").map((x) => x.code) });
    }
  }
  return { ...out, flagged };
}

const TEMPLATES = {
  infeasible: { id: "J-<작업>-1", author: "<스레드>", claim: "<무엇이 왜 불가능한가>", kind: "fact", verdict: "infeasible", evidence: [{ source: "https://<공식 문서>", type: "primary-official", date: "YYYY-MM-DD", retrievedAt: "<ISO 시각>", supports: "claim" }, { source: "https://<변경 이력>", type: "changelog", date: "YYYY-MM-DD", retrievedAt: "<ISO 시각>", supports: "claim" }, { source: "https://<다른 도메인 출처>", type: "secondary", supports: "claim" }], alternatives: [{ route: "<경로 1>", status: "tried", result: "<결과>" }, { route: "<경로 2>", status: "ruled-out", reason: "<이유>" }, { route: "<경로 3>", status: "tried", result: "<결과>" }], independentReview: { by: "<다른 스레드>", at: "<ISO 시각>", result: "confirmed", basis: "<재검토가 본 것>" } },
  feasible: { id: "J-<작업>-1", author: "<스레드>", claim: "<가능한 경로>", kind: "fact", verdict: "feasible", evidence: [{ source: "https://<공식 문서>", type: "primary-official", date: "YYYY-MM-DD", retrievedAt: "<ISO 시각>", supports: "claim" }] },
};

export function cli(argv, policy = loadPolicy()) {
  const [cmd, arg] = argv;
  if (cmd === "template") { console.log(JSON.stringify(TEMPLATES[arg] ?? TEMPLATES.infeasible, null, 2)); return 0; }
  if (cmd === "check") {
    let rec;
    try { rec = JSON.parse(readFileSync(arg, "utf8")); } catch { console.error("판단 기록 JSON 파일을 읽을 수 없다"); return 2; }
    const list = Array.isArray(rec) ? rec : [rec];
    let worst = 0;
    for (const r of list) {
      const rv = reviewJudgment(r, { policy });
      console.log(`${rv.id ?? "(id 없음)"} [${rv.verdict}] ${rv.status}${rv.mayStop ? " — 중단·OWNER 요청 근거로 쓸 수 있음" : rv.verdict === "infeasible" ? " — 불가능 선언 불가" : ""}`);
      for (const i of rv.issues) console.log(`  ${i.level === "block" ? "✗" : "·"} ${i.code}: ${i.msg} → ${i.fix}`);
      if (rv.grades.length) console.log(`  근거 등급: ${rv.grades.map((g) => `${g.grade}(${g.source})`).join(", ")}`);
      if (rv.status === "needs-review" || rv.status === "unreliable") { worst = Math.max(worst, rv.status === "unreliable" ? 4 : 3); const dg = diagnose(rv, policy); if (dg.length) console.log(`  원인 분류: ${dg.map((x) => `${x.code}→${x.category}`).join(", ")}`); }
    }
    return worst;
  }
  console.error("usage: policy.mjs judgment check <file.json> | template [feasible|infeasible]");
  return 2;
}
