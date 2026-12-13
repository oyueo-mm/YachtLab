/**
 * GACHA-CRANE sound recipes: plain-JS DSP, no DOM and no Web Audio, so the same code runs in the browser (buffers are made
 * once and played) and in a Node script that renders the demo soundtrack. Nothing is sampled from a recording; every sound is
 * built from physical models of the thing that makes it:
 *  - machine noise: gear teeth (a click train with a little jitter), a motor's harmonic whine, rail rumble, belt buzz;
 *  - struck objects: modal synthesis (a few damped resonances at the object's own frequencies) plus a short contact transient;
 *  - bells and pads: inharmonic bell partials, detuned additive voices, a synthetic room impulse for the tail.
 */
export const SR = 44100;
const TAU = Math.PI * 2;

/**
 * Band-limited (windowed-sinc, Lanczos a=8) rate conversion. Pitch and duration are kept: the same sound at another sample rate.
 * Needed where Web Audio demands the buffer rate equal the context rate (ConvolverNode); plain buffer sources resample on their own.
 */
export function resample(data: Float32Array, from: number, to: number): Float32Array {
  if (from === to || data.length === 0) return data;
  const n = Math.max(1, Math.round((data.length * to) / from)); const out = new Float32Array(n);
  const ratio = from / to; const cut = Math.min(1, to / from); const A = 8; const half = A / cut;
  for (let i = 0; i < n; i++) {
    const c = i * ratio; const lo = Math.max(0, Math.ceil(c - half)), hi = Math.min(data.length - 1, Math.floor(c + half)); let acc = 0, wsum = 0;
    for (let j = lo; j <= hi; j++) {
      const x = (j - c) * cut; if (Math.abs(x) >= A) continue;
      const px = Math.PI * x; const w = x === 0 ? 1 : (Math.sin(px) / px) * (Math.sin(px / A) / (px / A));
      acc += data[j] * w; wsum += w;
    }
    out[i] = wsum !== 0 ? acc / wsum : 0; // dividing by the kernel sum keeps unity gain at the edges and for DC
  }
  return out;
}

export function rng(seed: number) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
export const buf = (sec: number) => new Float32Array(Math.max(1, Math.round(sec * SR)));

/** RBJ biquad, stateful. */
export function biquad(type: "bp" | "lp" | "hp" | "peak", f: number, q: number, gainDb = 0) {
  const w = (TAU * Math.min(f, SR * 0.45)) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = Math.pow(10, gainDb / 40);
  let b0 = 0, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (type === "bp") { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === "lp") { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === "hp") { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
  const B0 = b0 / a0, B1 = b1 / a0, B2 = b2 / a0, A1 = a1 / a0, A2 = a2 / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x: number) => { const y = B0 * x + B1 * x1 + B2 * x2 - A1 * y1 - A2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
export const onePoleLp = (f: number) => { const a = 1 - Math.exp((-TAU * f) / SR); let y = 0; return (x: number) => (y += a * (x - y)); };

export function normalize(b: Float32Array, peak = 0.8) {
  let m = 0; for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(b[i]));
  if (m > 0) { const k = peak / m; for (let i = 0; i < b.length; i++) b[i] *= k; }
  return b;
}
const fadeEnds = (b: Float32Array, inMs = 1, outMs = 6) => { const a = Math.round((inMs / 1000) * SR), z = Math.round((outMs / 1000) * SR); for (let i = 0; i < a && i < b.length; i++) b[i] *= i / a; for (let i = 0; i < z && i < b.length; i++) b[b.length - 1 - i] *= i / z; return b; };
const add = (dst: Float32Array, src: Float32Array, at = 0, gain = 1) => { const o = Math.round(at * SR); for (let i = 0; i < src.length && o + i < dst.length; i++) if (o + i >= 0) dst[o + i] += src[i] * gain; };

/** Damped resonances: [freq, decay seconds (to -60 dB), amplitude]. */
export function modal(modes: readonly (readonly [number, number, number])[], sec: number, seed = 1, strike = 0.0015) {
  const out = buf(sec); const r = rng(seed);
  for (const [f, d, a] of modes) {
    const ph = r() * 0.3, k = Math.log(1000) / (d * SR), w = (TAU * f) / SR; let amp = a;
    for (let i = 0; i < out.length; i++) { out[i] += amp * Math.sin(w * i + ph); amp *= Math.exp(-k); if (amp < 1e-4) break; }
  }
  // a soft strike (a few samples of rise) so a hit is not a click
  const rise = Math.max(2, Math.round(strike * SR)); for (let i = 0; i < rise && i < out.length; i++) out[i] *= i / rise;
  return out;
}
/** Short filtered-noise burst (contact transient). */
export function burst(sec: number, f: number, q: number, seed: number, decay = 0.4, type: "bp" | "hp" | "lp" = "bp") {
  const out = buf(sec); const r = rng(seed); const flt = biquad(type, f, q);
  for (let i = 0; i < out.length; i++) { const t = i / out.length; out[i] = flt(r() * 2 - 1) * Math.pow(1 - t, 1 / Math.max(0.05, decay)); }
  return out;
}
const sine = (sec: number, f0: number, f1: number, decayS: number, amp = 1, atkMs = 1) => {
  const out = buf(sec); let ph = 0; const atk = Math.max(1, Math.round((atkMs / 1000) * SR));
  for (let i = 0; i < out.length; i++) { const t = i / SR, f = f0 * Math.pow(f1 / f0, Math.min(1, t / sec)); ph += (TAU * f) / SR; out[i] = Math.sin(ph) * amp * Math.exp(-t / decayS) * Math.min(1, i / atk); }
  return out;
};

/* ------------------------------------------------------------------------------------------------------------- loops */

/** Seamless loop of `sec` seconds: `gen` fills a buffer with a circular-safe process (called twice, the second pass is kept so filter state wraps). */
function circular(sec: number, gen: (out: Float32Array, pass: number) => void) {
  const n = Math.round(sec * SR); const out = new Float32Array(n); gen(out, 0); out.fill(0); gen(out, 1); return out;
}
/**
 * Drive sound of a gantry axis or a winch: gear teeth, motor whine and rail rumble in one loop.
 *  teeth: tooth clicks per second (integer per loop); whine: motor base frequency; rumble: low noise weight; buzz: belt band.
 * Played with playbackRate (speed) and a gain: pitch and tooth rate rise together, like the real thing.
 */
export function driveLoop(o: { sec: number; teeth: number; whine: number; whineAmp: number; rumble: number; buzz: number; click: number; seed: number }) {
  const n = Math.round(o.sec * SR); const teeth = Math.round(o.teeth * o.sec); const whineCyc = Math.max(1, Math.round(o.whine * o.sec));
  const out = circular(o.sec, (b) => {
    const r = rng(o.seed); const rum = onePoleLp(180), rum2 = onePoleLp(420), buzz = biquad("bp", 1250, 1.3), hiss = biquad("hp", 4200, 0.7);
    // gear teeth: the same tooth meets the same tooth every revolution, so the pattern repeats with a little wear jitter
    const pat = Array.from({ length: teeth }, () => ({ j: (r() - 0.5) * 0.25, a: 0.75 + r() * 0.4, f: 1900 + r() * 900 }));
    const tick = buf(0.012);
    for (let k = 0; k < teeth; k++) {
      const p = pat[k]; const t0 = Math.round(((k + p.j) / teeth) * n); const f = biquad("bp", p.f, 2.2); const th = 160 + (k % 3) * 18;
      for (let i = 0; i < tick.length; i++) { const t = i / SR; const nz = (rng(k * 977 + i + o.seed)() * 2 - 1); tick[i] = (f(nz) * Math.exp(-t / 0.0016) * 0.9 + Math.sin(TAU * th * t) * Math.exp(-t / 0.006) * 0.55) * p.a * o.click; }
      for (let i = 0; i < tick.length; i++) b[(t0 + i + n) % n] += tick[i];
    }
    const wf = whineCyc / o.sec;
    for (let i = 0; i < n; i++) {
      const t = i / SR; const rr = r() * 2 - 1;
      const am = 0.82 + 0.18 * Math.sin(TAU * (teeth / o.sec) * t + 0.7);
      let w = 0; for (let h = 1; h <= 5; h++) w += (Math.sin(TAU * wf * h * t + h * 0.4) * (h === 1 ? 1 : 1 / (h * 0.9))) * (h % 2 ? 1 : 0.55);
      b[i] += w * o.whineAmp * am * 0.5 + (rum(rr) * 3.2 + rum2(r() * 2 - 1) * 1.2) * o.rumble + buzz(r() * 2 - 1) * o.buzz * (0.6 + 0.4 * Math.sin(TAU * (teeth / o.sec) * t)) + hiss(r() * 2 - 1) * 0.012;
    }
  });
  return normalize(out, 0.7);
}
/**
 * Gantry rail drive (GACHA-CRANE-3). The first version (driveLoop) had broadband hiss, a noisy 1.2 kHz "belt" band and sharp tooth clicks, which
 * made a steady grating noise while the stick was held. This one is what a smooth motor on a rail sounds like: a low hum with soft harmonics,
 * a low rumble (noise low-passed at ~200 Hz) and soft wheel thumps at the joints. Nothing above ~1.4 kHz. Played with playbackRate (speed) like before.
 */
export function railLoop(o: { sec: number; hum: number; thumps: number; rumble: number; seed: number; thump?: number }) {
  const n = Math.round(o.sec * SR); const humCyc = Math.max(1, Math.round(o.hum * o.sec)); const wf = humCyc / o.sec; const thumps = Math.max(1, Math.round(o.thumps * o.sec));
  const out = circular(o.sec, (b) => {
    const r = rng(o.seed); const rum = onePoleLp(170), rum2 = onePoleLp(260);
    for (let i = 0; i < n; i++) {
      const t = i / SR; const sw = 1 + 0.06 * Math.sin(TAU * (2 / o.sec) * t); // slow, whole cycles per loop: no jump at the seam
      let w = 0; for (let h = 1; h <= 3; h++) w += Math.sin(TAU * wf * h * t + h * 0.6) / (h * h * 0.9);
      b[i] += w * 0.42 * sw + (rum(r() * 2 - 1) * 2.6 + rum2(r() * 2 - 1) * 1.1) * o.rumble;
    }
    // wheel thumps: a dull knock, evenly spaced with a little wear jitter, at most -14 dB of the hum
    const th = o.thump ?? 0.16; const lp = onePoleLp(900);
    for (let k = 0; k < thumps; k++) {
      const t0 = Math.round(((k + (r() - 0.5) * 0.12) / thumps) * n); const f = 78 + (k % 3) * 9;
      for (let i = 0; i < 700; i++) { const t = i / SR; const v = (Math.sin(TAU * f * t) * Math.exp(-t / 0.009) + lp(r() * 2 - 1) * Math.exp(-t / 0.004) * 0.35) * th; b[(t0 + i + n) % n] += v; }
    }
  });
  return normalize(out, 0.7);
}
export const gantryXLoop = () => railLoop({ sec: 1.4, hum: 128, thumps: 12, rumble: 0.09, seed: 11 });
export const gantryZLoop = () => railLoop({ sec: 1.6, hum: 92, thumps: 8, rumble: 0.12, seed: 23 });
/** The version before GACHA-CRANE-3, kept for comparison in the lab. */
export const gantryXLoopOld = () => driveLoop({ sec: 1.4, teeth: 36, whine: 210, whineAmp: 0.16, rumble: 0.12, buzz: 0.1, click: 0.7, seed: 11 });
export const gantryZLoopOld = () => driveLoop({ sec: 1.6, teeth: 22, whine: 112, whineAmp: 0.2, rumble: 0.2, buzz: 0.12, click: 0.95, seed: 23 });
/** Winch going down: a servo whine with a fine gear patter ("지이이잉"). */
export const winchDownLoop = () => driveLoop({ sec: 1.2, teeth: 20, whine: 560, whineAmp: 0.34, rumble: 0.05, buzz: 0.05, click: 0.25, seed: 31 });
/**
 * Winch-down candidates (GACHA-CRANE-2). 0 is the original servo whine; the others are quieter, lower and more mechanical:
 *  1 기어 모터: a geared motor with a clear tooth rhythm, no high whine.
 *  2 와이어 감김: a wire paying out, with a faint wire/strand buzz and a slow low motor underneath.
 *  3 감속기+와이어: a fine gearbox patter over the wire sound (the middle road).
 * The loops follow the real speed (rate, level and brightness) in audio.ts; candidates 1..3 also get a start click and a stop thunk.
 */
export const WINCH_DOWN_VARIANTS: readonly { label: string; hint: string }[] = [
  { label: "기존", hint: "서보 지이이잉" },
  { label: "A 기어 모터", hint: "낮은 모터와 기어 박자" },
  { label: "B 와이어 감김", hint: "와이어 풀리는 진동" },
  { label: "C 감속기+와이어", hint: "잔잔한 감속기와 와이어" },
];
export function winchDownLoopV(v: number) {
  switch (v) {
    case 1: return driveLoop({ sec: 1.3, teeth: 13, whine: 150, whineAmp: 0.2, rumble: 0.2, buzz: 0.08, click: 0.95, seed: 61 });
    case 2: return driveLoop({ sec: 1.6, teeth: 8, whine: 96, whineAmp: 0.1, rumble: 0.14, buzz: 0.3, click: 0.45, seed: 73 });
    case 3: return driveLoop({ sec: 1.5, teeth: 24, whine: 180, whineAmp: 0.14, rumble: 0.13, buzz: 0.18, click: 0.6, seed: 89 });
    default: return winchDownLoop();
  }
}
/** Winch hauling a load up: slower, heavier, coarse teeth ("드르르르륵"). */
export const winchUpLoop = () => driveLoop({ sec: 1.5, teeth: 15, whine: 88, whineAmp: 0.22, rumble: 0.22, buzz: 0.14, click: 1.1, seed: 47 });

/* ------------------------------------------------------------------------------------------------------- machine one-shots */

/** Power on: a transformer hum climbing in, a relay "딸깍", two lamps catching ("틱"), a soft settle. */
export function powerOn(seed = 3) {
  const out = buf(1.5); const r = rng(seed);
  const hum = biquad("lp", 900, 0.7);
  for (let i = 0; i < out.length; i++) {
    const t = i / SR; const env = Math.min(1, t / 0.45) * (t < 1.0 ? 1 : Math.exp(-(t - 1.0) / 0.18));
    const f = 52 + 70 * Math.min(1, t / 0.5); let w = 0; for (let h = 1; h <= 6; h++) w += Math.sin(TAU * f * h * t) / (h * 1.2);
    out[i] += hum(w + (r() * 2 - 1) * 0.03) * env * 0.38;
    const whine = Math.sin(TAU * (260 + 900 * Math.pow(Math.min(1, t / 0.55), 2)) * t) * 0.08 * Math.min(1, t / 0.4) * (t < 0.6 ? 1 : Math.exp(-(t - 0.6) / 0.05));
    out[i] += whine;
  }
  add(out, relayClick(seed + 1), 0.42, 0.9); add(out, lampTick(seed + 2), 0.62, 0.5); add(out, lampTick(seed + 3), 0.74, 0.7); add(out, lampTick(seed + 4), 0.8, 0.45);
  return normalize(fadeEnds(out, 8, 60), 0.72);
}
export function relayClick(seed = 5) {
  const o = modal([[880, 0.03, 0.5], [2300, 0.018, 0.55], [4100, 0.012, 0.3], [260, 0.045, 0.5]], 0.14, seed, 0.0003);
  add(o, burst(0.012, 3200, 1.2, seed, 0.3), 0, 0.8); return o;
}
export function lampTick(seed = 7) { const o = modal([[3400, 0.02, 0.5], [5200, 0.012, 0.3]], 0.06, seed, 0.0002); add(o, burst(0.006, 6000, 0.9, seed, 0.3, "hp"), 0, 0.4); return o; }
/** Microswitch of the joystick. `soft` = the return to centre. */
export function stickClick(seed = 9, soft = false) {
  const o = modal([[1250, 0.028, 0.45], [2600, 0.02, 0.5], [4300, 0.012, 0.25], [420, 0.04, 0.5 * (soft ? 0.6 : 1)]], 0.12, seed, 0.0002);
  add(o, burst(0.01, 2800, 1.3, seed, 0.3), 0, soft ? 0.35 : 0.7); return normalize(fadeEnds(o, 0.3, 20), soft ? 0.34 : 0.55);
}
/** Big arcade button going down: a heavy "탁!" - a low body thump, the cap hitting its seat, a plastic tick. */
export function buttonDown(seed = 13) {
  const o = buf(0.24);
  add(o, sine(0.2, 150, 52, 0.045, 1.0, 0.6), 0, 1); add(o, modal([[310, 0.05, 0.6], [740, 0.03, 0.45], [1500, 0.022, 0.3]], 0.2, seed, 0.0003), 0, 0.8);
  add(o, burst(0.02, 1700, 0.9, seed, 0.3), 0.001, 0.9); add(o, burst(0.05, 380, 0.8, seed + 1, 0.35, "lp"), 0, 0.6);
  return normalize(fadeEnds(o, 0.3, 30), 0.85);
}
/** Spring return: "톡". */
export function buttonUp(seed = 15) {
  const o = modal([[880, 0.03, 0.5], [1900, 0.022, 0.5], [3100, 0.012, 0.25]], 0.12, seed, 0.0003); add(o, burst(0.01, 2400, 1.1, seed, 0.3), 0, 0.6); add(o, sine(0.05, 220, 150, 0.02, 0.4), 0, 1);
  return normalize(fadeEnds(o, 0.3, 20), 0.5);
}
/** Claw fingers opening: a short run of ratchet clicks and a soft servo chirp. */
export function clawOpen(seed = 17) {
  const o = buf(0.5);
  for (let k = 0; k < 7; k++) add(o, stickClick(seed + k), 0.02 + k * 0.045 + (k * k) * 0.0012, 0.34);
  const ch = buf(0.3); const w = biquad("bp", 1700, 2); const r = rng(seed); for (let i = 0; i < ch.length; i++) { const t = i / SR; ch[i] = w(Math.sin(TAU * (420 + 520 * t / 0.3) * t) * 0.5 + (r() - 0.5) * 0.1) * Math.sin(Math.PI * i / ch.length); }
  add(o, ch, 0.0, 0.5); return normalize(fadeEnds(o, 1, 30), 0.5);
}
/** The claw shutting on a capsule: "철컥!" steel clack, a clunk of the linkage, and a smaller second tap as the fingers seat. */
export function clawClamp(seed = 19) {
  const o = buf(0.55);
  add(o, modal([[1180, 0.06, 0.8], [2870, 0.045, 0.7], [4650, 0.03, 0.45], [6700, 0.018, 0.25], [210, 0.1, 0.9], [540, 0.07, 0.5]], 0.5, seed, 0.0003), 0, 1);
  add(o, burst(0.02, 2600, 0.9, seed, 0.3), 0, 1); add(o, sine(0.09, 130, 70, 0.03, 0.9), 0, 0.8);
  add(o, modal([[1500, 0.035, 0.7], [3400, 0.025, 0.5], [320, 0.05, 0.5]], 0.2, seed + 2, 0.0003), 0.115, 0.55); add(o, burst(0.01, 3000, 1, seed + 3, 0.3), 0.115, 0.5);
  return normalize(fadeEnds(o, 0.3, 40), 0.9);
}
/** Gantry stopping: "드륵" slowing teeth, then a "딱" as the brake takes. */
export function motorStop(seed = 21) {
  const o = buf(0.4);
  for (let k = 0; k < 6; k++) add(o, stickClick(seed + k), 0.01 + (k * (k + 3)) * 0.0085, 0.5 - k * 0.04);
  add(o, modal([[640, 0.04, 0.8], [1500, 0.03, 0.5], [210, 0.06, 0.7]], 0.2, seed + 9, 0.0004), 0.255, 0.7); add(o, burst(0.012, 2200, 1, seed + 9, 0.3), 0.255, 0.7);
  return normalize(fadeEnds(o, 0.3, 40), 0.55);
}
/** Winch starting down: the brake lets go ("딸깍"), then the motor spins up for a moment. */
export function winchStart(seed = 41) {
  const o = buf(0.5);
  add(o, modal([[320, 0.05, 0.8], [900, 0.03, 0.5], [2100, 0.02, 0.3]], 0.2, seed, 0.0004), 0, 0.8); add(o, burst(0.01, 1800, 1, seed, 0.3), 0, 0.5);
  const lp = biquad("lp", 1400, 0.7); const r = rng(seed + 1);
  for (let i = 0; i < o.length; i++) { const t = i / SR - 0.05; if (t < 0) continue; const f = 70 + 90 * Math.min(1, t / 0.3); const env = Math.min(1, t / 0.08) * Math.exp(-Math.max(0, t - 0.18) / 0.08);
    o[i] += lp(Math.sin(TAU * f * t) * 0.5 + (r() * 2 - 1) * 0.25) * env * 0.5; }
  return normalize(fadeEnds(o, 0.5, 60), 0.5);
}
/** Winch arriving: the motor spins down and the load comes to rest with a small dull knock. */
export function winchEnd(seed = 43) {
  const o = buf(0.55); const lp = biquad("lp", 1100, 0.7); const r = rng(seed);
  for (let i = 0; i < Math.round(0.3 * SR); i++) { const t = i / SR; const f = 150 - 85 * (t / 0.3); const env = Math.exp(-t / 0.12); o[i] += lp(Math.sin(TAU * f * t) * 0.5 + (r() * 2 - 1) * 0.25) * env * 0.5; }
  add(o, modal([[150, 0.07, 0.9], [410, 0.04, 0.5]], 0.25, seed, 0.0006), 0.28, 0.8); add(o, burst(0.012, 700, 0.9, seed, 0.3), 0.28, 0.4);
  return normalize(fadeEnds(o, 0.5, 80), 0.5);
}
/** Hitting the end of a rail: a dull metal knock, no ring. */
export function endStop(seed = 23) { const o = modal([[190, 0.06, 0.9], [520, 0.04, 0.5], [1300, 0.025, 0.3]], 0.2, seed, 0.0005); add(o, burst(0.015, 900, 0.8, seed, 0.3), 0, 0.5); return normalize(fadeEnds(o, 0.3, 30), 0.6); }

/* ------------------------------------------------------------------------------------------------------------ capsules */

export type HitKind = "capsule" | "floor" | "wall" | "ramp" | "tray" | "claw";
/** A hollow plastic ball meeting something. Variants differ in tuning, like different takes. */
export function capsuleHit(kind: HitKind, variant: number) {
  const r = rng(100 + variant * 7 + kind.length); const k = 0.9 + r() * 0.24; const shell = 0.9 + (variant % 4) * 0.06;
  const shellModes: [number, number, number][] = [[900 * shell * k, 0.05, 0.6], [1380 * shell * k, 0.04, 0.5], [2080 * shell * k, 0.03, 0.35], [3150 * shell * k, 0.02, 0.2]];
  let o: Float32Array;
  if (kind === "floor") { // on felt: a soft "도독" - a low thud and the shell barely speaking
    o = modal([[130 * k, 0.07, 1], [310 * k, 0.05, 0.5], ...shellModes.map(([f, d, a]) => [f * 0.9, d * 0.6, a * 0.4] as [number, number, number])], 0.22, variant, 0.001);
    add(o, burst(0.04, 420, 0.8, variant, 0.3, "lp"), 0, 0.6);
  } else if (kind === "ramp" || kind === "tray") { // plastic on metal: brighter, a short ring from the panel
    o = modal([...shellModes, [kind === "tray" ? 760 * k : 540 * k, 0.12, 0.5], [kind === "tray" ? 1950 * k : 1450 * k, 0.09, 0.35], [160 * k, 0.07, 0.7]], 0.4, variant, 0.0006);
    add(o, burst(0.012, 3000, 1, variant, 0.3), 0, 0.6);
  } else { // capsule on capsule / wall / claw: "달그락" - two shells clicking
    o = modal([...shellModes, [2400 * k, 0.025, 0.3], [180 * k, 0.05, 0.5]], 0.25, variant, 0.0005); add(o, burst(0.01, 2600, 1, variant, 0.3), 0, 0.7);
  }
  return normalize(fadeEnds(o, 0.3, 25), 0.7);
}
/** Capsule pressed in the reveal: a hard little "딱". */
export function capsulePress(seed = 25) { const o = modal([[1050, 0.03, 0.7], [2200, 0.02, 0.4], [330, 0.04, 0.6]], 0.14, seed, 0.0004); add(o, burst(0.01, 2000, 1, seed, 0.3), 0, 0.7); return normalize(fadeEnds(o, 0.3, 20), 0.7); }
/** Capsule opening: "뽁!" - a pitch-glided pop out of the air pressure and the two shells' snap. */
export function capsuleOpen(seed = 27) {
  const o = buf(0.5);
  add(o, sine(0.12, 300, 1250, 0.03, 1, 0.5), 0, 1); add(o, burst(0.03, 1500, 0.7, seed, 0.2), 0, 0.5); add(o, burst(0.15, 5200, 0.6, seed + 1, 0.5, "hp"), 0.004, 0.18);
  add(o, modal([[820, 0.05, 0.5], [1500, 0.04, 0.4], [2500, 0.03, 0.3]], 0.25, seed, 0.0003), 0.02, 0.45);
  add(o, capsuleHit("capsule", 2), 0.1, 0.35); add(o, capsuleHit("floor", 5), 0.2, 0.3);
  return normalize(fadeEnds(o, 0.3, 40), 0.85);
}

/** The delivered capsule rushing to the screen (GACHA-CRANE-6): a rising band of air that swells, peaks as the capsule arrives and thins out, "솨아아악". */
export function whoosh(seed = 61, sec = 1.1) {
  const o = buf(sec); const r = rng(seed); let f1 = 0, f2 = 0;
  const lp = onePoleLp(5200); const sub = onePoleLp(140);
  for (let i = 0; i < o.length; i++) {
    const t = i / o.length, e = Math.pow(Math.sin(Math.min(1, t / 0.78) * Math.PI * 0.5), 2.2) * (t < 0.78 ? 1 : Math.pow(1 - (t - 0.78) / 0.22, 1.6));
    const fc = 260 + 3300 * t * t; const w = (TAU * fc) / SR; const q = 0.35; const n = r() * 2 - 1;
    // a state-variable band-pass swept with time
    f1 += w * 2 * (n - f2 - q * f1 * 0.8) * 0.5; f2 += w * f1 * 0.5; f1 = Math.max(-4, Math.min(4, f1));
    o[i] = (lp(f1 * 0.9) * 0.85 + sub(n) * 1.6 * (1 - t)) * e;
  }
  return normalize(fadeEnds(o, 18, 60), 0.62);
}

/* ------------------------------------------------------------------------------------------------------- reveal & rewards */

const bell = (f: number, sec: number, amp = 1, bright = 1) => modal([[f, sec, amp], [f * 2.76, sec * 0.6, 0.38 * bright], [f * 5.4, sec * 0.35, 0.2 * bright], [f * 8.93, sec * 0.2, 0.1 * bright], [f * 1.005, sec * 1.1, 0.35]], sec * 1.1, Math.round(f), 0.002);
const noteHz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
/** Detuned additive voice with a slow-ish attack: a pad / brass-like body. */
function pad(f: number, sec: number, atk: number, rel: number, bright: number, amp = 1) {
  const out = buf(sec); const lp = biquad("lp", 900 + 2600 * bright, 0.7);
  for (let i = 0; i < out.length; i++) {
    const t = i / SR; const env = Math.min(1, t / atk) * Math.min(1, (sec - t) / rel); let w = 0;
    for (const d of [-0.004, 0, 0.004]) for (let h = 1; h <= 8; h++) w += Math.sin(TAU * f * (1 + d) * h * t + h) / (h * (h % 2 ? 1 : 1.7));
    out[i] = lp(w) * env * amp * 0.16;
  }
  return out;
}
/** What an item sounds like arriving, by rank: 0 common ... 4 mythic. Differences are in the sounds themselves, not just length or loudness. */
export function appear(rank: number) {
  const r = Math.max(0, Math.min(4, Math.round(rank)));
  if (r === 0) { const o = buf(0.9); add(o, bell(noteHz(76), 0.45, 0.8, 0.5), 0, 1); add(o, bell(noteHz(80), 0.5, 0.7, 0.5), 0.09, 1); return normalize(fadeEnds(o, 1, 80), 0.6); }
  if (r === 1) { const o = buf(1.6); add(o, bell(noteHz(79), 1.0, 0.9, 1.1), 0, 1); add(o, bell(noteHz(86), 0.8, 0.45, 1.3), 0.11, 1); add(o, burst(0.5, 7000, 0.6, 3, 0.5, "hp"), 0.03, 0.12); return normalize(fadeEnds(o, 1, 120), 0.65); }
  if (r === 2) {
    const o = buf(2.3); [72, 76, 79, 84].forEach((n, i) => add(o, bell(noteHz(n), 1.1, 0.8, 1.1), i * 0.1, 1));
    add(o, pad(noteHz(60), 2.0, 0.35, 1.0, 0.4, 0.8), 0.1, 1); add(o, burst(0.7, 6500, 0.6, 5, 0.5, "hp"), 0.3, 0.14); return normalize(fadeEnds(o, 1, 200), 0.7);
  }
  if (r === 3) {
    const o = buf(3.2); add(o, pad(noteHz(48), 3.0, 0.55, 1.2, 0.8, 1.1), 0, 1); add(o, pad(noteHz(55), 3.0, 0.6, 1.2, 0.8, 0.8), 0, 1); add(o, pad(noteHz(64), 2.8, 0.6, 1.1, 0.9, 0.7), 0.1, 1);
    [72, 79, 84, 88, 91].forEach((n, i) => add(o, bell(noteHz(n), 1.4, 0.7, 1.2), 0.5 + i * 0.09, 1)); add(o, sine(0.5, 50, 34, 0.18, 0.9, 5), 0.5, 0.7);
    add(o, burst(1.0, 7500, 0.6, 7, 0.5, "hp"), 0.55, 0.12); return normalize(fadeEnds(o, 1, 300), 0.78);
  }
  const o = buf(4.4); // mythic: a sub swell, a wide pad with formant-like movement, a bell cascade
  add(o, sine(1.6, 38, 64, 1.1, 0.9, 400), 0, 0.7); add(o, pad(noteHz(43), 4.0, 0.9, 1.6, 0.9, 1.2), 0, 1); add(o, pad(noteHz(50), 4.0, 1.0, 1.6, 1.0, 0.9), 0.1, 1); add(o, pad(noteHz(59), 3.8, 1.1, 1.5, 1.0, 0.8), 0.2, 1);
  [67, 71, 74, 79, 83, 86, 91].forEach((n, i) => add(o, bell(noteHz(n), 1.8, 0.7, 1.3), 1.0 + i * 0.1, 1)); add(o, sine(0.3, 52, 30, 0.12, 1, 3), 1.0, 0.9);
  add(o, burst(1.8, 8000, 0.5, 9, 0.6, "hp"), 1.0, 0.12); return normalize(fadeEnds(o, 1, 500), 0.8);
}
/** Duplicate refund: "차르르륵" - a pour of coins, dense then thinning, then one last settle. */
export function coinPour(coins: number, seed = 31) {
  const sec = 1.5; const o = buf(sec); const r = rng(seed); const n = Math.min(46, 14 + Math.round(coins / 18));
  for (let i = 0; i < n; i++) {
    const u = i / n; const at = 0.55 * Math.pow(u, 0.85) + r() * 0.05; const f = (2700 + r() * 1900); const d = 0.05 + r() * 0.07;
    const c = modal([[f, d, 0.7], [f * 1.51, d * 0.8, 0.45], [f * 2.33, d * 0.5, 0.3], [f * 0.5, d * 1.2, 0.2]], 0.28, i * 13 + seed, 0.0003); add(o, c, at, 0.3 + r() * 0.35);
    if (r() < 0.4) add(o, burst(0.008, 5000, 1, i, 0.3, "hp"), at, 0.2);
  }
  add(o, modal([[3400, 0.18, 0.7], [5100, 0.12, 0.4], [1700, 0.2, 0.3]], 0.7, 91, 0.0003), 0.78, 0.5);
  return normalize(fadeEnds(o, 0.5, 120), 0.72);
}
/** A small room: exponentially decaying noise with a slow high-frequency roll-off (for the reward tail). */
export function roomImpulse(sec = 1.1, seed = 77) {
  const n = Math.round(sec * SR); const out = new Float32Array(n); const r = rng(seed); const lp = onePoleLp(5200); let y = 0;
  for (let i = 0; i < n; i++) { const t = i / SR; const w = (r() * 2 - 1) * Math.exp(-t / 0.28); y = lp(w); out[i] = y * (1 - Math.exp(-t / 0.004)); }
  return normalize(out, 0.5);
}
export const tileTick = (seed = 33) => { const o = modal([[1500, 0.02, 0.6], [2900, 0.014, 0.4]], 0.08, seed, 0.0003); return normalize(fadeEnds(o, 0.3, 15), 0.35); };

/** Wav encoder for the demo soundtrack (Node only). */
export function toWav(ch: Float32Array, sr = SR): Uint8Array {
  const n = ch.length; const out = new Uint8Array(44 + n * 2); const dv = new DataView(out.buffer);
  const wr = (o: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  wr(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); wr(8, "WAVE"); wr(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); wr(36, "data"); dv.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, ch[i])) * 32767, true);
  return out;
}
