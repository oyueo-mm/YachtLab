/**
 * Synthesized sounds of the 14 Die emotes (DIE-DESIGN-2), one short sequence per emote and level. Each event is
 * timed to a beat of the acting in timelines.ts (a jump, a landing, a bolt, the crown dropping), so the picture and the
 * sound line up. All are made from the same oscillator/noise kit as the other emote voices (src/sound.ts); no samples.
 * Gains are kept in the range of the existing Lv.3 voices (the emote bus lifts them). Lv.1 is one soft sound, Lv.2 the
 * action, Lv.3 the action plus its payoff. They are plain oscillator/noise events, so nothing here is a "fanfare pack".
 */
type Audio = BaseAudioContext;
export type Voice = (a: Audio, out: AudioNode, t: number) => void;
export type Kit = {
  tone: (a: Audio, o: AudioNode, t: number, f: number, len: number, gain: number, type?: OscillatorType, end?: number) => void;
  burst: (a: Audio, o: AudioNode, t: number, len: number, gain: number, filter: BiquadFilterType, f: number, end?: number, q?: number) => void;
  bell: (a: Audio, o: AudioNode, t: number, f: number, len: number, gain: number) => void;
  notes: (a: Audio, o: AudioNode, t: number, freqs: number[], step: number, len: number, gain: number, type: OscillatorType) => void;
  syllable: (a: Audio, o: AudioNode, t: number, f: number, len: number, gain: number, vowel?: number) => void;
  dieOnDie: (a: Audio, o: AudioNode, t: number, k: number) => void;
};
import { SERIES2_EVENTS, makeSeries2Sounds } from "./series2-voices";
import { SERIES3_EVENTS, makeSeries3Sounds } from "./series3-voices";
type Ev = [number, string];

/** Events per emote slug, per level (seconds from the start of the animation). */
export const DIE_C_EVENTS: Record<string, Record<1 | 2 | 3, Ev[]>> = {
  banzai: { 1: [[0.05, "plink"]], 2: [[0.34, "boing"], [0.62, "cheer"], [0.92, "thud"], [1.3, "boing"]], 3: [[0.34, "boing"], [0.62, "cheer"], [0.92, "thud"], [1.34, "whoosh"], [1.86, "thud"], [1.9, "tada"], [2.0, "fizz"]] },
  magma_die: { 1: [[0.1, "growl"]], 2: [[0.15, "growl"], [0.45, "bubble"], [0.65, "bubble"], [0.9, "bubble"], [1.1, "steam"], [1.35, "thud"], [1.6, "steam"]], 3: [[0.15, "growl"], [0.45, "bubble"], [0.65, "bubble"], [0.9, "bubble"], [1.1, "steam"], [1.4, "thud"], [1.75, "whoosh"], [2.0, "erupt"], [2.35, "thud"], [2.5, "sigh"]] },
  pensive: { 1: [[0.2, "wah"]], 2: [[0.3, "wah"], [0.85, "plink"], [1.2, "plink"], [1.8, "sigh"]], 3: [[0.3, "wah"], [0.85, "plink"], [1.2, "plink"], [1.8, "sigh"]] },
  sigh_puff: { 1: [[0.35, "sigh"]], 2: [[0.3, "inhale"], [1.0, "sigh"]], 3: [[0.3, "inhale"], [1.0, "sigh"], [1.7, "inhale"], [2.2, "sigh"], [2.8, "wah"]] },
  teary: { 1: [[0.2, "whimper"]], 2: [[0.3, "whimper"], [0.65, "sob"], [1.0, "sob"], [1.5, "whimper"]], 3: [[0.3, "whimper"], [0.65, "sob"], [1.0, "sob"], [1.45, "sob"], [1.7, "sob"], [1.95, "sob"], [2.2, "sob"], [2.9, "sigh"], [3.1, "drip"]] },
  tongue_out: { 1: [[0.1, "nyah"]], 2: [[0.32, "nyah"], [0.5, "pip"], [0.86, "pip"], [1.22, "pip"]], 3: [[0.32, "nyah"], [0.5, "pip"], [0.82, "pip"], [1.0, "thud"], [1.2, "boing"], [1.78, "thud"], [2.1, "nyah"], [2.4, "pip"]] },
  jaw_drop: { 1: [[0.05, "gasp"]], 2: [[0.1, "gasp"], [0.3, "fall"], [0.55, "clunk"], [0.8, "clunk"]], 3: [[0.1, "gasp"], [0.3, "fall"], [0.55, "clunk"], [0.85, "clunk"], [1.0, "thud"], [1.3, "pop"]] },
  cold_sweat: { 1: [[0.1, "drip"]], 2: [[0.15, "gasp"], [0.4, "shiver"], [1.0, "drip"], [1.5, "drip"], [1.8, "shiver"]], 3: [[0.15, "gasp"], [0.4, "shiver"], [1.0, "drip"], [1.6, "shiver"], [2.0, "drip"], [2.5, "drip"], [2.8, "splash"]] },
  head_pop: { 1: [[0.1, "steam"]], 2: [[0.2, "steam"], [0.55, "creak"], [0.8, "creak"], [1.1, "creak"], [1.28, "bigpop"], [1.55, "tweet"]], 3: [[0.2, "steam"], [0.55, "creak"], [0.8, "creak"], [1.1, "creak"], [1.28, "bigpop"], [1.55, "tweet"], [2.0, "tweet"], [2.7, "pop"]] },
  hope_hands: { 1: [[0.2, "whimper"]], 2: [[0.3, "whimper"], [0.65, "sparkle"], [1.15, "plink"], [1.45, "plink"], [2.0, "whimper"]], 3: [[0.3, "whimper"], [0.65, "sparkle"], [1.7, "plink"], [1.9, "plink"], [2.3, "sparkle"], [2.8, "whimper"]] },
  ghost_die: { 1: [[0.1, "ghost"]], 2: [[0.2, "gasp"], [1.0, "thud"], [1.3, "ghost"]], 3: [[0.2, "gasp"], [1.0, "thud"], [1.3, "ghost"], [3.0, "whoosh"], [3.2, "pop"], [3.5, "thud"], [3.9, "sigh"]] },
  yacht_row: { 1: [[0.05, "plink"]], 2: [[0.14, "thud"], [0.34, "boing"], [0.6, "tick"], [0.8, "tick"], [1.05, "thud"], [1.3, "diceRow"], [1.7, "tada"]], 3: [[0.14, "thud"], [0.34, "boing"], [0.6, "tick"], [0.8, "tick"], [1.05, "thud"], [1.3, "diceRow"], [1.6, "whoosh"], [1.9, "thud"], [2.15, "tada"], [2.3, "fizz"]] },
  reversal_bolt: { 1: [[0.1, "growl"]], 2: [[0.2, "sigh"], [0.95, "bolt"], [1.45, "rise"], [1.8, "steam"]], 3: [[0.2, "sigh"], [0.95, "bolt"], [1.45, "rise"], [1.95, "bolt"], [2.25, "rise"], [2.6, "thud"]] },
  champion_crown: { 1: [[0.05, "plink"]], 2: [[0.4, "boing"], [0.75, "clink"], [0.95, "thud"], [1.15, "fanfare"]], 3: [[0.4, "boing"], [0.75, "clink"], [0.95, "thud"], [1.2, "fanfare"], [2.25, "fanfare"], [2.4, "fizz"]] },
};

Object.assign(DIE_C_EVENTS, SERIES2_EVENTS); // DIE-DESIGN-3
Object.assign(DIE_C_EVENTS, SERIES3_EVENTS); // DIE-EMOTE-UNIFY-1

export function makeDieCVoices(k: Kit): Record<string, Voice> {
  const { tone, burst, bell, notes, syllable, dieOnDie } = k;
  const S: Record<string, Voice> = {
    boing: (a, o, t) => tone(a, o, t, 230, 0.2, 0.06, "triangle", 560),
    thud: (a, o, t) => { burst(a, o, t, 0.14, 0.2, "lowpass", 420, 90); tone(a, o, t, 110, 0.14, 0.12, "sine", 45); },
    cheer: (a, o, t) => notes(a, o, t, [523, 659, 784, 1047], 0.07, 0.16, 0.06, "triangle"),
    tada: (a, o, t) => notes(a, o, t, [392, 523, 659, 784], 0.06, 0.28, 0.05, "triangle"),
    fizz: (a, o, t) => burst(a, o, t, 0.3, 0.06, "highpass", 5000, 8000),
    growl: (a, o, t) => { tone(a, o, t, 78, 0.5, 0.08, "sawtooth", 52); burst(a, o, t, 0.45, 0.05, "lowpass", 260); },
    steam: (a, o, t) => burst(a, o, t, 0.45, 0.07, "bandpass", 3000, 1600, 0.8),
    bubble: (a, o, t) => { tone(a, o, t, 300, 0.08, 0.06, "sine", 720); tone(a, o, t + 0.07, 520, 0.05, 0.03, "sine", 200); },
    erupt: (a, o, t) => { burst(a, o, t, 0.5, 0.14, "bandpass", 500, 2500, 0.7); tone(a, o, t, 90, 0.3, 0.12, "sine", 50); },
    wah: (a, o, t) => tone(a, o, t, 330, 0.5, 0.05, "sawtooth", 170),
    pip: (a, o, t) => tone(a, o, t, 880, 0.1, 0.045, "square", 330),
    plink: (a, o, t) => tone(a, o, t, 1100, 0.07, 0.06, "sine", 700),
    sigh: (a, o, t) => { burst(a, o, t, 0.55, 0.06, "lowpass", 1800, 500); tone(a, o, t, 300, 0.5, 0.035, "sine", 190); },
    inhale: (a, o, t) => burst(a, o, t, 0.4, 0.045, "bandpass", 500, 2200, 0.8),
    gasp: (a, o, t) => { burst(a, o, t, 0.18, 0.1, "bandpass", 500, 3200, 1.4); tone(a, o, t, 600, 0.12, 0.04, "sine", 900); },
    pop: (a, o, t) => tone(a, o, t, 700, 0.09, 0.07, "square", 190),
    bigpop: (a, o, t) => { tone(a, o, t, 180, 0.3, 0.1, "sine", 60); burst(a, o, t, 0.1, 0.25, "lowpass", 800); burst(a, o, t, 0.3, 0.1, "highpass", 3500, 800); },
    creak: (a, o, t) => tone(a, o, t, 200, 0.2, 0.04, "sawtooth", 260 + (t % 1) * 60),
    tweet: (a, o, t) => { tone(a, o, t, 2000, 0.07, 0.03, "sine", 2600); tone(a, o, t + 0.1, 2300, 0.07, 0.03, "sine", 2900); },
    whimper: (a, o, t) => { tone(a, o, t, 760, 0.22, 0.05, "sine", 520); tone(a, o, t + 0.3, 700, 0.22, 0.045, "sine", 480); },
    sob: (a, o, t) => syllable(a, o, t, 520, 0.16, 0.08, 800),
    sparkle: (a, o, t) => notes(a, o, t, [1318, 1568, 2093], 0.05, 0.12, 0.03, "sine"),
    ghost: (a, o, t) => { tone(a, o, t, 420, 0.9, 0.05, "sine", 780); tone(a, o, t, 425, 0.9, 0.02, "triangle", 790); },
    whoosh: (a, o, t) => burst(a, o, t, 0.25, 0.1, "bandpass", 400, 2800, 0.9),
    fall: (a, o, t) => tone(a, o, t, 880, 0.3, 0.06, "triangle", 160),
    clunk: (a, o, t) => { tone(a, o, t, 160, 0.16, 0.12, "sine", 70); burst(a, o, t, 0.08, 0.14, "lowpass", 700); },
    nyah: (a, o, t) => { tone(a, o, t, 300, 0.12, 0.06, "triangle", 640); tone(a, o, t + 0.14, 640, 0.1, 0.05, "triangle", 300); tone(a, o, t + 0.3, 880, 0.1, 0.04, "square"); },
    drip: (a, o, t) => tone(a, o, t, 1200, 0.1, 0.035, "sine", 600),
    splash: (a, o, t) => { burst(a, o, t, 0.18, 0.1, "bandpass", 2000, 900); tone(a, o, t, 500, 0.1, 0.04, "sine", 250); },
    shiver: (a, o, t) => { for (let i = 0; i < 6; i++) tone(a, o, t + i * 0.06, 520 + (i % 2) * 40, 0.05, 0.04, "triangle"); },
    bolt: (a, o, t) => { burst(a, o, t, 0.06, 0.18, "highpass", 3000); burst(a, o, t + 0.05, 0.5, 0.12, "lowpass", 600, 80); },
    rise: (a, o, t) => notes(a, o, t, [392, 523, 659, 784], 0.07, 0.22, 0.05, "square"),
    tick: (a, o, t) => dieOnDie(a, o, t, 0.35),
    diceRow: (a, o, t) => { for (let i = 0; i < 5; i++) dieOnDie(a, o, t + i * 0.06, 0.5); },
    clink: (a, o, t) => bell(a, o, t, 1568, 0.5, 0.045),
    fanfare: (a, o, t) => { notes(a, o, t, [392, 523, 659, 784], 0.1, 0.24, 0.055, "square"); [523, 659, 784, 1047].forEach((f) => tone(a, o, t + 0.45, f, 0.7, 0.028, "triangle")); },
  };
  Object.assign(S, makeSeries2Sounds(k));
  Object.assign(S, makeSeries3Sounds(k));
  const out: Record<string, Voice> = {};
  for (const [slug, lv] of Object.entries(DIE_C_EVENTS)) {
    for (const l of [1, 2, 3] as const) {
      const evs = lv[l];
      out[`${slug}.${l}`] = (a, o, t) => evs.forEach(([dt, name]) => S[name]?.(a, o, t + dt));
    }
  }
  return out;
}
