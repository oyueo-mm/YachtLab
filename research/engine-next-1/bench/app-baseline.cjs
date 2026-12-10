// Baseline of the PRODUCTION app (main + #573 + #575) under the same software-GL environment.
//   node bench/app-baseline.cjs <baseUrl> <scenario> [out.json]    scenario: plain | heavy   (heavy = sakura Lv3 board + lava dice Lv3, the heaviest known combo)
// Measures: time to first interactive roll, WebGL/Worker/canvas resource counts (patched constructors), physics worker round trip,
// frame intervals during throws, long tasks, JS heap. Software rendering: NOT a phone GPU.
const fs = require("fs");
const { chromium } = require(process.env.PW_PATH || "/opt/node-tools/node_modules/playwright");
const base = process.argv[2], scenario = process.argv[3] || "plain", out = process.argv[4] || `bench/results/app-${scenario}.json`;
const throttles = (process.env.THROTTLE || "1,4").split(",").map(Number);
const stat = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { n: xs.length, mean: xs.reduce((a, b) => a + b, 0) / xs.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: s[s.length - 1] }; };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-precise-memory-info"] });
  const all = { scenario, chrome: browser.version(), startedAt: new Date().toISOString(), runs: [] };
  for (const throttle of throttles) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.route(/workers\.dev|\/api\//, (r) => r.abort());
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript((sc) => {
      const u = "u_" + "a".repeat(22);
      localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true, diceQuality: "3d-high" }));
      if (sc === "heavy") { localStorage.setItem("yachtlab.session.v1", "s1." + u + "." + "b".repeat(43)); localStorage.setItem("yachtlab.own-look.v1", JSON.stringify({ account: u, look: { emotes: [], chats: [], dice: "dice.lava", diceLv: 3, board: "board.sakura", boardLv: 3 } })); }
      const R = (window.__res = { t0: performance.now(), glContexts: 0, glCreateAt: [], workers: 0, canvases: 0, textures: 0, buffers: 0, programs: 0, texBytes: 0, physMs: [], physTimes: [], longtasks: [], frames: [] });
      const gc = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (t, ...a) { if (/webgl/.test(t)) { R.glContexts++; R.glCreateAt.push(Math.round(performance.now() - R.t0)); } return gc.call(this, t, ...a); };
      for (const P of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
        const p = P.prototype, ct = p.createTexture, cb = p.createBuffer, cp = p.createProgram, ti = p.texImage2D;
        p.createTexture = function () { R.textures++; return ct.call(this); }; p.createBuffer = function () { R.buffers++; return cb.call(this); }; p.createProgram = function () { R.programs++; return cp.call(this); };
        p.texImage2D = function (...a) { if (a.length >= 8 && typeof a[3] === "number") R.texBytes += a[3] * a[4] * 4; else if (a[5] && a[5].width) R.texBytes += a[5].width * a[5].height * 4; return ti.apply(this, a); };
      }
      const W = window.Worker; window.Worker = function (url, o) { R.workers++; const w = new W(url, o); const post = w.postMessage.bind(w); let pend = []; w.postMessage = (m, t) => { pend.push(performance.now()); return post(m, t); }; w.addEventListener("message", () => { const s = pend.shift(); if (s !== undefined && /physics/.test(String(url))) { R.physMs.push(performance.now() - s); R.physTimes.push(Math.round(performance.now() - R.t0)); } }); return w; };
      try { new PerformanceObserver((l) => l.getEntries().forEach((e) => R.longtasks.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ entryTypes: ["longtask"] }); } catch {}
      R.loaf = [];
      try { new PerformanceObserver((l) => l.getEntries().forEach((e) => R.loaf.push({ t: Math.round(e.startTime), dur: Math.round(e.duration), block: Math.round(e.blockingDuration), render: Math.round(e.renderStart ? e.startTime + e.duration - e.renderStart : 0), scripts: (e.scripts || []).map((x) => ({ url: String(x.sourceURL).split("/").pop(), fn: x.sourceFunctionName, inv: x.invoker, type: x.invokerType, dur: Math.round(x.duration) })) }))).observe({ type: "long-animation-frame", buffered: true }); } catch (e) { R.loafErr = String(e); }
      let last = performance.now(); const tick = (n) => { R.frames.push([Math.round(n), +(n - last).toFixed(2)]); last = n; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    }, scenario);
    const cdp = await ctx.newCDPSession(page); await cdp.send("Performance.enable"); await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
    const heap = async () => { await cdp.send("HeapProfiler.collectGarbage"); return (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "JSHeapUsedSize").value; };
    const t0 = Date.now();
    await page.goto(base + "#solo", { waitUntil: "domcontentloaded" });
    await page.locator(".roll-button").waitFor({ state: "visible", timeout: 120000 });
    await page.waitForFunction(() => window.__yachtlabDice !== undefined || true);
    const readyMs = Date.now() - t0;
    const boot = await page.evaluate(() => ({ glContexts: __res.glContexts, glCreateAt: __res.glCreateAt, workers: __res.workers, canvases: document.querySelectorAll("canvas").length, textures: __res.textures, buffers: __res.buffers, programs: __res.programs, texMB: __res.texBytes / 1e6 }));
    const heapBoot = await heap();
    const throws = [];
    for (let turn = 0; turn < 3; turn++) {
      for (let k = 0; k < 3; k++) {
        const btn = page.locator(".roll-button");
        await btn.waitFor({ state: "visible" }); await page.waitForFunction(() => !document.querySelector(".roll-button")?.disabled, null, { timeout: 30000 });
        const mark = await page.evaluate(() => { const n = __res.frames.length; __res.mark = n; __res.markT = performance.now(); return n; });
        await btn.click();
        await page.waitForTimeout(throttle > 1 ? 10000 : 6000); // a throw (1.8 s of simulated time) plus settling, also under software rendering
        const r = await page.evaluate((m) => { const f = __res.frames.slice(m).map((x) => x[1]); return { dts: f, spanMs: performance.now() - __res.markT }; }, mark);
        throws.push(r);
      }
      // score: first available option (mobile portrait uses the sheet)
      const open = page.getByRole("button", { name: "점수판 열기" });
      if (await open.isVisible().catch(() => false)) { await open.click(); await page.getByRole("dialog", { name: "점수판" }).locator(".score-option").first().click(); } else await page.locator(".score-option").first().click();
      await page.waitForTimeout(800);
    }
    const hist = await page.evaluate(() => (window.__yachtlabDice?.history || []).map((h) => ({ prep: h.prep, simMs: h.simMs ?? h.stats?.simMs, mode: h.mode, keys: Object.keys(h).slice(0, 14) })));
    const res = await page.evaluate(() => ({ loaf: __res.loaf, loafErr: __res.loafErr, physMs: __res.physMs, longtasks: __res.longtasks, glContexts: __res.glContexts, workers: __res.workers, textures: __res.textures, buffers: __res.buffers, programs: __res.programs, texMB: __res.texBytes / 1e6, canvases: document.querySelectorAll("canvas").length }));
    const heapEnd = await heap();
    const dts = throws.flatMap((t) => t.dts).filter((v) => v < 1000);
    all.runs.push({ throttle, readyMs, boot, heapBootMB: heapBoot / 1e6, heapEndMB: heapEnd / 1e6, throws: throws.length, frameDt: stat(dts), frameDtPerThrow: throws.map((t) => stat(t.dts.filter((v) => v < 1000))), physRoundTripMs: stat(res.physMs), longtasks: { count: res.longtasks.length, totalMs: res.longtasks.reduce((a, b) => a + b[1], 0), max: Math.max(0, ...res.longtasks.map((l) => l[1])), list: res.longtasks.slice(0, 40) }, resources: { glContexts: res.glContexts, workers: res.workers, textures: res.textures, buffers: res.buffers, programs: res.programs, texMB: res.texMB, canvases: res.canvases }, raw: { physMs: res.physMs }, loaf: res.loaf, loafErr: res.loafErr, rollHistory: hist });
    console.log(`throttle x${throttle}: ready ${readyMs} ms | GL ctx ${res.glContexts} workers ${res.workers} canvases ${res.canvases} tex ${res.textures} (${res.texMB.toFixed(1)} MB est) | phys RT p50 ${stat(res.physMs)?.p50.toFixed(1)} p95 ${stat(res.physMs)?.p95.toFixed(1)} ms | frame dt p50/p95/p99 ${stat(dts).p50.toFixed(1)}/${stat(dts).p95.toFixed(1)}/${stat(dts).p99.toFixed(1)} | longtasks ${res.longtasks.length} | heap ${(heapBoot / 1e6).toFixed(1)}→${(heapEnd / 1e6).toFixed(1)} MB`);
    await ctx.close();
  }
  fs.writeFileSync(out, JSON.stringify(all, null, 1)); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
