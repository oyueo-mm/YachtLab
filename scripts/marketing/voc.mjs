#!/usr/bin/env node
/**
 * VOC-1 — competitor review mining as a harness track (D-1558). Read-only, $0, aggregate records only.
 *   node scripts/marketing/voc.mjs validate            # schema, closed theme list, no identity fields
 *   node scripts/marketing/voc.mjs report [--md]       # counts, theme x sentiment, sample-bias figures, target progress
 *   node scripts/marketing/voc.mjs merge <dir>         # fold new shard files (*.jsonl) into records.jsonl (dedupe by src+gist)
 * Records: docs/growth/voc/records.jsonl (one paraphrased review/post per line, no reviewer identity, no verbatim text).
 * The tool never touches a network. Collection uses no-approval read paths (WebSearch/WebFetch).
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const FILE = path.join(ROOT, "docs/growth/voc/records.jsonl");
export const THEMES = ["ads", "monetization", "price_paywall", "fairness_rng", "ai_quality", "online_pvp", "matchmaking", "ui_ux", "performance_bugs", "rules_variants", "offline_play", "progression_rewards", "social", "customization", "tutorial", "undo_hints", "accessibility", "sync_accounts", "content_variety", "daily_content", "privacy", "other"];
export const PLATFORMS = ["ios", "android", "steam", "switch", "web", "reddit", "youtube", "forum", "blog", "news"];
export const SENTIMENTS = ["pos", "neg", "mixed", "neu"];
export const KINDS = ["praise", "complaint", "request", "churn", "claim", "compare"];
export const TARGETS = { apps: 30, records: 3000 };
const FORBIDDEN_KEYS = ["user", "username", "author", "name", "email", "profile", "handle"];

export const read = (file = FILE) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

export function validate(records) {
  const bad = [];
  records.forEach((r, i) => {
    const at = `line ${i + 1}`;
    for (const k of FORBIDDEN_KEYS) if (k in r) bad.push(`${at}: identity-like field "${k}" is not allowed`);
    if (!/^https:\/\//.test(r.src ?? "")) bad.push(`${at}: src must be an https URL`);
    if (!r.app) bad.push(`${at}: app required`);
    if (!PLATFORMS.includes(r.platform)) bad.push(`${at}: platform ${r.platform}`);
    if (!SENTIMENTS.includes(r.sentiment)) bad.push(`${at}: sentiment ${r.sentiment}`);
    if (!KINDS.includes(r.kind)) bad.push(`${at}: kind ${r.kind}`);
    if (!Array.isArray(r.themes) || !r.themes.length || r.themes.some((t) => !THEMES.includes(t))) bad.push(`${at}: themes must come from the closed list`);
    if (r.date !== null && !/^\d{4}(-\d{2})?$/.test(r.date)) bad.push(`${at}: date must be YYYY[-MM] or null`);
    if (r.rating !== null && !(Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5)) bad.push(`${at}: rating 1..5 or null`);
    if (typeof r.gist !== "string" || !r.gist || r.gist.length > 160) bad.push(`${at}: gist is a paraphrase of at most 160 chars`);
    if (![null, "fact", "suspicion"].includes(r.claim_type)) bad.push(`${at}: claim_type`);
  });
  return bad;
}

const tally = (xs) => xs.reduce((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});
const sortDesc = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]);

export function report(records) {
  const n = records.length;
  const apps = tally(records.map((r) => r.app));
  const topApp = sortDesc(apps)[0] ?? ["-", 0];
  const themes = {};
  for (const r of records) for (const t of r.themes) (themes[t] ??= { pos: 0, neg: 0, mixed: 0, neu: 0, total: 0 })[r.sentiment]++, themes[t].total++;
  const dated = records.filter((r) => r.date);
  return {
    records: n,
    distinct_apps: Object.keys(apps).length,
    target: { ...TARGETS, records_pct: Math.round((n / TARGETS.records) * 1000) / 10, apps_met: Object.keys(apps).length >= TARGETS.apps },
    bias: {
      top_app: topApp[0], top_app_share_pct: n ? Math.round((topApp[1] / n) * 1000) / 10 : 0,
      by_platform: tally(records.map((r) => r.platform)), by_lang: tally(records.map((r) => r.lang)),
      undated_pct: n ? Math.round(((n - dated.length) / n) * 1000) / 10 : 0,
      from_2024_on: dated.filter((r) => r.date >= "2024").length,
      by_sentiment: tally(records.map((r) => r.sentiment)),
    },
    claims: tally(records.map((r) => r.claim_type ?? "none")),
    themes: Object.fromEntries(Object.entries(themes).sort((a, b) => b[1].total - a[1].total)),
  };
}

export function merge(dir, current = read()) {
  const key = (r) => (r.rid ? `rid:${r.rid}` : `${r.src}\u0000${r.gist}`);
  const seen = new Set(current.map(key));
  const out = [...current];
  let added = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".jsonl"))) {
    for (const l of readFileSync(path.join(dir, f), "utf8").split("\n").filter(Boolean)) {
      const r = JSON.parse(l);
      if (seen.has(key(r))) continue;
      seen.add(key(r)); out.push(r); added++;
    }
  }
  return { records: out, added };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...a] = process.argv.slice(2);
  const recs = read();
  if (cmd === "validate") {
    const bad = validate(recs);
    console.log(bad.length ? bad.join("\n") : `voc ok (${recs.length} records)`);
    process.exit(bad.length ? 1 : 0);
  } else if (cmd === "report") {
    console.log(JSON.stringify(report(recs), null, 2));
  } else if (cmd === "merge") {
    const { records, added } = merge(a[0], recs);
    const bad = validate(records);
    if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
    writeFileSync(FILE, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
    console.log(`merged +${added} → ${records.length}`);
  } else { console.error("usage: voc.mjs validate|report|merge <dir>"); process.exit(2); }
}
