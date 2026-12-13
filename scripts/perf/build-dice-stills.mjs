// MOBILE-PERF-3 (D-1281): renders the shop's dice stills at build time and writes them as <out>/<name>.webp + <out>/index.json.
//   node scripts/perf/build-dice-stills.mjs --out dist-pages/stills [--sizes 152,192,108] [--limit N]
// It starts the project's own Vite dev server and renders in headless Chromium (software GL is fine) with the page's own code
// (src/dice3d/thumbnail.ts), so a still is exactly what the browser would have drawn for that look. Names come from `stillName(key)`.
// Exit code is non-zero only for a broken run; deploy.yml treats it as optional (the page renders at run time when a still is missing).
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg("out", "dist-pages/stills"));
const SIZES = arg("sizes", "152,192,108").split(",").map(Number);
const LIMIT = Number(arg("limit", "0"));
const PORT = Number(arg("port", "5197"));
const BASE = arg("base", "/YachtLab/");
const t0 = Date.now();

const server = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], { stdio: "ignore", env: { ...process.env, SITE_BASE: BASE } });
const stop = () => { try { server.kill("SIGTERM"); } catch { /* gone */ } };
process.on("exit", stop);
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}${BASE}`)).ok) break; } catch { /* not up yet */ }
    if (i > 60) throw new Error("vite dev server did not start");
    await new Promise((r) => setTimeout(r, 1000));
  }
  const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  // A cold Vite dev server (CI) optimises its dependencies on the first visit and reloads the page, which destroys the
  // evaluation context. Load the page again and retry; the second visit finds the optimised cache.
  const rows = await (async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        await page.goto(`http://127.0.0.1:${PORT}${BASE}`, { waitUntil: "networkidle" }).catch(() => {});
        await page.waitForTimeout(2500);
        return await run();
      } catch (e) {
        if (attempt >= 4 || !/context was destroyed|navigation/i.test(String(e))) throw e;
        console.warn(`page reloaded while rendering (attempt ${attempt}); retrying`);
      }
    }
  })();
  async function run() { return page.evaluate(async ({ sizes, limit, base }) => {
    const cat = await import(`${base}src/economy/live/catalog.ts`);
    const th = await import(`${base}src/dice3d/thumbnail.ts`);
    const names = await import(`${base}src/dice3d/static-stills.ts`);
    const jobs = new Map();
    for (const item of cat.ITEMS.filter((i) => i.category === "dice"))
      for (let lv = 1; lv <= item.maxLevel; lv++) {
        const look = cat.lookAt(item, lv).dice ?? null;
        for (const px of sizes) jobs.set(th.diceThumbnailKey(look, px), { look, px });
      }
    const out = [];
    for (const [key, { look, px }] of [...jobs].slice(0, limit || undefined)) {
      const url = await th.diceThumbnail(look, px);
      if (url) out.push([names.stillName(key), url]);
    }
    return { rows: out, total: jobs.size };
  }, { sizes: SIZES, limit: LIMIT, base: BASE }); }
  await browser.close();
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  let bytes = 0;
  for (const [name, url] of rows.rows) {
    const buf = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
    if (!/^data:image\/webp/.test(url) || buf.length < 100) continue; // a PNG fallback or an empty frame is not a still
    bytes += buf.length;
    writeFileSync(path.join(OUT, name + ".webp"), buf);
  }
  const files = rows.rows.map((r) => r[0]);
  writeFileSync(path.join(OUT, "index.json"), JSON.stringify({ v: 1, files }));
  console.log(`dice stills: ${files.length}/${rows.total} written, ${(bytes / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${OUT}`);
  if (files.length < rows.total * 0.9) { console.error("too many stills missing"); process.exitCode = 1; }
} finally {
  stop();
}
