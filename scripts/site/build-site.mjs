#!/usr/bin/env node
/**
 * DOMAIN-2 (D-695): build the site for the official domain into dist-site/.
 *
 *   node scripts/site/build-site.mjs [--out dist-site] [--site-url https://yachtdicelab.app/] [--api-url https://api.yachtdicelab.app]
 *
 * The same source as the GitHub Pages build, served from the root of its own origin:
 *   - Vite runs with SITE_BASE=/, VITE_SITE_URL and VITE_ONLINE_SERVER_URL (the `api.` host).
 *   - Hand-written pages and generated search files still name the old address; their text is retargeted here
 *     (canonical, og:url, JSON-LD, sitemap, absolute links). Retiring this step is a goal: once the SEO generator
 *     emits the new address itself, nothing is left to replace (the script then reports 0 replacements).
 *   - `_headers` carries the security headers, cache rules and (until site/site.config.json says "indexable": true)
 *     `X-Robots-Tag: noindex`, so a soft-launched site cannot compete with the old address.
 * Credentials: none. Nothing here talks to Cloudflare.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** Replace the old address in one text. Pure and exported for tests. */
export function retarget(text, { legacyUrl, legacyOrigin, siteUrl }) {
  const site = new URL(siteUrl);
  const legacyHostPath = legacyUrl.replace(/^https:\/\//, "").replace(/\/$/, "");
  let n = 0;
  const swap = (re, to) => {
    text = text.replace(re, () => {
      n++;
      return to;
    });
  };
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  swap(new RegExp(esc(legacyUrl), "g"), siteUrl);
  swap(new RegExp(esc(legacyOrigin) + "(?![A-Za-z0-9.-])/?", "g"), site.origin + "/");
  swap(new RegExp(esc(legacyHostPath), "g"), site.host);
  // absolute paths of the old base ("/YachtLab/guide/") — never the repository link github.com/oyueo-mm/YachtLab/
  swap(/(?<=["'(=\s])\/YachtLab\//g, "/");
  swap(/(?<=["'(=\s])\/YachtLab(?=["')\s])/g, "/");
  return { text, replaced: n };
}

/** CSP source hashes of the page's own inline scripts (JSON-LD data blocks are not scripts and need none). */
export function inlineScriptHashes(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/i.test(m[1]) || /type\s*=\s*["']application\/ld\+json["']/i.test(m[1]) || !m[2].trim()) continue;
    out.push("'sha256-" + createHash("sha256").update(m[2]).digest("base64") + "'");
  }
  return out;
}

/**
 * SECURITY-2 P-7 (SEC-1-06): the Content-Security-Policy of the site. It was sent as REPORT-ONLY first; COMMERCIALIZATION-1 C
 * (D-1481) enforces it after a measured run: the same UI specs pass with and without the header, and `scripts/site/csp-probe.mjs`
 * (now also playing a game and opening the review) reports nothing. There is no report endpoint (no collection, no personal data).
 *
 * `script-src` carries 'wasm-unsafe-eval': the game review and the strong AI build a WebAssembly table in a Web Worker
 * (src/product-ai, src/research-v6/wasm-pmf.ts). Without it an enforced policy makes the review fail to start (measured, D-1481).
 * It allows compiling WebAssembly only, never `eval` or `new Function`, so it does not weaken the script policy.
 * `style-src` keeps 'unsafe-inline' because the app sets inline styles (React `style=` attributes and one <style> block).
 * D-1486 (OWNER 12-15): the one third-party script allowed is Cloudflare Web Analytics' beacon, which Cloudflare injects into pages
 * of the proxied site (`https://static.cloudflareinsights.com/beacon.min.js/<id>`). It is allowed by that path prefix only, no
 * wildcard and no whole host. For a proxied site the beacon reports to `https://<this site>/cdn-cgi/rum`, which `connect-src 'self'`
 * already covers, so nothing else is opened. The privacy policy names it (3·7·8항).
 * Any other third-party script (an ad provider) is NOT allowed here: adding one is part of the ad activation PR and must be listed
 * host by host (script-src, frame-src, img-src, connect-src), see docs/legal/DATA-FLOW-INVENTORY-2026-12.md §5.
 */
const CF_BEACON = "https://static.cloudflareinsights.com/beacon.min.js/";
export function cspReportOnly({ apiUrl, legacyOrigin, scriptHashes = [], labUrl }) {
  const api = new URL(apiUrl);
  // TEST-LAB (D-945): the isolated lab Worker is reached only by the test-lab console's pages (same origin as the site).
  const lab = labUrl ? ` https://${new URL(labUrl).host} wss://${new URL(labUrl).host}` : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${CF_BEACON} ${scriptHashes.join(" ")}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' blob: data:",
    "worker-src 'self' blob:",
    `connect-src 'self' https://${api.host} wss://${api.host} ${legacyOrigin}${lab}`,
    "object-src 'none'",
    "base-uri 'self'",
    // TEST-LAB (D-945): the lab console frames the app's own seat pages, so only the SAME origin may frame the site.
    "frame-ancestors 'self'",
    "form-action 'self'",
  ].join("; ");
}

export function headersFile({ legacyOrigin, indexable, csp, reportOnly = false }) {
  const security = [
    ...(csp ? [`  ${reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy"}: ${csp}`] : []),
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: strict-origin-when-cross-origin",
    "  X-Frame-Options: SAMEORIGIN",
    "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()",
    "  Strict-Transport-Security: max-age=31536000; includeSubDomains",
    ...(indexable ? [] : ["  X-Robots-Tag: noindex, nofollow"]),
  ];
  return [
    "/*",
    ...security,
    "",
    "/assets/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
    "/",
    "  Cache-Control: no-cache",
    "",
    "/index.html",
    "  Cache-Control: no-cache",
    "",
    "/sw.js",
    "  Cache-Control: no-cache",
    "",
    // The old address's "이사" build asks this file whether the new site is up before it moves anyone (D-696).
    "/version.json",
    "  Cache-Control: no-store",
    `  Access-Control-Allow-Origin: ${legacyOrigin}`,
    "",
  ].join("\n");
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

function main() {
  const args = process.argv.slice(2);
  const arg = (name) => {
    const i = args.indexOf("--" + name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const cfg = JSON.parse(readFileSync(path.join(ROOT, "site/site.config.json"), "utf8"));
  const out = path.resolve(ROOT, arg("out") ?? "dist-site");
  const siteUrl = arg("site-url") ?? cfg.siteUrl;
  const apiUrl = (arg("api-url") ?? cfg.apiUrl).replace(/\/+$/, "");
  const labUrl = typeof cfg.labUrl === "string" ? cfg.labUrl.replace(/\/+$/, "") : "";
  if (labUrl && !/^https:\/\/[a-z0-9.-]+$/i.test(labUrl)) throw new Error("lab-url must be https://host");
  if (!/^https:\/\/[a-z0-9.-]+\/$/i.test(siteUrl) || !/^https:\/\/[a-z0-9.-]+$/i.test(apiUrl)) throw new Error("site-url must be https://host/ and api-url https://host");
  const indexable = process.env.SITE_INDEXABLE ? process.env.SITE_INDEXABLE === "1" : cfg.indexable === true;

  rmSync(out, { recursive: true, force: true });
  const build = spawnSync("npx", ["vite", "build", "--outDir", out, "--emptyOutDir"], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, SITE_BASE: "/", VITE_SITE_URL: siteUrl, VITE_ONLINE_SERVER_URL: apiUrl, ...(labUrl ? { VITE_LAB_SERVER_URL: labUrl } : {}) },
  });
  if (build.status !== 0) throw new Error("vite build failed");

  let files = 0;
  let replaced = 0;
  for (const file of walk(out)) {
    if (!/\.(?:html|xml|txt|json|webmanifest|svg)$/i.test(file)) continue;
    const before = readFileSync(file, "utf8");
    const { text, replaced: n } = retarget(before, { legacyUrl: cfg.legacyUrl, legacyOrigin: cfg.legacyOrigin, siteUrl });
    if (n) {
      writeFileSync(file, text);
      files++;
      replaced += n;
    }
  }
  const scriptHashes = new Set();
  for (const file of walk(out)) if (/\.html$/i.test(file)) for (const h of inlineScriptHashes(readFileSync(file, "utf8"))) scriptHashes.add(h);
  const csp = cspReportOnly({ apiUrl, labUrl: labUrl || undefined, legacyOrigin: cfg.legacyOrigin, scriptHashes: [...scriptHashes].sort() });
  // CSP_REPORT_ONLY=1 turns the policy back into report-only (a quick, reversible way back if a page ever breaks).
  writeFileSync(path.join(out, "_headers"), headersFile({ legacyOrigin: cfg.legacyOrigin, indexable, csp, reportOnly: process.env.CSP_REPORT_ONLY === "1" }));

  // The server address must be in the app, and the old address must not be left in any page the player or a crawler reads.
  const left = [];
  let hasApi = false;
  for (const file of walk(out)) {
    if (!/\.(?:html|xml|txt|json|webmanifest|js|css)$/i.test(file)) continue;
    const text = readFileSync(file, "utf8");
    if (text.includes(apiUrl)) hasApi = true;
    if (/\.(?:html|xml|txt|webmanifest)$/i.test(file) && text.includes("oyueo-mm.github.io")) left.push(path.relative(out, file));
  }
  console.log(`site build: ${out} — retargeted ${replaced} references in ${files} files, indexable=${indexable}`);
  if (!hasApi) throw new Error(`the build does not contain the server address ${apiUrl}`);
  if (left.length) throw new Error("old address still present in: " + left.join(", "));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main();
  } catch (error) {
    console.error(String(error instanceof Error ? error.message : error));
    process.exit(1);
  }
}
