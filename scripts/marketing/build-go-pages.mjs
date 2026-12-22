#!/usr/bin/env node
/**
 * Short entry pages for promotion links: /go/<channel id>/<creative code>/ (static, no script dependency on the app).
 *
 *   node scripts/marketing/build-go-pages.mjs           # write public/go/**  (committed, like the other static pages)
 *   node scripts/marketing/build-go-pages.mjs --check   # exit 1 when public/go/** differs from CHANNELS.json
 *
 * Why: query strings are stripped by some platforms and Cloudflare Web Analytics does not log them, while a plain path is
 * already counted at the edge. Opening the page sends the visitor to the home WITH the utm values, so in-app attribution
 * (PLAY_STATS, when it is on and agreed) works unchanged. No cookie, no storage, no request other than the page itself.
 * Channels whose platform bans redirects or short links (link = "direct") get no page.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadChannels } from "./harness.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, "public", "go");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Relative target: from /go/<id>/<k>/ three levels up is the site root on both the official domain and the legacy /YachtLab/ base. */
export function pageHtml(c, content) {
  const params = { utm_source: c.source, utm_medium: c.medium, utm_campaign: c.campaign, utm_content: content };
  // A channel written for another language (c.lang) opens the game in that language: `?lang=` is the only first-visit switch while auto-detect is off.
  if (c.lang) params.lang = c.lang;
  const q = new URLSearchParams(params).toString();
  const to = `../../../?${q}#quick`;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>YachtDiceLab</title>
<meta http-equiv="refresh" content="0;url=${esc(to)}">
</head>
<body>
<p><a href="${esc(to)}">YachtDiceLab 열기</a></p>
</body>
</html>
`;
}

/** Map of relative file path -> html for every channel that uses short paths. */
export function expected(data = loadChannels()) {
  const out = new Map();
  for (const c of data.channels) {
    if (c.link !== "go" || c.status === "dropped") continue;
    for (const k of c.contents) out.set(`${c.id}/${k}/index.html`, pageHtml(c, k));
  }
  return out;
}

function listFiles(dir, base = dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? listFiles(p, base) : [p.slice(base.length + 1)];
  });
}

export function diff(data = loadChannels()) {
  const want = expected(data);
  const have = new Set(listFiles(OUT));
  const problems = [];
  for (const [f, html] of want) {
    if (!have.has(f)) problems.push(`missing ${f}`);
    else if (readFileSync(join(OUT, f), "utf8") !== html) problems.push(`stale ${f}`);
  }
  for (const f of have) if (!want.has(f)) problems.push(`extra ${f}`);
  return problems;
}

function main(argv) {
  const data = loadChannels();
  if (argv.includes("--check")) {
    const p = diff(data);
    for (const x of p) console.log(`✗ ${x}`);
    if (!p.length) console.log(`ok: ${expected(data).size} go pages in sync`);
    return p.length ? 1 : 0;
  }
  rmSync(OUT, { recursive: true, force: true });
  for (const [f, html] of expected(data)) {
    mkdirSync(dirname(join(OUT, f)), { recursive: true });
    writeFileSync(join(OUT, f), html);
  }
  console.log(`wrote ${expected(data).size} pages to public/go`);
  return 0;
}
if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
