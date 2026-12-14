import { describe, expect, it, vi } from "vitest";

/** A bare-bones Web Audio stand-in that counts sources, so repeated stick taps can be checked for overlapping / piling-up sounds. */
const made = { sources: 0, started: 0, stopped: 0, loops: 0 };
function node(extra: Record<string, unknown> = {}): any {
  const param = () => ({ value: 0, setTargetAtTime() {}, cancelScheduledValues() {} });
  const base: any = { connect() { return base; }, disconnect() {}, gain: param(), frequency: param(), Q: param(), pan: param(), playbackRate: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), ...extra };
  return base;
}
const ctx: any = {
  sampleRate: 48000, currentTime: 0, destination: node(),
  createGain: () => node(), createDynamicsCompressor: () => node(), createConvolver: () => node(), createBiquadFilter: () => node(), createStereoPanner: () => node(),
  createBuffer: (_c: number, len: number, rate: number) => ({ length: len, duration: len / rate, copyToChannel() {} }),
  createBufferSource: () => { made.sources++; const n = node({ start() { made.started++; }, stop() { made.stopped++; }, buffer: null }); let loop = false; Object.defineProperty(n, "loop", { get: () => loop, set: (v: boolean) => { loop = v; if (v) made.loops++; } }); return n; },
};
vi.mock("../src/sound", () => ({ SFX_HEADROOM: 2, sharedAudio: () => ctx, mixInput: () => null, unlockAudio: () => {}, volumeCurve: () => 1 }));
vi.mock("../src/settings", () => ({ getSettings: () => ({ volume: 1 }), sfxAudible: () => true, subscribeSettings: () => () => {} }));

describe("crane gantry sound under rapid stick use", () => {
  it("reversals and quick taps keep one drone per axis and never pile sources up", async () => {
    const { CraneAudio } = await import("../src/lab/crane/audio");
    const a = new CraneAudio(); a.unlock();
    for (let i = 0; i < 400; i++) { ctx.currentTime = i * 0.03; const s = i % 7 < 4 ? 0.2 + 0.7 * ((i % 4) / 3) : 0; a.gantry(s, i % 11 < 6 ? s : 0); a.stickClick(0.8); }
    const drones = Object.values((a as unknown as { loops: Record<string, unknown> }).loops).filter(Boolean).length;
    expect(drones).toBeLessThanOrEqual(2);
    // drones are re-created only after >0.6 s of silence in an axis; with this stick pattern that happens a handful of times, not once per tap
    expect(made.loops).toBeGreaterThan(0); expect(made.loops).toBeLessThan(40);
    a.silence(); expect(Object.values((a as unknown as { loops: Record<string, unknown> }).loops).filter(Boolean).length).toBe(0);
    a.dispose();
  });
});

describe("GACHA-CRANE-6 voice budget", () => {
  it("spaces the same sound, keeps at most four hit voices (the loudest win) and drops only quiet sounds when many are alive", async () => {
    const { VoiceGate } = await import("../src/lab/crane/audio");
    const g = new VoiceGate();
    expect(g.allow("hit-capsule", 0.5, 1000, 70)).toBe(true);
    expect(g.allow("hit-capsule", 0.5, 1030, 70)).toBe(false); // same sound too soon
    expect(g.allow("hit-capsule", 0.5, 1080, 70)).toBe(true);
    const h = new VoiceGate();
    for (const [i, gain] of [0.3, 0.4, 0.5, 0.6].entries()) expect(h.allow("hit-floor" + i, gain, 2000 + i, 0)).toBe(true);
    expect(h.allow("hit-wall", 0.2, 2010, 0)).toBe(false); // quieter than every playing hit
    expect(h.allow("hit-wall", 0.9, 2011, 0)).toBe(true); // louder: takes the quietest one's place
    expect(h.allow("hit-wall", 0.9, 2300, 0)).toBe(true); // hits fade out of the budget after ~180 ms
    const m = new VoiceGate(); for (let i = 0; i < 24; i++) m.started();
    expect(m.allow("tile", 0.2, 5000, 0)).toBe(false); expect(m.allow("buttonDown", 1, 5000, 0)).toBe(true); // the important sounds always play
    m.ended(); expect(m.allow("tile2", 0.2, 5000, 0)).toBe(true); // a slot freed up
  });
});
