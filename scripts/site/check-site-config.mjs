#!/usr/bin/env node
/**
 * DOMAIN-2 (B2): the site release runs with the production Cloudflare token, so before it deploys it checks that
 * site/wrangler.toml is still exactly "a static-files Worker named yachtdicelab-site". Every line must match one of the
 * allowed shapes below; code (`main`), bindings, `[vars]`, routes, other names or another assets directory fail.
 * That keeps a change to this file from pointing the token at another Worker (e.g. the game Worker `yachtlab-online`).
 */
import { readFileSync } from "node:fs";

export const SITE_WORKER = "yachtdicelab-site";
const ALLOWED = [
  /^\s*$/,
  /^\s*#.*$/,
  new RegExp(`^name = "${SITE_WORKER}"$`),
  /^compatibility_date = "\d{4}-\d{2}-\d{2}"$/,
  /^workers_dev = true$/,
  /^preview_urls = false$/,
  /^\[assets\]$/,
  /^directory = "\.\.\/dist-site"$/,
  /^not_found_handling = "404-page"$/,
  /^html_handling = "auto-trailing-slash"$/,
];
const REQUIRED = [new RegExp(`^name = "${SITE_WORKER}"$`, "m"), /^\[assets\]$/m, /^directory = "\.\.\/dist-site"$/m];

/** @returns {string[]} problems (empty when the file is a plain static-assets Worker config) */
export function siteConfigProblems(text) {
  const problems = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!ALLOWED.some((re) => re.test(line))) problems.push(`line ${i + 1}: not allowed in the site Worker config: ${line.slice(0, 80)}`);
  });
  for (const re of REQUIRED) if (!re.test(text)) problems.push(`missing: ${re.source}`);
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2] ?? "site/wrangler.toml";
  const problems = siteConfigProblems(readFileSync(file, "utf8"));
  if (problems.length) {
    for (const p of problems) console.error(`::error::${p}`);
    process.exit(1);
  }
  console.log(`${file}: static-assets Worker "${SITE_WORKER}" only.`);
}
