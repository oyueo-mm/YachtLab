#!/usr/bin/env node
/**
 * MARKETING-HARNESS-1 — the weekly loop of the free-channel marketing track, as a tool.
 *
 *   node scripts/marketing/harness.mjs validate                 # registry rules (codes, lists, cost 0, approval before posting)
 *   node scripts/marketing/harness.mjs links [--channel id]     # the exact UTM links to paste
 *   node scripts/marketing/harness.mjs queue                    # what to do next, ICE-ranked, split by who acts
 *   node scripts/marketing/harness.mjs prioritize [--snapshot f]  # next-week ranking: ICE, re-scored by measured inflow
 *   node scripts/marketing/harness.mjs approvals                # ONE markdown bundle of only the OWNER-owned steps (posting is delegated)
 *   node scripts/marketing/harness.mjs report --snapshot cloudflare-analytics.json [--stats stats-rows.json] [--now 2026-12-23]
 *
 * Data: docs/growth/marketing/CHANNELS.json (one row per channel). Nothing here posts, signs up or spends anything:
 * it keeps the pipeline honest (no channel is "approved" without an OWNER reference) and reads inflow back.
 * Inflow = Cloudflare edge requests carrying a registry utm campaign (`http.campaigns`, an upper bound of visits).
 * Conversion (first game per campaign) exists only when PLAY_STATS is on and the player agreed (`--stats`).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { CAMPAIGN_SOURCES, CAMPAIGN_MEDIUMS } from "../analytics/cloudflare-analytics.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SITE = "https://yachtdicelab.app/";
export const STATUS_ORDER = ["idea", "researched", "drafted", "awaiting-owner", "approved", "posted", "measuring", "dropped"];
const LIVE = new Set(["posted", "measuring"]);
/** What only the OWNER can do for a channel (identity verification, codes, own-person messages, rule pages the agent cannot open). */
export const ownerSteps = (c) => (Array.isArray(c.owner_steps) ? c.owner_steps : []);
/** A channel waits on the OWNER only for a real OWNER-owned step, or while its approval is not yet recorded (OWNER 12-17 delegation: posting itself is pre-approved). */
const needs = (c) => c.status !== "dropped" && (c.approval.state !== "approved" || ownerSteps(c).length > 0);
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

export function loadChannels(path = join(ROOT, "docs/growth/marketing/CHANNELS.json")) { return readJson(path); }
export function registryCodes(path = join(ROOT, "docs/analytics/CAMPAIGN-REGISTRY.md")) {
  return new Set([...readFileSync(path, "utf8").matchAll(/^\| ([ck]\d{3}) \|/gm)].map((m) => m[1]));
}
export const link = (c) => utmLink(c);

/** utm link for one creative of a channel (the headline creative by default). */
export function utmLink(c, content = c.content) {
  const q = new URLSearchParams({ utm_source: c.source, utm_medium: c.medium, utm_campaign: c.campaign, utm_content: content });
  return `${SITE}?${q.toString()}`;
}
/** Short entry path: a static page that opens the home with the utm. Counted at the edge as a plain path, no consent or new collection. */
export const goPath = (c, content = c.content) => `/go/${c.id}/${content}/`;
/** What to paste: the short path where the platform allows it, the utm link where redirects are banned (GeekNews, Show HN). */
export const pasteLink = (c, content = c.content) => (c.link === "go" ? `${SITE.replace(/\/$/, "")}${goPath(c, content)}` : utmLink(c, content));

/** Returns a list of problems (empty = valid). */
export function validate(data, codes = registryCodes()) {
  const bad = [];
  const seen = new Set();
  for (const c of data.channels) {
    const at = `${c.id}:`;
    if (seen.has(c.id)) bad.push(`${at} duplicate id`);
    seen.add(c.id);
    if (!data.statuses.includes(c.status)) bad.push(`${at} unknown status ${c.status}`);
    if (c.cost !== 0) bad.push(`${at} cost must be 0 (no paid promotion without OWNER approval)`);
    if (!CAMPAIGN_SOURCES.includes(c.source)) bad.push(`${at} utm_source ${c.source} not in the closed list`);
    if (!CAMPAIGN_MEDIUMS.includes(c.medium)) bad.push(`${at} utm_medium ${c.medium} not in the closed list`);
    if (!codes.has(c.campaign)) bad.push(`${at} campaign ${c.campaign} is not in CAMPAIGN-REGISTRY.md`);
    if (!codes.has(c.content)) bad.push(`${at} content ${c.content} is not in CAMPAIGN-REGISTRY.md`);
    if (!["go", "direct"].includes(c.link)) bad.push(`${at} link must be go or direct`);
    if (!Array.isArray(c.contents) || !c.contents.includes(c.content)) bad.push(`${at} contents must list the headline content`);
    for (const k of c.contents ?? []) if (!codes.has(k)) bad.push(`${at} content ${k} is not in CAMPAIGN-REGISTRY.md`);
    if (!/^[a-z0-9-]{2,30}$/.test(c.id)) bad.push(`${at} id must be lowercase letters, digits and hyphens`);
    const rank = STATUS_ORDER.indexOf(c.status);
    if (rank >= STATUS_ORDER.indexOf("approved") && c.status !== "dropped") {
      if (c.approval.state !== "approved" || !c.approval.ref) bad.push(`${at} ${c.status} needs an approved approval with a ref`);
    }
    if (LIVE.has(c.status) && !c.posted_at) bad.push(`${at} ${c.status} needs posted_at`);
    if (!LIVE.has(c.status) && c.posted_at) bad.push(`${at} posted_at set but status is ${c.status}`);
    if (!Array.isArray(c.ice) || c.ice.length !== 3 || c.ice.some((n) => !(n >= 1 && n <= 10))) bad.push(`${at} ice must be [impact, confidence, ease] in 1..10`);
    if (c.rules.state === "unconfirmed" && rank >= STATUS_ORDER.indexOf("approved") && c.status !== "dropped") bad.push(`${at} channel rules unconfirmed but status ${c.status}`);
  }
  return bad;
}

export const iceScore = (c) => Math.round((c.ice[0] * c.ice[1] * c.ice[2]) / 10) / 10;

/** Next actions: who acts (agent / owner), ranked by ICE inside each group. */
export function queue(data) {
  const open = data.channels.filter((c) => c.status !== "dropped" && !LIVE.has(c.status));
  const rank = (a, b) => iceScore(b) - iceScore(a);
  const agent = open.filter((c) => ["idea", "researched"].includes(c.status)).sort(rank);
  const owner = open.filter((c) => ["drafted", "awaiting-owner"].includes(c.status) && needs(c)).sort(rank);
  // delegated + no OWNER-owned step left: the agent publishes it, no per-post approval
  const ready = open.filter((c) => c.status === "approved" || (c.status === "drafted" && !needs(c))).sort(rank);
  return { agent, owner, ready, live: data.channels.filter((c) => LIVE.has(c.status)) };
}

/** One bundle of what only the OWNER can do (identity verification, codes, own-person messages, rule pages the agent cannot open). Everything else is delegated (OWNER 12-17 08:24Z). */
export function approvals(data) {
  const rows = queue(data).owner.concat(queue(data).agent.filter((c) => needs(c)));
  const lines = ["# OWNER 직접 처리 묶음(자동 생성)", "", "모두 무료. 게시·계정 생성·콘텐츠는 위임되어 에이전트가 진행하고, 아래는 OWNER만 할 수 있는 단계(본인 인증·인증 코드·개인 관계 전달·에이전트가 열 수 없는 규정 열람, 결제·계약·법적 의무)만 모았습니다.", "", "| 채널 | OWNER만 할 수 있는 일 | 규정 확인 | ICE | 링크 |", "|---|---|---|---|---|"];
  for (const c of rows) lines.push(`| ${c.name} | ${ownerSteps(c).join("; ") || c.approval.need} | ${c.rules.state}${c.rules.url ? ` ([규정](${c.rules.url}))` : ""} | ${iceScore(c)} | \`${pasteLink(c)}\` |`);
  return lines.join("\n");
}

const DAY = 864e5;
/** Joins `http.campaigns` rows ("source|medium|campaign|content") to the channels by campaign+content. */
export function report(data, snapshot, { stats = null, now = Date.now() } = {}) {
  const utm = snapshot?.http?.campaigns ?? null;
  const go = snapshot?.http?.goLinks ?? null;
  const range = snapshot?.http?.range;
  if (!utm && !go) return { error: "snapshot has no http.campaigns or http.goLinks (collector not merged yet, or both sections failed)", channels: [] };
  const days = range?.days ?? 1;
  const est = (r) => r.count * (r.sampleInterval ?? 1);
  // two independent readings of the same visits: short paths (/go/<channel>/<k>/) and utm queries; a visit can show in both, so take the larger, never the sum
  const viaGo = new Map((go ?? []).map((r) => [r.key, est(r)]));
  // per-day readings (newer snapshots): only days from the posting day on count as a channel's result, so tests before posting never mix in
  const goDaily = snapshot?.http?.goLinksDaily ?? null;
  const goFrom = (c, k) => {
    if (!goDaily) return viaGo.get(`${c.id}|${k}`) ?? 0;
    if (!LIVE.has(c.status) || !c.posted_at) return 0;
    const from = String(c.posted_at).slice(0, 10);
    return goDaily.filter((r) => r.key.endsWith(`|${c.id}|${k}`) && r.key.slice(0, 10) >= from).reduce((a, r) => a + est(r), 0);
  };
  const viaUtm = new Map();
  for (const r of utm ?? []) { const p = r.key.split("|"); const k = `${p[0]}|${p[2]}|${p[3]}`; viaUtm.set(k, (viaUtm.get(k) ?? 0) + est(r)); }
  const known = new Set(data.channels.flatMap((c) => c.contents.map((k) => `${c.source}|${c.campaign}|${k}`)));
  const statRows = stats ?? [];
  const sum = (prefix, src, camp) => statRows.filter((s) => s.key === `${prefix}|${src}|${camp}` || s.key.startsWith(`${prefix}|${src}|${camp}|`)).reduce((a, s) => a + s.n, 0);
  const out = data.channels.filter((c) => c.status !== "dropped").map((c) => {
    let requests = 0, goAll = 0, goCounted = 0;
    const utmCounts = LIVE.has(c.status) && c.posted_at;
    for (const k of c.contents) {
      const g = goFrom(c, k);
      goAll += viaGo.get(`${c.id}|${k}`) ?? 0; goCounted += g;
      requests += Math.max(g, utmCounts ? viaUtm.get(`${c.source}|${c.campaign}|${k}`) ?? 0 : 0);
    }
    requests = Math.round(requests);
    // requests seen before the posting day (or on a not-yet-posted channel) are tests: shown apart, never in requests or the verdict
    const testRequests = Math.max(0, Math.round(goAll - goCounted));
    const age = c.posted_at ? Math.floor((now - Date.parse(c.posted_at)) / DAY) : null;
    const visitsConsented = stats ? sum("utm.cmp", c.source, c.campaign) : null;
    const firstGames = stats ? sum("acq.first_game", c.source, c.campaign) : null;
    let verdict = "대기(게시 전)";
    if (LIVE.has(c.status)) {
      if (age !== null && age < 7) verdict = "관찰 중(7일 미만)";
      else if (requests < 5) verdict = "개선 또는 중단 검토(7일 뒤 요청 5건 미만)";
      else if (requests >= 20) verdict = "반복·확대 후보(요청 20건 이상, 가정 기준)";
      else verdict = "유지";
    }
    return { id: c.id, name: c.name, status: c.status, ageDays: age, requests, testRequests, perDay: Math.round((requests / days) * 10) / 10, consentedVisits: visitsConsented, firstGames, firstGameRate: visitsConsented ? Math.round((firstGames / visitsConsented) * 1000) / 10 : null, verdict };
  });
  const unattributed = [...viaUtm].filter(([k]) => !known.has(k)).reduce((a, [, n]) => a + Math.round(n), 0);
  return { window: range ?? null, note: "요청 수는 방문 수의 상한(한 방문이 문서를 여러 번 요청할 수 있음, 중복 방문·봇 제외 없음). 게시일 이전 요청(시험 트래픽)은 testRequests로 따로 둔다. 짧은 경로(/go/)와 utm 질의 두 읽기 중 큰 값을 쓴다. 전환은 동의한 방문자 표본 기준이며 PLAY_STATS가 꺼져 있으면 null.", channels: out, unattributed, challengeLinks: snapshot?.http?.challengeLinks ?? null };
}

/**
 * Next-week priority. Not-yet-live channels rank by ICE; live channels are re-scored by what they actually brought
 * (requests per day, assumed weights): below the floor after 7 days -> "개선 또는 중단", above the scale line -> boosted.
 * Content (creative) ranking sums requests per `utm_content` across channels, so the better clip/copy is reused first.
 * Without a snapshot only ICE is used and the result says so (nothing is invented).
 */
export function prioritize(data, snapshot = null, opts = {}) {
  const rep = snapshot ? report(data, snapshot, opts) : null;
  const measured = rep && !rep.error;
  const byId = new Map((measured ? rep.channels : []).map((r) => [r.id, r]));
  const rows = data.channels.filter((c) => c.status !== "dropped").map((c) => {
    const base = iceScore(c);
    const m = byId.get(c.id);
    let score = base, action = "";
    if (LIVE.has(c.status)) {
      if (!m) { action = "측정 불가(스냅샷 없음)"; }
      else if (m.verdict.startsWith("관찰")) { action = "7일 관찰 후 판정"; }
      else if (m.verdict.startsWith("개선")) { score = base * 0.5; action = "문안·위치 하나만 바꿔 재시도 또는 중단"; }
      else if (m.verdict.startsWith("반복")) { score = base * (1 + Math.min(1, m.perDay / 10)); action = "같은 형식 반복·인접 채널 확대"; }
      else { action = "유지"; }
    } else if (c.approval.state !== "approved") action = "승인 기록 필요";
    else if (ownerSteps(c).length) action = `OWNER만 할 수 있는 단계 대기: ${ownerSteps(c).join("; ")}`;
    else if (["idea", "researched"].includes(c.status)) action = "에이전트가 규정 확인·문안 후 게시";
    else action = "게시 가능(위임)";
    return { id: c.id, name: c.name, status: c.status, ice: base, score: Math.round(score * 10) / 10, action };
  }).sort((a, b) => b.score - a.score);
  const content = new Map();
  if (measured) {
    const add = (k, n) => { if (/^k\d{3}$/.test(k)) content.set(k, Math.max(content.get(k) ?? 0, 0) + n); };
    const goByK = new Map(), utmByK = new Map();
    for (const r of snapshot.http.goLinks ?? []) { const k = r.key.split("|")[1]; goByK.set(k, (goByK.get(k) ?? 0) + r.count * (r.sampleInterval ?? 1)); }
    for (const r of snapshot.http.campaigns ?? []) { const k = r.key.split("|")[3]; utmByK.set(k, (utmByK.get(k) ?? 0) + r.count * (r.sampleInterval ?? 1)); }
    for (const k of new Set([...goByK.keys(), ...utmByK.keys()])) add(k, Math.max(goByK.get(k) ?? 0, utmByK.get(k) ?? 0));
  }
  return { basis: measured ? "측정(캠페인 유입 요청 수) + ICE" : "ICE만(캠페인 유입 스냅샷 없음)", channels: rows, content: [...content].map(([k, n]) => ({ content: k, requests: Math.round(n) })).sort((a, b) => b.requests - a.requests) };
}

function arg(argv, name) { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; }
function main(argv) {
  const cmd = argv[0];
  const data = loadChannels();
  if (cmd === "validate") {
    const bad = validate(data);
    if (bad.length) { for (const b of bad) console.log(`✗ ${b}`); return 1; }
    console.log(`ok: ${data.channels.length} channels, all registered, cost 0, approvals consistent`);
    return 0;
  }
  if (cmd === "links") {
    const only = arg(argv, "--channel");
    for (const c of data.channels.filter((x) => !only || x.id === only)) for (const k of c.contents) console.log(`${c.id}\t${k}\t${pasteLink(c, k)}`);
    return 0;
  }
  if (cmd === "queue") {
    const q = queue(data);
    const show = (t, l) => { console.log(`\n## ${t} (${l.length})`); for (const c of l) console.log(`- [${iceScore(c)}] ${c.id} · ${c.status} · ${c.notes}`); };
    show("에이전트가 진행(조사·문안·측정)", q.agent); show("OWNER 승인 대기", q.owner); show("승인됨 → 게시 가능", q.ready); show("게시 후 측정 중", q.live);
    return 0;
  }
  if (cmd === "approvals") { console.log(approvals(data)); return 0; }
  if (cmd === "report") {
    const snap = readJson(arg(argv, "--snapshot"));
    const sp = arg(argv, "--stats");
    const r = report(data, snap, { stats: sp ? readJson(sp).rows ?? readJson(sp) : null, now: arg(argv, "--now") ? Date.parse(arg(argv, "--now")) : Date.now() });
    console.log(JSON.stringify(r, null, 2));
    return r.error ? 1 : 0;
  }
  if (cmd === "prioritize") {
    const sp = arg(argv, "--snapshot");
    console.log(JSON.stringify(prioritize(data, sp ? readJson(sp) : null, { now: arg(argv, "--now") ? Date.parse(arg(argv, "--now")) : Date.now() }), null, 2));
    return 0;
  }
  console.log("usage: harness.mjs validate | links [--channel id] | queue | approvals | prioritize [--snapshot file] | report --snapshot file [--stats file]");
  return cmd ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
