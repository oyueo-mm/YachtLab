import type { LandSound } from "./dice3d/dice-fx";
import { socialItem } from "./social/catalog";
import { dieSounds, emoteSound, type DiceMaterial, type EmoteSound } from "./sound-packs";
import { bgmAudible, getSettings, sfxAudible, subscribeSettings } from "./settings";
import { iceCrackPlan } from "./play/ice-crack";
import { makeDieCVoices } from "./emote-art/die-c/voices";
import { DIE_C_SERIES3_IDS } from "./emote-art/die-c/series3-ids";
import { tr } from "./i18n/tm";
import { live } from "./i18n/live";


/**
 * Sound effects synthesized at runtime with the Web Audio API.
 * Every sound is generated from oscillators and generated noise in this file — no audio assets,
 * so there are no third-party license terms to track.
 *
 * Autoplay policy: the AudioContext is only created/resumed inside a real user gesture
 * (pointerup/touchend/click/keydown, see UNLOCK_EVENTS). Until then every request is skipped
 * silently, never queued.
 */
export type Sfx =
  | "throw"
  | "impact"
  | "clack"
  | "roll"
  | "combo"
  | "grand"
  | "settle"
  | "hold"
  | "release"
  | "score"
  | "scoreZero"
  | "bonus"
  | "yacht"
  | "win"
  | "lose"
  | "draw"
  /** Five of a kind just came up (before any score is chosen). */
  | "yachtHit"
  /** A large straight just came up: five rising notes, in step with the dice lighting up (softer and shorter than the yacht). */
  | "straightHit"
  | "fullHit"
  /** FX-2: a small straight just came up — a short airy swish sliding up into one soft tick (the lightest combo, no notes run, no chord). */
  | "smallHit"
  /** Upper-section bonus (+35): a coin clink and a rising three-note chime. */
  | "bonusHit"
  /** Multi-player: first place shared with others. */
  | "winShared"
  /** ACHIEVE (D-279): an achievement was just earned (result panel / home reward notice): a short two-note chime. */
  | "achievement"
  /** Lv.3 special-effect items (presentation only). */
  | "fxSparkle"
  | "fxCoin"
  | "fxBell"
  | "fxWhoosh"
  | "fxFanfare"
  /** GACHA-UX-3 draw sounds: the hand is complete (a soft double tick), and the dedicated legendary / mythic reveal stings. */
  | "drawHand"
  | "drawLegend"
  | "drawMythic"
  /** Lv.3 dice landing accent (theme from the dice effect profile). */
  | "diceFx"
  /** Lv.3 dice: the theme layer waking up as the dice leave the hand (quieter than the landing accent). */
  | "diceFxRoll"
  /** Board reaction accents (Lv.3 boards). */
  | "boardFx"
  /** Ice board: a die hit the ice and a crack runs out, one tick per jump of the front (`intensity` = hit strength / 1.3, same plan as the picture). */
  | "iceCrack"
  /** Another player joined the online room. */
  | "join"
  | "emote"
  /** Short, soft chat-line accent by mood (A2); only epic+ lines, never for calm lines. */
  | "chat"
  /** Dedicated Lv.3 emote sound (`voice`). */
  | "emoteLv3";

/** Large straight: the glow moves one die per step; the notes use the same step. */
export const STRAIGHT_STEP_S = 0.09;

export type SfxOptions = {
  /** Seconds from now. Used to line sounds up with dice keyframes. */
  delay?: number;
  /** 0..1 loudness/brightness scale (e.g. later bounces are softer). */
  intensity?: number;
  /** -1 (left) .. 1 (right). */
  pan?: number;
  material?: DiceMaterial;
  emote?: EmoteSound;
  land?: LandSound;
  voice?: string;
  /** Board surface under the dice (floor hits, rolling, settling). Absent = the default matte tray. */
  surface?: Surface;
};

/**
 * Board surfaces (A1, 2026-11-27). The die's own material (`material`) sets the click of the die;
 * the surface filters it and adds the floor's answer: felt swallows the highs, wood knocks, stone and
 * ice are hard and bright, metal rings, water and grass are soft. Harder hits open the filter (a strong
 * hit is brighter, not only louder). Rendered with the same buses, limiter and volume as before.
 */
export type Surface = "matte" | "felt" | "wood" | "leather" | "stone" | "ice" | "metal" | "water" | "sand" | "grass" | "acrylic";
type SurfaceVoice = { cutoff: number; gain: number; body?: [number, number, number]; ring?: [number, number, number][]; texture?: [BiquadFilterType, number, number, number] };
export const SURFACES: Record<Surface, SurfaceVoice> = {
  matte: { cutoff: 0, gain: 1 },
  felt: { cutoff: 2600, gain: 0.82, body: [118, 0.07, 0.16], texture: ["lowpass", 700, 0.03, 0.06] },
  wood: { cutoff: 7200, gain: 1, body: [205, 0.05, 0.2], ring: [[410, 0.02, 0.07], [690, 0.012, 0.04]], texture: ["bandpass", 1300, 0.012, 0.05] },
  leather: { cutoff: 3600, gain: 0.9, body: [150, 0.055, 0.17], texture: ["bandpass", 900, 0.018, 0.04] },
  stone: { cutoff: 11000, gain: 1.05, body: [260, 0.025, 0.12], ring: [[2350, 0.01, 0.07], [3900, 0.006, 0.04]], texture: ["highpass", 4200, 0.006, 0.07] },
  ice: { cutoff: 13000, gain: 1, body: [320, 0.02, 0.08], ring: [[2900, 0.03, 0.06], [4700, 0.018, 0.035]], texture: ["highpass", 6200, 0.008, 0.05] },
  metal: { cutoff: 12000, gain: 0.95, body: [180, 0.04, 0.1], ring: [[1540, 0.09, 0.05], [2310, 0.06, 0.03], [3590, 0.04, 0.018]] },
  water: { cutoff: 2100, gain: 0.78, body: [96, 0.09, 0.14], texture: ["lowpass", 520, 0.07, 0.07] },
  sand: { cutoff: 3000, gain: 0.8, body: [130, 0.05, 0.12], texture: ["bandpass", 2600, 0.05, 0.05] },
  grass: { cutoff: 2300, gain: 0.8, body: [110, 0.06, 0.13], texture: ["highpass", 3200, 0.06, 0.035] },
  acrylic: { cutoff: 9000, gain: 1, body: [240, 0.03, 0.12], ring: [[1980, 0.016, 0.05]] },
};
/** Board item → surface (presentation only). */
export function surfaceOf(boardId?: string | null): Surface {
  const id = (boardId ?? "").replace(/^board\./, "");
  if (!id || id === "charcoal") return "matte";
  if (id.startsWith("felt") || id === "cafe" || id === "ink_landscape") return "felt";
  if (id.startsWith("wood") || id === "sakura" || id === "christmas" || id === "sea_chart") return "wood";
  if (id.startsWith("leather")) return "leather";
  if (id === "marble" || id === "volcano" || id === "storm" || id === "heaven" || id === "hell") return "stone";
  if (id === "ice") return "ice";
  if (id === "gold_table" || id === "gold_vault" || id === "silver_plate" || id === "bronze_plate") return "metal";
  if (id === "ocean" || id === "deep_sea" || id === "navy") return "water";
  if (id === "desert" || id === "zen_garden") return "sand";
  if (id === "meadow" || id === "flower_field" || id === "forest") return "grass";
  return "acrylic"; // space, neon, aurora: a smooth synthetic top
}

type LogEntry = { name: Sfx; delay: number; played: boolean; at: number; pack?: string };
/** Small diagnostic ring buffer (also read by browser tests to verify sync and mute). */
export const soundLog: LogEntry[] = [];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

/**
 * "v2" (default): dice sounds modelled on real plastic dice — short resonant clicks with several
 * damped modes, a table thud that grows with the impact, rolling as a train of tiny edge clicks and a
 * settling rattle; every hit varies a little in pitch, level and pan. "v1" keeps the first synthesis
 * for side-by-side comparison (주사위 실험실 → 효과음 시연).
 * "v3" (candidate, lab only until people have listened to it on phones): see the v3 section below.
 */
export type SfxVariant = "v1" | "v2" | "v3";
let variant: SfxVariant = "v2";
export const sfxVariant = () => variant;
export function setSfxVariant(v: SfxVariant) {
  variant = v;
}

/**
 * Mix graph (2026-11-26 audio pass):
 *
 *   category buses (dice · ui · moment · item · emote) → sfx bus (effects volume) ─┐
 *                                                     music (bgm.ts) → bgm bus ─────┼→ mix → limiter → full-scale clamp → speakers
 *
 * Effects and music share one brick-wall-ish limiter at −3 dBFS that only touches true peaks (the old
 * −14 dB / 6:1 compressor squashed every loud effect and made emotes and item accents vanish under the
 * dice). Category gains are the balance measured by `scripts/audio/measure-levels.mjs`.
 */
export type SfxBus = "dice" | "ui" | "moment" | "item" | "emote";
/** Static balance between effect categories (linear gain; measured, see docs/audio/MIX.md). */
export const BUS_GAIN: Record<SfxBus, number> = { dice: 1, ui: 1.25, moment: 1.6, item: 2.6, emote: 3.2 };
const busOf = (name: Sfx): SfxBus => {
  switch (name) {
    case "throw":
    case "impact":
    case "clack":
    case "roll":
    case "settle":
      return "dice";
    case "diceFx":
    case "diceFxRoll":
    case "boardFx":
    case "iceCrack":
      return "item";
    case "emote":
    case "chat":
    case "emoteLv3":
      return "emote";
    case "grand":
    case "yacht":
    case "yachtHit":
    case "straightHit":
    case "fullHit":
    case "smallHit":
    case "bonusHit":
    case "achievement":
    case "win":
    case "winShared":
    case "lose":
    case "draw":
    case "fxSparkle":
    case "fxCoin":
    case "fxBell":
    case "fxWhoosh":
    case "fxFanfare":
    case "drawHand":
    case "drawLegend":
    case "drawMythic":
      return "moment";
    default:
      return "ui";
  }
};
/**
 * Slider position (0..1) → linear gain. Loudness is heard in decibels, so equal slider steps should be
 * equal dB steps: 0 dB at 100 %, −30 dB at 10 %, then a straight fade to silence at 0 %. The old linear
 * mapping changed almost nothing between 50 % and 100 % (−6 dB) and dropped sharply near zero.
 * Saved slider values are kept as they are; only their meaning in gain changed.
 */
export const SFX_HEADROOM = 2;
export function volumeCurve(v: number, rangeDb = 30) {
  if (!(v > 0)) return 0;
  const x = Math.min(1, v);
  const db = -rangeDb * (1 - x) / 0.9;
  const g = Math.pow(10, Math.max(db, -rangeDb) / 20);
  return x < 0.1 ? g * (x / 0.1) : g;
}
const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseFor(audio: BaseAudioContext) {
  let buffer = noiseBuffers.get(audio);
  if (!buffer) {
    const length = Math.floor(audio.sampleRate * 0.5);
    buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 22222;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }
    noiseBuffers.set(audio, buffer);
  }
  return buffer;
}
type Graph = { mix: GainNode; sfx: GainNode; buses: Record<SfxBus, GainNode>; speaker?: BiquadFilterNode[] };
/**
 * Dev listening aid (주사위 실험실 only, FX-1): a rough small-phone-speaker curve — little below ~450 Hz,
 * a presence bump, a soft top roll-off. Not a measurement of any real device; off unless the lab turns it on.
 */
let speakerSim = false;
export const speakerSimulation = () => speakerSim;
export function setSpeakerSimulation(on: boolean) {
  speakerSim = on;
  const f = graph?.speaker;
  if (!f || !ctx) return;
  f[0].frequency.setTargetAtTime(on ? 450 : 10, ctx.currentTime, 0.02);
  f[1].gain.setTargetAtTime(on ? 4 : 0, ctx.currentTime, 0.02);
  f[2].frequency.setTargetAtTime(on ? 9000 : 22000, ctx.currentTime, 0.02);
}
function buildGraph(audio: BaseAudioContext): Graph {
  const limiter = audio.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.1;
  // DEVOPS-7: the compressor has no look-ahead, so a sharp noise burst can overshoot its -3 dBFS threshold and
  // leave the limiter above full scale (measured +0.5 dBFS on the "bolt" emote at 100 %, in about one render in
  // ten because the noise start offset is random; tests/ui/audio-mix.spec.ts failed on it intermittently). A
  // two-point identity curve passes everything inside [-1, 1] unchanged and clamps what is beyond it, so the
  // output never clips at the converter. It does not touch any signal that the limiter already holds.
  const ceiling = audio.createWaveShaper();
  ceiling.curve = new Float32Array([-1, 1]);
  const mix = audio.createGain();
  const hp = audio.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = speakerSim ? 450 : 10;
  hp.Q.value = 0.9;
  const bump = audio.createBiquadFilter();
  bump.type = "peaking";
  bump.frequency.value = 2500;
  bump.Q.value = 1;
  bump.gain.value = speakerSim ? 4 : 0;
  const lp = audio.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = speakerSim ? 9000 : 22000;
  mix.connect(hp).connect(bump).connect(lp).connect(limiter).connect(ceiling).connect(audio.destination);
  const sfx = audio.createGain();
  sfx.connect(mix);
  const buses = {} as Record<SfxBus, GainNode>;
  for (const key of Object.keys(BUS_GAIN) as SfxBus[]) {
    const g = audio.createGain();
    g.gain.value = BUS_GAIN[key];
    g.connect(sfx);
    buses[key] = g;
  }
  return { mix, sfx, buses, speaker: [hp, bump, lp] };
}
let graph: Graph | null = null;

function context(): AudioContext | null {
  // A closed context can never play again (some browsers close it after a long interruption): start over.
  if (ctx && (ctx.state as string) !== "closed") return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  let audio: AudioContext;
  try {
    audio = new Ctor();
  } catch {
    return null;
  }
  ctx = audio;
  graph = buildGraph(audio);
  master = graph.sfx;
  noise = noiseFor(audio);
  // The voice budget remembers end times on the old context's clock; a new context restarts at 0.
  budget = createVoiceBudget();
  primed = false;
  // Music (bgm.ts) restarts whenever the context comes back to "running" on its own (iOS ends an
  // interruption, a tab returns), not only after the tap that resumed it.
  audio.onstatechange = () => {
    if (audio === ctx && audio.state === "running") notifyUnlocked();
  };
  return audio;
}
/** Shared output the music connects to (after the effects buses, before the limiter). */
export const mixInput = (): GainNode | null => graph?.mix ?? null;

/**
 * iOS Safari routes Web Audio through the ringer by default, so a phone on silent plays nothing even
 * with every game sound switched on — the most common "no sound on iPhone" report. While the game's
 * background music is on, the page asks for a media ("playback") session like a video does. With the
 * music off (e.g. the player listens to their own music) it stays "auto": the silent switch is
 * respected and other apps' audio is not interrupted. Other browsers have no `navigator.audioSession` (D-227).
 */
type AudioSessionLike = { type: string };
export function syncAudioSession(settings = getSettings()) {
  if (typeof navigator === "undefined") return;
  const session = (navigator as Navigator & { audioSession?: AudioSessionLike }).audioSession;
  if (!session) return;
  const type = bgmAudible(settings) ? "playback" : "auto";
  if (type === "auto") syncSilentElement(false);
  try {
    if (session.type !== type) session.type = type;
  } catch {
    /* read-only in some versions */
  }
}

let primed = false;
/** Older iOS only counts the context as started once a source plays inside the gesture: one silent sample. */
function prime(audio: AudioContext) {
  // Repeated until the context really runs: a first attempt made outside a gesture (pointerdown) does not count.
  if (primed && audio.state === "running") return;
  primed = true;
  try {
    const src = audio.createBufferSource();
    src.buffer = audio.createBuffer(1, 1, audio.sampleRate);
    src.connect(audio.destination);
    src.start(0);
  } catch {
    primed = false;
  }
}

/**
 * iOS before 16.4 has no `navigator.audioSession`; the only way to get media routing (sound with the ring
 * switch on silent) there is an HTML media element that is playing. A silent looping clip is started inside
 * the gesture while the music is on, and paused again when it is off (same rule as syncAudioSession).
 */
const isIos = () => typeof navigator !== "undefined" && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
let silentEl: HTMLAudioElement | null = null;
const SILENT_WAV = "data:audio/wav;base64,UklGRsQPAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YaAPAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA"; // 0.5 s of real (silent) samples: a zero-length clip ends at once and holds no audio route
function syncSilentElement(wanted: boolean) {
  if (typeof document === "undefined" || !isIos() || (navigator as Navigator & { audioSession?: unknown }).audioSession) return;
  try {
    if (!wanted) {
      silentEl?.pause();
      return;
    }
    if (!silentEl) {
      silentEl = document.createElement("audio");
      silentEl.src = SILENT_WAV;
      silentEl.loop = true;
      silentEl.setAttribute("playsinline", "");
      silentEl.setAttribute("aria-hidden", "true");
    }
    if (silentEl.paused) void silentEl.play().catch(() => undefined);
  } catch {
    /* media routing is a best effort */
  }
}

let leftPage = false;
const notifyUnlocked = () => unlockListeners.forEach((fn) => fn());

/**
 * Start (or restart) audio. Call it from a user gesture handler: iOS only lets a context start inside
 * one, and Chrome only after the page has had one. Any state other than "running" is resumed —
 * "suspended" and also iOS's "interrupted" (a call, Siri, another app's audio, the screen locking).
 */
export function unlockAudio() {
  const settings = getSettings();
  syncAudioSession(settings);
  if (!sfxAudible(settings) && !bgmAudible(settings)) return;
  const audio = context();
  if (!audio) return;
  if (bgmAudible(settings)) syncSilentElement(true);
  prime(audio);
  if (audio.state === "running" && leftPage && isIos()) {
    // iOS can keep reporting "running" after a lock or an app switch while nothing is audible any more;
    // a suspend/resume inside the gesture restarts the output once (D-957).
    leftPage = false;
    void audio.suspend().then(() => audio.resume()).then(notifyUnlocked, () => undefined);
  } else if (audio.state === "running") notifyUnlocked();
  else void audio.resume().then(notifyUnlocked, () => undefined);
}
const unlockListeners = new Set<() => void>();
/** Called after a user gesture made audio available (background music starts from here). */
export function onAudioUnlocked(fn: () => void) {
  unlockListeners.add(fn);
  return () => unlockListeners.delete(fn);
}
/** The shared AudioContext once a gesture has created it (music and effects use one context). */
export const sharedAudio = (): AudioContext | null => (ctx && ctx.state === "running" ? ctx : null);

/** Diagnostics for tests and support: the context state and the iOS audio session type. */
export const audioState = () => ({ state: (ctx?.state as string | undefined) ?? "none", session: (typeof navigator !== "undefined" && (navigator as Navigator & { audioSession?: AudioSessionLike }).audioSession?.type) || null });

/**
 * Events that count as a user activation (HTML spec): on a touch screen `pointerdown`/`touchstart`
 * do NOT — only `pointerup`/`touchend`/`click` do. The old unlock listened to `pointerdown` and
 * `keydown` only, so on iPhones (and the KakaoTalk/Naver in-app browsers built on them) the context
 * never started, and on Android the first tap was silent (D-226).
 */
export const UNLOCK_EVENTS = ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const;

/** A page coming back (tab switch, app switch, back/forward cache) tries to resume without a tap. */
function resumeIfAllowed() {
  if (typeof document !== "undefined" && document.hidden) return;
  if (!ctx || ctx.state === "running" || (ctx.state as string) === "closed") return;
  const settings = getSettings();
  if (!sfxAudible(settings) && !bgmAudible(settings)) return;
  // Chrome allows this once the page has had a gesture; iOS may refuse until the next tap (listeners above).
  void ctx.resume().then(notifyUnlocked, () => undefined);
}

let installed = false;
/** Unlock on the first real interaction (and every later one if audio was interrupted); safe to call many times. */
export function installAudioUnlock() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const unlock = (e: Event) => {
    if (e.type === "keydown" && (e as KeyboardEvent).key === "Escape") return; // Escape is not an activation
    if (ctx && ctx.state === "running" && primed && !leftPage) return; // cheap path: nothing to do on every tap
    unlockAudio();
  };
  for (const type of UNLOCK_EVENTS) window.addEventListener(type, unlock, { capture: true, passive: true });
  // Switching sound off (or the music) must hand the iOS session back even though no unlock runs then.
  subscribeSettings(() => syncAudioSession());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) leftPage = isIos();
    else resumeIfAllowed();
  });
  window.addEventListener("pageshow", resumeIfAllowed);
  window.addEventListener("focus", resumeIfAllowed);
}

if (typeof window !== "undefined")
  (window as unknown as { __yachtlabSound?: unknown }).__yachtlabSound = {
    log: soundLog,
    audio: audioState,
    // Test hook: what an iOS interruption or a backgrounded tab does to the context.
    suspend: () => ctx?.suspend(),
  };

const ready = () => {
  const settings = getSettings();
  if (!sfxAudible(settings) || !ctx || !master || ctx.state !== "running") return null;
  master.gain.setTargetAtTime(volumeCurve(settings.volume) * SFX_HEADROOM, ctx.currentTime, 0.02);
  return { audio: ctx, out: master };
};

function voice(audio: BaseAudioContext, out: AudioNode, pan: number) {
  if (!pan || !audio.createStereoPanner) return out;
  const panner = audio.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, pan));
  panner.connect(out);
  return panner;
}

function tone(audio: BaseAudioContext, out: AudioNode, start: number, freq: number, length: number, gain: number, type: OscillatorType = "sine", endFreq?: number) {
  const osc = audio.createOscillator();
  const env = silentGain(audio);
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + length);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(gain, start + Math.min(0.012, length / 4));
  env.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(env).connect(out);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

function burst(audio: BaseAudioContext, out: AudioNode, start: number, length: number, gain: number, filter: BiquadFilterType, freq: number, endFreq?: number, q = 0.8) {
  const src = audio.createBufferSource();
  src.buffer = audio === ctx && noise ? noise : noiseFor(audio);
  const biquad = audio.createBiquadFilter();
  biquad.type = filter;
  biquad.Q.value = q;
  biquad.frequency.setValueAtTime(freq, start);
  if (endFreq) biquad.frequency.exponentialRampToValueAtTime(endFreq, start + length);
  const env = silentGain(audio);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(gain, start + Math.min(0.01, length / 3));
  env.gain.exponentialRampToValueAtTime(0.0001, start + length);
  src.connect(biquad).connect(env).connect(out);
  src.start(start, Math.random() * 0.3);
  src.stop(start + length + 0.02);
}

/* ------------------------------------------------------------------ v2 dice ------------------------------------------------------------------ */

/**
 * Envelope gain that starts silent. A GainNode starts at 1, and a source that begins between two
 * render frames lets its very first sample through before the envelope's first event applies: a
 * full-scale one-sample click (measured: ±1.0 spikes on "yay", "laugh" and every noise burst).
 */
function silentGain(audio: BaseAudioContext) {
  const g = audio.createGain();
  g.gain.value = 0;
  return g;
}

const jitter = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

/**
 * Round-robin sample sets (FX-1). Every collision voice has four "takes" — like four recorded samples
 * of the same die — with different mode tunings and decays; a take never repeats twice in a row for the
 * same voice, on top of the small random jitter. Repeated hits in a long match stop sounding like one
 * looped sample. Pure (testable): `next(key)` returns the take index.
 */
export const ROUND_ROBIN_TAKES: readonly { pitch: number; decay: number; spread: number }[] = [
  { pitch: 1, decay: 1, spread: 1 },
  { pitch: 0.955, decay: 1.12, spread: 1.03 },
  { pitch: 1.048, decay: 0.9, spread: 0.97 },
  { pitch: 0.985, decay: 1.2, spread: 1.06 },
];
export function createRoundRobin(takes = ROUND_ROBIN_TAKES.length, random = Math.random) {
  const last = new Map<string, number>();
  return (key: string) => {
    const prev = last.get(key) ?? -1;
    let i = Math.floor(random() * (takes - 1));
    if (i >= prev && prev >= 0) i++;
    if (prev < 0) i = Math.floor(random() * takes);
    last.set(key, i);
    return i;
  };
}
const roundRobin = createRoundRobin();
/**
 * Impact speed → pitch and brightness (FX-1): a harder hit excites the higher modes more and sounds a
 * touch higher (stiffer contact), a soft tap is darker. k is the 0..1 intensity from the impact speed.
 */
export const velocityPitch = (k: number) => 0.965 + 0.07 * Math.max(0, Math.min(1, k));

/** Damped sine modes: the ring of a small hard object (each mode: frequency Hz, decay s, level). */
function modes(audio: BaseAudioContext, out: AudioNode, start: number, list: [number, number, number][]) {
  for (const [freq, decay, gain] of list) {
    if (gain < 0.002) continue;
    const osc = audio.createOscillator();
    const env = silentGain(audio);
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, start);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.0015);
    env.gain.exponentialRampToValueAtTime(0.0001, start + decay * 4);
    osc.connect(env).connect(out);
    osc.start(start);
    osc.stop(start + decay * 4 + 0.01);
  }
}

/** A plastic die hitting the felt-and-wood tray: click modes + a body thud, both scaled by strength. */
function dieOnTable(audio: BaseAudioContext, out: AudioNode, t: number, k: number) {
  const take = ROUND_ROBIN_TAKES[roundRobin("plastic.table")];
  const p = jitter(0.04) * take.pitch * velocityPitch(k);
  const bright = 0.35 + 0.65 * k;
  modes(audio, out, t, [
    [1850 * p, 0.012, 0.22 * k],
    [2950 * p * jitter(0.03), 0.008, 0.16 * k * bright],
    [4420 * p * jitter(0.03), 0.005, 0.1 * k * bright],
  ]);
  tone(audio, out, t, 150 * jitter(0.12) + 70 * k, 0.04 + 0.06 * k, (0.08 + 0.34 * k) * jitter(0.15), "sine", 70);
  burst(audio, out, t, 0.004 + 0.004 * k, 0.12 * k, "highpass", 2500, undefined, 0.7);
}

/** Two dice knocking: higher, drier, no thud. */
function dieOnDie(audio: BaseAudioContext, out: AudioNode, t: number, k: number) {
  const take = ROUND_ROBIN_TAKES[roundRobin("plastic.die")];
  const p = jitter(0.05) * take.pitch * velocityPitch(k);
  modes(audio, out, t, [
    [3300 * p, 0.009, 0.2 * k],
    [4950 * p * jitter(0.04), 0.006, 0.14 * k],
    [6800 * p * jitter(0.04), 0.004, 0.08 * k],
  ]);
  burst(audio, out, t, 0.004, 0.1 * k, "bandpass", 5200, undefined, 1.4);
}

/** A die tumbling over its edges: a quick train of tiny ticks (count and level follow the speed). */
function rolling(audio: BaseAudioContext, out: AudioNode, t: number, k: number) {
  const ticks = 2 + Math.round(3 * k);
  let at = t;
  for (let i = 0; i < ticks; i++) {
    const g = (0.03 + 0.08 * k) * jitter(0.35);
    modes(audio, out, at, [
      [2300 * jitter(0.12), 0.005, g],
      [3600 * jitter(0.12), 0.003, g * 0.6],
    ]);
    if (i % 2 === 0) tone(audio, out, at, 190 * jitter(0.1), 0.03, g * 0.7, "sine", 110);
    at += (0.018 + Math.random() * 0.024) / (0.6 + k);
  }
}

/** Coming to rest: two or three ever softer, ever slower ticks. */
function settling(audio: BaseAudioContext, out: AudioNode, t: number, k: number) {
  let at = t,
    gap = 0.035,
    g = 0.12 * k;
  for (let i = 0; i < 3; i++) {
    modes(audio, out, at, [
      [2100 * jitter(0.1), 0.007, g],
      [3300 * jitter(0.1), 0.004, g * 0.5],
    ]);
    tone(audio, out, at, 170 * jitter(0.1), 0.035, g * 0.8, "sine", 100);
    at += gap;
    gap *= 1.7;
    g *= 0.55;
  }
}

/** Dice leaving the hand: a short rattle of dice against each other. */
function shake(audio: BaseAudioContext, out: AudioNode, t: number, k: number) {
  for (let i = 0; i < 4; i++) dieOnDie(audio, out, t + i * (0.028 + Math.random() * 0.02), 0.25 * k * jitter(0.3));
  burst(audio, out, t, 0.14, 0.05 * k, "bandpass", 1200, 3000, 0.8);
}


/* ------------------------------------------------------------------ v3 candidate ------------------------------------------------------------------ */
/*
 * Candidate for a more natural plastic-dice sound, compared side by side in the lab (not the default):
 *  - Attack from a very short band-passed noise impulse instead of pure sines (sines alone read "beepy").
 *  - Inharmonic modes whose ratios are re-drawn per hit, so repeated hits never sound like one sample.
 *  - The table body sits at ~380–520 Hz, where phone speakers still reproduce it (150 Hz thuds vanish on
 *    most phone speakers); a little low end remains for headphones.
 *  - Die-on-die contacts are a quick double tick (flam), as two edges rarely meet at the same instant.
 *  - Rolling is friction noise with sparse edge ticks rather than a train of identical clicks.
 * Whether this is actually better must be judged by listening (it has not been, on real phones).
 */
function impulse(audio: BaseAudioContext, out: AudioNode, t: number, gain: number, freq: number, q: number, length = 0.003) {
  burst(audio, out, t, length, gain, "bandpass", freq, undefined, q);
}
function v3Table(audio: BaseAudioContext, out: AudioNode, t: number, k: number) {
  impulse(audio, out, t, 0.2 * k, 3600 * jitter(0.15), 0.9);
  const base = 1700 * jitter(0.08);
  modes(audio, out, t, [
    [base, 0.01, 0.13 * k],
    [base * (1.55 + Math.random() * 0.15), 0.007, 0.09 * k],
    [base * (2.35 + Math.random() * 0.25), 0.004, 0.06 * k],
  ]);
  tone(audio, out, t, (380 + 140 * k) * jitter(0.1), 0.025 + 0.02 * k, (0.06 + 0.16 * k) * jitter(0.2), "sine", 260);
  if (k > 0.45) tone(audio, out, t, 140 * jitter(0.1), 0.06, 0.1 * k, "sine", 80);
}
function v3Die(audio: BaseAudioContext, out: AudioNode, t: number, k: number) {
  const flam = 0.003 + Math.random() * 0.004;
  for (const [at, g] of [[t, 1], [t + flam, 0.55]] as const) {
    impulse(audio, out, at, 0.16 * k * g, 5200 * jitter(0.12), 1.3, 0.0025);
    const base = 3000 * jitter(0.1);
    modes(audio, out, at, [
      [base, 0.006, 0.12 * k * g],
      [base * (1.45 + Math.random() * 0.2), 0.004, 0.07 * k * g],
    ]);
  }
}
function v3Roll(audio: BaseAudioContext, out: AudioNode, t: number, k: number) {
  burst(audio, out, t, 0.09, 0.035 + 0.05 * k, "bandpass", 1500 * jitter(0.2), 2200, 1.1);
  const ticks = 1 + Math.round(2 * k);
  for (let i = 0; i < ticks; i++) impulse(audio, out, t + Math.random() * 0.08, (0.05 + 0.07 * k) * jitter(0.3), 3000 * jitter(0.2), 1.1);
}
function v3Settle(audio: BaseAudioContext, out: AudioNode, t: number, k: number) {
  let at = t,
    gap = 0.04,
    g = 0.1 * k;
  for (let i = 0; i < 3; i++) {
    impulse(audio, out, at, g, 3000 * jitter(0.15), 1);
    tone(audio, out, at, 420 * jitter(0.1), 0.02, g * 0.6, "sine", 300);
    at += gap;
    gap *= 1.6;
    g *= 0.5;
  }
}
function v3Shake(audio: BaseAudioContext, out: AudioNode, t: number, k: number) {
  for (let i = 0; i < 5; i++) v3Die(audio, out, t + i * (0.022 + Math.random() * 0.018), 0.22 * k * jitter(0.35));
}

/**
 * Voice budget: physics can report dozens of contacts per throw. At most MAX_VOICES dice sounds ring
 * at once, and the same kind of sound is not repeated within a few milliseconds (louder hits win).
 */
export const MAX_VOICES = 10;
const MIN_GAP: Partial<Record<Sfx, number>> = { emote: 0.3, chat: 0.9, diceFx: 0.25, diceFxRoll: 0.6, boardFx: 0.2, iceCrack: 0.12, impact: 0.018, clack: 0.024, roll: 0.06, settle: 0.08 };
/** Pure admission control for collision sounds (times in seconds, on the audio clock). */
export function createVoiceBudget(maxVoices = MAX_VOICES) {
  let ends: number[] = [];
  const last = new Map<string, { at: number; k: number }>();
  return (name: Sfx, now: number, start: number, length: number, k: number): boolean => {
    ends = ends.filter((end) => end > now);
    const gap = MIN_GAP[name];
    if (gap !== undefined) {
      const prev = last.get(name);
      if (prev && Math.abs(start - prev.at) < gap && k <= prev.k * 1.4) return false;
      if (ends.length >= maxVoices) return false;
      last.set(name, { at: start, k });
    }
    ends.push(start + length);
    return true;
  };
}
/**
 * Per throw: at most MAX_THROW_HITS collision sounds (floor/wall "impact" + die-on-die "clack" together),
 * and a weak hit within MIN_HIT_GAP_MS of the previous one is dropped (a hard hit still sounds). How many
 * contacts a throw has depends on the physics run and on frame timing, so this cap is the contract, not
 * a typical count.
 */
export const MAX_THROW_HITS = 16;
export const MIN_HIT_GAP_MS = 40;
export const HARD_HIT = 6;
export function createThrowHitGate(maxHits = MAX_THROW_HITS) {
  let lastHit = -Infinity,
    hits = 0;
  return (now: number, strength: number): boolean => {
    if (hits >= maxHits || (now - lastHit < MIN_HIT_GAP_MS && strength < HARD_HIT)) return false;
    lastHit = now;
    hits++;
    return true;
  };
}
/** Per-context: a new context's clock starts again at 0 (see context()). */
let budget = createVoiceBudget();
const admit = (audio: BaseAudioContext, name: Sfx, start: number, length: number, k: number) => budget(name, audio.currentTime, start, length, k);

const notes = (audio: BaseAudioContext, out: AudioNode, start: number, freqs: number[], step: number, length: number, gain: number, type: OscillatorType) =>
  freqs.forEach((f, i) => tone(audio, out, start + i * step, f, length, gain, type));

/* --------------------------------------------------------------- result sounds --------------------------------------------------------------- */
/**
 * Win / shared first place / loss / draw candidates (D, 2026-11-25), all synthesized here (no assets).
 * Compared side by side in 주사위 실험실 → 효과음 시연; the default is the one judged best for:
 *  win — bright, a sense of achievement; loss — calm, not punishing; draw — neutral, closed;
 *  shared first — the win figure without the final lift. Volume / mute settings apply as usual.
 */
export type ResultSet = "classic" | "fanfare" | "marimba" | "chime";
export const RESULT_SETS: readonly { id: ResultSet; label: string; note: string }[] = live(() => ([
  { id: "fanfare", label: tr("밝은 팡파르 (기본)"), note: tr("승리 상승 아르페지오 + 화음, 패배는 부드러운 해결 화음") },
  { id: "marimba", label: tr("마림바"), note: tr("짧은 나무 타악 느낌, 패배는 낮은 두 음") },
  { id: "chime", label: tr("종소리"), note: tr("배음이 있는 맑은 종, 무승부는 열린 5도") },
  { id: "classic", label: tr("이전 소리"), note: tr("2026-11-24까지의 승리·패배·무승부") },
]));
const RESULT_KEY = "yachtlab.sound.result";
let resultSet: ResultSet = (() => {
  try {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(RESULT_KEY) : null;
    return RESULT_SETS.some((r) => r.id === v) ? (v as ResultSet) : "fanfare";
  } catch {
    return "fanfare";
  }
})();
export const resultSoundSet = () => resultSet;
export function setResultSoundSet(id: ResultSet) {
  resultSet = id;
  try {
    localStorage.setItem(RESULT_KEY, id);
  } catch {
    /* private mode */
  }
}
/** A bell-like tone: a sine with a few decaying inharmonic partials. */
function bell(audio: BaseAudioContext, out: AudioNode, start: number, freq: number, length: number, gain: number) {
  tone(audio, out, start, freq, length, gain, "sine");
  tone(audio, out, start, freq * 2.01, length * 0.6, gain * 0.35, "sine");
  tone(audio, out, start, freq * 3.03, length * 0.35, gain * 0.15, "sine");
}
/** A short wooden pluck (triangle with a fast decay and a soft click). */
function pluck(audio: BaseAudioContext, out: AudioNode, start: number, freq: number, gain: number) {
  tone(audio, out, start, freq, 0.22, gain, "triangle");
  tone(audio, out, start, freq * 4, 0.04, gain * 0.25, "sine");
}
function playResult(audio: BaseAudioContext, out: AudioNode, t: number, name: "win" | "winShared" | "lose" | "draw") {
  const set = resultSet;
  if (set === "classic") {
    if (name === "win" || name === "winShared") {
      notes(audio, out, t, [392, 523.25, 659.25, 783.99], 0.09, 0.24, 0.15, "triangle");
      if (name === "win") [523.25, 659.25, 783.99].forEach((f) => tone(audio, out, t + 0.38, f, 0.6, 0.07, "sine"));
    } else if (name === "lose") notes(audio, out, t, [440, 392, 329.63], 0.14, 0.3, 0.12, "sine");
    else notes(audio, out, t, [523.25, 523.25], 0.16, 0.22, 0.12, "triangle");
    return;
  }
  if (set === "fanfare") {
    if (name === "win") {
      // G4 C5 E5 G5 → C6, then a warm C major chord with a little shimmer
      notes(audio, out, t, [392, 523.25, 659.25, 783.99], 0.085, 0.2, 0.14, "triangle");
      tone(audio, out, t + 0.36, 1046.5, 0.55, 0.13, "triangle");
      [523.25, 659.25, 783.99, 1046.5].forEach((f) => tone(audio, out, t + 0.4, f, 0.9, 0.055, "sine"));
      for (let i = 0; i < 5; i++) burst(audio, out, t + 0.42 + i * 0.07, 0.04, 0.025, "highpass", 7000);
    } else if (name === "winShared") {
      notes(audio, out, t, [392, 523.25, 659.25], 0.085, 0.2, 0.13, "triangle");
      [523.25, 783.99].forEach((f) => tone(audio, out, t + 0.28, f, 0.7, 0.06, "sine"));
    } else if (name === "lose") {
      // a soft plagal cadence (F → C), low and short: "끝났어요", not "졌어요!"
      [349.23, 440, 523.25].forEach((f) => tone(audio, out, t, f, 0.5, 0.05, "sine"));
      [329.63, 392, 523.25].forEach((f) => tone(audio, out, t + 0.42, f, 0.8, 0.05, "sine"));
    } else {
      // draw: two even notes closing on an open fifth
      tone(audio, out, t, 523.25, 0.25, 0.09, "triangle");
      tone(audio, out, t + 0.2, 523.25, 0.25, 0.09, "triangle");
      [392, 523.25].forEach((f) => tone(audio, out, t + 0.42, f, 0.6, 0.06, "sine"));
    }
    return;
  }
  if (set === "marimba") {
    if (name === "win") [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => pluck(audio, out, t + i * 0.07, f, 0.16));
    else if (name === "winShared") [523.25, 659.25, 783.99].forEach((f, i) => pluck(audio, out, t + i * 0.08, f, 0.15));
    else if (name === "lose") [392, 329.63].forEach((f, i) => pluck(audio, out, t + i * 0.18, f, 0.13));
    else [440, 440].forEach((f, i) => pluck(audio, out, t + i * 0.18, f, 0.13));
    return;
  }
  // chime
  if (name === "win") [783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => bell(audio, out, t + i * 0.1, f, 0.8, 0.09));
  else if (name === "winShared") [783.99, 1046.5, 1318.5].forEach((f, i) => bell(audio, out, t + i * 0.1, f, 0.7, 0.08));
  else if (name === "lose") [659.25, 523.25].forEach((f, i) => bell(audio, out, t + i * 0.2, f, 0.9, 0.07));
  else [523.25, 783.99].forEach((f) => bell(audio, out, t, f, 0.9, 0.06));
}

type MaterialEvent = "throw" | "impact" | "clack" | "roll" | "settle";
const isMaterialEvent = (name: Sfx): name is MaterialEvent =>
  name === "throw" || name === "impact" || name === "clack" || name === "roll" || name === "settle";

function materialVoice(audio: BaseAudioContext, out: AudioNode, t: number, event: MaterialEvent, material: Exclude<DiceMaterial, "plastic">, k: number) {
  const profile = dieSounds[material];
  const movement = event === "throw" || event === "roll";
  const body = event === "impact" || event === "settle";
  const taps = event === "throw" ? 3 : event === "roll" ? 2 : 1;
  for (let tap = 0; tap < taps; tap++) {
    const start = t + tap * jitter(.18) * .026;
    const take = ROUND_ROBIN_TAKES[roundRobin(material + "." + event)];
    const pitch = profile.frequency * jitter(.05) * take.pitch * velocityPitch(k) * (event === "clack" ? 1.24 : 1);
    const strength = k * jitter(.16) * (movement ? (.52 - tap * .08) : 1);
    // harder hits ring the upper modes relatively more (brightness follows impact speed)
    modes(audio, out, start, profile.overtones.map((ratio, index) => [
      pitch * Math.pow(ratio, take.spread), profile.decay * take.decay * (body ? 1 : .74) / (1 + index * .33), .13 * strength * (index ? .55 + .45 * k : 1) / (1 + index * .8),
    ]));
  }
  if (body) tone(audio, out, t, profile.body * jitter(.12), .055, .19 * k, "sine", profile.body * .63);
  burst(audio, out, t, movement ? .065 : .021, (material === "lava" ? .12 : .065) * k, "bandpass", profile.texture, undefined, .75);
}

function emoteVoice(audio: BaseAudioContext, out: AudioNode, t: number, pack: EmoteSound, k: number) {
  switch (pack) {
    case "clap":
      for (let i = 0; i < 3; i++) burst(audio, out, t + i * .055, .023, .2 * k, "bandpass", 1700 * jitter(.24), 1050);
      break;
    case "party":
      burst(audio, out, t, .13, .14 * k, "highpass", 2600, 5500);
      notes(audio, out, t + .04, [659, 880, 1175], .049, .12, .07 * k, "triangle");
      break;
    case "fire":
      burst(audio, out, t, .22, .12 * k, "bandpass", 390, 1750);
      for (let i = 0; i < 5; i++) burst(audio, out, t + i * .031, .014, .07 * k, "highpass", 3300 * jitter(.28));
      break;
    case "bolt":
      burst(audio, out, t, .095, .14 * k, "bandpass", 3400, 450);
      tone(audio, out, t + .018, 900, .075, .045 * k, "sawtooth", 170);
      break;
    case "gem":
      notes(audio, out, t, [1480, 2218, 2960], .043, .19, .085 * k, "sine");
      break;
    case "rattle":
      settling(audio, out, t, .45 * k);
      break;
    case "rocket":
      burst(audio, out, t, .22, .13 * k, "bandpass", 340, 2300);
      tone(audio, out, t + .03, 280, .16, .075 * k, "triangle", 1020);
      break;
    case "wave":
      burst(audio, out, t, .26, .12 * k, "lowpass", 490, 1350);
      tone(audio, out, t, 290, .22, .07 * k, "sine", 160);
      break;
    case "chime":
      notes(audio, out, t, [740, 1109], .061, .16, .078 * k, "sine");
      break;
    case "sigh":
      tone(audio, out, t, 430, .16, .085 * k, "sine", 270);
      break;
    case "pop":
      tone(audio, out, t, 460, .085, .1 * k, "triangle", 780);
      break;
  }
}

/** Short themed accents for upgraded dice landings and board reactions (quiet, under the dice sounds). */
function landVoice(audio: BaseAudioContext, out: AudioNode, t: number, kind: LandSound, k: number) {
  switch (kind) {
    case "fizz":
      burst(audio, out, t, 0.32, 0.07 * k, "highpass", 5200, 8000);
      for (let i = 0; i < 6; i++) tone(audio, out, t + Math.random() * 0.25, 2400 + Math.random() * 2400, 0.03, 0.02 * k, "sine");
      break;
    case "pop":
      tone(audio, out, t, 520, 0.08, 0.07 * k, "sine", 900);
      tone(audio, out, t + 0.07, 760, 0.07, 0.05 * k, "sine", 1200);
      break;
    case "chime":
      [1318.5, 1760].forEach((f, i) => bell(audio, out, t + i * 0.06, f, 0.5, 0.035 * k));
      break;
    case "bell":
      [1046.5, 1568].forEach((f, i) => bell(audio, out, t + i * 0.09, f, 0.8, 0.04 * k));
      break;
    case "ice":
      [2637, 3136, 3951].forEach((f, i) => tone(audio, out, t + i * 0.035, f, 0.25, 0.03 * k, "sine"));
      burst(audio, out, t, 0.12, 0.04 * k, "highpass", 6000);
      break;
    case "thud":
      tone(audio, out, t, 110, 0.18, 0.12 * k, "sine", 55);
      burst(audio, out, t, 0.1, 0.05 * k, "lowpass", 600, 200);
      break;
    case "crack":
      for (let i = 0; i < 3; i++) burst(audio, out, t + i * 0.025, 0.02, 0.07 * k, "bandpass", 2600 + i * 700, undefined, 2);
      break;
    case "spark":
      for (let i = 0; i < 5; i++) burst(audio, out, t + i * 0.03, 0.015, 0.06 * k, "highpass", 5000 + Math.random() * 3000);
      break;
    case "zap":
      tone(audio, out, t, 1800, 0.09, 0.03 * k, "sawtooth", 300);
      burst(audio, out, t, 0.08, 0.05 * k, "bandpass", 3600, 1200, 1.4);
      break;
    case "fire":
      burst(audio, out, t, 0.35, 0.08 * k, "bandpass", 500, 1600, 0.7);
      for (let i = 0; i < 4; i++) burst(audio, out, t + 0.05 + i * 0.06, 0.012, 0.05 * k, "highpass", 3500);
      break;
    case "coin":
      tone(audio, out, t, 1975.5, 0.12, 0.035 * k, "square");
      tone(audio, out, t + 0.06, 2637, 0.2, 0.03 * k, "square");
      break;
    case "whoosh":
      burst(audio, out, t, 0.3, 0.06 * k, "bandpass", 600, 2600, 0.8);
      break;
    case "glass":
      [2093, 3136].forEach((f, i) => bell(audio, out, t + i * 0.04, f, 0.35, 0.03 * k));
      break;
    case "petal":
      // a breath of wind over a few soft, high, quiet notes
      burst(audio, out, t, 0.28, 0.035 * k, "bandpass", 1800, 900, 0.9);
      [1760, 2349, 2637].forEach((f, i) => tone(audio, out, t + 0.05 + i * 0.06, f, 0.22, 0.014 * k, "sine"));
      break;
    case "relay":
      // relay ticks and a short electronic rise: two clicks, a square blip, a faint high ping
      burst(audio, out, t, 0.04, 0.05 * k, "highpass", 3200);
      burst(audio, out, t + 0.07, 0.04, 0.04 * k, "highpass", 4200);
      tone(audio, out, t + 0.02, 660, 0.1, 0.02 * k, "square", 1320);
      tone(audio, out, t + 0.12, 2637, 0.18, 0.012 * k, "sine");
      break;
    case "gild":
      // a struck gilded plate: a warm metallic ring with its octave above
      bell(audio, out, t, 988, 0.5, 0.04 * k);
      bell(audio, out, t + 0.03, 1976, 0.4, 0.02 * k);
      burst(audio, out, t, 0.06, 0.02 * k, "bandpass", 4000, 2500);
      break;
    case "orbit":
      // a slow sine sweep with a quiet fifth: gravity bending a note
      tone(audio, out, t, 330, 0.5, 0.035 * k, "sine", 247);
      tone(audio, out, t + 0.04, 494, 0.45, 0.02 * k, "sine", 370);
      burst(audio, out, t, 0.4, 0.012 * k, "lowpass", 900, 300);
      break;
    case "shimmer":
      // light curtains: three soft rising partials with a slow airy swell
      [880, 1318, 1760].forEach((f, i) => tone(audio, out, t + i * 0.07, f, 0.5, 0.016 * k, "sine", f * 1.02));
      burst(audio, out, t, 0.5, 0.012 * k, "bandpass", 3000, 5000, 0.6);
      break;
    case "bubble":
      // two rising water blips and a faint low swell
      tone(audio, out, t, 420, 0.09, 0.05 * k, "sine", 900);
      tone(audio, out, t + 0.07, 560, 0.08, 0.04 * k, "sine", 1200);
      burst(audio, out, t, 0.25, 0.02 * k, "lowpass", 500, 300);
      break;
    case "cosmic":
      tone(audio, out, t, 660, 0.6, 0.035 * k, "sine", 1320);
      [1568, 2093, 2637].forEach((f, i) => tone(audio, out, t + 0.08 + i * 0.07, f, 0.3, 0.02 * k, "sine"));
      break;
  }
}

export function playEmoteSfx(id: string, level = 1) {
  // The Die emotes in the original C style (DIE-DESIGN-2): one sequence per level, timed to the acting.
  // The free emotes cannot be upgraded and always show their Lv.2 acting, so a redrawn free emote also sounds as Lv.2.
  const slug = id.slice("emote.".length);
  if (socialItem(id)?.acquisition === "default" && (DIE_C_SERIES3_IDS as readonly string[]).includes(slug)) level = Math.max(2, level);
  const dieC = `${slug}.${Math.max(1, Math.min(3, Math.round(level)))}`;
  if (DIE_C_VOICES[dieC]) {
    playSfx("emoteLv3", { voice: dieC });
    return;
  }
  if (level >= 3 && EMOTE_VOICES[id.slice("emote.".length)]) {
    playSfx("emoteLv3", { voice: id.slice("emote.".length) });
    return;
  }
  const style = socialItem(id)?.style;
  playSfx("emote", { emote: style === "spark" ? "chime" : style === "impact" ? "bolt" : emoteSound(id), intensity: style === "impact" ? .55 : .75 });
}

type Voice = (audio: BaseAudioContext, out: AudioNode, t: number) => void;
/** "Ha" syllable: a voiced pulse with a vowel-like band (laughs, cheers). */
function syllable(audio: BaseAudioContext, out: AudioNode, t: number, f: number, len: number, gain: number, vowel = 900) {
  const o = audio.createOscillator();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * 0.86, t + len);
  const bp = audio.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = vowel;
  bp.Q.value = 3;
  const g = silentGain(audio);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(bp).connect(g).connect(out);
  o.start(t);
  o.stop(t + len + 0.02);
  burst(audio, out, t, 0.03, gain * 0.25, "highpass", 3000);
}
/**
 * Chat-line accents by mood (A2): one or two soft notes, 0.1–0.3 s, quieter than emote voices. They are
 * a hint of the line's feeling, not a jingle: calm lines have none, and `playChatSfx` skips tiers below epic.
 */
export const CHAT_VOICES: Record<string, Voice> = {
  cheer: (a, o, t) => notes(a, o, t, [660, 880], 0.07, 0.12, 0.05, "sine"),
  ask: (a, o, t) => tone(a, o, t, 420, 0.16, 0.05, "sine", 620),
  sigh: (a, o, t) => tone(a, o, t, 340, 0.28, 0.045, "sine", 230),
  plead: (a, o, t) => notes(a, o, t, [392, 392], 0.14, 0.1, 0.045, "triangle"),
  shout: (a, o, t) => { burst(a, o, t, 0.05, 0.07, "bandpass", 1800, 900, 1); tone(a, o, t, 520, 0.14, 0.07, "triangle", 330); },
};
/** Which moods and tiers get a sound at all (kept sparse so busy chats stay pleasant). */
export const CHAT_SOUND_TIERS: ReadonlySet<string> = new Set(["epic", "legendary", "mythic"]);
export function playChatSfx(mood: string, tier: string) {
  if (!CHAT_SOUND_TIERS.has(tier) || !CHAT_VOICES[mood]) return;
  playSfx("chat", { voice: mood, intensity: tier === "mythic" ? 0.85 : 0.7 });
}

/** Dedicated Lv.3 emote sounds (one per emote, all synthesized here). */
export const EMOTE_VOICES: Record<string, Voice> = {
  smile: (a, o, t) => notes(a, o, t, [784, 988], 0.08, 0.18, 0.06, "sine"),
  party: (a, o, t) => { burst(a, o, t, 0.05, 0.16, "highpass", 2000); burst(a, o, t + 0.04, 0.25, 0.06, "highpass", 6000, 9000); notes(a, o, t + 0.08, [659, 880, 1175, 1568], 0.05, 0.14, 0.05, "triangle"); },
  clap: (a, o, t) => { for (let i = 0; i < 6; i++) burst(a, o, t + i * 0.11 + Math.random() * 0.02, 0.03, 0.16, "bandpass", 1500 * jitter(0.2), 1000, 1.2); },
  thumb: (a, o, t) => { tone(a, o, t, 520, 0.08, 0.07, "triangle", 780); tone(a, o, t + 0.08, 1040, 0.16, 0.05, "sine"); },
  laugh: (a, o, t) => { [0, 0.13, 0.26, 0.39, 0.52].forEach((d, i) => syllable(a, o, t + d, 320 - i * 12, 0.1, 0.12, 1000)); },
  wow: (a, o, t) => { const osc = a.createOscillator(); const g = silentGain(a); osc.type = "triangle"; osc.frequency.setValueAtTime(330, t); osc.frequency.exponentialRampToValueAtTime(660, t + 0.18); osc.frequency.exponentialRampToValueAtTime(440, t + 0.4); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45); osc.connect(g).connect(o); osc.start(t); osc.stop(t + 0.5); },
  cry: (a, o, t) => { [0, 0.22, 0.44].forEach((d, i) => syllable(a, o, t + d, 520 - i * 40, 0.2, 0.08, 700)); tone(a, o, t + 0.6, 400, 0.35, 0.04, "sine", 300); },
  handshake: (a, o, t) => { burst(a, o, t, 0.05, 0.08, "lowpass", 900); notes(a, o, t + 0.06, [523, 659], 0.1, 0.2, 0.05, "sine"); },
  fire: (a, o, t) => { burst(a, o, t, 0.4, 0.12, "bandpass", 350, 1800, 0.7); for (let i = 0; i < 8; i++) burst(a, o, t + 0.03 + Math.random() * 0.35, 0.012, 0.07, "highpass", 3000 + Math.random() * 3000); },
  dice: (a, o, t) => { for (let i = 0; i < 5; i++) dieOnDie(a, o, t + i * 0.05 * jitter(0.3), 0.5); dieOnTable(a, o, t + 0.3, 0.5); },
  sparkles: (a, o, t) => { for (let i = 0; i < 7; i++) tone(a, o, t + i * 0.045, 2000 + Math.random() * 2400, 0.14, 0.03, "sine"); },
  crown: (a, o, t) => { notes(a, o, t, [523, 659, 784], 0.07, 0.2, 0.06, "square"); bell(a, o, t + 0.24, 1568, 0.6, 0.05); },
  cool: (a, o, t) => { burst(a, o, t, 0.18, 0.05, "bandpass", 1500, 4000); tone(a, o, t + 0.12, 2637, 0.25, 0.04, "sine"); },
  think: (a, o, t) => { tone(a, o, t, 220, 0.4, 0.06, "sine", 200); tone(a, o, t + 0.05, 330, 0.35, 0.03, "sine", 300); },
  sweat: (a, o, t) => { syllable(a, o, t, 400, 0.12, 0.07, 1200); syllable(a, o, t + 0.14, 360, 0.18, 0.06, 900); tone(a, o, t + 0.2, 1200, 0.1, 0.03, "sine", 600); },
  please: (a, o, t) => notes(a, o, t, [659, 587, 659], 0.14, 0.22, 0.05, "sine"),
  sleepy: (a, o, t) => { burst(a, o, t, 0.5, 0.05, "lowpass", 500, 250); tone(a, o, t + 0.5, 180, 0.4, 0.05, "sine", 150); },
  yay: (a, o, t) => { syllable(a, o, t, 420, 0.12, 0.1, 1300); syllable(a, o, t + 0.13, 560, 0.24, 0.11, 1500); burst(a, o, t + 0.1, 0.2, 0.05, "highpass", 6000); },
  fired_up: (a, o, t) => { burst(a, o, t, 0.22, 0.12, "bandpass", 900, 500, 0.9); burst(a, o, t + 0.3, 0.22, 0.1, "bandpass", 900, 500, 0.9); },
  clover: (a, o, t) => notes(a, o, t, [1047, 1319, 1568, 2093], 0.06, 0.16, 0.04, "sine"),
  target: (a, o, t) => { burst(a, o, t, 0.12, 0.06, "highpass", 2000, 5000); tone(a, o, t + 0.13, 180, 0.12, 0.14, "sine", 70); burst(a, o, t + 0.13, 0.03, 0.12, "bandpass", 2400); },
  hundred: (a, o, t) => { tone(a, o, t, 140, 0.12, 0.16, "sine", 60); burst(a, o, t, 0.04, 0.12, "lowpass", 1200); notes(a, o, t + 0.12, [1319, 1760], 0.07, 0.15, 0.05, "triangle"); },
  rocket: (a, o, t) => { burst(a, o, t, 0.7, 0.12, "bandpass", 250, 2200, 0.8); tone(a, o, t + 0.1, 200, 0.6, 0.05, "sawtooth", 900); },
  rainbow: (a, o, t) => notes(a, o, t, [523, 587, 659, 784, 880, 1047, 1175], 0.05, 0.2, 0.04, "sine"),
  whale: (a, o, t) => { tone(a, o, t, 260, 0.6, 0.06, "sine", 180); burst(a, o, t + 0.35, 0.3, 0.08, "lowpass", 1500, 400); },
  bolt: (a, o, t) => { burst(a, o, t, 0.06, 0.18, "highpass", 3000); burst(a, o, t + 0.05, 0.5, 0.12, "lowpass", 600, 80); },
  cake: (a, o, t) => { tone(a, o, t, 440, 0.12, 0.08, "sine", 300); tone(a, o, t + 0.12, 523, 0.25, 0.05, "triangle"); },
  gem: (a, o, t) => { [2093, 2637, 3136].forEach((f, i) => bell(a, o, t + i * 0.05, f, 0.5, 0.035)); },
  trophy: (a, o, t) => { notes(a, o, t, [392, 523, 659, 784], 0.08, 0.2, 0.06, "square"); [523, 659, 784].forEach((f) => tone(a, o, t + 0.34, f, 0.5, 0.03, "triangle")); },
  starlight: (a, o, t) => { for (let i = 0; i < 9; i++) bell(a, o, t + i * 0.05, 1568 * Math.pow(2, (i % 5) / 12 * 3), 0.4, 0.025); },
  angry: (a, o, t) => { syllable(a, o, t, 160, 0.25, 0.1, 500); burst(a, o, t + 0.1, 0.2, 0.05, "highpass", 4000); },
  rage: (a, o, t) => { syllable(a, o, t, 140, 0.35, 0.13, 450); burst(a, o, t + 0.1, 0.4, 0.08, "highpass", 4000, 8000); tone(a, o, t, 70, 0.4, 0.08, "sawtooth", 60); },
  // EMOTE-MOTION-2: the sounds follow the motion (src/emote-art/symbol-art.css): ? leans, then its dot lands (≈ 0.58 s); ! lands at ≈ 0.46 s
  question: (a, o, t) => { tone(a, o, t, 440, 0.18, 0.07, "triangle", 660); tone(a, o, t + 0.58, 740, 0.09, 0.04, "sine", 560); },
  question2: (a, o, t) => { tone(a, o, t, 440, 0.15, 0.06, "triangle", 660); tone(a, o, t + 0.42, 520, 0.18, 0.06, "triangle", 820); tone(a, o, t + 0.58, 740, 0.08, 0.035, "sine", 560); tone(a, o, t + 1.0, 780, 0.08, 0.035, "sine", 590); },
  exclaim: (a, o, t) => { tone(a, o, t + 0.1, 1320, 0.14, 0.03, "sine", 700); tone(a, o, t + 0.46, 880, 0.12, 0.07, "square"); burst(a, o, t + 0.46, 0.05, 0.06, "lowpass", 900); },
  exclaim2: (a, o, t) => { tone(a, o, t + 0.1, 1320, 0.14, 0.03, "sine", 700); tone(a, o, t + 0.46, 880, 0.08, 0.06, "square"); tone(a, o, t + 0.72, 1175, 0.12, 0.06, "square"); },
  interrobang: (a, o, t) => { tone(a, o, t, 440, 0.14, 0.06, "triangle", 760); tone(a, o, t + 0.62, 1320, 0.14, 0.03, "sine", 700); tone(a, o, t + 0.98, 1047, 0.12, 0.06, "square"); },
  smirk: (a, o, t) => { syllable(a, o, t, 260, 0.1, 0.07, 700); syllable(a, o, t + 0.12, 240, 0.14, 0.05, 600); },
  confident: (a, o, t) => { notes(a, o, t, [392, 494, 587], 0.07, 0.14, 0.05, "triangle"); tone(a, o, t + 0.22, 784, 0.3, 0.04, "sine"); },
  gasp: (a, o, t) => { burst(a, o, t, 0.16, 0.1, "bandpass", 1800, 2600, 1.2); tone(a, o, t, 600, 0.12, 0.04, "sine", 900); },
  gift: (a, o, t) => { for (let i = 0; i < 3; i++) burst(a, o, t + i * 0.08, 0.04, 0.06, "bandpass", 900); tone(a, o, t + 0.3, 600, 0.08, 0.07, "sine", 1100); notes(a, o, t + 0.36, [1319, 1568, 2093], 0.05, 0.2, 0.04, "sine"); },
  pensive: (a, o, t) => { tone(a, o, t, 330, 0.4, 0.04, "sine", 220); },
  // ---- EMOTE-CATALOG-2 (2026-12): one short, dedicated sound per new emote, all synthesized ----
  hope_hands: (a, o, t) => { notes(a, o, t, [659, 784], 0.12, 0.3, 0.045, "sine"); bell(a, o, t + 0.3, 1568, 0.6, 0.04); },
  glitter_eyes: (a, o, t) => { for (let i = 0; i < 5; i++) tone(a, o, t + i * 0.05, 2400 + i * 420, 0.12, 0.03, "sine"); },
  banzai: (a, o, t) => { syllable(a, o, t, 440, 0.14, 0.1, 1300); syllable(a, o, t + 0.15, 600, 0.26, 0.11, 1500); burst(a, o, t + 0.1, 0.25, 0.06, "highpass", 5000); },
  heart_die: (a, o, t) => { tone(a, o, t, 523, 0.1, 0.07, "sine"); tone(a, o, t + 0.12, 659, 0.1, 0.07, "sine"); tone(a, o, t + 0.28, 784, 0.35, 0.06, "sine", 880); },
  wave_hi: (a, o, t) => { tone(a, o, t, 659, 0.1, 0.06, "triangle"); tone(a, o, t + 0.12, 880, 0.2, 0.06, "triangle", 988); },
  sigh_puff: (a, o, t) => { burst(a, o, t, 0.6, 0.06, "bandpass", 700, 260, 0.6); tone(a, o, t, 300, 0.55, 0.035, "sine", 190); },
  teary: (a, o, t) => { [0, 0.2, 0.4].forEach((d, i) => syllable(a, o, t + d, 560 - i * 50, 0.14, 0.14, 800)); burst(a, o, t + 0.62, 0.15, 0.05, "bandpass", 3000, 1500, 1.4); },
  steaming: (a, o, t) => { burst(a, o, t, 0.5, 0.11, "bandpass", 1400, 500, 0.8); tone(a, o, t + 0.1, 150, 0.4, 0.05, "sawtooth", 110); },
  mull_over: (a, o, t) => { tone(a, o, t, 196, 0.5, 0.05, "sine", 175); tone(a, o, t + 0.3, 262, 0.4, 0.04, "sine", 240); tone(a, o, t + 0.62, 330, 0.18, 0.035, "triangle"); },
  wait_tap: (a, o, t) => { for (let i = 0; i < 4; i++) tone(a, o, t + i * 0.16, i % 2 ? 1500 : 1900, 0.05, 0.07, "square"); burst(a, o, t + 0.7, 0.3, 0.05, "highpass", 5000); },
  tongue_out: (a, o, t) => { tone(a, o, t, 300, 0.12, 0.07, "triangle", 640); tone(a, o, t + 0.14, 640, 0.1, 0.06, "triangle", 300); tone(a, o, t + 0.3, 880, 0.12, 0.05, "square"); },
  wink_pose: (a, o, t) => { tone(a, o, t, 1175, 0.07, 0.05, "sine"); tone(a, o, t + 0.1, 1568, 0.18, 0.05, "sine"); burst(a, o, t + 0.1, 0.1, 0.04, "highpass", 7000); },
  star_struck: (a, o, t) => { for (let i = 0; i < 8; i++) bell(a, o, t + i * 0.045, 1568 * Math.pow(2, (i % 4) / 12 * 4), 0.35, 0.025); },
  v_sign: (a, o, t) => { notes(a, o, t, [784, 988, 1175], 0.07, 0.14, 0.05, "triangle"); burst(a, o, t + 0.2, 0.12, 0.05, "highpass", 6000); },
  jaw_drop: (a, o, t) => { tone(a, o, t, 880, 0.35, 0.08, "triangle", 160); burst(a, o, t + 0.3, 0.1, 0.12, "lowpass", 600); },
  knocked_out: (a, o, t) => { tone(a, o, t, 420, 0.3, 0.07, "sine", 120); tone(a, o, t + 0.34, 90, 0.18, 0.14, "sine", 50); burst(a, o, t + 0.34, 0.06, 0.1, "lowpass", 900); notes(a, o, t + 0.55, [1760, 2093, 1760], 0.09, 0.12, 0.025, "sine"); },
  rain_cloud: (a, o, t) => { burst(a, o, t, 0.8, 0.07, "highpass", 4000, 6000); burst(a, o, t + 0.3, 0.7, 0.14, "lowpass", 400, 70); },
  cold_sweat: (a, o, t) => { for (let i = 0; i < 6; i++) tone(a, o, t + i * 0.06, 520 + (i % 2) * 40, 0.05, 0.05, "triangle"); tone(a, o, t + 0.4, 1200, 0.1, 0.04, "sine", 600); },
  flex_die: (a, o, t) => { tone(a, o, t, 110, 0.18, 0.12, "sawtooth", 160); notes(a, o, t + 0.16, [392, 523], 0.08, 0.2, 0.06, "square"); burst(a, o, t + 0.16, 0.1, 0.08, "highpass", 4000); },
  dizzy_spin: (a, o, t) => { tone(a, o, t, 330, 0.8, 0.05, "sine", 880); tone(a, o, t + 0.4, 880, 0.5, 0.04, "sine", 300); },
  bow_nod: (a, o, t) => { notes(a, o, t, [440, 523], 0.16, 0.22, 0.045, "sine"); bell(a, o, t + 0.34, 1319, 0.5, 0.03); },
  siren_alert: (a, o, t) => { for (let i = 0; i < 3; i++) tone(a, o, t + i * 0.27, 620, 0.26, 0.07, "square", 960); },
  head_pop: (a, o, t) => { tone(a, o, t, 180, 0.3, 0.06, "sine", 420); burst(a, o, t + 0.3, 0.1, 0.2, "lowpass", 800); burst(a, o, t + 0.3, 0.3, 0.1, "highpass", 3500, 800); },
  magma_die: (a, o, t) => { burst(a, o, t, 0.7, 0.1, "lowpass", 500, 250); for (let i = 0; i < 5; i++) tone(a, o, t + 0.08 + i * 0.12, 120 + i * 18, 0.08, 0.08, "sine", 220); },
  heart_pound: (a, o, t) => { [0, 0.16, 0.5, 0.66].forEach((d, i) => { tone(a, o, t + d, i % 2 ? 70 : 85, 0.12, 0.2, "sine", 45); burst(a, o, t + d, 0.04, 0.06, "lowpass", 300); }); },
  gold_medal: (a, o, t) => { notes(a, o, t, [523, 659, 784, 1047], 0.09, 0.22, 0.055, "square"); bell(a, o, t + 0.4, 2093, 0.7, 0.045); },
  standing_ovation: (a, o, t) => { for (let i = 0; i < 9; i++) burst(a, o, t + i * 0.09 + Math.random() * 0.03, 0.03, 0.2, "bandpass", 1500 * jitter(0.2), 1000, 1.2); syllable(a, o, t + 0.1, 440, 0.2, 0.11, 1300); },
  comeback_flame: (a, o, t) => { tone(a, o, t, 82, 0.2, 0.18, "sine", 55); tone(a, o, t + 0.22, 82, 0.2, 0.18, "sine", 55); burst(a, o, t + 0.1, 0.6, 0.12, "bandpass", 400, 2000, 0.7); notes(a, o, t + 0.45, [392, 523, 659], 0.07, 0.2, 0.05, "square"); },
  ghost_die: (a, o, t) => { tone(a, o, t, 220, 0.8, 0.05, "sine", 520); tone(a, o, t + 0.1, 224, 0.8, 0.04, "sine", 530); bell(a, o, t + 0.5, 2093, 0.5, 0.025); },
  hug_die: (a, o, t) => { notes(a, o, t, [392, 494, 587], 0.06, 0.5, 0.04, "sine"); notes(a, o, t + 0.04, [196, 247, 294], 0.06, 0.5, 0.035, "triangle"); },
  yacht_row: (a, o, t) => { for (let i = 0; i < 5; i++) dieOnDie(a, o, t + i * 0.1 * jitter(0.15), 0.45); notes(a, o, t + 0.55, [523, 659, 784, 1047, 1319], 0.07, 0.3, 0.05, "square"); bell(a, o, t + 0.95, 2093, 0.8, 0.045); },
  golden_six: (a, o, t) => { dieOnTable(a, o, t, 0.6); [1319, 1568, 2093, 2637].forEach((f, i) => bell(a, o, t + 0.12 + i * 0.07, f, 0.7, 0.04)); },
  reversal_bolt: (a, o, t) => { burst(a, o, t, 0.06, 0.2, "highpass", 3000); burst(a, o, t + 0.05, 0.6, 0.14, "lowpass", 700, 70); notes(a, o, t + 0.4, [392, 523, 659, 784], 0.07, 0.22, 0.055, "square"); },
  lucky_halo: (a, o, t) => { [1047, 1319, 1568, 2093].forEach((f, i) => bell(a, o, t + i * 0.09, f, 0.9, 0.035)); tone(a, o, t, 262, 1, 0.025, "sine"); tone(a, o, t, 392, 1, 0.025, "sine"); },
  challenge_flame: (a, o, t) => { for (let i = 0; i < 3; i++) { tone(a, o, t + i * 0.18, 90, 0.14, 0.2, "sine", 50); burst(a, o, t + i * 0.18, 0.05, 0.1, "lowpass", 800); } burst(a, o, t + 0.2, 0.55, 0.1, "bandpass", 500, 2200, 0.7); },
  yacht_voyage: (a, o, t) => { tone(a, o, t, 130, 0.9, 0.09, "sawtooth", 125); tone(a, o, t + 0.02, 196, 0.9, 0.05, "sawtooth", 188); burst(a, o, t + 0.7, 0.6, 0.08, "bandpass", 900, 2500, 0.6); notes(a, o, t + 0.9, [523, 659, 784], 0.1, 0.3, 0.04, "sine"); },
  dice_galaxy: (a, o, t) => { tone(a, o, t, 110, 1.4, 0.05, "sine", 220); for (let i = 0; i < 10; i++) bell(a, o, t + i * 0.07, 1568 * Math.pow(2, (i % 6) / 12 * 3), 0.5, 0.022); dieOnDie(a, o, t + 0.5, 0.4); },
  champion_crown: (a, o, t) => { notes(a, o, t, [392, 523, 659, 784], 0.1, 0.24, 0.06, "square"); [523, 659, 784, 1047].forEach((f) => tone(a, o, t + 0.45, f, 0.8, 0.03, "triangle")); for (let i = 0; i < 6; i++) burst(a, o, t + 0.5 + i * 0.1, 0.1, 0.08, "highpass", 3000 + i * 500); },
};

/** DIE-DESIGN-2: the 14 Die emotes' per-level sound sequences (src/emote-art/die-c/voices.ts), keyed "<slug>.<level>". */
export const DIE_C_VOICES = makeDieCVoices({ tone, burst, bell, notes, syllable, dieOnDie });

/**
 * Render one effect offline through the same buses and limiter as the live mix (measurement and tests:
 * `scripts/audio/measure-levels.mjs`). `volume` is the effects slider position.
 */
export async function renderSfx(name: Sfx, options: SfxOptions = {}, volume = 1, seconds = 2.5, sampleRate = 44100): Promise<AudioBuffer> {
  const off = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const g = buildGraph(off);
  g.sfx.gain.value = volumeCurve(volume) * SFX_HEADROOM;
  const k = Math.max(0.15, Math.min(1, options.intensity ?? 1));
  dispatch(off, g.buses[busOf(name)], name, options, 0.01 + (options.delay ?? 0), k, () => true);
  return off.startRendering();
}

/**
 * Render a sequence of effects offline through the live buses, limiter and the real voice budget
 * (FX-1 stress test: a whole throw's worth of collisions, accents and a yacht moment at once).
 */
export async function renderSfxSequence(events: { name: Sfx; at: number; options?: SfxOptions }[], volume = 0.7, seconds = 3, sampleRate = 44100): Promise<{ buffer: AudioBuffer; admitted: number; requested: number }> {
  const off = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const g = buildGraph(off);
  g.sfx.gain.value = volumeCurve(volume) * SFX_HEADROOM;
  const budget = createVoiceBudget();
  let admitted = 0;
  for (const e of events) {
    const k = Math.max(0.15, Math.min(1, e.options?.intensity ?? 1));
    const out = voice(off, g.buses[busOf(e.name)], e.options?.pan ?? 0);
    dispatch(off, out, e.name, e.options ?? {}, 0.01 + e.at, k, (n, start, length, kk) => {
      const ok = budget(n, e.at, start - 0.01, length, kk);
      if (ok) admitted++;
      return ok;
    });
  }
  return { buffer: await off.startRendering(), admitted, requested: events.length };
}

export function playSfx(name: Sfx, options: SfxOptions = {}) {
  const delay = Math.max(0, options.delay ?? 0);
  const engine = ready();
  soundLog.push({ name, delay, played: !!engine, pack: options.material ?? options.emote, at: typeof performance !== "undefined" ? performance.now() : 0 });
  if (soundLog.length > 200) soundLog.splice(0, soundLog.length - 200);
  if (!engine || !graph) return;
  const { audio } = engine;
  const k = Math.max(0.15, Math.min(1, options.intensity ?? 1));
  // Each sound goes through its own gate so a closing preview can fade out what is still ringing.
  const gate = audio.createGain();
  gate.connect(graph.buses[busOf(name)]);
  liveGates.add(gate);
  window.setTimeout(() => liveGates.delete(gate), (delay + GATE_LIFETIME_S) * 1000);
  const out = voice(audio, gate, options.pan ?? 0);
  const t = audio.currentTime + delay + 0.005;
  if (busOf(name) === "moment" || name === "emoteLv3") duckListeners.forEach((fn) => fn(t, name === "emoteLv3" ? 0.9 : 1.6));
  dispatch(audio, out, name, options, t, k, (n, start, length, kk) => admit(audio, n, start, length, kk));
}
/** Longest effect tail (the Lv.3 emote voices and the win jingle stay under ~4 s). */
const GATE_LIFETIME_S = 6;
const liveGates = new Set<GainNode>();
/**
 * Fade out every effect still sounding or scheduled (about 60 ms) — for a preview dialog that closes, so
 * its throw, emote or win sound does not keep playing over the page behind it. Music is not touched.
 */
export function silenceSfx() {
  if (!ctx) return;
  const now = ctx.currentTime;
  liveGates.forEach((gate) => {
    gate.gain.cancelScheduledValues(now);
    gate.gain.setValueAtTime(gate.gain.value, now);
    gate.gain.linearRampToValueAtTime(0, now + 0.06);
    window.setTimeout(() => gate.disconnect(), 120);
  });
  liveGates.clear();
}
/** Music ducking hook: big moments lower the music for a moment so they read clearly (bgm.ts). */
const duckListeners = new Set<(at: number, seconds: number) => void>();
export function onSfxDuck(fn: (at: number, seconds: number) => void) {
  duckListeners.add(fn);
  return () => duckListeners.delete(fn);
}

/**
 * Per-sound loudness trims in dB, from `scripts/audio/measure-levels.mjs` (active RMS toward one target
 * per category, peaks kept under −8 dBFS at the default 70 %). Without them the quietest emote sounds
 * (e.g. 😏, 😤, clap) were 15 dB under the loudest and got lost under the dice.
 */
export const LV3_TRIM_DB: Record<string, number> = { smile: 1, clap: 8, thumb: 3, laugh: 8, wow: 1, cry: 6, handshake: 2, fire: 6, dice: -6, sparkles: 3, crown: -1, cool: 5, think: 2, sweat: 8, please: 2, sleepy: 3, yay: 4, fired_up: 8, clover: 2, target: -4, hundred: 1, rocket: 4, whale: 2, bolt: 4, cake: 3, gem: 1, trophy: -1, starlight: 1, angry: 5, rage: -1, question: 6, question2: 4, exclaim: 3, exclaim2: 2, interrobang: 2, smirk: 8, confident: 3, gasp: 7, gift: 2,
  // EMOTE-CATALOG-2: the quieter new voices sit near the dice hit; lift them so the typical emote is clearly louder than a die (audio-mix e2e median check)
  banzai: 4, wink_pose: 4, v_sign: 4, tongue_out: 4, hope_hands: 4, rain_cloud: 4, dizzy_spin: 4, wait_tap: 3, star_struck: 3, jaw_drop: 5, wave_hi: 5, bow_nod: 5, steaming: 5, cold_sweat: 4, glitter_eyes: 3, mull_over: 4 };
export const EMOTE_TRIM_DB: Partial<Record<EmoteSound, number>> = { pop: 7, clap: 8, fire: 8, rattle: 10, sigh: 4, wave: 5, bolt: 7, rocket: 3, gem: -2 };
export const LAND_TRIM_DB: Partial<Record<LandSound, number>> = { zap: 12, fire: 8, spark: 6, crack: 12, cosmic: 3, whoosh: 12, thud: -2, fizz: 3, coin: 2, glass: 2, pop: 2, ice: 1, petal: 6, bubble: 3, relay: 4, gild: 3, orbit: 4, shimmer: 4 };
function trimmed(audio: BaseAudioContext, out: AudioNode, db: number | undefined) {
  if (!db) return out;
  const g = audio.createGain();
  g.gain.value = Math.pow(10, db / 20);
  g.connect(out);
  return g;
}

/** Route a floor sound through the board surface and add the surface's own answer (see SURFACES). */
function surfaced(audio: BaseAudioContext, out: AudioNode, name: Sfx, surface: Surface | undefined, t: number, k: number): AudioNode {
  const s = surface ? SURFACES[surface] : null;
  if (!s || surface === "matte" || (name !== "impact" && name !== "roll" && name !== "settle")) return out;
  const g = audio.createGain();
  g.gain.value = s.gain;
  let head: AudioNode = g;
  if (s.cutoff) {
    const lp = audio.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = Math.min(16000, s.cutoff * (0.45 + 0.75 * k));
    lp.Q.value = 0.5;
    lp.connect(g);
    head = lp;
  }
  g.connect(out);
  if (name === "impact") {
    if (s.body) tone(audio, out, t, s.body[0] * jitter(0.08), s.body[1] * (0.6 + 0.6 * k), s.body[2] * k, "sine", s.body[0] * 0.7);
    if (s.ring) modes(audio, out, t, s.ring.map(([f, d, a]) => [f * jitter(0.03), d, a * k * (0.5 + 0.5 * k)]));
    if (s.texture) burst(audio, out, t, s.texture[2] * (0.7 + 0.6 * k), s.texture[3] * k, s.texture[0], s.texture[1]);
  } else if (name === "roll" && s.texture) burst(audio, out, t, s.texture[2] * 1.4, s.texture[3] * 0.5 * k, s.texture[0], s.texture[1]);
  return head;
}

type Admit = (name: Sfx, start: number, length: number, k: number) => boolean;
function dispatch(audio: BaseAudioContext, rawOut: AudioNode, name: Sfx, options: SfxOptions, t: number, k: number, admit: Admit) {
  // Collision sounds below the audible floor are skipped before any node is created.
  if (name === "impact" && k < 0.18) return;
  let out = rawOut;
  if (options.surface && options.surface !== "matte" && (name === "impact" || name === "roll" || name === "settle")) {
    // Admit once here (the surface adds its own voices), then let the die's voice through.
    if (!admit(name, t, name === "settle" ? 0.25 : 0.12, k)) return;
    out = surfaced(audio, rawOut, name, options.surface, t, k);
    admit = () => true;
  }
  if (name === "diceFxRoll") {
    if (!admit(name, t, 0.3, k)) return;
    // The same themed timbre as the landing, softer and swelling in (filtered), so it reads as the
    // effect switching on — never louder than the dice themselves.
    const land = options.land ?? "chime";
    const swell = audio.createBiquadFilter();
    swell.type = "lowpass";
    swell.frequency.setValueAtTime(900, t);
    swell.frequency.exponentialRampToValueAtTime(7000, t + 0.22);
    swell.connect(trimmed(audio, out, (LAND_TRIM_DB[land] ?? 0) - 2));
    return landVoice(audio, swell, t, land, k * 0.7);
  }
  if (name === "iceCrack") {
    if (!admit(name, t, 1, k)) return;
    // The ticks sit on the jumps of the front (src/play/ice-crack.ts): each is a sharp snap with a thin ring, harder as the crack grows, the last one
    // the loudest; between jumps a few fine crackles.
    const plan = iceCrackPlan(k * 1.3), o = trimmed(audio, out, 6);
    plan.ticks.forEach((dt, i) => {
      const at = t + dt, g = k * (0.55 + 0.45 * ((i + 1) / plan.steps));
      burst(audio, o, at, 0.02, 0.07 * g, "bandpass", 2800 + Math.random() * 2400, undefined, 2);
      burst(audio, o, at + 0.008, 0.03, 0.04 * g, "highpass", 6500);
      tone(audio, o, at, 2900 + i * 260, 0.07, 0.014 * g, "sine");
      if (i === 0 || i === plan.steps - 1) tone(audio, o, at, 190, 0.09, 0.05 * g, "sine", 90);
      const span = (i + 1 < plan.steps ? plan.ticks[i + 1] : plan.dur) - dt;
      for (let c = 1; c <= 2; c++) burst(audio, o, at + span * 0.22 * c, 0.012, 0.03 * g, "highpass", 5000 + Math.random() * 3000);
    });
    tone(audio, o, t + plan.dur, 3400, 0.25, 0.012 * k, "sine");
    return;
  }
  if (name === "diceFx" || name === "boardFx") {
    if (!admit(name, t, 0.4, k)) return;
    const land = options.land ?? "chime";
    return landVoice(audio, trimmed(audio, out, LAND_TRIM_DB[land]), t, land, name === "boardFx" ? k * 0.7 : k);
  }
  if (name === "emoteLv3") {
    if (!admit("emote", t, 0.6, k)) return;
    const v = options.voice ?? "";
    if (DIE_C_VOICES[v]) return DIE_C_VOICES[v](audio, out, t);
    return EMOTE_VOICES[v]?.(audio, trimmed(audio, out, LV3_TRIM_DB[v]), t);
  }
  if (name === "chat") {
    if (!admit(name, t, 0.4, k)) return;
    return CHAT_VOICES[options.voice ?? ""]?.(audio, out, t);
  }
  if (name === "emote") {
    if (!admit(name, t, .36, k)) return;
    const pack = options.emote ?? "pop";
    return emoteVoice(audio, trimmed(audio, out, EMOTE_TRIM_DB[pack]), t, pack, k);
  }
  if (options.material && options.material !== "plastic" && isMaterialEvent(name)) {
    if ((name === "impact" || name === "clack") && k < .18) return;
    if (name !== "throw" && !admit(name, t, .3, k)) return;
    return materialVoice(audio, out, t, name, options.material, k);
  }
  if (variant === "v3") {
    switch (name) {
      case "impact":
        if (k < 0.18 || !admit(name, t, 0.08, k)) return;
        return v3Table(audio, out, t, k);
      case "clack":
        if (k < 0.18 || !admit(name, t, 0.04, k)) return;
        return v3Die(audio, out, t, k);
      case "roll":
        if (!admit(name, t, 0.1, k)) return;
        return v3Roll(audio, out, t, k);
      case "settle":
        if (!admit(name, t, 0.2, k)) return;
        return v3Settle(audio, out, t, k);
      case "throw":
        return v3Shake(audio, out, t, k);
      default:
        break;
    }
  }
  if (variant === "v2") {
    switch (name) {
      case "impact":
        if (k < 0.18 || !admit(name, t, 0.12, k)) return;
        return dieOnTable(audio, out, t, k);
      case "clack":
        if (k < 0.18 || !admit(name, t, 0.05, k)) return;
        return dieOnDie(audio, out, t, k);
      case "roll":
        if (!admit(name, t, 0.12, k)) return;
        return rolling(audio, out, t, k);
      case "settle":
        if (!admit(name, t, 0.25, k)) return;
        return settling(audio, out, t, k);
      case "throw":
        return shake(audio, out, t, k);
      default:
        break;
    }
  }
  switch (name) {
    case "throw": // dice leaving the hand / sliding out of a cup
      burst(audio, out, t, 0.2, 0.22 * k, "bandpass", 700, 2600, 1.1);
      break;
    case "impact": {
      // Die hitting the matte tray. Hard hits: heavy thud + sharp tick; soft hits: a short muted tap.
      const hard = Math.max(0, (k - 0.35) / 0.65);
      tone(audio, out, t, 120 + 70 * k, 0.05 + 0.07 * k, (0.16 + 0.42 * k) * (0.9 + 0.2 * hard), "sine", 56);
      burst(audio, out, t, 0.02 + 0.03 * hard, 0.1 + 0.32 * hard, "highpass", 1500 + 1500 * hard, undefined, 0.7);
      if (hard > 0.5) burst(audio, out, t + 0.012, 0.06, 0.1 * hard, "lowpass", 900, 300);
      break;
    }
    case "clack": // two dice knocking: higher, drier, shorter than a floor hit
      tone(audio, out, t, 520 + 160 * k, 0.03, 0.18 * k, "square", 340);
      burst(audio, out, t, 0.022, 0.22 * k, "bandpass", 3200, undefined, 2.2);
      break;
    case "roll": // a die rolling over its edges: a faint dry rumble
      burst(audio, out, t, 0.1, 0.07 * k, "bandpass", 520, 360, 0.9);
      break;
    case "combo": // dice springing up: a bright two-note lift
      tone(audio, out, t, 587.33, 0.13, 0.16, "triangle", 740);
      tone(audio, out, t + 0.07, 880, 0.2, 0.15, "triangle", 1046.5);
      burst(audio, out, t, 0.05, 0.06, "highpass", 3500);
      break;
    case "grand": // large straight / yacht: a fuller rising figure
      notes(audio, out, t, [523.25, 659.25, 783.99, 1046.5], 0.06, 0.2, 0.15, "triangle");
      [523.25, 783.99, 1046.5].forEach((f) => tone(audio, out, t + 0.28, f, 0.5, 0.07, "sine"));
      break;
    case "settle": // final tiny wobble
      burst(audio, out, t, 0.03, 0.12 * k, "bandpass", 2400, undefined, 2);
      tone(audio, out, t, 210, 0.05, 0.12 * k, "sine", 120);
      break;
    case "hold":
      tone(audio, out, t, 880, 0.06, 0.16, "triangle", 1180);
      burst(audio, out, t, 0.015, 0.08, "highpass", 3000);
      break;
    case "release":
      tone(audio, out, t, 700, 0.06, 0.12, "triangle", 470);
      break;
    case "score":
      notes(audio, out, t, [659.25, 987.77], 0.07, 0.16, 0.16, "sine");
      break;
    case "scoreZero":
      tone(audio, out, t, 330, 0.16, 0.12, "triangle", 260);
      break;
    case "bonus":
      notes(audio, out, t, [523.25, 659.25, 783.99, 1046.5], 0.075, 0.2, 0.15, "triangle");
      break;
    case "yacht":
      notes(audio, out, t, [523.25, 659.25, 783.99, 1046.5, 1318.5], 0.065, 0.22, 0.15, "triangle");
      [523.25, 659.25, 783.99].forEach((f) => tone(audio, out, t + 0.36, f, 0.55, 0.08, "sine"));
      break;
    case "win":
    case "winShared":
    case "lose":
    case "draw":
      playResult(audio, out, t, name);
      break;
    case "fxSparkle":
      for (let i = 0; i < 6; i++) tone(audio, out, t + i * 0.05, 1568 + i * 220, 0.12, 0.05, "sine");
      for (let i = 0; i < 4; i++) burst(audio, out, t + i * 0.07, 0.03, 0.03, "highpass", 7000);
      break;
    case "fxCoin":
      [0, 0.09, 0.18].forEach((d) => {
        tone(audio, out, t + d, 1975.5, 0.08, 0.07, "square");
        tone(audio, out, t + d + 0.05, 2637, 0.14, 0.06, "square");
      });
      break;
    case "fxBell":
      [1046.5, 1318.5, 1568].forEach((f, i) => bell(audio, out, t + i * 0.12, f, 0.7, 0.06));
      break;
    case "fxWhoosh":
      burst(audio, out, t, 0.45, 0.12, "bandpass", 400, 3200, 0.9);
      tone(audio, out, t + 0.3, 1318.5, 0.3, 0.05, "sine");
      break;
    case "fxFanfare":
      notes(audio, out, t, [523.25, 659.25, 783.99, 1046.5], 0.07, 0.18, 0.1, "square");
      tone(audio, out, t + 0.3, 1046.5, 0.45, 0.06, "triangle");
      break;
    case "drawHand": // the dice that make the hand light up: two soft wooden ticks and one warm note
      burst(audio, out, t, 0.02, 0.07, "bandpass", 1500, 2600, 2);
      burst(audio, out, t + 0.07, 0.02, 0.06, "bandpass", 1800, 3000, 2);
      tone(audio, out, t + 0.1, 659.25, 0.22, 0.07, "triangle");
      break;
    case "drawLegend": // legendary: a low drum hit, a rising open chord and a bell ring that hangs (own sound, no fanfare squares)
      tone(audio, out, t, 98, 0.45, 0.2, "sine", 55);
      burst(audio, out, t, 0.12, 0.08, "lowpass", 400);
      [392, 587.33, 783.99, 1174.66].forEach((f, i) => tone(audio, out, t + 0.16 + i * 0.06, f, 0.7, 0.06, "triangle"));
      bell(audio, out, t + 0.5, 1568, 1.2, 0.07);
      bell(audio, out, t + 0.62, 2093, 1.0, 0.04);
      break;
    case "drawMythic": // mythic: a deep boom, a wide slow swell of stacked fifths and a falling-then-rising glass shimmer
      tone(audio, out, t, 62, 0.9, 0.26, "sine", 36);
      burst(audio, out, t, 0.3, 0.1, "lowpass", 260);
      [196, 293.66, 392, 587.33, 783.99, 1174.66].forEach((f, i) => tone(audio, out, t + 0.3 + i * 0.1, f, 1.4, 0.05, i % 2 ? "triangle" : "sine"));
      [2093, 2637, 3136, 4186].forEach((f, i) => bell(audio, out, t + 0.9 + i * 0.1, f, 1.1, 0.035));
      for (let i = 0; i < 6; i++) burst(audio, out, t + 0.5 + i * 0.12, 0.04, 0.035, "highpass", 6500);
      break;
    case "fullHit": // full house (NEXT-2 §5): the triple's note and the pair's note meet in one short chord — lighter than the straight
      tone(audio, out, t, 392, 0.14, 0.1, "triangle");
      tone(audio, out, t + 0.12, 523.25, 0.14, 0.1, "triangle");
      [392, 523.25, 659.25].forEach((f) => tone(audio, out, t + 0.3, f, 0.32, 0.06, "sine"));
      break;
    case "smallHit": // small straight (FX-2, level 2): a quick airy swish that slides up, then one soft high tick — no melody, no chord
      burst(audio, out, t, 0.16, 0.035, "bandpass", 1800, 5200, 1.4);
      tone(audio, out, t, 698.46, 0.16, 0.06, "sine", 1046.5);
      tone(audio, out, t + 0.17, 1568, 0.12, 0.045, "triangle");
      break;
    case "straightHit": // large straight: five quick rising notes (in step with the dice glow), no chord tail
      [523.25, 587.33, 659.25, 783.99, 880].forEach((f, i) => tone(audio, out, t + i * STRAIGHT_STEP_S, f, 0.16, 0.12, "triangle"));
      tone(audio, out, t + 4 * STRAIGHT_STEP_S + 0.05, 1046.5, 0.3, 0.07, "sine");
      break;
    case "achievement": // a light "ding-ding" with a soft shimmer, shorter and quieter than the bonus chime
      tone(audio, out, t, 1174.66, 0.18, 0.08, "triangle");
      tone(audio, out, t + 0.09, 1567.98, 0.32, 0.085, "triangle");
      tone(audio, out, t + 0.09, 2349.32, 0.4, 0.025, "sine");
      burst(audio, out, t + 0.1, 0.05, 0.025, "highpass", 7000);
      break;
    case "bonusHit": // upper bonus: a bright coin clink, then a rising major triad with a soft ring (distinct from the yacht sparkle and the straight run)
      burst(audio, out, t, 0.03, 0.05, "highpass", 5200);
      tone(audio, out, t, 1318.51, 0.1, 0.1, "triangle");
      tone(audio, out, t + 0.07, 1760, 0.2, 0.09, "triangle");
      notes(audio, out, t + 0.16, [659.25, 830.61, 987.77], 0.08, 0.22, 0.09, "sine");
      tone(audio, out, t + 0.4, 1318.51, 0.45, 0.05, "sine");
      break;
    case "yachtHit": // five of a kind: a quick bright sparkle rising over a soft chord
      notes(audio, out, t, [783.99, 987.77, 1174.66, 1567.98, 1975.53], 0.045, 0.18, 0.11, "triangle");
      [783.99, 1174.66, 1567.98].forEach((f) => tone(audio, out, t + 0.22, f, 0.6, 0.05, "sine"));
      for (let i = 0; i < 4; i++) burst(audio, out, t + 0.05 + i * 0.06, 0.03, 0.04, "highpass", 6000);
      break;
    case "join": // someone entered the room: a soft two-note chime
      tone(audio, out, t, 880, 0.35, 0.12, "sine");
      tone(audio, out, t + 0.14, 1318.51, 0.45, 0.11, "sine");
      tone(audio, out, t + 0.14, 2637.02, 0.2, 0.02, "sine");
      break;
  }
}
