import type { Kit, Voice } from "./voices";

/**
 * DIE-EMOTE-UNIFY-1 — synthesized sounds of the 19 redrawn general emotes (series 3). Same rules as voices.ts and
 * series2-voices.ts: oscillator + noise kit only, every event timed to a beat of the acting in series3-timelines.ts,
 * Lv.1 one soft sound, Lv.2 the action, Lv.3 the action plus its payoff. Each emote keeps its own voice.
 */
type Ev = [number, string];
const rep = (name: string, t0: number, n: number, dt: number): Ev[] => Array.from({ length: n }, (_, i) => [t0 + i * dt, name] as Ev);

export const SERIES3_EVENTS: Record<string, Record<1 | 2 | 3, Ev[]>> = {
  smile: {
    1: [[0.2, "plink"]],
    2: [[0.2, "plink"], [0.85, "hum"], [1.35, "hum"]],
    3: [[0.2, "plink"], [0.4, "boing"], [0.95, "thud"], [1.15, "hum"], [1.65, "hum"], [2.0, "sparkle"]],
  },
  party: {
    1: [[0.3, "plink"]],
    2: [[0.58, "bang"], [0.65, "fizz"], [1.1, "cheer"], [1.5, "thud"]],
    3: [[0.62, "bang"], [0.7, "fizz"], [1.26, "bang"], [1.34, "fizz"], [1.5, "cheer"], [2.2, "thud"], [2.5, "tada"]],
  },
  clap: {
    1: [[0.55, "clap"], [1.05, "clap"]],
    2: [...[0.35, 0.65, 0.95, 1.25, 1.55, 1.85].map((t) => [t, "clap"] as Ev), [2.1, "plink"]],
    3: [...[0.26, 0.48, 0.7, 0.92].map((t) => [t, "clap"] as Ev), [0.95, "boing"], [1.35, "thud"], ...[1.81, 2.01, 2.21, 2.41].map((t) => [t, "clap"] as Ev), [2.7, "cheer"]],
  },
  thumbs_up: {
    1: [[0.25, "ting"]],
    2: [[0.2, "swish"], [0.4, "ting"], [0.8, "plink"], [1.8, "plink"]],
    3: [[0.2, "swish"], [0.4, "boing"], [0.95, "thud"], [0.7, "ting"], [1.2, "swish"], [1.3, "ting"], [1.6, "sparkle"], [2.0, "plink"]],
  },
  laugh: {
    1: [...rep("ha", 0.14, 6, 0.12)],
    2: [[0.15, "ha"], [0.3, "slap"], [0.42, "ha"], [0.6, "slap"], [0.72, "ha"], [0.9, "slap"], [1.02, "ha"], [1.2, "slap"], ...rep("ha", 1.35, 5, 0.12)],
    3: [[0.15, "ha"], [0.3, "slap"], [0.5, "ha"], [0.7, "slap"], [0.95, "boing"], ...rep("ha", 1.15, 8, 0.16), [2.6, "sigh"], [3.0, "plink"]],
  },
  wow: {
    1: [[0.14, "pip"], [0.2, "sparkle"]],
    2: [[0.15, "gasp"], [0.38, "boing"], [0.45, "sparkle"], [1.4, "plink"]],
    3: [[0.15, "gasp"], [0.38, "boing"], [0.45, "sparkle"], [1.05, "thud"], [1.3, "boing"], [1.4, "sparkle"], [2.1, "thud"], [2.4, "tada"]],
  },
  cry: {
    1: [[0.3, "whimper"]],
    2: [[0.3, "whimper"], [0.7, "sob"], [1.1, "sob"], [1.6, "whimper"]],
    3: [[0.3, "gasp"], [0.9, "thud"], [1.05, "tick"], [1.2, "tick"], [1.5, "whimper"], [1.9, "thud"], [2.4, "thud"], [2.9, "thud"], [3.2, "sob"], [3.5, "sigh"]],
  },
  cool: {
    1: [[0.25, "tick"], [0.4, "ting"]],
    2: [[0.3, "tick"], [0.55, "ting"], [1.2, "snap"], [1.7, "plink"]],
    3: [[0.25, "tick"], [0.3, "swish"], [0.8, "ting"], [1.7, "ting"], [2.3, "ting"], [2.6, "plink"]],
  },
  think: {
    1: [[0.2, "hmm"]],
    2: [[0.2, "hmm"], [0.35, "pop"], [1.3, "hmm"], [1.8, "plink"]],
    3: [[0.2, "hmm"], [0.35, "pop"], ...rep("tick", 0.8, 6, 0.45), [3.0, "hmm"]],
  },
  sweat: {
    1: [[0.25, "drip"]],
    2: [[0.25, "drip"], [0.4, "scratch"], [0.7, "scratch"], [1.1, "scratch"], [1.5, "scratch"], [1.8, "heh"]],
    3: [[0.25, "drip"], [0.4, "scratch"], [0.7, "scratch"], [1.1, "scratch"], [1.5, "heh"], [1.9, "drip"], [2.6, "drip"], [3.3, "wind"]],
  },
  please: {
    1: [[0.3, "whimper"], [1.2, "whimper"]],
    2: [[0.25, "whimper"], [0.65, "whimper"], [1.05, "whimper"], [1.4, "plink"], [1.9, "sparkle"]],
    3: [[0.25, "whimper"], [0.65, "whimper"], [1.1, "thud"], [1.4, "whimper"], [2.0, "plink"], [2.2, "sparkle"], [2.8, "whimper"]],
  },
  sleepy: {
    1: [[0.4, "snore"], [1.4, "snore"]],
    2: [[0.3, "yawn"], [1.0, "snore"], [2.0, "thud"], [2.7, "snore"]],
    3: [[0.3, "yawn"], [1.0, "snore"], [2.0, "thud"], [2.2, "lullaby"], [2.8, "snore"], [3.8, "snore"]],
  },
  yay: {
    1: [[0.2, "horn"], [0.7, "horn"], [1.2, "horn"]],
    2: [[0.2, "horn"], [0.5, "boing"], [0.8, "horn"], [1.1, "boing"], [1.4, "horn"], [1.7, "cheer"], [2.2, "tada"]],
    3: [[0.2, "horn"], [0.5, "boing"], [0.8, "horn"], [1.25, "boing"], [1.55, "whoosh"], [2.15, "thud"], [2.2, "tada"], [2.4, "horn"], [2.9, "horn"], [3.3, "cheer"]],
  },
  fired_up: {
    1: [[0.2, "huff"], [0.9, "huff"]],
    2: [[0.2, "huff"], [0.45, "boing"], [0.7, "thud"], [0.95, "boing"], [1.2, "thud"], [1.5, "huff"], [1.8, "cheer"]],
    3: [[0.2, "huff"], [0.5, "boing"], [0.85, "thud"], [1.1, "boing"], [1.45, "thud"], [1.7, "roar"], [2.2, "huff"], [3.0, "huff"], [3.1, "tada"]],
  },
  angry: {
    1: [[0.2, "grunt"]],
    2: [[0.2, "grunt"], [0.32, "stomp"], [0.72, "stomp"], [1.12, "stomp"], [1.3, "huff"]],
    3: [[0.3, "grunt"], [0.6, "tsk"], [1.0, "stomp"], [1.35, "stomp"], [1.7, "stomp"], [2.2, "huff"], [2.8, "tsk"]],
  },
  rage: {
    1: [[0.1, "growl"], [0.8, "growl"]],
    2: [[0.1, "roar"], [0.42, "stomp"], [0.92, "stomp"], [1.42, "stomp"], [1.9, "huff"]],
    3: [[0.1, "roar"], [0.5, "growl"], [0.75, "stomp"], [1.25, "stomp"], [1.6, "roar"], [2.6, "erupt"], [3.1, "huff"], [3.5, "sigh"]],
  },
  smirk: {
    1: [[0.3, "hmm"]],
    2: [[0.3, "hmm"], [0.4, "pfft"], [0.8, "pfft"], [1.2, "pfft"], [1.6, "tsk"]],
    3: [[0.3, "hmm"], [0.7, "tsk"], [1.2, "swish"], [1.45, "pfft"], [1.95, "pfft"], [2.5, "tsk"], [2.8, "ting"]],
  },
  confident: {
    1: [[0.4, "fanfare1"]],
    2: [[0.3, "thud"], [0.7, "thud"], [1.1, "thud"], [1.5, "thud"], [2.0, "ting"]],
    3: [[0.3, "thud"], [0.7, "thud"], [1.1, "thud"], [1.35, "boing"], [2.0, "thud"], [2.3, "fanfare"], [2.9, "sparkle"]],
  },
  gasp: {
    1: [[0.1, "gasp"]],
    2: [[0.1, "gasp"], [0.4, "thud"], [0.9, "gasp"], [1.2, "thud"]],
    3: [[0.1, "gasp"], [0.45, "thud"], [0.8, "shiver"], [1.5, "shiver"], [1.8, "pop"], [2.2, "whoosh"], [2.6, "thud"], [2.9, "gasp"]],
  },
};

export function makeSeries3Sounds(k: Kit): Record<string, Voice> {
  const { tone, burst, bell, notes, syllable } = k;
  return {
    hum: (a, o, t) => { tone(a, o, t, 392, 0.4, 0.04, "sine", 440); tone(a, o, t + 0.02, 394, 0.4, 0.02, "triangle", 444); },
    bang: (a, o, t) => { burst(a, o, t, 0.08, 0.22, "highpass", 1800); tone(a, o, t, 260, 0.14, 0.12, "sine", 70); burst(a, o, t + 0.04, 0.3, 0.06, "bandpass", 4000, 6500, 0.8); },
    clap: (a, o, t) => { burst(a, o, t, 0.05, 0.2, "bandpass", 1900, 1500, 0.9); burst(a, o, t + 0.012, 0.07, 0.08, "highpass", 3000); },
    slap: (a, o, t) => { burst(a, o, t, 0.05, 0.16, "bandpass", 1100, 700, 0.8); tone(a, o, t, 180, 0.06, 0.07, "sine", 90); },
    snap: (a, o, t) => { burst(a, o, t, 0.03, 0.16, "highpass", 3500); tone(a, o, t, 1800, 0.05, 0.05, "square", 900); },
    scratch: (a, o, t) => { burst(a, o, t, 0.09, 0.06, "bandpass", 3200, 2200, 1.2); },
    heh: (a, o, t) => { syllable(a, o, t, 300, 0.1, 0.05, 700); syllable(a, o, t + 0.16, 280, 0.1, 0.045, 700); },
    yawn: (a, o, t) => { tone(a, o, t, 250, 0.9, 0.05, "sawtooth", 420); tone(a, o, t + 0.8, 420, 0.5, 0.045, "sawtooth", 200); burst(a, o, t, 0.8, 0.03, "lowpass", 1200, 600); },
    lullaby: (a, o, t) => notes(a, o, t, [523, 494, 440, 392], 0.32, 0.45, 0.025, "sine"),
    horn: (a, o, t) => { tone(a, o, t, 440, 0.22, 0.05, "square", 520); tone(a, o, t + 0.01, 442, 0.22, 0.025, "sawtooth", 522); },
    huff: (a, o, t) => { burst(a, o, t, 0.16, 0.08, "bandpass", 700, 1500, 0.8); burst(a, o, t + 0.2, 0.16, 0.07, "bandpass", 700, 1500, 0.8); },
    roar: (a, o, t) => { tone(a, o, t, 160, 0.8, 0.09, "sawtooth", 110); tone(a, o, t + 0.03, 240, 0.7, 0.04, "square", 150); burst(a, o, t, 0.7, 0.07, "bandpass", 900, 600, 0.7); },
    tsk: (a, o, t) => { burst(a, o, t, 0.04, 0.1, "highpass", 3800); burst(a, o, t + 0.1, 0.04, 0.08, "highpass", 3800); },
    pfft: (a, o, t) => { burst(a, o, t, 0.2, 0.07, "bandpass", 1400, 3000, 0.7); },
    fanfare1: (a, o, t) => { notes(a, o, t, [392, 523], 0.1, 0.22, 0.05, "square"); bell(a, o, t + 0.2, 1568, 0.4, 0.03); },
    wow: (a, o, t) => { tone(a, o, t, 600, 0.3, 0.05, "sine", 900); },
  };
}
