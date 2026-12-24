/**
 * GRAPHICS-METHOD-1 follow-up: the same scripted play (move, drop, grab, carry, catch, reveal) for the current look and the candidate look,
 * ticked with simulated time. Per phase it reports the wall time of one tick (render + simulation) and what the renderer holds
 * (draw calls, triangles, textures, geometries); it also reports load time, JS heap and saves a still at each key moment.
 * usage: node scripts/crane/measure-look.cjs <outDir> [w] [h] [quality: high|std|low]   (needs `npm run dev`, SwiftShader numbers are relative only)
 */
const { chromium } = require(process.env.PW_PATH || "playwright");
const fs = require("fs");
const [, , outDir = "/tmp/crane-look", W = "960", H = "640", Q = "high"] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const FPS = 24, DT = 1 / FPS;
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1); };
async function one(b, look) {
  const page = await (await b.newContext({ viewport: { width: +W, height: +H + 360 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(String(e).slice(0, 300))); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 300)); });
  await page.addInitScript(() => { window.__craneManual = true; window.__craneSimT = 0; });
  await page.goto("http://127.0.0.1:5173/YachtLab/?lab=1&labitem=crane#cosmetics-lab");
  await page.waitForSelector("[data-testid=crane-lab] canvas", { timeout: 60000 });
  const lab = page.locator("[data-testid=crane-lab]"); await lab.scrollIntoViewIfNeeded();
  await page.addStyleTag({ content: "nav,header,.tabs{position:static !important}" });
  await lab.locator("[data-testid=crane-fold] .lab-fold-head").click(); // size and quality are folded away
  if (Q !== "high") await lab.locator("button[aria-pressed]", { hasText: Q === "low" ? /낮음/ : /표준/ }).first().click();
  await page.evaluate(() => { window.__e0 = window.__crane; });
  if (look === "next") await page.waitForTimeout(+(process.env.PRELOAD_WAIT || 6000)); // the candidate files are fetched when the browser is idle
  const t0 = Date.now();
  await lab.locator(`button[data-look=${look}]`).click();
  if (look === "next") await page.waitForFunction(() => window.__crane && window.__crane !== window.__e0, null, { timeout: 120000 });
  const loadMs = look === "next" ? Date.now() - t0 : null;
  const host = page.locator(".crane-host, [data-testid=ten-host]").first();
  const shots = []; const shot = async (name) => { const p = `${outDir}/${look}-${name}.jpg`; await host.screenshot({ path: p, type: "jpeg", quality: 90 }); shots.push(p); };
  const samples = {}; let phaseNow = "intro";
  const tick = async () => { const r = await page.evaluate((d) => { window.__craneSimT += d; const c = window.__crane; const t = performance.now(); c.tick(d); c.renderer.getContext().finish(); return { ms: performance.now() - t, phase: c.phase }; }, DT); phaseNow = r.phase; (samples[r.phase] ??= []).push(r.ms); };
  const run = async (sec) => { for (let i = 0; i < Math.round(sec * FPS); i++) await tick(); };
  const info = () => page.evaluate(() => { const r = window.__crane.renderer; const i = r.info; return { calls: i.render.calls, triangles: i.render.triangles, textures: i.memory.textures, geometries: i.memory.geometries, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null }; });
  await page.evaluate(() => document.querySelector(".crane-canvas")?.focus());
  await page.locator("[data-testid=crane-lab] button[aria-pressed]", { hasText: /^전설$/ }).first().click(); await page.evaluate(() => document.querySelector(".crane-canvas")?.focus());
  await run(2.2); await shot("idle"); const idle = { ...(await info()), skinned: await page.evaluate(() => !!window.__crane.skin) };
  await page.keyboard.down("d"); await run(0.9); await shot("move"); await page.keyboard.up("d");
  await page.keyboard.down("s"); await run(0.45); await page.keyboard.up("s"); await run(0.6);
  await page.keyboard.down(" "); await run(0.18); await page.keyboard.up(" ");
  let n = 0, seen = new Set(), g = 0;
  while (phaseNow !== "caught" && g++ < 1500) { await tick(); if (!seen.has(phaseNow)) { seen.add(phaseNow); } if (["descend", "grip", "lift", "travel"].includes(phaseNow) && n++ % 12 === 0) await shot(`${phaseNow}-${n}`); }
  const play = await info(); await run(1.2); await shot("caught");
  await page.evaluate(() => window.__craneReveal()); await run(1.6); await shot("sealed");
  const box = await host.boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.45); await page.mouse.down(); await run(0.4); await page.mouse.up();
  await run(1.2); await shot("opening"); await run(2.4); await shot("revealed"); const reveal = await info();
  const stat = Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, { n: v.length, p50: pct(v, 0.5), p95: pct(v, 0.95), max: pct(v, 1) }]));
  await page.close();
  return { look, loadMs, idle, play, reveal, tickMs: stat, errors: errs.filter((e) => !/GL Driver/.test(e)), shots: shots.length };
}
(async () => {
  const out = [];
  for (const look of (process.env.LOOKS || "current,next").split(",")) { // one browser per look: a shared one carried the first run's state into the second
    const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-precise-memory-info", "--autoplay-policy=no-user-gesture-required"] });
    out.push(await one(b, look)); await b.close();
  }
  fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out.map((x) => ({ look: x.look, loadMs: x.loadMs, idle: x.idle, play: x.play, reveal: x.reveal, tickP50: Object.fromEntries(Object.entries(x.tickMs).map(([k, v]) => [k, v.p50])), tickP95: Object.fromEntries(Object.entries(x.tickMs).map(([k, v]) => [k, v.p95])), errors: x.errors })), null, 1));
})();
