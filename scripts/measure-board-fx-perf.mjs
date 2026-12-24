#!/usr/bin/env node
/**
 * Board / dice effect cost probe (A1, 2026-11-27). Same script for "before" (main) and "after" builds.
 *
 *   npx vite build && node scripts/measure-board-fx-perf.mjs [--dist dist] [--port 4181] [--trials 2]
 *        [--rolls 6] [--idle 3000] [--viewport desktop|phone] [--cpu 1] [--only key,key] [--out file.json]
 *
 * For each equip combo (offline own look, #solo): fresh context → board visible (init time) →
 * idle window (no roll; Lv.2 ambient cost) → `rolls` throws in 2 turns (tap→first frame, frame
 * intervals while dice move, long tasks) → CDP metrics (TaskDuration / ScriptDuration per second,
 * JS heap after a forced GC (start of the throws vs after them: growth), DOM nodes, canvas count).
 * `firstRollFrames` = the first throw of the session, `laterRollFrames` = the last third (sustained play). The frame samples are rAF intervals of the page.
 *
 * EMULATION ONLY: headless Chromium with SwiftShader (CPU software GPU), 60 Hz rAF cap. Not a real device;
 * GPU usage is not measurable here (SwiftShader runs on the CPU, so it shows up in TaskDuration).
 */
import { chromium, devices } from "playwright";
import { startPreview } from "./lib/preview-server.mjs";
import { writeFileSync } from "node:fs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf("--" + name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const DIST = arg("dist", "dist");
const PORT = Number(arg("port", 4181));
const TRIALS = Number(arg("trials", 2));
const ROLLS = Number(arg("rolls", 6));
const IDLE = Number(arg("idle", 3000));
const VIEW = arg("viewport", "desktop");
const CPU = Number(arg("cpu", 1));
const ONLY = arg("only", "");
const OUT = arg("out", "");
/** Ablation: CSS injected after load (e.g. `.board-fx-canvas{display:none}`) to see what a layer costs. */
const CSS = arg("css", "");
/** `--next`: draw the WebGL2 boards although the renderer is software (the game would show their Canvas2D twin here), to compare two WebGL2 scenes. */
const NEXT = process.argv.includes("--next");
/** FX-1: force a dice material tier (0 full · 1 standard · 2 flat) for the whole run; empty = the app decides. */
const MAT = arg("mattier", "");
/** D-1712: "off" measures the painted dice, "all" the baked ones, on the same build; empty = the app decides. */
const NEXT_DICE = arg("nextdice", "");
/** D-1714..1716: "off" measures the earlier effects and synergies on the same build. */
const NEXT_LOOKS = arg("nextlooks", "");
const BASE = `http://127.0.0.1:${PORT}/YachtLab/`;

export const COMBOS = {
  default: {},
  // NATURE-WORLD-8: the real-time 3D places next to their dice
  "flower-synergy": { dice: "dice.flower", diceLv: 3, board: "board.flower_field", boardLv: 3 },
  "deepsea-synergy": { dice: "dice.abyss", diceLv: 3, board: "board.deep_sea", boardLv: 3 },
  "meadow-board-lv3": { board: "board.meadow", boardLv: 3 },
  "storm-board-lv3": { board: "board.storm", boardLv: 3 },
  "space-board-lv3": { board: "board.space", boardLv: 3 },
  "deep_sea-board-lv3": { board: "board.deep_sea", boardLv: 3 },
  "lava-dice3+space3": { dice: "dice.lava", diceLv: 3, board: "board.space", boardLv: 3 },
  // VOLCANO-FX-2: the volcano at each level, next to the other mythic boards at Lv.3
  "volcano-board-lv1": { board: "board.volcano", boardLv: 1 },
  "volcano-board-lv2": { board: "board.volcano", boardLv: 2 },
  "volcano-board-lv3": { board: "board.volcano", boardLv: 3 },
  "space-board-lv3": { board: "board.space", boardLv: 3 },
  "aurora-board-lv3": { board: "board.aurora", boardLv: 3 },
  "deepsea-board-lv3": { board: "board.deep_sea", boardLv: 3 },
  "lava-synergy": { dice: "dice.lava", diceLv: 3, board: "board.volcano", boardLv: 3 },
  "hell-synergy": { dice: "dice.hell_ember", board: "board.hell" }, // D-1716
  "thunder-synergy": { dice: "dice.thunder", diceLv: 3, board: "board.storm", boardLv: 3 },
  "meadow-synergy": { dice: "dice.meadow", diceLv: 3, board: "board.meadow", boardLv: 3 },
  // BOARD-ART-1: the redrawn boards at each level
  "sakura-board-lv1": { board: "board.sakura", boardLv: 1 },
  "sakura-board-lv2": { board: "board.sakura", boardLv: 2 },
  "sakura-board-lv3": { board: "board.sakura", boardLv: 3 },
  "deepsea-board-lv1": { board: "board.deep_sea", boardLv: 1 },
  "deepsea-board-lv2": { board: "board.deep_sea", boardLv: 2 },
  // BOARD-ART-1 (2nd batch): neon, gold table, space
  "neon-board-lv1": { board: "board.neon", boardLv: 1 },
  "neon-board-lv2": { board: "board.neon", boardLv: 2 },
  "neon-board-lv3": { board: "board.neon", boardLv: 3 },
  "gold-board-lv1": { board: "board.gold_table", boardLv: 1 },
  "gold-board-lv2": { board: "board.gold_table", boardLv: 2 },
  "gold-board-lv3": { board: "board.gold_table", boardLv: 3 },
  "space-board-lv1": { board: "board.space", boardLv: 1 },
  "space-board-lv2": { board: "board.space", boardLv: 2 },
  // BOARD-ART-1 (3rd batch): aurora, storm
  "aurora-board-lv1": { board: "board.aurora", boardLv: 1 },
  "aurora-board-lv2": { board: "board.aurora", boardLv: 2 },
  "storm-board-lv1": { board: "board.storm", boardLv: 1 },
  "storm-board-lv2": { board: "board.storm", boardLv: 2 },
  "sakura-synergy": { dice: "dice.sakura", diceLv: 3, board: "board.sakura", boardLv: 3 },
  // COSMETIC-PERF-1 (2026-12-01): combined equips — the matrix a single-board probe misses
  "lava-dice-lv1+volcano-lv1": { dice: "dice.lava", diceLv: 1, board: "board.volcano", boardLv: 1 },
  "lava-dice-lv2+volcano-lv2": { dice: "dice.lava", diceLv: 2, board: "board.volcano", boardLv: 2 },
  "lava-dice-lv3-only": { dice: "dice.lava", diceLv: 3 },
  "ref-pink-dice3+volcano-lv3": { dice: "dice.neon_pink", diceLv: 3, board: "board.volcano", boardLv: 3 },
  "ref-lava-dice3+felt-lv1": { dice: "dice.lava", diceLv: 3, board: "board.felt", boardLv: 1 },
  "lava-dice-lv3+volcano-lv3": { dice: "dice.lava", diceLv: 3, board: "board.volcano", boardLv: 3 },
  // COSMETIC-COLLECTION-2 (rev 7): 레트로 아케이드 · 항해 지도 (rare dice have no levels)
  // COSMETIC-COLLECTION-2 (rev 9): 수묵화 (epic die + epic board, both Lv.1~3)
  "ink-board-lv3": { board: "board.ink_landscape", boardLv: 3 },
  "ink-dice+board-lv1": { dice: "dice.ink_hanji", diceLv: 1, board: "board.ink_landscape", boardLv: 1 },
  "ink-dice+board-lv2": { dice: "dice.ink_hanji", diceLv: 2, board: "board.ink_landscape", boardLv: 2 },
  "ink-dice+board-lv3": { dice: "dice.ink_hanji", diceLv: 3, board: "board.ink_landscape", boardLv: 3 },
  "ink-dice3+volcano-lv3": { dice: "dice.ink_hanji", diceLv: 3, board: "board.volcano", boardLv: 3 },
  "goldvault-board-lv3": { board: "board.gold_vault", boardLv: 3 },
  "goldvault-dice+board-lv1": { dice: "dice.gold_ruby", diceLv: 1, board: "board.gold_vault", boardLv: 1 },
  "goldvault-dice+board-lv2": { dice: "dice.gold_ruby", diceLv: 2, board: "board.gold_vault", boardLv: 2 },
  "goldvault-dice+board-lv3": { dice: "dice.gold_ruby", diceLv: 3, board: "board.gold_vault", boardLv: 3 },
  "neongrid-board-lv3": { board: "board.neon_grid", boardLv: 3 },
  "neongrid-dice+board-lv1": { dice: "dice.neon_cyan", diceLv: 1, board: "board.neon_grid", boardLv: 1 },
  "neongrid-dice+board-lv2": { dice: "dice.neon_cyan", diceLv: 2, board: "board.neon_grid", boardLv: 2 },
  "neongrid-dice+board-lv3": { dice: "dice.neon_cyan", diceLv: 3, board: "board.neon_grid", boardLv: 3 },
  // CELESTIAL-INFERNAL-3 (rev 12): 천국·지옥, same-collection and cross pairs (matrix of the heaviest combinations)
  "heaven-board-lv3": { board: "board.heaven", boardLv: 3 },
  "hell-board-lv3": { board: "board.hell", boardLv: 3 },
  "heaven-dice+board-lv1": { dice: "dice.heaven_wing", diceLv: 1, board: "board.heaven", boardLv: 1 },
  "heaven-dice+board-lv2": { dice: "dice.heaven_wing", diceLv: 2, board: "board.heaven", boardLv: 2 },
  "heaven-dice+board-lv3": { dice: "dice.heaven_wing", diceLv: 3, board: "board.heaven", boardLv: 3 },
  "hell-dice+board-lv1": { dice: "dice.hell_ember", diceLv: 1, board: "board.hell", boardLv: 1 },
  "hell-dice+board-lv2": { dice: "dice.hell_ember", diceLv: 2, board: "board.hell", boardLv: 2 },
  "hell-dice+board-lv3": { dice: "dice.hell_ember", diceLv: 3, board: "board.hell", boardLv: 3 },
  "cross-heaven-dice3+hell-board3": { dice: "dice.heaven_wing", diceLv: 3, board: "board.hell", boardLv: 3 },
  "cross-hell-dice3+heaven-board3": { dice: "dice.hell_ember", diceLv: 3, board: "board.heaven", boardLv: 3 },
  "silverplate-dice+board-lv3": { dice: "dice.silver", diceLv: 3, board: "board.silver_plate", boardLv: 3 },
  "bronzeplate-dice+board-lv3": { dice: "dice.bronze", diceLv: 3, board: "board.bronze_plate", boardLv: 3 },
  "lava-dice3+ink-lv3": { dice: "dice.lava", diceLv: 3, board: "board.ink_landscape", boardLv: 3 },
  "arcade-board-lv3": { board: "board.arcade_screen", boardLv: 3 },
  "arcade-dice+board-lv1": { dice: "dice.pixel_cube", diceLv: 1, board: "board.arcade_screen", boardLv: 1 },
  "arcade-dice+board-lv2": { dice: "dice.pixel_cube", diceLv: 1, board: "board.arcade_screen", boardLv: 2 },
  "arcade-dice+board-lv3": { dice: "dice.pixel_cube", diceLv: 1, board: "board.arcade_screen", boardLv: 3 },
  "seachart-board-lv3": { board: "board.sea_chart", boardLv: 3 },
  "seachart-dice+board-lv1": { dice: "dice.brass_parchment", diceLv: 1, board: "board.sea_chart", boardLv: 1 },
  "seachart-dice+board-lv2": { dice: "dice.brass_parchment", diceLv: 1, board: "board.sea_chart", boardLv: 2 },
  "seachart-dice+board-lv3": { dice: "dice.brass_parchment", diceLv: 1, board: "board.sea_chart", boardLv: 3 },
  "arcade-dice1+volcano-lv3": { dice: "dice.pixel_cube", diceLv: 1, board: "board.volcano", boardLv: 3 },
  "lava-dice3+seachart-lv3": { dice: "dice.lava", diceLv: 3, board: "board.sea_chart", boardLv: 3 },
  "galaxy-dice3+space3": { dice: "dice.galaxy", diceLv: 3, board: "board.space", boardLv: 3 },
  "aurora-dice3+aurora-board3": { dice: "dice.aurora", diceLv: 3, board: "board.aurora", boardLv: 3 },
  "abyss-dice3+deepsea3": { dice: "dice.abyss", diceLv: 3, board: "board.deep_sea", boardLv: 3 },
  // COSMETIC-COLLECTION-2 (2026-12-03): 고요한 정원 · 디저트 카페
  "zen-board-lv3": { board: "board.zen_garden", boardLv: 3 },
  "cafe-board-lv3": { board: "board.cafe", boardLv: 3 },
  "pebble-dice-lv3-only": { dice: "dice.pebble", diceLv: 3 },
  "cookie-dice-lv3-only": { dice: "dice.cookie", diceLv: 3 },
  "zen-pair-lv1": { dice: "dice.pebble", diceLv: 1, board: "board.zen_garden", boardLv: 1 },
  "zen-pair-lv2": { dice: "dice.pebble", diceLv: 2, board: "board.zen_garden", boardLv: 2 },
  "zen-pair-lv3": { dice: "dice.pebble", diceLv: 3, board: "board.zen_garden", boardLv: 3 },
  "cafe-pair-lv1": { dice: "dice.cookie", diceLv: 1, board: "board.cafe", boardLv: 1 },
  "cafe-pair-lv2": { dice: "dice.cookie", diceLv: 2, board: "board.cafe", boardLv: 2 },
  "cafe-pair-lv3": { dice: "dice.cookie", diceLv: 3, board: "board.cafe", boardLv: 3 },
  "cookie3+zen3-nosynergy": { dice: "dice.cookie", diceLv: 3, board: "board.zen_garden", boardLv: 3 },
  "pebble3+volcano3-nosynergy": { dice: "dice.pebble", diceLv: 3, board: "board.volcano", boardLv: 3 },
  // FX-1 (2026-11-28): physical dice materials (reflections, clearcoat, iridescence, transparency)
  "gold-lv1": { dice: "dice.gold", diceLv: 1 },
  "hologram-lv3": { dice: "dice.hologram", diceLv: 3 },
  "glass_blue-lv3": { dice: "dice.glass_blue", diceLv: 3 },
  // D-1713: the second batch of baked dice (faceted gem, engraved lacquer, deep water) on their heaviest boards
  "d1713-ruby": { dice: "dice.ruby", diceLv: 3 },
  "d1713-royal+volcano": { dice: "dice.royal", diceLv: 3, board: "board.volcano", boardLv: 3 },
  "d1713-abyss+deepsea": { dice: "dice.abyss", diceLv: 3, board: "board.deep_sea", boardLv: 3 },
};

const preview = await startPreview(DIST, PORT);

const PROBE = () => {
  const w = window;
  w.__probe = { frames: [], long: [], taps: [] };
  const loop = (t) => {
    w.__probe.frames.push(t);
    if (w.__probe.frames.length > 40000) w.__probe.frames.splice(0, 20000);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.__probe.long.push({ start: e.startTime, dur: e.duration });
    }).observe({ type: "longtask", buffered: true });
  } catch {}
  addEventListener("pointerdown", (e) => {
    if (e.target?.closest?.(".roll-button")) w.__probe.taps.push(performance.now());
  }, true);
};
const q = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0);
const r1 = (x) => Math.round(x * 10) / 10;
const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return { n: s.length, avg: r1(s.reduce((a, b) => a + b, 0) / Math.max(1, s.length)), p50: r1(q(s, 0.5)), p95: r1(q(s, 0.95)), p99: r1(q(s, 0.99)), worst: r1(s.at(-1) ?? 0), over33: s.filter((x) => x > 33.4).length, over50: s.filter((x) => x > 50).length };
};
const metrics = async (cdp) => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));

async function roll(page) {
  const before = await page.evaluate(() => window.__yachtlabDice?.history.length ?? 0);
  await page.waitForFunction(() => !document.querySelector(".roll-button")?.disabled, null, { timeout: 30000 });
  await page.locator(".roll-button").click();
  await page.waitForFunction((n) => (window.__yachtlabDice?.history.length ?? 0) > n, before, { timeout: 30000 });
  await page.waitForTimeout(120);
  return page.evaluate(() => {
    const p = window.__probe, r = window.__yachtlabDice.last, tap = p.taps.at(-1), end = r.endedAt ?? performance.now();
    const ts = p.frames.filter((t) => t > tap && t <= end + 0.5);
    const iv = [];
    let prev = tap;
    for (const t of ts) (iv.push(t - prev), (prev = t));
    const long = p.long.filter((l) => l.start + l.dur > tap && l.start < end);
    return { iv, firstFrame: r.firstFrameAt ? r.firstFrameAt - tap : null, long: long.length, longMs: long.reduce((a, l) => a + l.dur, 0), animMs: end - (r.firstFrameAt ?? tap), simMs: r.simMs };
  });
}

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
const out = { viewport: VIEW, cpu: CPU, trials: TRIALS, rolls: ROLLS, idleMs: IDLE, env: "headless Chromium + SwiftShader (software GL), 60 Hz rAF cap — emulation, not a real device", combos: {} };
const keys = Object.keys(COMBOS).filter((k) => !ONLY || ONLY.split(",").includes(k));
for (const key of keys) {
  const look = COMBOS[key];
  const agg = { init: [], firstFrame: [], roll: [], idle: [], cpuIdle: [], cpuRoll: [], scriptRoll: [], heap: [], heapGrowth: [], nodes: [], canvases: [], long: [], longMs: [], firstRollIv: [], lateRollIv: [] };
  for (let t = 0; t < TRIALS; t++) {
    const ctx = await browser.newContext(VIEW === "phone" ? { ...devices["Pixel 7"], reducedMotion: "no-preference" } : { viewport: { width: 1366, height: 800 }, reducedMotion: "no-preference" });
    await ctx.route(/workers\.dev|\/api\//, (r) => r.abort());
    await ctx.addInitScript(PROBE);
    if (NEXT_LOOKS) await ctx.addInitScript((v) => localStorage.setItem("yachtlab.nextlooks", v), NEXT_LOOKS);
    if (NEXT) await ctx.addInitScript(() => localStorage.setItem("yachtlab.nextgfx", "all"));
    await ctx.addInitScript((l) => {
      const u = "u_" + "a".repeat(22);
      localStorage.setItem("yachtlab.session.v1", "s1." + u + "." + "b".repeat(43));
      localStorage.setItem("yachtlab.own-look.v1", JSON.stringify({ account: u, look: { emotes: [], chats: [], ...l } }));
      localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true }));
      if (l.__mat !== "") sessionStorage.setItem("yachtlab.dice.material", l.__mat);
      if (l.__next) localStorage.setItem("yachtlab.nextdice", l.__next);
    }, { ...look, __mat: MAT, __next: NEXT_DICE });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Performance.enable");
    if (CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
    const t0 = Date.now();
    await page.goto(BASE + "#solo");
    await page.locator(".game-board .roll-button").waitFor();
    agg.init.push(Date.now() - t0);
    if (CSS) await page.addStyleTag({ content: CSS });
    await page.waitForTimeout(1500); // lazy chunks, warm-up
    // idle window (no dice moving): ambient board cost
    const m0 = await metrics(cdp);
    const idleFrom = await page.evaluate(() => performance.now());
    await page.waitForTimeout(IDLE);
    const m1 = await metrics(cdp);
    const idleIv = await page.evaluate((from) => {
      const f = window.__probe.frames.filter((t) => t > from);
      return f.slice(1).map((t, i) => t - f[i]);
    }, idleFrom);
    agg.idle.push(...idleIv);
    agg.cpuIdle.push(((m1.TaskDuration - m0.TaskDuration) / (m1.Timestamp - m0.Timestamp)) * 100);
    await cdp.send("HeapProfiler.collectGarbage").catch(() => {});
    const heap0 = (await metrics(cdp)).JSHeapUsedSize;
    let cpuRollT = 0, cpuRollW = 0, scriptT = 0;
    for (let i = 0; i < ROLLS; i++) {
      const a = await metrics(cdp);
      const r = await roll(page);
      const b = await metrics(cdp);
      cpuRollT += b.TaskDuration - a.TaskDuration;
      scriptT += b.ScriptDuration - a.ScriptDuration;
      cpuRollW += b.Timestamp - a.Timestamp;
      agg.roll.push(...r.iv);
      // sustained play: the first throw vs the last third of the session
      if (i === 0) agg.firstRollIv.push(...r.iv);
      else if (i >= Math.floor((ROLLS * 2) / 3)) agg.lateRollIv.push(...r.iv);
      if (r.firstFrame != null) agg.firstFrame.push(r.firstFrame);
      agg.long.push(r.long);
      agg.longMs.push(r.longMs);
      await page.waitForTimeout(400);
      if (i % 3 === 2) {
        // score the first open box to start the next turn
        await page.locator(".score-option").first().click().catch(() => {});
        await page.waitForTimeout(1600);
      }
    }
    agg.cpuRoll.push((cpuRollT / cpuRollW) * 100);
    agg.scriptRoll.push((scriptT / cpuRollW) * 100);
    await page.waitForTimeout(1500);
    await cdp.send("HeapProfiler.collectGarbage").catch(() => {});
    const m2 = await metrics(cdp);
    agg.heap.push(m2.JSHeapUsedSize / 1048576);
    agg.heapGrowth.push((m2.JSHeapUsedSize - heap0) / 1048576);
    agg.nodes.push(m2.Nodes);
    agg.canvases.push(await page.evaluate(() => document.querySelectorAll("canvas").length));
    // A1.1 adaptive effect quality: the tier the governor reached (absent before A1.1 = 0)
    (agg.tier ??= []).push(await page.evaluate(() => Number(document.documentElement.dataset.fxTier ?? 0)));
    await ctx.close();
  }
  const mean = (xs) => r1(xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length));
  const res = {
    look,
    initMs: mean(agg.init),
    tapToFirstFrameMs: stats(agg.firstFrame),
    rollFrames: stats(agg.roll),
    firstRollFrames: stats(agg.firstRollIv),
    laterRollFrames: stats(agg.lateRollIv),
    idleFrames: stats(agg.idle),
    cpuIdlePct: mean(agg.cpuIdle),
    cpuRollPct: mean(agg.cpuRoll),
    scriptRollPct: mean(agg.scriptRoll),
    longTasksPerRoll: mean(agg.long),
    longTaskMsPerRoll: mean(agg.longMs),
    heapMB: mean(agg.heap),
    heapGrowthMB: mean(agg.heapGrowth),
    domNodes: mean(agg.nodes),
    canvases: mean(agg.canvases),
    fxTier: agg.tier ?? [],
  };
  out.combos[key] = res;
  console.log(`${key.padEnd(20)} init ${res.initMs}ms first ${res.tapToFirstFrameMs.p50}ms | roll avg ${res.rollFrames.avg} p95 ${res.rollFrames.p95} p99 ${res.rollFrames.p99} >33 ${res.rollFrames.over33}/${res.rollFrames.n} | idle avg ${res.idleFrames.avg} p95 ${res.idleFrames.p95} | cpu idle ${res.cpuIdlePct}% roll ${res.cpuRollPct}% | heap ${res.heapMB}MB (+${res.heapGrowthMB}) canvases ${res.canvases} tier ${res.fxTier.join("/")}`);
}
await browser.close();
if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 1));
preview.stop();
process.exit(0);
