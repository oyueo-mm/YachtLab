#!/usr/bin/env node
/**
 * MARKETING-HARNESS-1 — the weekly loop of the free-channel marketing track, as a tool.
 *
 *   node scripts/marketing/harness.mjs validate                 # registry rules (codes, lists, cost 0, approval before posting)
 *   node scripts/marketing/harness.mjs links [--channel id]     # the exact UTM links to paste
 *   node scripts/marketing/harness.mjs queue                    # what to do next, ICE-ranked, split by who acts
 *   node scripts/marketing/harness.mjs approvals                # ONE markdown bundle of everything that needs the OWNER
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
const needs = (c) => c.approval.state !== "approved" && c.status !== "dropped";
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

export function loadChannels(path = join(ROOT, "docs/growth/marketing/CHANNELS.json")) { return readJson(path); }
export function registryCodes(path = join(ROOT, "docs/analytics/CAMPAIGN-REGISTRY.md")) {
  return new Set([...readFileSync(path, "utf8").matchAll(/^\| ([ck]\d{3}) \|/gm)].map((m) => m[1]));
}
export function link(c) {
  const q = new URLSearchParams({ utm_source: c.source, utm_medium: c.medium, utm_campaign: c.campaign, utm_content: c.content });
  return `${SITE}?${q.toString()}`;
}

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
  const ready = open.filter((c) => c.status === "approved").sort(rank);
  return { agent, owner, ready, live: data.channels.filter((c) => LIVE.has(c.status)) };
}

const NEED_TEXT = {
  "owner-send": "OWNER가 직접 전달", "owner-account+post": "계정(OWNER 소유) + 게시", "owner-account+post+build": "계정 + 게시 + 별도 빌드 결정",
  "owner-rules+post": "커뮤니티 규정 확인 + 게시", "owner-rules+account+post": "규정 확인 + 계정 + 게시"
};
/** One bundle of everything that needs the OWNER (accounts, posts, rule checks), grouped by action. */
export function approvals(data) {
  const rows = queue(data).owner.concat(queue(data).agent.filter((c) => needs(c)));
  const lines = ["# OWNER 승인 묶음(자동 생성)", "", "모두 무료. 승인 전에는 아무것도 게시·생성하지 않습니다.", "", "| 채널 | 필요한 일 | 규정 확인 | ICE | 링크 |", "|---|---|---|---|---|"];
  for (const c of rows) lines.push(`| ${c.name} | ${NEED_TEXT[c.approval.need] ?? c.approval.need} | ${c.rules.state}${c.rules.url ? ` ([규정](${c.rules.url}))` : ""} | ${iceScore(c)} | \`${link(c)}\` |`);
  return lines.join("\n");
}

const DAY = 864e5;
/** Joins `http.campaigns` rows ("source|medium|campaign|content") to the channels by campaign+content. */
export function report(data, snapshot, { stats = null, now = Date.now() } = {}) {
  const rows = snapshot?.http?.campaigns ?? null;
  const range = snapshot?.http?.range;
  if (!rows) return { error: "snapshot has no http.campaigns (collector not merged yet, or the section failed)", channels: [] };
  const days = range?.days ?? 1;
  const est = (r) => r.count * (r.sampleInterval ?? 1);
  const byCode = new Map();
  for (const r of rows) {
    const [, , camp, cont] = r.key.split("|");
    const k = `${camp}|${cont}`;
    byCode.set(k, (byCode.get(k) ?? 0) + est(r));
  }
  const known = new Set(data.channels.map((c) => `${c.campaign}|${c.content}`));
  const statRows = stats ?? [];
  const sum = (prefix, src, camp) => statRows.filter((s) => s.key === `${prefix}|${src}|${camp}` || s.key.startsWith(`${prefix}|${src}|${camp}|`)).reduce((a, s) => a + s.n, 0);
  const out = data.channels.filter((c) => c.status !== "dropped").map((c) => {
    const requests = Math.round(byCode.get(`${c.campaign}|${c.content}`) ?? 0);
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
    return { id: c.id, name: c.name, status: c.status, ageDays: age, requests, perDay: Math.round((requests / days) * 10) / 10, consentedVisits: visitsConsented, firstGames, firstGameRate: visitsConsented ? Math.round((firstGames / visitsConsented) * 1000) / 10 : null, verdict };
  });
  return { window: range ?? null, note: "요청 수는 방문 수의 상한(한 방문이 문서를 여러 번 요청할 수 있음). 전환은 동의한 방문자 표본 기준이며 PLAY_STATS가 꺼져 있으면 null.", channels: out, unattributed: rows.filter((r) => { const p = r.key.split("|"); return !known.has(`${p[2]}|${p[3]}`); }).reduce((a, r) => a + Math.round(est(r)), 0) };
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
    for (const c of data.channels.filter((x) => !only || x.id === only)) console.log(`${c.id}\t${link(c)}`);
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
  console.log("usage: harness.mjs validate | links [--channel id] | queue | approvals | report --snapshot file [--stats file]");
  return cmd ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
