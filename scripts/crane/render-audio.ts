/**
 * GACHA-CRANE demo soundtrack: renders the sound log recorded by a capture run (CraneAudio.log, capture mode) offline with
 * the same synthesis (src/lab/crane/dsp.ts) the lab plays live. The mix is simpler than the live graph (no compressor, a small
 * Schroeder room instead of the convolver), so it is a faithful sketch of what the lab sounds like, not a bit-exact recording.
 *   npx tsx scripts/crane/render-audio.ts <log.json> <out.wav> [seconds]
 */
import { readFileSync, writeFileSync } from "node:fs";
import * as D from "../../src/lab/crane/dsp";
import type { SoundEvent } from "../../src/lab/crane/audio";

const SR = D.SR;
const [, , logPath, outPath, secArg] = process.argv;
const log: SoundEvent[] = JSON.parse(readFileSync(logPath, "utf8"));
const dur = Number(secArg) || Math.ceil(Math.max(...log.map((e) => e.t)) + 3);
const out = new Float32Array(Math.round(dur * SR));
const cache = new Map<string, Float32Array>();
const get = (k: string, f: () => Float32Array) => { let b = cache.get(k); if (!b) { b = f(); cache.set(k, b); } return b; };

function place(b: Float32Array, at: number, gain: number, rate = 1) {
  const s0 = Math.round(at * SR);
  for (let i = 0; ; i++) {
    const src = i * rate; const j = Math.floor(src); if (j + 1 >= b.length) break; const k = s0 + i; if (k >= out.length) break; if (k < 0) continue;
    const f = src - j; out[k] += (b[j] * (1 - f) + b[j + 1] * f) * gain;
  }
}

// ---- one-shots (same mapping as CraneAudio)
let variant = 0;
for (const e of log) {
  const a = e.a ?? 0, b = e.b ?? 0;
  if (e.id === "power") place(get("power", () => D.powerOn()), e.t, 0.5);
  else if (e.id === "endStop") place(get("endStop", () => D.endStop()), e.t, 0.8);
  else if (e.id === "stop") place(get("stop", () => D.motorStop()), e.t, 0.5 + 0.4 * Math.min(1, a));
  else if (e.id === "stick" || e.id === "stickBack") { const soft = e.id === "stickBack"; const v = (variant = (variant + 1) % 3); place(get(`stick${soft}${v}`, () => D.stickClick(9 + v * 5, soft)), e.t, 0.5 + 0.4 * a, 0.96 + 0.08 * a); }
  else if (e.id === "buttonDown") place(get("bd", () => D.buttonDown()), e.t, 1);
  else if (e.id === "buttonUp") place(get("bu", () => D.buttonUp()), e.t, 0.8);
  else if (e.id === "clawOpen") place(get("co", () => D.clawOpen()), e.t, 0.8);
  else if (e.id === "clawClamp") place(get("cc", () => D.clawClamp()), e.t, 1);
  else if (e.id === "capsulePress") place(get("cp", () => D.capsulePress()), e.t, 0.9);
  else if (e.id === "capsuleOpen") place(get("cop", () => D.capsuleOpen()), e.t, 1);
  else if (e.id === "appear") place(get(`ap${a}`, () => D.appear(a)), e.t, 0.9);
  else if (e.id === "coins") place(get(`coins${a}`, () => D.coinPour(a)), e.t + 0.26, 0.9);
  else if (e.id === "tile") place(get("tile", () => D.tileTick()), e.t, 0.8, a || 1);
  else if (e.id.startsWith("hit:")) { const kind = e.id.slice(4) as D.HitKind; const v = b; place(get(`hit${kind}${v}`, () => D.capsuleHit(kind, v)), e.t, 0.2 + 0.8 * a, 0.94 + 0.12 * (1 - a) + (v % 3) * 0.02); }
}

// ---- drones: speed samples held between frames
type Drone = { make: () => Float32Array; level: (e: SoundEvent) => number; lo: number; hi: number; speed: (e: SoundEvent) => number; pick: (e: SoundEvent) => boolean };
const drones: Drone[] = [
  { make: D.gantryXLoop, level: () => 0.5, lo: 0.6, hi: 1.4, speed: (e) => e.a ?? 0, pick: (e) => e.id === "gantry" },
  { make: D.gantryZLoop, level: () => 0.55, lo: 0.6, hi: 1.35, speed: (e) => e.b ?? 0, pick: (e) => e.id === "gantry" },
  { make: D.winchDownLoop, level: () => 0.5, lo: 0.7, hi: 1.25, speed: (e) => ((e.b ?? 0) < 0 ? e.a ?? 0 : 0), pick: (e) => e.id === "winch" },
  { make: D.winchUpLoop, level: (e) => ((e.b ?? 0) >= 2 ? 0.62 : 0.5), lo: 0.75, hi: 1.15, speed: (e) => ((e.b ?? 0) > 0 ? e.a ?? 0 : 0), pick: (e) => e.id === "winch" },
];
for (const d of drones) {
  const ev = log.filter(d.pick).sort((x, y) => x.t - y.t); if (!ev.length) continue; const buf = d.make(); let ei = 0; let s = 0, lvl = 0.5; let phase = Math.random() * buf.length;
  let g = 0, lp = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR; while (ei < ev.length && ev[ei].t <= t) { s = d.speed(ev[ei]); lvl = d.level(ev[ei]); ei++; }
    const tg = s < 0.02 ? 0 : Math.pow(s, 0.65) * lvl; g += (tg - g) * (1 - Math.exp(-1 / (SR * (tg < g ? 0.06 : 0.04))));
    if (g < 1e-4 && s < 0.02) continue;
    const rate = d.lo + (d.hi - d.lo) * s; phase = (phase + rate) % buf.length; const j = Math.floor(phase), f = phase - j; const x = buf[j] * (1 - f) + buf[(j + 1) % buf.length] * f;
    const fc = 700 + 5200 * s * s; const al = 1 - Math.exp((-2 * Math.PI * fc) / SR); lp += al * (x - lp); out[i] += lp * g;
  }
}

// ---- a small room (4 combs + 2 allpass) mixed in, then a gentle limiter
const dry = Float32Array.from(out); const wet = new Float32Array(out.length);
for (const [dl, fb] of [[1557, 0.8], [1617, 0.79], [1491, 0.8], [1422, 0.78]] as const) { const line = new Float32Array(dl); let p = 0; for (let i = 0; i < out.length; i++) { const y = line[p]; line[p] = dry[i] + y * fb; wet[i] += y * 0.25; p = (p + 1) % dl; } }
for (const [dl, g] of [[225, 0.5], [556, 0.5]] as const) { const line = new Float32Array(dl); let p = 0; for (let i = 0; i < out.length; i++) { const y = line[p]; const v = wet[i] + y * g; line[p] = v; wet[i] = y - v * g; p = (p + 1) % dl; } }
let peak = 0; for (let i = 0; i < out.length; i++) { out[i] = dry[i] + wet[i] * 0.22; peak = Math.max(peak, Math.abs(out[i])); }
const norm = peak > 0 ? 0.85 / peak : 1; let clipped = 0;
for (let i = 0; i < out.length; i++) { const v = Math.tanh(out[i] * norm * 1.1) / Math.tanh(1.1); out[i] = v; if (Math.abs(v) > 0.999) clipped++; }
writeFileSync(outPath, D.toWav(out));
console.log(JSON.stringify({ seconds: dur, events: log.length, peakBefore: +peak.toFixed(3), clipped }));
