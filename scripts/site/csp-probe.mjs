#!/usr/bin/env node
/**
 * SECURITY-2 P-7: load the built site (dist-site/) with the Content-Security-Policy header from its own
 * `_headers` (served ENFORCED here, as production will, and every violation is listed) and list every violation the browser reports across the main screens and static pages.
 *
 *   node scripts/site/build-site.mjs, then: node scripts/site/csp-probe.mjs [dist-site]
 *
 * Exit 1 when any violation is reported. Serves files from localhost only; no network, no credentials.
 * Limits: it opens screens and clicks the first button, it does not play a game or sign in, so third-party flows
 * (Google sign-in is a top-level navigation and not covered by the policy) and server calls are not exercised.
 */
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve(process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "dist-site");
const headers = readFileSync(path.join(root, "_headers"), "utf8");
const csp = /^\s+Content-Security-Policy(?:-Report-Only)?: (.+)$/m.exec(headers)?.[1];
if (!csp) {
  console.error("no Content-Security-Policy in _headers");
  process.exit(1);
}
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".xml": "application/xml" };
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent((req.url ?? "/").split("?")[0]));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!existsSync(file)) return res.writeHead(404).end("not found");
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "Content-Security-Policy": csp });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const SCREENS = ["/", ...["tutorial", "practice", "learn", "offline", "online", "shop", "draw", "inventory", "quests", "achievements", "records", "account", "friends", "daily", "privacy", "terms", "contact", "licenses", "suggestions", "mailbox", "lab", "tournament", "analysis", "play", "solo", "pvp"].map((h) => `/#${h}`),
  "/guide/", "/faq/", "/strategy/", "/multiplayer/", "/probability/", "/scores/", "/ai/", "/research/", "/research/en/", "/404.html"];
const browser = await chromium.launch(process.env.CSP_PROBE_CHROMIUM ? { executablePath: process.env.CSP_PROBE_CHROMIUM } : {});
const found = new Map();
for (const url of SCREENS) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.exposeBinding("__csp", (_s, v) => {
    const key = `${v.dir} | ${String(v.blocked).slice(0, 80)} | ${String(v.sample ?? "").slice(0, 60)} | ${url}`;
    found.set(key, (found.get(key) ?? 0) + 1);
  });
  await page.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => window.__csp({ dir: e.effectiveDirective, blocked: e.blockedURI, sample: e.sample })));
  await page.goto(base + url, { waitUntil: "load" }).catch(() => {});
  await page.waitForTimeout(1000);
  const button = page.locator("button").first();
  if (await button.count()) await button.click({ timeout: 800 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.close();
}
// Workers do not dispatch `securitypolicyviolation` to the page, so the one worker-side need is checked directly: the game review and the
// strong AI compile WebAssembly inside a Web Worker (src/product-ai). A blob worker inherits the page's policy; compiling the smallest
// valid module there fails under a policy without 'wasm-unsafe-eval' (measured in COMMERCIALIZATION-1 C, D-1481).
{
  const page = await browser.newPage();
  await page.goto(base + "/", { waitUntil: "load" }).catch(() => {});
  const result = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const src = "WebAssembly.compile(new Uint8Array([0,97,115,109,1,0,0,0])).then(()=>postMessage('ok'),(e)=>postMessage('blocked: '+e.message))";
        const w = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
        w.onmessage = (e) => resolve(String(e.data));
        w.onerror = () => resolve("blocked: worker error");
        setTimeout(() => resolve("blocked: timeout"), 5000);
      }),
  );
  if (result !== "ok") found.set(`worker-wasm | ${result.slice(0, 100)} | | /`, 1);
  await page.close();
}
await browser.close();
server.close();
console.log(`CSP probe: ${SCREENS.length} pages, ${found.size} distinct violations`);
for (const [key, n] of found) console.log(`  ${n}x ${key}`);
process.exit(found.size ? 1 : 0);
