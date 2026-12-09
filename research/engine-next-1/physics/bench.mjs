// Node CPU benchmark of the physics candidates. Usage: node --expose-gc physics/bench.mjs <engine> [outfile]
//   engine: cannon | rapier | jolt
// Results are raw per-run numbers (JSON) so the report's statistics can be recomputed.
import { writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import { cannon, makeRapier, makeJolt } from "./engines.mjs";
import { DICE_PROFILE as D, CRANE as C, diceThrow, diceRain, capsulePour, stats } from "./scenario.mjs";

const which = process.argv[2] || "cannon";
const out = process.argv[3] || `physics/results/${which}.json`;
let engine;
if (which === "cannon") engine = cannon;
else if (which === "rapier") { const R = (await import("@dimforge/rapier3d-compat")).default; engine = makeRapier(R); }
else if (which === "jolt") { const J = (await import("jolt-physics")).default; engine = makeJolt(J); }
else throw new Error("unknown engine " + which);

const mem = () => { global.gc?.(); const m = process.memoryUsage(); return { rss: m.rss, heapUsed: m.heapUsed, external: m.external, arrayBuffers: m.arrayBuffers }; };
const res = { engine: engine.name, node: process.version, cpu: os.cpus()[0].model, cores: os.cpus().length, startedAt: new Date().toISOString() };
const m0 = mem();
res.initMs = await engine.init();
res.memAfterInit = mem();

/** Run one dice throw; returns timing and behaviour metrics. */
function runDice(scn, perStep = false) {
  const sim = engine.dice(scn);
  const stepMs = [];
  let peak = 0, settledAt = -1, calm = 0, minY = 9;
  const t0 = performance.now();
  for (let i = 0; i < D.steps; i++) {
    const a = perStep ? performance.now() : 0;
    sim.step(D.dt, i);
    if (perStep) stepMs.push(performance.now() - a);
    if (i % 4 === 3) { // sample behaviour every 4 steps (outside the timed region approximation: cost is included for all engines equally)
      const st = sim.read();
      let moving = 0;
      for (const b of st) { const sp = Math.hypot(...b.v), an = Math.hypot(...b.w); peak = Math.max(peak, sp); if (sp > 0.25 || an > 1.2) moving++; minY = Math.min(minY, b.p[1]); }
      if (moving === 0) { calm++; if (calm >= 3 && settledAt < 0) settledAt = i; } else calm = 0;
    }
  }
  const simMs = performance.now() - t0;
  const fin = sim.read();
  // flatness: up component of the best-aligned cube axis (1 = lying flat on a face)
  let flat = 0, escaped = 0, pen = 0;
  for (const b of fin) {
    const [x, y, z, w] = b.q;
    const ax = [[1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)], [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)], [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]];
    const up = Math.max(...ax.map((c) => Math.abs(c[1])));
    if (up > 0.985) flat++;
    if (b.p[0] < -0.2 || b.p[0] > scn.W + 0.2 || b.p[2] < -0.2 || b.p[2] > scn.H + 0.2 || b.p[1] < 0) escaped++;
  }
  for (let i = 0; i < fin.length; i++) for (let j = i + 1; j < fin.length; j++) { const d = Math.hypot(fin[i].p[0] - fin[j].p[0], fin[i].p[1] - fin[j].p[1], fin[i].p[2] - fin[j].p[2]); if (d < 0.98) pen = Math.max(pen, 1 - d); }
  sim.dispose();
  return { simMs, stepMs, peak, settledAt, flatFrac: flat / fin.length, escaped, pen, minY };
}

// ---- A1: 5-dice throw (the real game load) ----
for (let i = 0; i < 25; i++) runDice(diceThrow(9000 + i)); // warm-up (JIT / wasm tier-up)
const throws = [];
const memBefore = mem();
const stepSamples = [];
for (let i = 0; i < 300; i++) { const r = runDice(diceThrow(i + 1), i < 40); throws.push(r); if (i < 40) stepSamples.push(...r.stepMs); }
const memAfter = mem();
res.dice5 = {
  throwMs: stats(throws.map((t) => t.simMs)), stepMs: stats(stepSamples),
  settledStep: stats(throws.filter((t) => t.settledAt >= 0).map((t) => t.settledAt)), unsettledFrac: throws.filter((t) => t.settledAt < 0).length / throws.length,
  peakSpeed: stats(throws.map((t) => t.peak)), flatFrac: stats(throws.map((t) => t.flatFrac)), escaped: throws.reduce((a, t) => a + t.escaped, 0), maxPenetration: Math.max(...throws.map((t) => t.pen)),
  raw: { throwMs: throws.map((t) => +t.simMs.toFixed(3)) },
  memBefore, memAfter,
};

// ---- A2: dice stress (many dice; extreme, not a real game load) ----
res.diceStress = {};
for (const n of [20, 60, 150]) {
  const ms = [];
  for (let i = 0; i < 5; i++) { const sim = engine.dice(diceRain(100 + i, n)); const t0 = performance.now(); for (let k = 0; k < D.steps; k++) sim.step(D.dt, k); ms.push(performance.now() - t0); sim.dispose(); }
  res.diceStress[n] = { runMs: stats(ms), perStepMs: ms.map((v) => v / D.steps) };
}

// ---- B: capsule pile (crane) ----
function runCrane(n, seed) {
  const sim = engine.crane(capsulePour(seed, n));
  const stepMs = [];
  for (let i = 0; i < C.steps; i++) { const a = performance.now(); sim.step(C.dt, i); stepMs.push(performance.now() - a); }
  const fin = sim.read();
  let maxOverlap = 0, maxY = 0, asleep = 0;
  for (let i = 0; i < fin.length; i++) { maxY = Math.max(maxY, fin[i].p[1]); if (fin[i].asleep) asleep++; if (n <= 250) for (let j = i + 1; j < fin.length; j++) { const d = Math.hypot(fin[i].p[0] - fin[j].p[0], fin[i].p[1] - fin[j].p[1], fin[i].p[2] - fin[j].p[2]); if (d < 2 * C.R) maxOverlap = Math.max(maxOverlap, 2 * C.R - d); } }
  const outside = fin.filter((b) => Math.abs(b.p[0]) > C.halfW + 0.1 || Math.abs(b.p[2]) > C.halfD + 0.1 || b.p[1] < -0.2).length;
  sim.dispose();
  return { stepMs, maxOverlap, maxY, sleepFrac: asleep / fin.length, outside };
}
res.crane = {};
for (const n of [60, 120, 250, 500]) {
  for (let i = 0; i < 2; i++) runCrane(n, 7000 + i);
  const runs = []; for (let i = 0; i < 10; i++) runs.push(runCrane(n, i + 1));
  const all = runs.flatMap((r) => r.stepMs);
  res.crane[n] = { stepMs: stats(all), perRunTotalMs: stats(runs.map((r) => r.stepMs.reduce((a, b) => a + b, 0))), maxOverlap: Math.max(...runs.map((r) => r.maxOverlap)), maxY: stats(runs.map((r) => r.maxY)), sleepFrac: stats(runs.map((r) => r.sleepFrac)), outside: runs.reduce((a, r) => a + r.outside, 0), raw: { stepMsFirstRun: runs[0].stepMs.map((v) => +v.toFixed(4)) } };
}
res.memEnd = mem(); res.memStart = m0;
mkdirSync("physics/results", { recursive: true });
writeFileSync(out, JSON.stringify(res, null, 1));
const f = (s) => `p50 ${s.p50.toFixed(2)} p95 ${s.p95.toFixed(2)} p99 ${s.p99.toFixed(2)}`;
console.log(`${engine.name}: init ${res.initMs.toFixed(0)} ms | 5-dice throw ${f(res.dice5.throwMs)} ms | settled@${res.dice5.settledStep.p50} steps flat ${(res.dice5.flatFrac.mean * 100).toFixed(0)}% esc ${res.dice5.escaped}`);
for (const n of Object.keys(res.crane)) console.log(`  crane ${n}: step ${f(res.crane[n].stepMs)} ms, overlap ${res.crane[n].maxOverlap.toFixed(3)}, asleep ${(res.crane[n].sleepFrac.mean * 100).toFixed(0)}%`);
