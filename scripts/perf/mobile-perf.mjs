// MOBILE-PERF-1 (D-1270): phone-sized, CPU-throttled measurement of the first login and the shop.
// Everything here is EMULATION (headless Chromium, software GL, mocked API with fixed latency). Real-device numbers are not measured.
//   LEGAL_PREVIEW=1 npx vite build && npx vite preview --host 127.0.0.1 --port 4173 &
//   node scripts/perf/mobile-perf.mjs --cpu 4 --runs 3 --out /tmp/perf.json [--scenarios login,shop]
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH || "playwright");

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const CPU = Number(arg("cpu", "4")), RUNS = Number(arg("runs", "3")), OUT = arg("out", ""), LAT = Number(arg("latency", "80"));
const BASE = arg("base", "http://127.0.0.1:4173/YachtLab/"), SERVER = "http://127.0.0.1:8799";
const WANT = arg("scenarios", "login-new,login-existing,shop-cold,shop-warm,shop-browse").split(",");
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);
const exe = process.env.PW_CHROMIUM_PATH || "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome";

const probe = () => {
  const w = window; w.__p = { long: [], lcp: 0, events: [], frames: [], gl: 0, glAlive: 0, marks: {} };
  new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__p.long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (w.__p.lcp = Math.round(e.startTime)))).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => e.interactionId && w.__p.events.push(Math.round(e.duration)))).observe({ type: "event", durationThreshold: 16, buffered: true });
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...r) { const c = orig.call(this, t, ...r); if (c && /webgl/.test(t)) { w.__p.gl++; } return c; };
  let last = performance.now();
  const tick = (n) => { w.__p.frames.push(n - last); last = n; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
};

const snap = () => ({
  config: "M3i-W30@1", wallet: { coins: 5000, gems: 300 }, inventory: [], slots: { emote: 4, chat: 4 },
  loadout: {}, look: {}, state: { day: 1, week: 1, rerolls: 0, rewarded: 0, streak: 1, dailyAll: false, weeklyAll: false, daily: [], weekly: [], counters: { match: 0, win: 0, yacht: 0, best: 0 }, achievements: [] }, ledger: [],
});
async function mock(page, log) {
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization", "access-control-allow-methods": "GET,POST,OPTIONS" };
  await page.route(SERVER + "/**", async (route) => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    log.push({ t: Date.now(), path });
    await new Promise((r) => setTimeout(r, LAT));
    if (path === "/api/auth/exchange") return route.fulfill({ headers, json: { session: SESSION } });
    if (path === "/api/auth/config") return route.fulfill({ headers, json: { google: true } });
    if (path === "/api/features" || path === "/api/config") return route.fulfill({ headers, json: { guestWallet: false } });
    if (path === "/api/me") return route.fulfill({ headers, json: { profile: { userId: "u_" + "a".repeat(22), provider: "google", nickname: "perf", createdAt: 1 } } });
    if (path.startsWith("/api/me/economy") || path === "/api/me/loadout") return route.fulfill({ headers, json: { snapshot: snap() } });
    return route.fulfill({ status: 404, headers, json: { error: { code: "NOT_FOUND", message: "x" } } });
  });
}
const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)].toFixed(1); };
async function collect(page, cdp, t0, log, extra = {}) {
  const r = await page.evaluate(() => {
    const p = window.__p; const res = performance.getEntriesByType("resource");
    return { long: p.long, lcp: p.lcp, events: p.events, frames: p.frames.slice(1), gl: p.gl, nres: res.length, bytes: res.reduce((s, e) => s + (e.encodedBodySize || 0), 0), canvases: document.querySelectorAll("canvas").length, heap: performance.memory ? performance.memory.usedJSHeapSize : 0 };
  });
  const lt = r.long.map((x) => x[1]);
  return { tbtMs: Math.round(lt.reduce((s, d) => s + Math.max(0, d - 50), 0)), longTasks: lt.length, longMax: Math.max(0, ...lt), lcp: r.lcp, inp: r.events.length ? Math.max(...r.events) : 0, frameP95: pct(r.frames, 0.95), frameP99: pct(r.frames, 0.99), requests: r.nres, apiCalls: log.length, kb: Math.round(r.bytes / 1024), glContexts: r.gl, canvases: r.canvases, heapMB: +(r.heap / 1048576).toFixed(1), ...extra };
}
async function fresh(browser, { visited = true, session = false, pending = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148" });
  await ctx.addInitScript(probe);
  await ctx.addInitScript(([v, s, pend, tours]) => {
    if (sessionStorage.getItem("__init")) return; sessionStorage.setItem("__init", "1");
    if (v) { localStorage.setItem("yachtlab.visited.v1", "1"); localStorage.setItem("yachtlab.coach.v1", JSON.stringify(Object.fromEntries(tours.map((t) => [t, 1])))); localStorage.setItem("yachtlab.age14.v1", "1"); }
    if (s) localStorage.setItem("yachtlab.session.v1", s);
    if (pend) sessionStorage.setItem("yachtlab.login.state", "state-" + "x".repeat(30));
  }, [visited, session ? SESSION : "", pending, ["shop", "draw", "inventory", "quests", "achievements", "daily", "rewards"]]);
  const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  const log = []; await mock(page, log);
  return { ctx, page, cdp, log };
}
const url = (hash) => `${BASE}?online-server=${encodeURIComponent(SERVER)}${hash}`;
const settle = (page, ms) => page.waitForTimeout(ms);
const sc = {
  async "login-new"(b) { // first visit (no tour flags) → return from Google with a one-time code
    const { ctx, page, cdp, log } = await fresh(b, { visited: false, pending: true });
    const t0 = Date.now(); await page.goto(url("#login=code123"), { waitUntil: "load" });
    await page.waitForSelector("#profile, main, [class*=profile]", { timeout: 20000 }).catch(() => {});
    await settle(page, 6000); const m = await collect(page, cdp, t0, log, { paths: Object.entries(log.reduce((a, l) => ((a[l.path] = (a[l.path] || 0) + 1), a), {})).map(([k, v]) => k + "×" + v).join(" ") }); await ctx.close(); return m;
  },
  async "login-existing"(b) { // returning visitor, session already stored: cold load of home
    const { ctx, page, cdp, log } = await fresh(b, { session: true });
    const t0 = Date.now(); await page.goto(url(""), { waitUntil: "load" }); await settle(page, 6000);
    const m = await collect(page, cdp, t0, log, { paths: Object.entries(log.reduce((a, l) => ((a[l.path] = (a[l.path] || 0) + 1), a), {})).map(([k, v]) => k + "×" + v).join(" ") }); await ctx.close(); return m;
  },
  async "first-visit"(b) { // brand-new visitor, no session, cold cache: home, first paint and what is downloaded
    const { ctx, page, cdp, log } = await fresh(b, { visited: false });
    await page.goto(url(""), { waitUntil: "load" }); await settle(page, 6000);
    const names = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name.split("/").pop().split("?")[0] + ":" + Math.round((e.encodedBodySize || 0) / 1024)).filter((x) => !/:0$/.test(x)).join(" "));
    const m = await collect(page, cdp, 0, log, { files: names, fcp: await page.evaluate(() => Math.round((performance.getEntriesByName("first-contentful-paint")[0] || {}).startTime || 0)) }); await ctx.close(); return m;
  },
  async "nav-loop"(b) { // long session: cycle through the heavy screens; heap after GC, DOM nodes and GL contexts per round must not keep growing
    const { ctx, page, cdp, log } = await fresh(b, { session: true });
    await page.goto(url(""), { waitUntil: "load" }); await settle(page, 3000);
    const rounds = [], perScreen = [];
    for (let r = 0; r < 6; r++) {
      for (const h of ["#shop", "#inventory", "#draw", "#profile", "#quests", "#rewards", ""]) { await page.evaluate((x) => (location.hash = x), h); await settle(page, 1400); if (r === 0) perScreen.push(h + ":" + (await page.evaluate(() => { const l = window.__p.long.map((x) => x[1]); window.__p.long.length = 0; return l.join("/") || "-"; }))); }
      await cdp.send("HeapProfiler.collectGarbage"); await settle(page, 300);
      rounds.push(await page.evaluate(() => ({ heap: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), nodes: document.getElementsByTagName("*").length, gl: window.__p.gl })));
    }
    const m = await collect(page, cdp, 0, log, { heapPerRound: rounds.map((x) => x.heap).join(">"), nodesPerRound: rounds.map((x) => x.nodes).join(">"), glPerRound: rounds.map((x) => x.gl).join(">"), firstVisitLongTasksMs: perScreen.join(" ") }); await ctx.close(); return m;
  },
  async "shop-cold"(b) {
    const { ctx, page, cdp, log } = await fresh(b, { session: true });
    await page.goto(url("#shop"), { waitUntil: "load" }); await page.getByRole("tablist").first().waitFor({ timeout: 20000 }); await settle(page, 4000);
    const m = await collect(page, cdp, 0, log); await ctx.close(); return m;
  },
  async "shop-warm"(b) { // home first, idle, then enter the shop
    const { ctx, page, cdp, log } = await fresh(b, { session: true });
    await page.goto(url(""), { waitUntil: "load" }); await settle(page, 5000);
    await page.evaluate(() => { const p = window.__p; p.long.length = 0; p.events.length = 0; p.frames.length = 0; });
    await page.evaluate(() => (location.hash = "#shop")); await page.getByRole("tablist").first().waitFor({ timeout: 20000 }); await settle(page, 3000);
    const m = await collect(page, cdp, 0, log); await ctx.close(); return m;
  },
  async "shop-browse"(b) { // tabs, scroll, open+close details repeatedly; memory / GL context growth
    const { ctx, page, cdp, log } = await fresh(b, { session: true });
    await page.goto(url("#shop"), { waitUntil: "load" }); const tl = page.getByRole("tablist").first(); await tl.waitFor({ timeout: 20000 }); await settle(page, 3000);
    await page.evaluate(() => { const p = window.__p; p.long.length = 0; p.events.length = 0; p.frames.length = 0; });
    const tabs = await tl.getByRole("tab").all(); const heap = [];
    for (let round = 0; round < 3; round++) {
      for (const tab of tabs.slice(0, 4)) {
        await tab.click().catch(() => {}); await settle(page, 400);
        for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 500); await settle(page, 120); }
        const btn = page.getByRole("button", { name: /자세히$/ }).first();
        if (await btn.count()) { await btn.click().catch(() => {}); await settle(page, 700); await page.keyboard.press("Escape"); await settle(page, 250); }
        await page.evaluate(() => window.scrollTo(0, 0));
      }
      heap.push(await page.evaluate(() => +(performance.memory.usedJSHeapSize / 1048576).toFixed(1)));
    }
    const m = await collect(page, cdp, 0, log, { heapPerRound: heap.join(">") }); await ctx.close(); return m;
  },
};
const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const browser = await chromium.launch({ executablePath: exe, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-precise-memory-info", "--js-flags=--expose-gc"] });
const result = { env: "EMULATION: headless chromium, swiftshader, mocked API " + LAT + "ms, cpu x" + CPU + ", 390x844", cpu: CPU, runs: RUNS, scenarios: {} };
for (const name of WANT) {
  const rows = []; for (let i = 0; i < RUNS; i++) { try { rows.push(await sc[name](browser)); } catch (e) { rows.push({ error: String(e).slice(0, 160) }); } }
  const ok = rows.filter((r) => !r.error); const m = {};
  if (ok.length) for (const k of Object.keys(ok[0])) m[k] = typeof ok[0][k] === "number" ? med(ok.map((r) => r[k])) : ok[0][k];
  result.scenarios[name] = { median: m, errors: rows.filter((r) => r.error).map((r) => r.error), runs: ok };
  console.log(name.padEnd(15), JSON.stringify(m));
}
await browser.close();
if (OUT) writeFileSync(OUT, JSON.stringify(result, null, 1));
