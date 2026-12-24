/**
 * GACHA-CRANE sound runtime.
 *
 * The sounds are recordings (`samples.ts`, all CC0: docs/operations/DRAW-SOUND-1.md); `dsp.ts` still synthesises every one of
 * them for when the files cannot be loaded. This file only plays them: the four machine drones are seamless loops whose rate,
 * gain and brightness follow the real speed of the part, an item's arrival is started so that its chord lands as the item
 * settles, and everything runs into the game's shared mixer so the sound settings (volume, mute, effects off) apply as
 * everywhere else.
 */
import { SFX_HEADROOM, mixInput, sharedAudio, unlockAudio, volumeCurve } from "../../sound";
import { getSettings, sfxAudible, subscribeSettings } from "../../settings";
import * as D from "./dsp";
import { loadSamples, sampleClip, samplesPending, sampleState } from "./samples";

export type SoundId =
  | "power" | "stick" | "stickBack" | "gantryX" | "gantryZ" | "stop" | "endStop" | "buttonDown" | "buttonUp" | "clawOpen" | "winchDown" | "clawClamp" | "winchUp"
  | "hitCapsule" | "hitChute" | "hitTray" | "shell" | "capsulePress" | "approach" | "capsuleOpen" | "appear0" | "appear1" | "appear2" | "appear3" | "appear4" | "coins" | "tile";

/** The list the lab shows for auditioning one sound at a time. `loop` ones are held while the button is down. */
export const SOUND_LIST: readonly { id: SoundId; label: string; hint: string; loop?: boolean }[] = [
  { id: "power", label: "동전 넣고 켜짐", hint: "짤랑 · 딸깍" },
  { id: "stick", label: "조이스틱", hint: "딸깍" },
  { id: "gantryX", label: "좌우 이동", hint: "드르르르륵", loop: true },
  { id: "gantryZ", label: "앞뒤 이동", hint: "드르르르륵", loop: true },
  { id: "stop", label: "정지", hint: "드륵 · 딱" },
  { id: "buttonDown", label: "버튼 누름", hint: "탁!" },
  { id: "buttonUp", label: "버튼 복귀", hint: "톡" },
  { id: "winchDown", label: "하강", hint: "지이이잉", loop: true },
  { id: "clawClamp", label: "집기", hint: "철컥!" },
  { id: "winchUp", label: "상승", hint: "드르르륵", loop: true },
  { id: "hitCapsule", label: "캡슐 부딪힘", hint: "달그락" },
  { id: "hitChute", label: "배출구 낙하", hint: "통! 토도독" },
  { id: "approach", label: "캡슐이 화면으로", hint: "솨아아악" },
  { id: "capsulePress", label: "캡슐 누름", hint: "딱" },
  { id: "capsuleOpen", label: "캡슐 열림", hint: "뽁!" },
  { id: "shell", label: "껍데기 떨어짐", hint: "톡, 토독" },
  { id: "appear0", label: "등장 · 일반", hint: "피아노 두 음" },
  { id: "appear1", label: "등장 · 고급", hint: "피아노와 바이올린" },
  { id: "appear2", label: "등장 · 영웅", hint: "달려 올라가 화음" },
  { id: "appear3", label: "등장 · 전설", hint: "현악 고조 뒤 금관·팀파니" },
  { id: "appear4", label: "등장 · 신화", hint: "오케스트라 전체, 긴 여운" },
  { id: "coins", label: "중복 환급", hint: "차르르륵" },
];

/** Gantry drive smoothing (GACHA-CRANE-3): slow gain and pitch ramps so a quick stick tap or a reversal never chirps, and no brightness above 2.2 kHz. */
const GANTRY_SOFT = { maxHz: 2200, attack: 0.09, release: 0.16, pitch: 0.12, curve: 0.85 };
type Loop = { src: AudioBufferSourceNode; gain: GainNode; lp: BiquadFilterNode; quietSince: number } | null;
export type SoundEvent = { t: number; id: string; a?: number; b?: number; c?: number };

/**
 * GACHA-CRANE-6 voice budget: which one-shot sounds may start now. Sounds that bunch up (a flick of the claw sets off a dozen capsule contacts in one frame)
 * used to all play and smear into one lump. Rules, none of which lowers the overall volume or removes a sound type: the same sound key is spaced out
 * (hits much more than clicks), at most a few hit voices overlap (the loudest wins the slot), and when many voices are alive only the clearly audible start.
 */
export class VoiceGate {
  private last = new Map<string, number>();
  private hits: { until: number; gain: number }[] = [];
  private live = 0;
  static readonly HIT_VOICES = 4; static readonly MAX_VOICES = 24;
  /** `gap` ms between two starts of the same key. */
  allow(key: string, gain: number, now: number, gap = 0): boolean {
    if (gap > 0) { const l = this.last.get(key); if (l !== undefined && now - l < gap) return false; }
    if (this.live >= VoiceGate.MAX_VOICES && gain < 0.35) return false;
    if (key.startsWith("hit-")) {
      this.hits = this.hits.filter((h) => h.until > now);
      if (this.hits.length >= VoiceGate.HIT_VOICES) { const q = this.hits.reduce((a, b) => (b.gain < a.gain ? b : a)); if (gain <= q.gain) return false; this.hits.splice(this.hits.indexOf(q), 1); }
      this.hits.push({ until: now + 180, gain });
    }
    this.last.set(key, now); return true;
  }
  started() { this.live++; } ended() { this.live = Math.max(0, this.live - 1); }
  reset() { this.last.clear(); this.hits = []; this.live = 0; }
}

export class CraneAudio {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private dry: GainNode | null = null;
  private send: GainNode | null = null;
  private cache = new Map<string, AudioBuffer>();
  private loops: Record<"x" | "z" | "down" | "up", Loop> = { x: null, z: null, down: null, up: null };
  /** Every one-shot still sounding, with its gain so it can be faded instead of cut. */
  private sources = new Map<AudioBufferSourceNode, GainNode>();
  private arrival: AudioBufferSourceNode | null = null;
  private unsub: (() => void) | null = null;
  private variant = 0; private lastHit = 0; private lastClick = 0;
  private winchState = { s: 0, dir: 0, heavy: false };
  /** Which winch-down sound is used: 0 the original, 1..3 the GACHA-CRANE-2 candidates; 1 (A, 기어 모터) is the OWNER's final choice (GACHA-CRANE-3). */
  private downV = 1; private downActive = false;
  get winchDownVariant() { return this.downV; }
  set winchDownVariant(v: number) {
    const n = Math.max(0, Math.min(D.WINCH_DOWN_VARIANTS.length - 1, Math.round(v))); if (n === this.downV) return;
    this.downV = n; this.stopLoop("down"); this.downActive = false;
  }
  /** Every trigger, with time: the demo soundtrack is rendered from this log offline. */
  readonly log: SoundEvent[] = [];
  /** Time source for the log (capture mode replaces it with simulated time). */
  clock: () => number = () => performance.now() / 1000;
  /** Capture mode: also log the continuous drive speeds every frame, so the demo soundtrack can be rendered offline. */
  record = false;
  /** Master trim of the lab (0..1) on top of the game volume. */
  mix = 1;
  /** Set once the audio graph could not be built or a sound failed: the machine goes on silently and the panel shows the reason. */
  failure: string | null = null;
  onFailure: ((message: string) => void) | null = null;
  /** Diagnostics for tests and support. */
  get state() { return { failure: this.failure, contextRate: this.ctx?.sampleRate ?? null, bufferRate: D.SR, convolverRate: this.convolverRate, samples: sampleState() }; }
  private convolverRate: number | null = null;
  private fail(e: unknown) {
    if (this.failure) return;
    this.failure = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    console.error("[crane-audio]", e);
    try { this.silence(); this.teardownGraph(); } catch { /* ignore */ }
    this.onFailure?.(this.failure);
  }

  private note(id: string, a?: number, b?: number, c?: number) { if (this.log.length < 20000) this.log.push({ t: this.clock(), id, a, b, c }); }

  /** Fetch and decode the recordings ahead of the first draw. Needs no gesture. With effects off nothing is downloaded; the first sound after they are turned on asks for them. */
  prepare() { if (sfxAudible(getSettings())) void loadSamples(); }
  /** Call from a user gesture. Safe to call repeatedly. */
  unlock() {
    unlockAudio();
    this.failure = null;
    this.build();
  }

  private build() {
    if (this.failure) return null;
    try { return this.buildGraph(); } catch (e) { this.fail(e); return null; }
  }
  private buildGraph() {
    const ctx = sharedAudio();
    if (!ctx) return null;
    if (this.ctx === ctx && this.out) return ctx;
    this.teardownGraph();
    if (this.ctx !== ctx) this.cache.clear();
    this.ctx = ctx;
    const out = ctx.createGain(); const dry = ctx.createGain(); const send = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 3.2; comp.attack.value = 0.004; comp.release.value = 0.18;
    const verb = ctx.createConvolver(); verb.buffer = this.convolverBuffer(ctx, D.roomImpulse());
    const wet = ctx.createGain(); wet.gain.value = 0.5;
    // a fast brick-wall after the soft compressor: no peak can clip, however many sounds meet
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
    dry.connect(comp); send.connect(verb); verb.connect(wet); wet.connect(comp); comp.connect(lim); lim.connect(out);
    out.connect(mixInput() ?? ctx.destination);
    this.out = out; this.dry = dry; this.send = send;
    this.applyVolume();
    this.unsub?.(); this.unsub = subscribeSettings(() => this.applyVolume());
    return ctx;
  }

  private applyVolume() {
    if (!this.out || !this.ctx) return;
    const s = getSettings(); const g = sfxAudible(s) ? volumeCurve(s.volume) * SFX_HEADROOM * this.mix : 0;
    this.out.gain.setTargetAtTime(g, this.ctx.currentTime, 0.02);
  }

  /** ConvolverNode only accepts a buffer at the context's own rate (44.1 kHz synthesis vs a 48 kHz / 96 kHz device): convert it, same pitch and length. */
  private convolverBuffer(ctx: AudioContext, data: Float32Array) {
    const rate = ctx.sampleRate; const conv = D.resample(data, D.SR, rate);
    const b = ctx.createBuffer(1, conv.length, rate); b.copyToChannel(new Float32Array(conv), 0); this.convolverRate = rate; return b;
  }
  private toBuffer(ctx: AudioContext, key: string, data: Float32Array) {
    const b = ctx.createBuffer(1, data.length, D.SR); b.copyToChannel(new Float32Array(data), 0); this.cache.set(key, b); return b;
  }
  private get(key: string, make: () => Float32Array) {
    const hit = this.cache.get(key); if (hit) return hit;
    return this.ctx ? this.toBuffer(this.ctx, key, make()) : null;
  }

  private gate = new VoiceGate();
  private shot(key: string, make: () => Float32Array, gain = 1, rate = 1, reverb = 0.12, pan = 0, gap = 0) {
    if (!this.gate.allow(key.replace(/-\d+$/, ""), gain, performance.now(), gap)) return;
    try { this.shotNow(key, make, gain, rate, reverb, pan); } catch (e) { this.fail(e); }
  }
  private shotNow(key: string, make: () => Float32Array, gain: number, rate: number, reverb: number, pan: number, from = 0): AudioBufferSourceNode | null {
    const ctx = this.build(); if (!ctx || !this.dry || !this.send || !sfxAudible(getSettings())) return null;
    if (this.waiting()) return null;
    const clip = sampleClip(key); const b = clip?.buffer ?? this.get(key, make); if (!b) return null;
    const src = ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = from > 0 ? 0 : gain; if (from > 0) g.gain.setTargetAtTime(gain, ctx.currentTime, 0.02); // entering in the middle: no click
    let node: AudioNode = g; src.connect(g);
    if (pan && "createStereoPanner" in ctx) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); node = p; }
    node.connect(this.dry);
    if (reverb > 0) { const s = ctx.createGain(); s.gain.value = reverb; node.connect(s); s.connect(this.send); }
    this.gate.started(); this.sources.set(src, g); src.onended = () => { this.gate.ended(); this.sources.delete(src); try { src.disconnect(); g.disconnect(); } catch { /* gone */ } };
    if (from > 0) src.start(0, from); else src.start();
    return src;
  }
  /** The recordings are on their way: stay quiet for a moment rather than change sets in the middle of a draw (SAMPLE_WAIT_MS, then the synthesised set plays). */
  private waiting() { if (sampleState() === "idle") this.prepare(); return samplesPending(); }
  /** Fade a sound out over a few hundredths of a second (a cut-off chord clicks). */
  private fade(src: AudioBufferSourceNode, seconds = 0.03) {
    const g = this.sources.get(src); const t = this.ctx?.currentTime ?? 0; this.sources.delete(src);
    try { g?.gain.cancelScheduledValues(t); g?.gain.setTargetAtTime(0, t, seconds); src.stop(t + seconds * 5); } catch { /* ended */ }
  }

  private loopFor(which: "x" | "z" | "down" | "up", make: () => Float32Array) {
    try { return this.loopNow(which, make); } catch (e) { this.fail(e); return null; }
  }
  private loopNow(which: "x" | "z" | "down" | "up", make: () => Float32Array) {
    let L = this.loops[which]; if (L) return L;
    const ctx = this.build(); if (!ctx || !this.dry) return null;
    if (this.waiting()) return null;
    const recorded = which !== "down" || this.downV === 1 ? sampleClip(`loop-${which}`)?.buffer : undefined; // the lab's other winch candidates stay as they were
    const b = recorded ?? this.get(which === "down" ? `loop-down${this.downV}` : `loop-${which}`, make); if (!b) return null;
    const src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900; lp.Q.value = 0.6;
    const gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(lp); lp.connect(gain); gain.connect(this.dry);
    src.start(0, Math.random() * b.duration);
    L = { src, gain, lp, quietSince: ctx.currentTime }; this.loops[which] = L; return L;
  }
  /** speed 0..1 drives pitch (playbackRate), level and brightness together, like a real motor. */
  private drive(which: "x" | "z" | "down" | "up", make: () => Float32Array, speed: number, level: number, lo = 0.55, hi = 1.35, soft?: { maxHz: number; attack: number; release: number; pitch: number; curve: number }) {
    const ctx = this.ctx; const L = which && this.loops[which];
    if (speed < 0.02 && !L) return;
    const l = this.loopFor(which, make); if (!l || !ctx) return;
    const s = Math.max(0, Math.min(1, speed)); const t = ctx.currentTime;
    const T = soft ?? { maxHz: 5900, attack: 0.04, release: 0.06, pitch: 0.05, curve: 0.65 };
    l.gain.gain.setTargetAtTime(s < 0.02 ? 0 : Math.pow(s, T.curve) * level, t, s < 0.02 ? T.release : T.attack);
    l.src.playbackRate.setTargetAtTime(lo + (hi - lo) * s, t, T.pitch);
    l.lp.frequency.setTargetAtTime(700 + (T.maxHz - 700) * s * s, t, T.pitch);
    if (s < 0.02) { if (t - l.quietSince > 0.6) this.stopLoop(which); } else l.quietSince = t;
  }
  private stopLoop(which: "x" | "z" | "down" | "up") {
    const L = this.loops[which]; if (!L) return; this.loops[which] = null;
    try { L.gain.gain.cancelScheduledValues(0); L.gain.gain.value = 0; L.src.stop(); L.src.disconnect(); L.gain.disconnect(); L.lp.disconnect(); } catch { /* already stopped */ }
  }

  /* ------------------------------------------------------------------------------------------------ the engine's hooks */
  power() { this.note("power"); this.shot("power", () => D.powerOn(), 0.5, 1, 0.2); }
  gantry(sx: number, sz: number) {
    this.drive("x", D.gantryXLoop, sx, sampleClip("loop-x") ? 0.56 : 0.46, 0.8, 1.2, GANTRY_SOFT);
    this.drive("z", D.gantryZLoop, sz, sampleClip("loop-z") ? 0.56 : 0.5, 0.8, 1.2, GANTRY_SOFT);
    if (this.record) this.note("gantry", sx, sz);
  }
  endStop() { this.note("endStop"); this.shot("endStop", () => D.endStop(), 0.8, 1, 0.1); }
  motorStop(s: number) { this.note("stop", s); this.shot("stop", () => D.motorStop(), 0.5 + 0.4 * Math.min(1, s), 1, 0.08); }
  stickClick(k: number, soft = false) { this.note(soft ? "stickBack" : "stick", k); const v = (this.variant = (this.variant + 1) % 3); this.shot(`stick${soft ? "S" : ""}${v}`, () => D.stickClick(9 + v * 5, soft), 0.5 + 0.4 * k, 0.96 + 0.08 * k, 0.04); }
  button(down: boolean) { this.note(down ? "buttonDown" : "buttonUp"); if (down) this.shot("buttonDown", () => D.buttonDown(), 1, 1, 0.14); else this.shot("buttonUp", () => D.buttonUp(), 0.8, 1, 0.08); }
  clawOpen() { this.note("clawOpen"); this.shot("clawOpen", () => D.clawOpen(), 0.8, 1, 0.1); }
  clawClamp() { this.note("clawClamp"); this.stopLoop("down"); this.downActive = false; this.shot("clawClamp", () => D.clawClamp(), 1, 1, 0.14); }
  /** s: 0..1 speed of the cable; dir -1 down / +1 up; heavy: carrying a capsule. s=0 stops. */
  winch(s: number, dir: number, heavy = false) {
    this.winchState = { s, dir, heavy };
    if (this.record) this.note("winch", s, dir * (heavy ? 2 : 1));
    const down = () => D.winchDownLoopV(this.downV); const cand = this.downV > 0;
    if (s <= 0.001) {
      if (this.downActive) { this.downActive = false; if (cand) { this.note("winchEnd"); this.shot("winchEnd", () => D.winchEnd(), 0.8, 1, 0.1); } }
      this.drive("down", down, 0, 0); this.drive("up", D.winchUpLoop, 0, 0); return;
    }
    if (dir < 0) {
      if (!this.downActive) { this.downActive = true; if (cand) { this.note("winchStart"); this.shot("winchStart", () => D.winchStart(), 0.7, 1, 0.08); } }
      this.drive("up", D.winchUpLoop, 0, 0); this.drive("down", down, s, 0.5, 0.7, 1.25);
    }
    else { this.drive("down", down, 0, 0); this.downActive = false; this.drive("up", D.winchUpLoop, s, heavy ? 0.62 : 0.5, 0.75, 1.15); }
  }
  /** Capsule physics contact. `x` is the world x of the contact (pans the sound). */
  capsuleHit(kind: string, speed: number, x: number) {
    const now = performance.now(); if (now - this.lastHit < 34) return; this.lastHit = now;
    const k = (["floor", "wall", "ramp", "tray", "claw"].includes(kind) ? kind : "capsule") as D.HitKind;
    const lvl = Math.max(0, Math.min(1, (speed - 0.25) / 4.5)); if (lvl < 0.03) return;
    const v = (this.variant = (this.variant + 1) % 6);
    this.note(`hit:${k}`, lvl, v, x);
    this.shot(`hit-${k}-${v}`, () => D.capsuleHit(k, v), 0.12 + 0.88 * Math.pow(lvl, 1.35), 0.94 + 0.12 * (1 - lvl) + (v % 3) * 0.02, 0.1 + 0.1 * lvl, x / 6, k === "capsule" ? 70 : 90);
  }

  /* ----------------------------------------------------------------------------------------- reveal & rewards */
  /** The delivered capsule flying to the middle of the screen. */
  approach() { this.note("approach"); this.shot("approach", () => D.whoosh(), 0.8, 1, 0.14); }
  capsulePress() { this.note("capsulePress"); this.shot("capsulePress", () => D.capsulePress(), 0.9, 1, 0.1); }
  capsuleOpen(gain = 1) { this.note("capsuleOpen"); this.shot("capsuleOpen", () => D.capsuleOpen(), gain, 1, 0.22); }
  /**
   * rank 0 common .. 4 mythic. `lead`: seconds until the item has (nearly) settled on screen. The build-up of a recorded arrival is entered as far in as
   * needed for its chord to land at that moment, so a short staging or a skip goes (almost) straight to the chord.
   */
  appear(rank: number, lead = Infinity) {
    const r = Math.max(0, Math.min(4, Math.round(rank))); this.note("appear", r, Number.isFinite(lead) ? lead : undefined); if (this.arrival) this.fade(this.arrival); this.arrival = null;
    const clip = sampleClip(`appear${r}`); const from = clip ? Math.max(0, clip.hit - Math.max(0.03, lead)) : 0;
    try { this.arrival = this.shotNow(`appear${r}`, () => D.appear(r), 0.9, 1, clip ? 0 : 0.3 + r * 0.08, 0, from); } catch (e) { this.fail(e); }
  }
  /** One half of an opened capsule landing on the floor. */
  shell(speed: number, x: number) { const v = (this.variant = (this.variant + 1) % 6); this.note("shell", speed, v, x); if (!sampleClip("shell0")) return; this.shot(`shell${v % 3}`, () => D.capsuleHit("floor", v), 0.2 + 0.35 * Math.min(1, speed / 8), 0.96 + 0.03 * (v % 3), 0.1, x / 6, 60); }
  coins(n: number) { this.note("coins", n); const key = Math.min(46, 14 + Math.round(n / 18)); this.shot(`coins${key}`, () => D.coinPour(n), sampleClip("coins") ? 1.3 : 0.9, 1, 0.18); }
  tile(pitch = 1) { this.note("tile", pitch); this.shot("tile", () => D.tileTick(), 0.8, pitch, 0.05); }

  /** Audition one sound from the lab list (loops run while `held`). */
  audition(id: SoundId, on = true) {
    this.unlock();
    switch (id) {
      case "power": return this.power();
      case "stick": return this.stickClick(0.9);
      case "stickBack": return this.stickClick(0.4, true);
      case "gantryX": return this.gantry(on ? 0.8 : 0, 0);
      case "gantryZ": return this.gantry(0, on ? 0.8 : 0);
      case "stop": return this.motorStop(0.9);
      case "endStop": return this.endStop();
      case "buttonDown": return this.button(true);
      case "buttonUp": return this.button(false);
      case "clawOpen": return this.clawOpen();
      case "winchDown": return this.winch(on ? 0.9 : 0, -1);
      case "clawClamp": return this.clawClamp();
      case "winchUp": return this.winch(on ? 0.9 : 0, 1, true);
      case "hitCapsule": return this.capsuleHit("capsule", 3.5, 0);
      case "hitChute": this.capsuleHit("ramp", 4.5, 2); setTimeout(() => this.capsuleHit("tray", 3, 2), 160); setTimeout(() => this.capsuleHit("tray", 1.6, 2), 300); return;
      case "approach": return this.approach();
      case "capsulePress": return this.capsulePress();
      case "capsuleOpen": return this.capsuleOpen();
      case "coins": return this.coins(250);
      case "tile": return this.tile();
      case "shell": return this.shell(7, 0);
      default: if (id.startsWith("appear")) return this.appear(Number(id.slice(6)));
    }
  }

  private timers = new Set<number>();
  /** Lab comparison: a whole descent (start, speeding up, cruising, slowing, stop) with the currently chosen winch-down sound, speed shaped like the machine's own sweep. */
  auditionDescent() {
    this.unlock(); this.silence();
    const total = 2.6; const t0 = performance.now();
    const profile = (t: number) => t < 0.55 ? Math.pow(t / 0.55, 1.4) : t < 1.7 ? 1 : Math.max(0, Math.pow(1 - (t - 1.7) / 0.9, 1.6));
    const step = () => {
      const t = (performance.now() - t0) / 1000;
      if (t >= total) { this.timers.delete(id); window.clearInterval(id); this.winch(0, 0); return; }
      this.winch(Math.max(0.03, profile(t)), -1);
    };
    const id = window.setInterval(step, 40); this.timers.add(id); step();
  }

  /** Stop everything now (leaving the screen, tab hidden, skip, reset). */
  silence() {
    this.timers.forEach((id) => window.clearInterval(id)); this.timers.clear(); this.downActive = false;
    (Object.keys(this.loops) as ("x" | "z" | "down" | "up")[]).forEach((k) => this.stopLoop(k));
    [...this.sources.keys()].forEach((s) => this.fade(s, 0.02)); this.sources.clear(); this.arrival = null; this.gate.reset();
  }
  /** Number of sources still alive (for the leftover-audio check in tests). */
  get live() { return this.sources.size + Object.values(this.loops).filter(Boolean).length; }

  private teardownGraph() {
    for (const n of [this.out, this.dry, this.send]) try { n?.disconnect(); } catch { /* gone */ }
    this.out = this.dry = this.send = null;
  }
  dispose() { this.silence(); this.unsub?.(); this.unsub = null; this.teardownGraph(); this.cache.clear(); this.ctx = null; }
}
