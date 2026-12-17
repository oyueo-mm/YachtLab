#!/usr/bin/env node
/**
 * DISCOVERY-1 — the proactive discovery loop of the product and business, as a tool.
 *
 *   node scripts/discovery/discover.mjs validate            # registry rules (evidence, gates, reversibility, learning on rejection)
 *   node scripts/discovery/discover.mjs rank                # what to do next: autonomous (reversible, $0, low risk) vs OWNER-gated
 *   node scripts/discovery/discover.mjs lenses [--now d]    # which of the 9 lenses has gone longest without a sweep
 *   node scripts/discovery/discover.mjs novelty <words..>   # "have we already looked at this?" over docs, decisions, registers
 *   node scripts/discovery/discover.mjs gaps                # capability checklist vs repo: what a live service usually has and we do not
 *   node scripts/discovery/discover.mjs allocation          # where finished/open work went vs the stated top goal (heuristic)
 *   node scripts/discovery/discover.mjs stale [--now d]     # items and assumptions past review_by
 *   node scripts/discovery/discover.mjs report [--now d]    # proactivity measures (origin mix, evidence, conversion, learning)
 *   node scripts/discovery/discover.mjs audit               # npm audit split into production vs dev tooling (needs the npm registry, read-only)
 *   node scripts/discovery/discover.mjs brief               # one-line summary for the start briefing
 *
 * Data: docs/growth/discovery/OPPORTUNITIES.json, ASSUMPTIONS.json. Nothing here posts, spends or changes the product:
 * it keeps the pipeline honest. Executable ideas become entries in docs/growth/marketing/EXPERIMENTS.json (field `links.experiment`)
 * or normal task records; this file never duplicates those.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DAY = 86_400_000;
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

export const LENSES = [
  "product-ux", // product planning, user experience
  "fun-retention", // fun, reasons to come back
  "market-competitor", // market and competing services
  "tech-tools", // newer technology, tools, open source
  "growth-marketing", // acquiring users
  "monetization", // revenue, business options
  "ops-cost", // operating efficiency, cost
  "risk-quality", // security, stability, performance found before they hurt
  "strategy-critique", // challenging our own strategy and direction
];
/** How long a lens may go unexamined before `lenses` calls it stale. */
export const LENS_CADENCE_DAYS = { "market-competitor": 14, "risk-quality": 14, "strategy-critique": 28, "tech-tools": 21 };
export const DEFAULT_CADENCE_DAYS = 14;
export const GATES = ["none", "owner-cost", "owner-privacy", "owner-direction", "owner-permission", "owner-legal", "owner-irreversible"];
export const STATUSES = ["candidate", "researching", "experiment", "shipped", "rejected", "parked"];
export const FINAL = new Set(["shipped", "rejected", "parked"]);
export const ORIGINS = ["agent-scan", "agent-research", "agent-critique", "data-signal", "owner"];
/** new = no trace in repo or docs; barely-touched = <3 doc hits; known-deferred = written down as out of scope / later and never studied; resurfaced = found before (audit, backlog) and never scheduled. */
export const NOVELTY = ["new", "barely-touched", "known-deferred", "resurfaced"];
export const GRADES = ["A", "B", "C", "D", "none"];
const TRUSTED = new Set(["A", "B"]);

export const loadOpportunities = (p = join(ROOT, "docs/growth/discovery/OPPORTUNITIES.json")) => readJson(p);
export const loadAssumptions = (p = join(ROOT, "docs/growth/discovery/ASSUMPTIONS.json")) => readJson(p);
const loadExperiments = () => readJson(join(ROOT, "docs/growth/marketing/EXPERIMENTS.json")).experiments;

/** impact-style score shared with EXPERIMENTS.json: value x confidence x measurability / (effort + risk), each 1..5. */
export const score = (s) => +((s.value * s.confidence * s.measurability) / (s.effort + s.risk)).toFixed(2);
const isUrlOrPath = (r) => /^https?:\/\//.test(r) || /^[\w./-]+\.(md|json|ts|tsx|mjs|jsonl|yml)(#.*)?$/.test(r) || /^(tasks|decision|PR)[: #]/.test(r);

/** An item may run without asking the OWNER only if nothing in it needs the OWNER. */
export function autonomous(o) {
  return o.gate === "none" && o.reversible === true && o.cost.cash === "0" && o.scores.risk <= 2 && !FINAL.has(o.status);
}

/** Returns a list of problems (empty = valid). */
export function validate(data, { experimentIds = new Set(loadExperiments().map((e) => e.id)), taskIds = null } = {}) {
  const bad = [];
  const seen = new Set();
  for (const l of data.sweeps ?? []) {
    if (!LENSES.includes(l.lens)) bad.push(`sweep: unknown lens ${l.lens}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(l.date)) bad.push(`sweep ${l.lens}: bad date ${l.date}`);
    if (!l.method) bad.push(`sweep ${l.lens}: method missing`);
  }
  for (const o of data.opportunities) {
    const at = `${o.id}:`;
    if (!/^O-\d{3}$/.test(o.id)) bad.push(`${at} id must look like O-001`);
    if (seen.has(o.id)) bad.push(`${at} duplicate id`);
    seen.add(o.id);
    if (!LENSES.includes(o.lens)) bad.push(`${at} unknown lens ${o.lens}`);
    if (!ORIGINS.includes(o.origin)) bad.push(`${at} unknown origin ${o.origin}`);
    if (!STATUSES.includes(o.status)) bad.push(`${at} unknown status ${o.status}`);
    if (!GATES.includes(o.gate)) bad.push(`${at} unknown gate ${o.gate}`);
    if (!NOVELTY.includes(o.novelty)) bad.push(`${at} novelty must be one of ${NOVELTY.join("/")} (run \`novelty\` first)`);
    if (!GRADES.includes(o.evidence?.grade)) bad.push(`${at} evidence.grade must be one of ${GRADES.join("/")}`);
    for (const k of ["problem", "user_value", "hypothesis", "next_step"]) if (!o[k] || String(o[k]).length < 8) bad.push(`${at} ${k} missing`);
    for (const k of ["value", "confidence", "effort", "risk", "measurability"]) {
      const v = o.scores?.[k];
      if (!Number.isInteger(v) || v < 1 || v > 5) bad.push(`${at} scores.${k} must be an integer 1..5`);
    }
    // Evidence discipline: a trusted grade needs something a reader can open; weak evidence must name what is unknown.
    const refs = o.evidence?.refs ?? [];
    if (TRUSTED.has(o.evidence?.grade) && (refs.length === 0 || !refs.every(isUrlOrPath))) bad.push(`${at} grade ${o.evidence.grade} needs openable refs (URL or repo path)`);
    if (o.evidence?.grade !== "A" && (o.evidence?.unknowns ?? []).length === 0) bad.push(`${at} evidence below A must list unknowns`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.found_at ?? "")) bad.push(`${at} found_at date missing`);
    // Gates: anything irreversible, paid, or touching personal data is not autonomous.
    if (o.reversible === false && o.gate === "none") bad.push(`${at} irreversible work needs a gate`);
    if (o.cost?.cash !== "0" && o.gate !== "owner-cost") bad.push(`${at} non-zero cost needs gate owner-cost`);
    if (o.touches_personal_data === true && !["owner-privacy", "owner-legal"].includes(o.gate)) bad.push(`${at} personal data needs gate owner-privacy or owner-legal`);
    // Honest funnel: rejected/parked ideas must say why, so the next sweep does not rediscover them.
    if (["rejected", "parked"].includes(o.status) && !o.outcome?.learning) bad.push(`${at} ${o.status} needs outcome.learning`);
    if (o.status === "shipped" && !o.outcome?.result) bad.push(`${at} shipped needs outcome.result (measured, or "미측정" with why)`);
    if (!FINAL.has(o.status) && o.outcome) bad.push(`${at} outcome is written only after the item ends`);
    if (!FINAL.has(o.status) && !/^\d{4}-\d{2}-\d{2}$/.test(o.review_by ?? "")) bad.push(`${at} open item needs review_by`);
    const exp = o.links?.experiment;
    if (exp && !experimentIds.has(exp) && !/^X0\d$/.test(exp)) bad.push(`${at} links.experiment ${exp} is not in EXPERIMENTS.json`);
    if (o.status === "experiment" && !exp && !o.links?.task) bad.push(`${at} status experiment needs links.experiment or links.task`);
    if (taskIds && o.links?.task && !taskIds.has(o.links.task)) bad.push(`${at} links.task ${o.links.task} has no task record`);
  }
  return bad;
}

export function validateAssumptions(data) {
  const bad = [];
  const seen = new Set();
  for (const a of data.assumptions) {
    const at = `${a.id}:`;
    if (!/^A-\d{3}$/.test(a.id)) bad.push(`${at} id must look like A-001`);
    if (seen.has(a.id)) bad.push(`${at} duplicate id`);
    seen.add(a.id);
    if (!["holding", "weak", "refuted", "untested"].includes(a.state)) bad.push(`${at} unknown state ${a.state}`);
    if (!["high", "med", "low"].includes(a.stakes)) bad.push(`${at} unknown stakes`);
    for (const k of ["statement", "falsifier", "probe"]) if (!a[k] || String(a[k]).length < 8) bad.push(`${at} ${k} missing (an assumption without a falsifier cannot be checked)`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.review_by ?? "")) bad.push(`${at} review_by missing`);
    // Respecting adopted decisions: a challenge to an OWNER decision is reported with evidence, never acted on here.
    if (a.owner_decision && (a.action ?? "report-only") !== "report-only") bad.push(`${at} an OWNER decision may only be challenged (action: report-only)`);
    if (["weak", "refuted"].includes(a.state) && (a.evidence_against ?? []).length === 0) bad.push(`${at} state ${a.state} needs evidence_against`);
  }
  return bad;
}

/** Ranked list, split by who can act. */
export function rank(data) {
  const open = data.opportunities.filter((o) => !FINAL.has(o.status)).map((o) => ({ ...o, score: score(o.scores) }));
  const by = (a, b) => b.score - a.score || a.id.localeCompare(b.id);
  return {
    autonomous: open.filter(autonomous).sort(by),
    owner: open.filter((o) => !autonomous(o)).sort(by),
  };
}

export function lensStatus(data, now = new Date()) {
  return LENSES.map((lens) => {
    const dates = (data.sweeps ?? []).filter((s) => s.lens === lens).map((s) => Date.parse(s.date));
    const last = dates.length ? Math.max(...dates) : null;
    const cadence = LENS_CADENCE_DAYS[lens] ?? DEFAULT_CADENCE_DAYS;
    const age = last === null ? null : Math.floor((now - last) / DAY);
    return { lens, last: last === null ? null : new Date(last).toISOString().slice(0, 10), age, cadence, stale: age === null || age > cadence };
  }).sort((a, b) => (b.age ?? 9e9) - (a.age ?? 9e9));
}

export function stale(opps, assumptions, now = new Date()) {
  const due = (d) => Date.parse(d) < +now;
  return {
    opportunities: opps.opportunities.filter((o) => !FINAL.has(o.status) && due(o.review_by)).map((o) => o.id),
    assumptions: assumptions.assumptions.filter((a) => due(a.review_by)).map((a) => a.id),
  };
}

/** Proactivity measures. Counts only — the value of an item is judged by what it changed, which `outcome` records after the fact. */
export function report(data, now = new Date()) {
  const o = data.opportunities;
  const byOrigin = {};
  for (const x of o) byOrigin[x.origin] = (byOrigin[x.origin] ?? 0) + 1;
  const agent = o.filter((x) => x.origin !== "owner");
  const trusted = agent.filter((x) => TRUSTED.has(x.evidence.grade));
  const moved = agent.filter((x) => ["experiment", "shipped"].includes(x.status));
  const rejectedWithLearning = o.filter((x) => x.status === "rejected" && x.outcome?.learning);
  const lenses = lensStatus(data, now);
  return {
    total: o.length,
    byOrigin,
    agentFound: agent.length,
    agentShare: o.length ? +(agent.length / o.length).toFixed(2) : null,
    trustedEvidence: trusted.length,
    converted: moved.length,
    shipped: o.filter((x) => x.status === "shipped").length,
    rejectedWithLearning: rejectedWithLearning.length,
    byNovelty: Object.fromEntries(NOVELTY.map((n) => [n, o.filter((x) => x.novelty === n).length])),
    ownerGated: o.filter((x) => !FINAL.has(x.status) && x.gate !== "none").length,
    lensesFresh: lenses.filter((l) => !l.stale).length,
    lensesTotal: LENSES.length,
    note: "건수는 활동 지표다. 가치는 shipped 항목의 outcome.result(실측)로만 판단한다.",
  };
}

// ---------------------------------------------------------------- repository probes (read-only)

const walk = (dir, exts, out = []) => {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".") || e.name === "dist") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, exts, out);
    else if (exts.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out;
};

/**
 * What a live online game commonly has. A missing capability is not a defect — it is a prompt to decide on purpose.
 * `rx` is searched in `where` (repo-relative dirs); zero hits = "no trace in the repo".
 */
export const CAPABILITIES = [
  { id: "re-engagement-push", label: "재방문 알림(웹 푸시)", where: ["src", "worker/src", "public"], rx: /pushManager|PushSubscription|showNotification/, doc: /web push|웹 푸시|푸시 알림|PushSubscription/i },
  { id: "re-engagement-email", label: "이메일 재방문·영수증 발송", where: ["worker/src"], rx: /sendEmail|send_email|mailgun|resend\.com|EMAIL_SENDER|MailChannels/, doc: /EMAIL-1|이메일 발송|outbound email/i },
  { id: "referral-reward", label: "초대 보상(양방향)", where: ["src", "worker/src"], rx: /referral|inviteReward|invite.*reward/i, doc: /referral|초대 보상/i },
  { id: "streak", label: "연속 출석·연속 기록", where: ["src"], rx: /streak/i },
  { id: "daily-content", label: "매일 바뀌는 콘텐츠", where: ["src"], rx: /daily/i },
  { id: "share-card", label: "결과·도전 공유 카드", where: ["src"], rx: /share/i },
  { id: "leaderboard", label: "순위표", where: ["src", "worker/src"], rx: /leaderboard|ranking/i },
  { id: "error-monitoring", label: "클라이언트 오류 수집", where: ["src", "worker/src"], rx: /window\.onerror|unhandledrejection|reportError|error-report|addEventListener\("error"/, doc: /오류 수집|error monitoring|Sentry/i },
  { id: "feature-flags", label: "기능 플래그", where: ["worker/src", "src"], rx: /feature[-_ ]?flag|\/api\/features/i },
  { id: "offline-pwa", label: "설치형 웹앱(PWA)", where: ["public", "src"], rx: /serviceWorker|manifest\.webmanifest/ },
  { id: "i18n", label: "다국어", where: ["src/i18n"], rx: /locale/i },
  { id: "a11y", label: "접근성(aria·키보드)", where: ["src"], rx: /aria-label|role="/ },
  { id: "seasonal-events", label: "시즌·기간 한정 이벤트", where: ["src", "worker/src"], rx: /season|christmas/i },
  { id: "tournament", label: "대회·리그", where: ["src", "worker/src"], rx: /tournament|league/i },
  { id: "spectate", label: "관전", where: ["src"], rx: /spectat/i },
  { id: "external-platform", label: "외부 플랫폼 내장(Discord·앱인토스·포털 SDK)", where: ["src"], rx: /embedded-app-sdk|discord\.com\/activities|appintoss|crazygames|playgama/i, doc: /Discord Activit|앱인토스|CrazyGames|Playgama/i },
];

/** Text corpus where decisions, research and registers live. Data dumps (economy simulations etc.) are left out on purpose: they only add noise. */
const docFiles = (root) => [
  ...walk(join(root, "docs"), [".md"]),
  ...walk(join(root, "docs/growth"), [".json", ".jsonl"]),
  ...walk(join(root, "docs/harness"), [".jsonl"]),
];

/**
 * state: no-trace+undocumented = nobody has looked (an "unknown unknown", the best discovery prompt);
 * no-trace+documented = looked at and deferred on purpose (read the doc before proposing again).
 */
export function gaps(root = ROOT) {
  const docs = docFiles(root).map((f) => readFileSync(f, "utf8"));
  return CAPABILITIES.map((c) => {
    let hits = 0;
    for (const w of c.where) {
      for (const f of walk(join(root, w), [".ts", ".tsx", ".mjs", ".json", ".webmanifest", ".html"])) {
        if (f.endsWith(".generated.ts")) continue;
        if (c.rx.test(readFileSync(f, "utf8"))) hits += 1;
        if (hits >= 3) break;
      }
      if (hits >= 3) break;
    }
    const documented = c.doc ? docs.filter((t) => c.doc.test(t)).length : null;
    const state = hits === 0 ? "no-trace" : hits < 3 ? "thin" : "present";
    return { id: c.id, label: c.label, hits, state, documented, unexplored: hits < 3 && documented === 0 };
  });
}

/** Heuristic bucket per task record. A task can be counted once. Disclosed as a heuristic: keyword-based, not a human label. */
const BUCKETS = [
  ["acquisition", /growth|seo|geo|marketing|promo|홍보|유입|사용자 확보|광고 수익|share|공유|channel|채널|landing|voc/i],
  ["cosmetics", /\bart\b|art-|-art|board-?art|보드판|주사위 디자인|gacha|뽑기|collection|컬렉션|cosmetic|상점|shop|die-design|fx-2|graphics|crane|volcano|arcade|zen|neon|celestial|marble/i],
  ["core-play", /bug|online|mobile|perf|dice|physics|reconnect|재접속|onboarding|tutorial|puzzle|daily|review|match|ai-|offline|landscape|ux/i],
  ["platform-ops", /devops|ci\b|harness|admin|legal|analytics|security|audit|context|domain|infra|test-lab|verify|economy|econ/i],
];
export function allocation(tasksDir = join(ROOT, "docs/context/tasks"), since = null) {
  let rows = readdirSync(tasksDir).filter((f) => f.endsWith(".json")).map((f) => readJson(join(tasksDir, f)));
  if (since) rows = rows.filter((r) => (r.updated_at ?? "") >= since);
  const out = Object.fromEntries([...BUCKETS.map((b) => b[0]), "other"].map((k) => [k, { all: 0, open: 0 }]));
  for (const r of rows) {
    const text = `${r.track ?? ""} ${r.id ?? ""} ${r.goal ?? ""}`;
    const b = BUCKETS.find(([, rx]) => rx.test(text))?.[0] ?? "other";
    out[b].all += 1;
    if (["in_progress", "review", "planned", "blocked"].includes(r.status)) out[b].open += 1;
  }
  const total = rows.length;
  return { since, total, buckets: out, share: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, +(v.all / total).toFixed(2)])), note: "키워드 분류(추정). 한 작업은 앞선 버킷 하나에만 센다." };
}

/**
 * Where has this idea been written down already? Cheap guard against "discovering" what the repo already decided.
 * Default: a file must contain every term (case-insensitive); `any: true` accepts any term. A term may be a regex.
 */
export function novelty(words, { root = ROOT, any = false } = {}) {
  const terms = words.map((w) => new RegExp(w, "i"));
  const hits = [];
  for (const f of docFiles(root)) {
    const text = readFileSync(f, "utf8");
    const ok = any ? terms.some((t) => t.test(text)) : terms.every((t) => t.test(text));
    if (ok) hits.push({ file: f.slice(root.length + 1), count: terms.reduce((n, t) => n + (text.match(new RegExp(t.source, "gi")) ?? []).length, 0) });
  }
  hits.sort((a, b) => b.count - a.count);
  return { query: words, mode: any ? "any" : "all", hits: hits.slice(0, 12), total: hits.length, verdict: hits.length === 0 ? "new" : hits.length < 3 ? "barely-touched" : "already-covered?" };
}

/** Summarise `npm audit --json` output: what could reach production users and what is development tooling only. */
export function auditSummary(all, prod) {
  const vulns = Object.entries(all.vulnerabilities ?? {}).map(([name, v]) => ({
    name,
    severity: v.severity,
    direct: v.isDirect,
    advisories: v.via.filter((x) => typeof x === "object").map((x) => x.url),
    inProduction: Boolean(prod.vulnerabilities?.[name]),
  }));
  const rank = { critical: 4, high: 3, moderate: 2, low: 1, info: 0 };
  vulns.sort((a, b) => rank[b.severity] - rank[a.severity] || a.name.localeCompare(b.name));
  return {
    total: vulns.length,
    production: vulns.filter((v) => v.inProduction).length,
    worst: vulns[0]?.severity ?? "none",
    vulns,
    note: "개발 도구 취약점은 이용자에게 닿지 않지만 개발·CI 머신 노출이다. 운영 의존성이 0이어도 패치는 한다.",
  };
}
function runAudit(args) {
  try { return JSON.parse(execFileSync("npm", ["audit", ...args, "--json"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })); }
  catch (e) { return JSON.parse(e.stdout); } // npm audit exits non-zero when it finds something
}

export function brief(opps, assumptions, now = new Date()) {
  const r = rank(opps);
  const l = lensStatus(opps, now).filter((x) => x.stale);
  const s = stale(opps, assumptions, now);
  const top = r.autonomous[0];
  return [
    `발견 루프: 열린 기회 ${r.autonomous.length + r.owner.length}건(자율 ${r.autonomous.length}·OWNER 게이트 ${r.owner.length})`,
    top ? `다음 자율 후보 ${top.id} ${top.title}(점수 ${top.score})` : "자율 후보 없음",
    l.length ? `오래 안 본 관점 ${l.length}/${LENSES.length}: ${l.slice(0, 3).map((x) => x.lens).join(", ")}` : "관점 모두 최신",
    s.opportunities.length + s.assumptions.length ? `검토 기한 지남 ${s.opportunities.length + s.assumptions.length}건` : "기한 지난 항목 없음",
  ].join(" · ");
}

// ---------------------------------------------------------------- CLI

const arg = (n) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : null; };
const nowArg = () => (arg("--now") ? new Date(arg("--now")) : new Date());

function main() {
  const cmd = process.argv[2];
  const opps = () => loadOpportunities();
  if (cmd === "validate") {
    let tasks = null;
    try { tasks = new Set(readdirSync(join(ROOT, "docs/context/tasks")).map((f) => f.replace(/\.json$/, ""))); } catch { /* optional */ }
    const bad = [...validate(opps(), { taskIds: tasks }), ...validateAssumptions(loadAssumptions())];
    if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
    console.log(`ok: ${opps().opportunities.length} opportunities, ${loadAssumptions().assumptions.length} assumptions`);
  } else if (cmd === "rank") {
    const r = rank(opps());
    const line = (o) => `${String(o.score).padStart(5)}  ${o.id}  [${o.lens}] ${o.title}  (${o.status}, gate ${o.gate}, evidence ${o.evidence.grade})`;
    console.log("## 자율 실행 가능(가역·$0·위험≤2·게이트 없음)"); r.autonomous.forEach((o) => console.log(line(o)));
    console.log("\n## OWNER·게이트 필요 또는 위험"); r.owner.forEach((o) => console.log(line(o)));
  } else if (cmd === "lenses") {
    for (const l of lensStatus(opps(), nowArg())) console.log(`${l.stale ? "STALE" : "fresh"}  ${l.lens.padEnd(18)} 마지막 ${l.last ?? "없음"}${l.age === null ? "" : ` (${l.age}일 전, 주기 ${l.cadence}일)`}`);
  } else if (cmd === "novelty") {
    const any = process.argv.includes("--any");
    console.log(JSON.stringify(novelty(process.argv.slice(3).filter((x) => x !== "--any"), { any }), null, 1));
  } else if (cmd === "gaps") {
    for (const g of gaps()) console.log(`${g.unexplored ? "UNEXPLORED" : g.state.padEnd(10)} ${g.id.padEnd(20)} ${g.label}${g.documented === null ? "" : `  (문서 ${g.documented}건)`}`);
  } else if (cmd === "allocation") {
    console.log(JSON.stringify(allocation(undefined, arg("--since")), null, 1));
  } else if (cmd === "stale") {
    console.log(JSON.stringify(stale(opps(), loadAssumptions(), nowArg()), null, 1));
  } else if (cmd === "report") {
    console.log(JSON.stringify(report(opps(), nowArg()), null, 1));
  } else if (cmd === "audit") {
    console.log(JSON.stringify(auditSummary(runAudit([]), runAudit(["--omit=dev"])), null, 1));
  } else if (cmd === "brief") {
    console.log(brief(opps(), loadAssumptions(), nowArg()));
  } else {
    console.error("usage: discover.mjs validate|rank|lenses|novelty <words>|gaps|allocation|stale|report|audit|brief");
    process.exit(2);
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
