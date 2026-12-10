// ENGINE-NEXT-PERF-1: entry-cost measurement of the WebGL2 boards (SwiftShader / emulated: say so wherever the numbers are quoted).
// Usage: node scripts/perf/next-board-perf.mjs [--url http://127.0.0.1:4173/YachtLab/] [--boards a,b] [--entries 4] [--tier low|mid|high] [--out file.json]
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = arg("url", "http://127.0.0.1:4173/YachtLab/");
const BOARDS = arg("boards", "board.deep_sea,board.sakura,board.volcano").split(",");
const ENTRIES = Number(arg("entries", "4"));
const TIER = arg("tier", "mid");
const LEVELS = arg("levels", "3").split(",").map(Number);

const INSTR = () => {
  const P = (window.__perf = { contexts: 0, nextContexts: 0, blockMs: 0, longtasks: [], draws: [], t0: 0, uiAt: 0, frameAt: 0, readyAt: 0, frames: [], ctxLost: 0 });
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...a) {
    const c = orig.call(this, t, ...a);
    if (t === "webgl2" && c) { P.contexts++; P.log = (P.log || []).concat(this.className || "(none)"); if (this.classList.contains("nextgfx-canvas")) P.nextContexts++; }
    return c;
  };
  const proto = WebGL2RenderingContext.prototype;
  for (const n of ["compileShader", "linkProgram", "getProgramParameter", "getShaderParameter", "useProgram"]) {
    const f = proto[n];
    proto[n] = function (...a) { const s = performance.now(); const r = f.apply(this, a); P.blockMs += performance.now() - s; return r; };
  }
  for (const n of ["drawArrays", "drawArraysInstanced"]) {
    const f = proto[n];
    proto[n] = function (...a) {
      if (P.t0 && !P.frameAt && this.canvas.classList.contains("nextgfx-canvas") && this.canvas.isConnected) P.frameAt = performance.now();
      return f.apply(this, a);
    };
  }
  P.live = {};
  for (const k of ["Texture", "Buffer", "Framebuffer", "Program", "TransformFeedback", "VertexArray", "Query"]) {
    const c = proto["create" + k], d = proto["delete" + k];
    proto["create" + k] = function (...a) { if (!this.canvas.classList.contains("nextgfx-canvas")) return c.apply(this, a); P.live[k] = (P.live[k] || 0) + 1; return c.apply(this, a); };
    proto["delete" + k] = function (...a) { if (!this.canvas.classList.contains("nextgfx-canvas")) return d.apply(this, a); P.live[k] = (P.live[k] || 0) - 1; return d.apply(this, a); };
  }
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (P.t0 && e.startTime + e.duration > P.t0) P.longtasks.push({ at: e.startTime - P.t0, ms: e.duration }); }).observe({ type: "longtask", buffered: true });
  const loop = (now) => {
    if (P.t0) {
      if (!P.uiAt && document.querySelector(".game-board")) P.uiAt = performance.now();
      if (!P.readyAt && document.querySelector(".roll-button:not([disabled])")) P.readyAt = performance.now();
      if (P.last) P.frames.push(now - P.last);
      P.last = now;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
};

const pct = (xs, p) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const r1 = (v) => Math.round(v * 10) / 10;

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-precise-memory-info", "--js-flags=--expose-gc"] });
const out = { url: URL, tier: TIER, renderer: "SwiftShader (software, emulated)", boards: {} };
for (const board of BOARDS) for (const level of LEVELS) {
  const ctx = await browser.newContext({ viewport: { width: 760, height: 620 }, reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  await page.route(/workers\.dev|\/api\//, (r) => r.abort());
  await page.addInitScript(INSTR);
  await page.addInitScript(([b, l, t]) => {
    const u = "u_" + "a".repeat(22);
    localStorage.setItem("yachtlab.session.v1", "s1." + u + "." + "b".repeat(43));
    localStorage.setItem("yachtlab.own-look.v1", JSON.stringify({ account: u, look: { emotes: [], chats: [], board: b, boardLv: l } }));
    localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true, fxQuality: t }));
    localStorage.setItem("yachtlab.nextgfx", "all");
  }, [board, level, TIER]);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL + "#home");
  await page.waitForTimeout(1500);
  const entries = [];
  for (let i = 0; i < ENTRIES; i++) {
    await page.evaluate(() => { const P = window.__perf; Object.assign(P, { longtasks: [], frames: [], t0: 0, uiAt: 0, frameAt: 0, readyAt: 0, last: 0, blockMs: 0 }); P.ctx0 = P.contexts; P.nctx0 = P.nextContexts; });
    await page.evaluate(() => { window.__perf.t0 = performance.now(); location.hash = "#solo"; });
    await page.waitForFunction(() => window.__perf.frameAt, null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const r = await page.evaluate(() => {
      const P = window.__perf;
      return { ui: P.uiAt - P.t0, frame: P.frameAt ? P.frameAt - P.t0 : -1, ready: P.readyAt - P.t0, blockMs: P.blockMs, longtasks: P.longtasks, frames: P.frames.slice(2), newContexts: P.contexts - P.ctx0, newNextContexts: P.nextContexts - P.nctx0, log: P.log, totalNext: P.nextContexts };
    });
    entries.push({
      entry: i + 1, uiMs: r1(r.ui), firstFrameMs: r1(r.frame), interactiveMs: r1(r.ready), shaderBlockMs: r1(r.blockMs),
      frameP95: r1(pct(r.frames, 0.95)), frameP99: r1(pct(r.frames, 0.99)), longTasks: r.longtasks.length, longTaskMax: r1(Math.max(0, ...r.longtasks.map((l) => l.ms))),
      ctxLog: r.log.join("|"), totalNext: r.totalNext, longTaskInFirst1s: r.longtasks.filter((l) => l.at < 1000).length, newContexts: r.newContexts, newNextContexts: r.newNextContexts,
    });
    await page.evaluate(() => { location.hash = "#home"; });
    await page.waitForTimeout(600);
    await page.evaluate(() => window.gc?.());
    const heap = await page.evaluate(() => performance.memory.usedJSHeapSize / 1e6);
    entries[entries.length - 1].heapMB = r1(heap);
    entries[entries.length - 1].perf = await page.evaluate(() => JSON.stringify(window.__yachtlabNextPerf)); entries[entries.length - 1].liveGl = await page.evaluate(() => JSON.stringify(window.__perf.live));
  }
  out.boards[`${board}@Lv${level}`] = { entries, errors };
  console.log(board, "Lv" + level, "\n" + entries.map((e) => JSON.stringify(e)).join("\n"), errors.length ? "\nERR " + errors.join("|") : "");
  await ctx.close();
}
await browser.close();
const f = arg("out", "");
if (f) writeFileSync(f, JSON.stringify(out, null, 2));
