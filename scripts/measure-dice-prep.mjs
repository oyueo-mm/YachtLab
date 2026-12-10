#!/usr/bin/env node
/**
 * Dice physics pre-computation hit rate (ENGINE-NEXT-2A). Emulated phone, headless Chromium, software GPU.
 *
 *   npm run build && node scripts/measure-dice-prep.mjs [--base http://127.0.0.1:4173/YachtLab/] [--trials 3]
 *        [--turns 3] [--cpu 4] [--wait 600] [--gap 0] [--out file.json]
 *
 * Each trial is a fresh context: setup → "게임 시작" → wait `--wait` ms → `--turns` turns of 3 rolls
 * (`--gap` ms between a roll's end and the next tap; 0 = tap as soon as the roll button is enabled) → score.
 * Per roll it records how the engine's pre-computed throw was used (`prep`: hit | pending | stale | none),
 * the main-thread simulation time in the tap handler (`simMs`, ~1 ms when prepared), tap → first frame, and the
 * frame intervals / long tasks from the tap until the dice rest. EMULATION: not a real-device measurement.
 */
import { chromium, devices } from "playwright";
import { writeFileSync } from "node:fs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf("--" + name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const BASE = arg("base", "http://127.0.0.1:4173/YachtLab/");
const TRIALS = Number(arg("trials", 3));
const TURNS = Number(arg("turns", 3));
const CPU = Number(arg("cpu", 4));
const WAIT = Number(arg("wait", 600));
const GAP = Number(arg("gap", 0));
const OUT = arg("out", "");
/** 1: before each re-roll, hold one die (a tap on it) and tap the roll button right after (`--holdGap` ms). */
const HOLD = Number(arg("hold", 0));
const HOLD_GAP = Number(arg("holdGap", 0));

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

async function rollOnce(page, label, beforeTap) {
  const before = await page.evaluate(() => window.__yachtlabDice?.history.length ?? 0);
  const button = page.locator(".page-play .roll-button");
  await button.waitFor({ state: "visible" });
  await page.waitForFunction(() => !document.querySelector(".page-play .roll-button")?.disabled, null, { timeout: 60000 });
  if (beforeTap) await beforeTap();
  await button.click();
  await page.waitForFunction((n) => (window.__yachtlabDice?.history.length ?? 0) > n, before, { timeout: 60000 });
  await page.waitForTimeout(150);
  return page.evaluate((label) => {
    const p = window.__probe;
    const roll = window.__yachtlabDice.last;
    const tap = p.taps.at(-1);
    const end = roll.endedAt;
    const ts = p.frames.filter((t) => t > tap && t <= end + 0.5);
    const intervals = [];
    let prev = tap;
    for (const t of ts) {
      intervals.push(t - prev);
      prev = t;
    }
    const sorted = [...intervals].sort((a, b) => a - b);
    const long = p.long.filter((l) => l.start + l.dur > tap && l.start < end);
    return {
      label,
      prep: roll.prep,
      simMs: roll.simMs,
      tapToEffect: roll.effectStartAt ? roll.effectStartAt - tap : null,
      tapToFirstFrame: roll.firstFrameAt ? roll.firstFrameAt - tap : null,
      p95: sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0,
      p99: sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] : 0,
      worst: sorted.at(-1) ?? 0,
      longTasks: long.length,
      longTaskMs: long.reduce((a, l) => a + l.dur, 0),
    };
  }, label);
}

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
const rolls = [];
for (let trial = 0; trial < TRIALS; trial++) {
  const context = await browser.newContext({ ...devices["Pixel 7"], reducedMotion: "no-preference" });
  await context.addInitScript(PROBE);
  // a returning player: no first-visit tutorial dialog in the way
  await context.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  if (CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  await page.goto(BASE + "#play-setup");
  await page.getByRole("radiogroup", { name: "선공" }).getByText("내가 먼저", { exact: true }).click();
  await page.getByRole("button", { name: "게임 시작" }).click();
  await page.locator(".page-play .game-board").waitFor();
  await page.waitForTimeout(WAIT);
  for (let turn = 0; turn < TURNS; turn++) {
    for (let k = 0; k < 3; k++) {
      const hold = HOLD && k > 0 ? async () => {
        await page.locator('[data-die-id][aria-label*="고정 안 됨"]').first().click();
        if (HOLD_GAP) await page.waitForTimeout(HOLD_GAP);
      } : undefined;
      const r = await rollOnce(page, `t${turn}r${k}`, hold);
      rolls.push({ trial, turn, k, ...r });
      if (GAP) await page.waitForTimeout(GAP);
    }
    // the score sheet is inline in the default phone layout, a dialog in the stacked one
    const sheet = page.getByRole("dialog", { name: "점수판" });
    if (!(await page.locator(".score-option").first().isVisible().catch(() => false))) await page.getByRole("button", { name: /점수판 열기/ }).click().catch(() => {});
    await ((await sheet.isVisible().catch(() => false)) ? sheet : page).locator(".score-option").first().click();
    await page.waitForFunction(() => {
      const b = document.querySelector(".page-play .roll-button");
      return b && !b.disabled && /주사위 굴리기/.test(b.textContent ?? "");
    }, null, { timeout: 90000 });
    await page.waitForTimeout(GAP ? WAIT : 0);
  }
  console.log(`trial ${trial}: ` + rolls.filter((r) => r.trial === trial).map((r) => `${r.prep}:${Math.round(r.simMs)}`).join(" "));
  await context.close();
}
await browser.close();

const by = (key) => rolls.reduce((m, r) => ((m[r[key]] = (m[r[key]] ?? 0) + 1), m), {});
const sim = rolls.map((r) => r.simMs).sort((a, b) => a - b);
const t2e = rolls.map((r) => r.tapToEffect ?? 0).sort((a, b) => a - b);
const ptile = (xs, p) => r1(q(xs, p));
const summary = {
  n: rolls.length,
  prep: by("prep"),
  hitRate: r1((rolls.filter((r) => r.prep === "hit").length / rolls.length) * 100),
  simMs: { median: ptile(sim, 0.5), p95: ptile(sim, 0.95), max: r1(sim.at(-1) ?? 0), missMedian: ptile(rolls.filter((r) => r.prep !== "hit").map((r) => r.simMs).sort((a, b) => a - b), 0.5) },
  tapToEffect: { median: ptile(t2e, 0.5), p95: ptile(t2e, 0.95), max: r1(t2e.at(-1) ?? 0) },
  frameP95: ptile(rolls.map((r) => r.p95).sort((a, b) => a - b), 0.5),
  frameP99: ptile(rolls.map((r) => r.p99).sort((a, b) => a - b), 0.5),
  frameWorst: ptile(rolls.map((r) => r.worst).sort((a, b) => a - b), 1),
  longTasksPerRoll: r1(rolls.reduce((a, r) => a + r.longTasks, 0) / rolls.length),
};
const report = { cpu: CPU, wait: WAIT, gap: GAP, trials: TRIALS, turns: TURNS, device: "Pixel 7 emulation (412x915), headless Chromium, SwiftShader", summary, rolls };
console.log(JSON.stringify(summary, null, 1));
if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1));
process.exit(0);
