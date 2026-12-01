#!/usr/bin/env node
/**
 * Board scene cost micro-benchmark (COSMETIC-PERF-1, 2026-12-01).
 *
 *   node scripts/measure-scene-cost.mjs [--scene board.volcano,board.space] [--level 3] [--cpu 4] [--frames 150]
 *        [--size 468x221] [--ratio 1.25] [--out file.json]
 *
 * Runs ONE board scene (src/play/board-scene.ts) on a bare canvas in a Vite dev page: no 3D table, no React, no
 * compositor — only what the scene itself costs per frame (JS + canvas raster, forced with a 1×1 readback).
 * Modes: idle (ambient at 30 fps cadence), stir (a throw: roll + a hit every 6 frames, 60 fps cadence),
 * big (yacht / straight / full-house moments, 60 fps cadence).
 * `ms` figures are per frame on this machine's CPU with the CDP throttle applied: use them to compare two
 * builds of the same scene (before / after), not as absolute device numbers.
 * EMULATION ONLY (headless Chromium, software canvas): it says nothing about a real GPU.
 */
import { chromium } from "playwright";
import { createServer } from "vite";
import { writeFileSync } from "node:fs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf("--" + name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const SCENES = arg("scene", "board.volcano").split(",");
const LEVEL = Number(arg("level", 3));
const CPU = Number(arg("cpu", 4));
const FRAMES = Number(arg("frames", 150));
const [SW, SH] = arg("size", "468x221").split("x").map(Number);
const RATIO = Number(arg("ratio", 1.25));
const OUT = arg("out", "");

const server = await createServer({ server: { port: 5195, strictPort: false, host: "127.0.0.1" }, logLevel: "error" });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
const page = await (await browser.newContext({ viewport: { width: 520, height: 400 } })).newPage();
await page.goto(base);
const cdp = await page.context().newCDPSession(page);
if (CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });

const PROFILE = process.argv.includes("--profile");
const OPS = process.argv.includes("--ops");
if (PROFILE) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.start"); }
const res = await page.evaluate(async ({ SCENES, LEVEL, FRAMES, SW, SH, RATIO, base, OPS }) => {
  const mod = await import(base + "src/play/board-scene.ts");
  const { FX_TIERS } = await import(base + "src/fx-quality.ts");
  await import(base + "src/board-grain.ts").then((m) => m.installBoardGrain());
  await new Promise((r) => setTimeout(r, 2500)); // grain bake
  const out = {};
  const q = (xs, p) => xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];
  for (const id of SCENES) {
    out[id] = {};
    for (const tier of [0, 2]) {
      const c = document.createElement("canvas");
      c.width = Math.round(SW * RATIO);
      c.height = Math.round(SH * RATIO);
      document.body.append(c);
      const g = c.getContext("2d", { willReadFrequently: false });
      const scene = mod.createScene(id, 1);
      scene.level = LEVEL;
      scene.quality = FX_TIERS[tier];
      scene.layout(SW, SH);
      const frame = (t, dt) => {
        g.setTransform(RATIO, 0, 0, RATIO, 0, 0);
        g.clearRect(0, 0, SW, SH);
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
        scene.clock = performance.now();
        const a = performance.now();
        scene.ambient(g, t, dt);
        g.getImageData(0, 0, 1, 1); // flush the recorded canvas ops
        return performance.now() - a;
      };
      const run = (n, dt, per) => {
        const ms = [];
        for (let i = 0; i < n; i++) {
          per?.(i);
          ms.push(frame(i * dt, dt));
          // pace like the app: the layer is not called back to back
        }
        return { avg: +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(2), p95: +q(ms, 0.95).toFixed(2), max: +Math.max(...ms).toFixed(2) };
      };
      for (let i = 0; i < 20; i++) frame(i / 30, 1 / 30); // warm-up (JIT, sprites)
      const o = {};
      o.idle = run(FRAMES, 1 / 30);
      o.stir = run(FRAMES, 1 / 60, (i) => {
        if (i === 0) scene.roll?.();
        if (i % 6 === 0) scene.hit(60 + ((i * 37) % (SW - 120)), 50 + ((i * 23) % (SH - 100)), 0.6 + 0.5 * ((i % 12) / 12), i % 18 ? "impact" : "land");
      });
      o.big = run(FRAMES, 1 / 60, (i) => {
        if (i === 0) scene.big?.("yacht");
        if (i === 30) scene.big?.("straight");
        if (i === 60) scene.big?.("full");
        if (i === 90) scene.big?.("win");
      });
      if (OPS && tier === 0) {
        // raster cost per canvas operation: flush after every draw op and time it (stir cadence)
        const tot = {};
        const drawOps = ["drawImage", "fillRect", "stroke", "fill", "fillText", "clearRect"];
        const pg = new Proxy(g, {
          get(t, k) {
            const v = t[k];
            if (typeof v !== "function") return v;
            if (!drawOps.includes(k)) return v.bind(t);
            return (...a) => {
              const s0 = performance.now();
              const r = v.apply(t, a);
              t.getImageData(0, 0, 1, 1);
              const key = k + " [" + t.globalCompositeOperation + "]" + (k === "drawImage" ? " " + Math.round((a.length > 5 ? a[7] : a[3]) / 40) * 40 + "w" : "");
              (tot[key] ??= [0, 0]);
              tot[key][0] += performance.now() - s0;
              tot[key][1]++;
              return r;
            };
          },
          set(t, k, v) { t[k] = v; return true; },
        });
        const frame2 = (t, dt) => { g.setTransform(RATIO, 0, 0, RATIO, 0, 0); g.clearRect(0, 0, SW, SH); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; scene.clock = performance.now(); scene.ambient(pg, t, dt); };
        for (let i = 0; i < FRAMES; i++) {
          if (i === 0) scene.roll?.();
          if (i % 6 === 0) scene.hit(60 + ((i * 37) % (SW - 120)), 50 + ((i * 23) % (SH - 100)), 0.6 + 0.5 * ((i % 12) / 12), i % 18 ? "impact" : "land");
          frame2(i / 60, 1 / 60);
        }
        out[id].ops = Object.entries(tot).sort((a, b) => b[1][0] - a[1][0]).slice(0, 10).map(([k, [ms, n]]) => `${k}: ${(ms / FRAMES).toFixed(2)} ms/frame (${(n / FRAMES).toFixed(1)} calls/frame)`);
      }
      out[id]["tier" + tier] = o;
      c.remove();
    }
  }
  return out;
}, { SCENES, LEVEL, FRAMES, SW, SH, RATIO, base, OPS });

if (PROFILE) {
  const { profile } = await cdp.send("Profiler.stop");
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  let total = 0;
  profile.samples.forEach((id, i) => {
    const n = byId.get(id);
    const k = (n.callFrame.functionName || "(anon)") + " " + n.callFrame.url.split("/").pop() + ":" + n.callFrame.lineNumber;
    self.set(k, (self.get(k) || 0) + profile.timeDeltas[i]);
    total += profile.timeDeltas[i];
  });
  console.log("-- self time (top 18, % of profiled run)");
  [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18).forEach(([k, v]) => console.log(((v / total) * 100).toFixed(1).padStart(5) + "%  " + k));
}
for (const [id, tiers] of Object.entries(res)) {
  if (tiers.ops) console.log("-- per-op raster cost, stir cadence, tier 0:\n   " + tiers.ops.join("\n   "));
  for (const [tier, o] of Object.entries(tiers)) if (tier !== "ops") console.log(`${id.padEnd(16)} Lv.${LEVEL} ${tier} | idle ${o.idle.avg}ms (p95 ${o.idle.p95}) | stir ${o.stir.avg}ms (p95 ${o.stir.p95}, max ${o.stir.max}) | big ${o.big.avg}ms (p95 ${o.big.p95}, max ${o.big.max})`);
}
if (OUT) writeFileSync(OUT, JSON.stringify({ cpu: CPU, level: LEVEL, size: [SW, SH], ratio: RATIO, frames: FRAMES, env: "headless Chromium, software canvas — emulation", res }, null, 1));
await browser.close();
await server.close();
process.exit(0);
