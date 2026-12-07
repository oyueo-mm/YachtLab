// MULTI-REVIEW-1: time the 3/4-seat review in headless Chromium (desktop CPU) with CDP CPU throttling as a phone proxy.
// This is emulation on this container's CPU, not a phone measurement.
//   node scripts/research-multi/browser-review-bench.mjs [throttle=1,4,6] [games=60]
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { build } from "esbuild";
import { chromium } from "playwright";
const manifest = JSON.parse(readFileSync("src/dp-manifest.json", "utf8"));
const table = gunzipSync(readFileSync(`public/ai/${manifest.asset}`));
const wasm = readFileSync("training/v6-wasm/pmf.wasm");
const bundle = (await build({ entryPoints: ["scripts/research-multi/browser-review-entry.ts"], bundle: true, write: false, format: "iife", target: "es2022", define: { "import.meta.env.BASE_URL": '"/"' } })).outputFiles[0].text;
const rates = (process.argv[2] ?? "1,4,6").split(",").map(Number), games = Number(process.argv[3] ?? 60);
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH, args: ["--js-flags=--max-old-space-size=4096"] });
const out = [];
for (const rate of rates) {
  const page = await browser.newPage();
  await page.route("http://bench.local/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/table.f64") return route.fulfill({ body: table, contentType: "application/octet-stream" });
    if (path === "/pmf.wasm") return route.fulfill({ body: wasm, contentType: "application/wasm" });
    return route.fulfill({ body: "<!doctype html><title>bench</title>", contentType: "text/html" });
  });
  await page.goto("http://bench.local/");
  await page.addScriptTag({ content: bundle });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  const result = await page.evaluate((n) => window.bench(n), games);
  out.push({ cpuThrottle: rate, ...result });
  await page.close();
}
console.log(JSON.stringify({ browser: browser.version(), games, results: out }, null, 1));
await browser.close();
