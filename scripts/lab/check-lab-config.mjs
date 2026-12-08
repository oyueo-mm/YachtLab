#!/usr/bin/env node
/**
 * TEST-LAB (D-945): the lab release runs with the production Cloudflare token, so before it deploys it checks that
 * worker/wrangler.lab.toml is still exactly "the isolated lab Worker": the name `yachtlab-lab`, the lab entry module, the two
 * lab Durable Object classes, the lab migration, the fixed administrator-verify URL (the game API host) and a short list of numeric limits. Every line must match one of the allowed
 * shapes; routes, KV/D1/R2/service bindings, another name or another entry module fail. That keeps a change to this file
 * from pointing the token at another Worker (e.g. the game Worker `yachtlab-online`) or giving the lab a production binding.
 */
import { readFileSync } from "node:fs";

export const LAB_WORKER = "yachtlab-lab";
const NUMERIC_VARS = ["MAX_ROOMS", "DAILY_ROOM_LIMIT", "CREATE_PER_MINUTE", "JOIN_PER_MINUTE", "LOBBY_IDLE_MS", "FINISHED_IDLE_MS", "RESULT_IDLE_MS", "PLAYING_IDLE_MS", "ROOM_MAX_AGE_MS", "TURN_TIMEOUT_MS"];
const ALLOWED = [
  /^\s*$/,
  /^\s*#.*$/,
  new RegExp(`^name = "${LAB_WORKER}"$`),
  /^main = "src\/lab\/index\.ts"$/,
  /^compatibility_date = "\d{4}-\d{2}-\d{2}"$/,
  /^compatibility_flags = \["global_fetch_strictly_public"\]$/,
  /^workers_dev = true$/,
  /^preview_urls = false$/,
  /^\[observability\]$/,
  /^enabled = true$/,
  /^enabled = false$/,
  /^redact_query_string = true$/,
  /^\[observability\.logs\]$/,
  /^invocation_logs = false$/,
  /^\[observability\.traces\]$/,
  /^\[\[durable_objects\.bindings\]\]$/,
  /^name = "(ROOMS|DIRECTORY)"$/,
  /^class_name = "(LabRoom|LabDirectory)"$/,
  /^\[\[migrations\]\]$/,
  /^tag = "lab-v\d+"$/,
  /^new_sqlite_classes = \["LabRoom", "LabDirectory"\]$/,
  /^\[vars\]$/,
  /^ALLOWED_ORIGINS = "https:\/\/yachtdicelab\.app"$/,
  /^LAB_VERIFY_URL = "https:\/\/api\.yachtdicelab\.app\/api\/lab\/verify"$/,
  new RegExp(`^(${NUMERIC_VARS.join("|")}) = "\\d{1,9}"$`),
];
const REQUIRED = [
  new RegExp(`^name = "${LAB_WORKER}"$`, "m"),
  /^main = "src\/lab\/index\.ts"$/m,
  /^name = "ROOMS"$/m,
  /^name = "DIRECTORY"$/m,
  /^new_sqlite_classes = \["LabRoom", "LabDirectory"\]$/m,
  /^redact_query_string = true$/m,
  /^ALLOWED_ORIGINS = "https:\/\/yachtdicelab\.app"$/m,
  /^LAB_VERIFY_URL = "https:\/\/api\.yachtdicelab\.app\/api\/lab\/verify"$/m,
];

/** @returns {string[]} problems (empty when the file is the plain lab Worker config) */
export function labConfigProblems(text) {
  const problems = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!ALLOWED.some((re) => re.test(line))) problems.push(`line ${i + 1}: not allowed in the lab Worker config: ${line.slice(0, 80)}`);
  });
  for (const re of REQUIRED) if (!re.test(text)) problems.push(`missing: ${re.source}`);
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2] ?? "worker/wrangler.lab.toml";
  const problems = labConfigProblems(readFileSync(file, "utf8"));
  if (problems.length) {
    for (const p of problems) console.error(`::error::${p}`);
    process.exit(1);
  }
  console.log(`${file}: the isolated lab Worker "${LAB_WORKER}" only.`);
}
