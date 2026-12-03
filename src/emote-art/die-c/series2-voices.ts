import type { Kit, Voice } from "./voices";

/**
 * DIE-DESIGN-3 — synthesized sounds of the 12 new Die emotes. Same rules as voices.ts: oscillator + noise kit only,
 * every event is timed to a beat of the acting in series2-timelines.ts, Lv.1 is one soft sound, Lv.2 the action,
 * Lv.3 the action plus its payoff. Each emote has its own voice (a laugh, a wail, a grunt, a snore, a dice rattle…)
 * instead of re-using one shared "pop".
 */
type Ev = [number, string];
const rep = (name: string, t0: number, n: number, dt: number): Ev[] => Array.from({ length: n }, (_, i) => [t0 + i * dt, name] as Ev);

export const SERIES2_EVENTS: Record<string, Record<1 | 2 | 3, Ev[]>> = {
  burst_laugh: {
    1: [[0.1, "ha"], [0.24, "ha"], [0.38, "ha"]],
    2: [[0.12, "ha"], ...rep("ha", 0.24, 6, 0.12), [1.0, "thud"], ...rep("ha", 1.3, 5, 0.12)],
    3: [[0.12, "ha"], ...rep("ha", 0.24, 5, 0.12), [0.92, "boing"], [1.3, "thud"], ...rep("ha", 1.4, 3, 0.16), [1.46, "thud"], [1.74, "thud"], [2.0, "thud"], ...rep("ha", 1.9, 3, 0.16), [2.9, "sigh"], [3.3, "plink"]],
  },
  wail: {
    1: [[0.15, "wailUp"]],
    2: [[0.15, "wailUp"], [0.9, "wailUp"], [1.5, "sob"], [1.7, "sob"], [1.9, "drip"]],
    3: [[0.15, "wailUp"], [0.5, "wailBig"], [1.25, "wailBig"], [1.9, "wailBig"], ...rep("drip", 0.8, 6, 0.4), [2.9, "sob"], [3.1, "sigh"]],
  },
  protest: {
    1: [[0.1, "grunt"], [0.45, "grunt"]],
    2: [[0.1, "grunt"], [0.28, "stomp"], [0.5, "grunt"], [0.82, "stomp"], [1.1, "grunt"], [1.36, "stomp"]],
    3: [[0.1, "grunt"], [0.28, "stomp"], [0.5, "grunt"], [0.82, "stomp"], [1.1, "gruntBig"], [1.36, "stomp"], [1.3, "rattleFist"], [1.5, "rattleFist"], [1.9, "stomp"], [2.2, "gruntBig"], [2.9, "whimper"]],
  },
  blank: {
    1: [[0.2, "dong"]],
    2: [[0.7, "thud"], [1.0, "wind"], [1.6, "dong"]],
    3: [[0.7, "thud"], [1.0, "wind"], [1.6, "tick"], [1.75, "dong"], [2.4, "wind"], [3.1, "tick"], [3.15, "dong"]],
  },
  side_eye: {
    1: [[0.2, "hmm"]],
    2: [[0.2, "hmm"], [0.4, "squint"], [0.95, "squint"], [1.5, "hmm"], [1.9, "squint"]],
    3: [[0.2, "hmm"], [0.4, "squint"], [0.95, "squint"], [1.4, "sweep"], [2.2, "scan"], [3.1, "gotcha"]],
  },
  smug_grin: {
    1: [[0.4, "ting"]],
    2: [[0.25, "swish"], [0.4, "ting"], [1.6, "plink"]],
    3: [[0.1, "swish"], [0.5, "whoosh"], [0.62, "thud"], [0.9, "ting"], [0.95, "sparkle"], [2.0, "plink"]],
  },
  doze_off: {
    1: [[0.3, "snore"]],
    2: [[0.3, "snore"], [0.95, "jolt"], [1.3, "snore"], [1.85, "jolt"], [2.4, "snore"]],
    3: [[0.3, "snore"], [0.95, "jolt"], [1.3, "snore"], [1.9, "snore"], [2.5, "snore"], [1.8, "inflate"], [3.3, "bubblePop"], [3.35, "gasp"], [3.8, "sigh"]],
  },
  peek_out: {
    1: [[0.2, "rustle"], [0.3, "plink"]],
    2: [[0.2, "rustle"], [0.6, "plink"], [1.2, "rustle"], [1.75, "rustle"], [1.9, "plink"]],
    3: [[0.2, "rustle"], [0.6, "plink"], [1.15, "rustle"], [1.7, "rustle"], [2.0, "gasp"], [2.5, "whoosh"], [2.7, "tada"], [2.75, "fizz"]],
  },
  flip_back: {
    1: [[0.1, "gasp"], [0.12, "plink"]],
    2: [[0.1, "gasp"], [0.5, "fall"], [0.98, "thud"], [1.2, "tweet"]],
    3: [[0.1, "gasp"], [0.5, "fall"], [0.98, "thud"], [1.2, "tweet"], [2.2, "boing"], [2.8, "thud"], [3.05, "cheer"], [3.1, "fizz"]],
  },
  crash_flat: {
    1: [[0.2, "wah"]],
    2: [[0.15, "gasp"], [0.5, "fall"], [0.9, "thud"], [1.0, "clunk"], [1.4, "wah"]],
    3: [[0.15, "gasp"], [0.5, "fall"], [0.9, "thud"], [1.0, "clunk"], [1.05, "crack"], [1.5, "flagUp"], [2.2, "flap"], [2.7, "flap"], [3.2, "sigh"]],
  },
  dice_frenzy: {
    1: [[0.1, "rattle"], [0.3, "rattle"]],
    2: [[0.1, "rattle"], ...rep("rattle", 0.3, 6, 0.28), [1.9, "pop"]],
    3: [[0.1, "rattle"], ...rep("rattle", 0.3, 8, 0.2), [1.2, "boing"], [1.5, "whoosh"], [2.1, "thud"], ...rep("rattle", 2.3, 4, 0.2), [3.3, "pop"], [3.7, "sigh"]],
  },
  luck_burst: {
    1: [[0.15, "coin"], [0.3, "sparkle"]],
    2: [[0.15, "coin"], [0.3, "coin"], [0.5, "boing"], [0.62, "cheer"], [0.9, "coin"], [1.2, "thud"], [1.5, "coin"]],
    3: [[0.15, "coin"], [0.3, "coin"], [0.5, "boing"], [0.62, "cheer"], [0.9, "coin"], [1.2, "thud"], [1.45, "boing"], [1.6, "coin"], [2.1, "thud"], [2.4, "fanfare"], [2.6, "coin"], [3.0, "sparkle"]],
  },
};

export function makeSeries2Sounds(k: Kit): Record<string, Voice> {
  const { tone, burst, bell, notes, syllable } = k;
  return {
    ha: (a, o, t) => syllable(a, o, t, 420 + ((t * 977) % 1) * 90, 0.09, 0.07, 1000),
    wailUp: (a, o, t) => { tone(a, o, t, 420, 0.7, 0.06, "sawtooth", 760); tone(a, o, t + 0.75, 700, 0.5, 0.05, "sawtooth", 380); },
    wailBig: (a, o, t) => { tone(a, o, t, 380, 0.5, 0.08, "sawtooth", 820); tone(a, o, t + 0.1, 385, 0.5, 0.03, "square", 825); tone(a, o, t + 0.52, 800, 0.4, 0.06, "sawtooth", 360); },
    grunt: (a, o, t) => { tone(a, o, t, 260, 0.18, 0.07, "sawtooth", 180); burst(a, o, t, 0.08, 0.05, "lowpass", 1200); },
    gruntBig: (a, o, t) => { tone(a, o, t, 220, 0.36, 0.09, "sawtooth", 140); tone(a, o, t + 0.04, 330, 0.3, 0.04, "square", 200); burst(a, o, t, 0.12, 0.06, "lowpass", 1400); },
    stomp: (a, o, t) => { burst(a, o, t, 0.1, 0.22, "lowpass", 300, 80); tone(a, o, t, 90, 0.1, 0.14, "sine", 40); },
    rattleFist: (a, o, t) => { for (let i = 0; i < 3; i++) tone(a, o, t + i * 0.05, 700 + i * 60, 0.04, 0.03, "triangle"); },
    whimper: (a, o, t) => { tone(a, o, t, 760, 0.22, 0.05, "sine", 520); tone(a, o, t + 0.28, 700, 0.22, 0.045, "sine", 450); },
    dong: (a, o, t) => { tone(a, o, t, 196, 0.8, 0.07, "sine", 150); bell(a, o, t, 392, 0.5, 0.02); },
    wind: (a, o, t) => burst(a, o, t, 0.9, 0.035, "bandpass", 600, 1500, 0.6),
    hmm: (a, o, t) => { tone(a, o, t, 200, 0.5, 0.05, "sine", 260); tone(a, o, t + 0.02, 203, 0.5, 0.025, "triangle", 262); },
    squint: (a, o, t) => tone(a, o, t, 1500, 0.07, 0.035, "square", 1900),
    sweep: (a, o, t) => tone(a, o, t, 300, 0.7, 0.04, "triangle", 760),
    scan: (a, o, t) => notes(a, o, t, [440, 494, 523, 587, 659], 0.09, 0.1, 0.035, "triangle"),
    gotcha: (a, o, t) => { notes(a, o, t, [523, 784], 0.08, 0.18, 0.06, "square"); burst(a, o, t, 0.08, 0.04, "highpass", 3000); },
    ting: (a, o, t) => { bell(a, o, t, 2349, 0.45, 0.05); bell(a, o, t + 0.03, 3136, 0.3, 0.025); },
    swish: (a, o, t) => burst(a, o, t, 0.18, 0.05, "bandpass", 1200, 3600, 0.9),
    snore: (a, o, t) => { tone(a, o, t, 110, 0.5, 0.05, "sawtooth", 80); burst(a, o, t, 0.5, 0.025, "lowpass", 400, 250); tone(a, o, t + 0.55, 90, 0.3, 0.035, "sawtooth", 130); },
    jolt: (a, o, t) => { tone(a, o, t, 500, 0.12, 0.06, "square", 900); burst(a, o, t, 0.06, 0.05, "bandpass", 1500, 2500); },
    inflate: (a, o, t) => tone(a, o, t, 180, 1.5, 0.025, "sine", 520),
    bubblePop: (a, o, t) => { burst(a, o, t, 0.06, 0.14, "highpass", 2500); tone(a, o, t, 900, 0.08, 0.06, "triangle", 240); },
    rustle: (a, o, t) => burst(a, o, t, 0.16, 0.05, "bandpass", 2400, 1200, 0.7),
    crack: (a, o, t) => burst(a, o, t, 0.08, 0.16, "highpass", 2800),
    flagUp: (a, o, t) => tone(a, o, t, 400, 0.6, 0.035, "triangle", 620),
    flap: (a, o, t) => { burst(a, o, t, 0.12, 0.05, "bandpass", 900, 500, 0.8); burst(a, o, t + 0.14, 0.12, 0.04, "bandpass", 900, 500, 0.8); },
    rattle: (a, o, t) => { for (let i = 0; i < 4; i++) tone(a, o, t + i * 0.045, 1200 + ((i * 313) % 5) * 90, 0.035, 0.035, "square", 700); burst(a, o, t, 0.2, 0.04, "bandpass", 3200, 1800, 1); },
    coin: (a, o, t) => { bell(a, o, t, 1976, 0.4, 0.045); bell(a, o, t + 0.07, 2637, 0.35, 0.04); },
  };
}
