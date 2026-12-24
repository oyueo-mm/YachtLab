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
// deploy.yml renders the set in two parallel jobs (--dice 0: boards and fallback floors only; --boards 0 --fallback 0: dice only), so that the
// whole set fits inside each step's time limit; merge-stills.mjs joins the two folders.
const DICE = arg("dice", "1") !== "0";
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
  const loaded = async (work) => {
    for (let attempt = 1; ; attempt++) {
      try {
        await page.goto(`http://127.0.0.1:${PORT}${BASE}`, { waitUntil: "networkidle" }).catch(() => {});
        await page.waitForTimeout(2500);
        return await work();
      } catch (e) {
        if (attempt >= 4 || !/context was destroyed|navigation/i.test(String(e))) throw e;
        console.warn(`page reloaded while rendering (attempt ${attempt}); retrying`);
      }
    }
  };
  // Without the dice pass the board pages would be the first to import the scenes: take that first visit (and its reload) here.
  const rows = DICE ? await loaded(run) : await loaded(async () => {
    await page.evaluate(async (base) => {
      for (const m of ["nextgfx/core.ts", "nextgfx/scenes/index.ts", "nextgfx/art.ts", "nextgfx/creatures/layer.ts", "board-stills.ts", "board-fallback-floor.ts"]) await import(`${base}src/play/${m}`);
    }, BASE);
    await page.waitForTimeout(2500);
    return { rows: [], total: 0 };
  });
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

  // ART-NEXT-GENERATION-1 §5.3 (D-1322): the redrawn boards' Lv.1 stills, rendered from the real WebGL2 scene (software GL is fine) and published through the
  // same manifest. The dice stills above are already on disk, so a time budget here can only cost board stills, never the dice ones.
  const BOARD_BUDGET_MS = Number(arg("board-budget", "150")) * 1000;
  if (arg("boards", "1") !== "0") {
    const bpage = await (await browser.newContext({ viewport: { width: 420, height: 300 }, deviceScaleFactor: 1 })).newPage();
    await bpage.addInitScript(() => { try { localStorage.setItem("yachtlab.nextgfx", "all"); } catch { /* ignore */ } });
    await bpage.goto(`http://127.0.0.1:${PORT}${BASE}`);
    // the board fades in over a third of a second: a still taken inside that would be a dark one
    await bpage.addStyleTag({ content: ".nextgfx-canvas { animation: none !important; }" });
    await bpage.waitForTimeout(1500);
    const ids = await bpage.evaluate(async (base) => (await import(`${base}src/play/next-board-rollout.ts`)).NEXT_BOARD_SCENES, BASE);
    const meta = await bpage.evaluate(async (base) => {
      const b = await import(`${base}src/play/board-stills.ts`);
      const n = await import(`${base}src/dice3d/static-stills.ts`);
      return { w: b.BOARD_STILL_W, h: b.BOARD_STILL_H, names: Object.fromEntries((await import(`${base}src/play/next-board-rollout.ts`)).NEXT_BOARD_SCENES.map((id) => [id, n.stillName(b.boardStillKey(id))])) };
    }, BASE);
    const tb = Date.now();
    let made = 0;
    for (const id of LIMIT ? ids.slice(0, LIMIT) : ids) {
      if (Date.now() - tb > BOARD_BUDGET_MS) { console.error("board stills: time budget reached, the rest render at run time"); break; }
      try {
        const ok = await bpage.evaluate(async ({ base, id, w, h }) => {
          document.getElementById("still-tray")?.remove();
          const tray = document.createElement("div");
          tray.id = "still-tray";
          tray.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;overflow:hidden;background:#000;z-index:99999`;
          document.body.append(tray);
          const core = await import(`${base}src/play/nextgfx/core.ts`);
          const scenes = await import(`${base}src/play/nextgfx/scenes/index.ts`);
          const art = await import(`${base}src/play/nextgfx/art.ts`);
          const board = scenes.NEXT_BOARDS.find((x) => x.id === id);
          if (!board) return false;
          const gfx = new core.NextGfx({ tray, factory: board.factory, level: 1, quality: "high", scale: 1, art: art.loadArt });
          const until = performance.now() + 15000;
          while (gfx.canvas.style.visibility === "hidden" && performance.now() < until) await new Promise((r) => requestAnimationFrame(() => r(null)));
          for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(() => r(null)));
          const shown = gfx.canvas.style.visibility !== "hidden";
          window.__stillGfx = gfx;
          return shown;
        }, { base: BASE, id, w: meta.w, h: meta.h });
        if (ok) {
          const png = await bpage.locator("#still-tray").screenshot({ type: "png" });
          const url = await bpage.evaluate(async (b64) => {
            const img = new Image();
            img.src = "data:image/png;base64," + b64;
            await img.decode();
            const c = document.createElement("canvas");
            c.width = img.naturalWidth; c.height = img.naturalHeight;
            c.getContext("2d").drawImage(img, 0, 0);
            return c.toDataURL("image/webp", 0.82);
          }, png.toString("base64"));
          const buf = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
          if (/^data:image\/webp/.test(url) && buf.length > 500) {
            writeFileSync(path.join(OUT, meta.names[id] + ".webp"), buf);
            files.push(meta.names[id]);
            writeFileSync(path.join(OUT, "index.json"), JSON.stringify({ v: 1, files }));
            made++;
          }
        }
      } catch (e) {
        console.error(`board still ${id} failed: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
      }
      await bpage.evaluate(() => { window.__stillGfx?.dispose(); window.__stillGfx = null; document.getElementById("still-tray")?.remove(); }).catch(() => {});
    }
    console.log(`board stills: ${made}/${LIMIT ? Math.min(LIMIT, ids.length) : ids.length} written, ${((Date.now() - tb) / 1000).toFixed(0)} s`);
  }

  // D-1430: low-spec fallback floors. The same real WebGL2 scene at Lv.1, without the living layer (the Canvas2D fallback paints its own creatures), in the two
  // tray shapes of src/play/board-fallback-floor.ts. Own budget; the stills above are already on disk, so a budget can only cost fallback floors.
  const FB_BUDGET_MS = Number(arg("fallback-budget", "180")) * 1000;
  if (arg("fallback", "1") !== "0") {
    const fpage = await (await browser.newContext({ viewport: { width: 760, height: 420 }, deviceScaleFactor: 1 })).newPage();
    await fpage.addInitScript(() => { try { localStorage.setItem("yachtlab.nextgfx", "all"); } catch { /* ignore */ } });
    await fpage.goto(`http://127.0.0.1:${PORT}${BASE}`);
    // the board fades in over a third of a second: a still taken inside that would be a dark one
    await fpage.addStyleTag({ content: ".nextgfx-canvas { animation: none !important; }" });
    await fpage.waitForTimeout(1500);
    const fmeta = await fpage.evaluate(async (base) => {
      const f = await import(`${base}src/play/board-fallback-floor.ts`);
      const n = await import(`${base}src/dice3d/static-stills.ts`);
      const ids = (await import(`${base}src/play/next-board-rollout.ts`)).NEXT_BOARD_SCENES;
      return { shapes: f.FALLBACK_SHAPES, ids, names: Object.fromEntries(ids.flatMap((id) => Object.keys(f.FALLBACK_SHAPES).map((sh) => [`${id}|${sh}`, n.stillName(f.fallbackFloorKey(id, sh))]))) };
    }, BASE);
    await fpage.evaluate(async (base) => { (await import(`${base}src/play/nextgfx/creatures/layer.ts`)).creatureLayerSwitch.off = true; }, BASE);
    const tf = Date.now();
    let fmade = 0;
    outer: for (const id of LIMIT ? fmeta.ids.slice(0, LIMIT) : fmeta.ids) {
      for (const [shape, { w, h }] of Object.entries(fmeta.shapes)) {
        if (Date.now() - tf > FB_BUDGET_MS) { console.error("fallback floors: time budget reached, the rest keep the Canvas2D floor"); break outer; }
        try {
          const ok = await fpage.evaluate(async ({ base, id, w, h }) => {
            document.getElementById("still-tray")?.remove();
            const tray = document.createElement("div");
            tray.id = "still-tray";
            tray.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;overflow:hidden;background:#000;z-index:99999`;
            document.body.append(tray);
            const core = await import(`${base}src/play/nextgfx/core.ts`);
            const scenes = await import(`${base}src/play/nextgfx/scenes/index.ts`);
            const art = await import(`${base}src/play/nextgfx/art.ts`);
            const board = scenes.NEXT_BOARDS.find((x) => x.id === id);
            if (!board) return false;
            const gfx = new core.NextGfx({ tray, factory: board.factory, level: 1, quality: "high", scale: 1, art: art.loadArt });
            const until = performance.now() + 15000;
            while (gfx.canvas.style.visibility === "hidden" && performance.now() < until) await new Promise((r) => requestAnimationFrame(() => r(null)));
            for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(() => r(null)));
            // scenes that take a baked floor from the legacy art (rt.art) get it a moment after the first frame
            if (["board.bronze_plate"].includes(id)) await new Promise((r) => setTimeout(r, 2500));
            for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(() => r(null)));
            window.__stillGfx = gfx;
            return gfx.canvas.style.visibility !== "hidden";
          }, { base: BASE, id, w, h });
          if (ok) {
            const png = await fpage.locator("#still-tray").screenshot({ type: "png" });
            const url = await fpage.evaluate(async (b64) => {
              const img = new Image();
              img.src = "data:image/png;base64," + b64;
              await img.decode();
              const c = document.createElement("canvas");
              c.width = img.naturalWidth; c.height = img.naturalHeight;
              c.getContext("2d").drawImage(img, 0, 0);
              return c.toDataURL("image/webp", 0.8);
            }, png.toString("base64"));
            const buf = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
            if (/^data:image\/webp/.test(url) && buf.length > 500) {
              const name = fmeta.names[`${id}|${shape}`];
              writeFileSync(path.join(OUT, name + ".webp"), buf);
              files.push(name);
              writeFileSync(path.join(OUT, "index.json"), JSON.stringify({ v: 1, files }));
              fmade++;
            }
          }
        } catch (e) {
          console.error(`fallback floor ${id}/${shape} failed: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
        }
        await fpage.evaluate(() => { window.__stillGfx?.dispose(); window.__stillGfx = null; document.getElementById("still-tray")?.remove(); }).catch(() => {});
      }
    }
    console.log(`fallback floors: ${fmade} written, ${((Date.now() - tf) / 1000).toFixed(0)} s`);
  }
  await browser.close();
} finally {
  stop();
}
