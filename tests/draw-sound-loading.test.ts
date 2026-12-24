import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Loading of the recorded draw sounds: a hanging download must not leave the draw silent, and nobody with effects off pays for it. */
const sound = { on: true }; let started = 0;
const node = (extra: Record<string, unknown> = {}): any => {
  const param = () => ({ value: 0, setTargetAtTime() {}, cancelScheduledValues() {} });
  const base: any = { connect() { return base; }, disconnect() {}, gain: param(), frequency: param(), Q: param(), pan: param(), playbackRate: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), ...extra };
  return base;
};
const ctx: any = {
  sampleRate: 48000, currentTime: 0, destination: node(), createGain: () => node(), createDynamicsCompressor: () => node(), createConvolver: () => node(), createBiquadFilter: () => node(), createStereoPanner: () => node(),
  createBuffer: (_c: number, length: number, rate: number) => ({ length, duration: length / rate, copyToChannel() {} }), createBufferSource: () => node({ start() { started++; }, stop() {} }),
};
vi.mock("../src/sound", () => ({ SFX_HEADROOM: 2, sharedAudio: () => ctx, mixInput: () => null, unlockAudio: () => {}, volumeCurve: () => 1 }));
vi.mock("../src/settings", () => ({ getSettings: () => ({ volume: 1 }), sfxAudible: () => sound.on, subscribeSettings: () => () => {} }));

const fetched = vi.fn(() => new Promise<Response>(() => {})); // never answers
beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); started = 0; sound.on = true; fetched.mockClear(); vi.stubGlobal("fetch", fetched); vi.stubGlobal("OfflineAudioContext", class {}); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("draw sounds: loading", () => {
  it("waits a few seconds in silence, then plays the synthesised sounds while the download hangs", async () => {
    const { CraneAudio } = await import("../src/lab/crane/audio"); const { SAMPLE_WAIT_MS } = await import("../src/lab/crane/samples");
    const a = new CraneAudio(); a.prepare(); a.unlock(); a.clawOpen(); a.appear(2, 1);
    expect(fetched).toHaveBeenCalled(); expect(started).toBe(0);
    vi.advanceTimersByTime(SAMPLE_WAIT_MS + 1);
    a.clawOpen(); expect(started).toBe(1); a.appear(2, 1); expect(started).toBe(2); a.gantry(1, 0); expect(started).toBe(3);
    expect(a.failure).toBeNull(); expect(a.state.samples).toBe("loading");
  });
  it("downloads nothing while effects are off, and asks once they are on", async () => {
    const { CraneAudio } = await import("../src/lab/crane/audio");
    sound.on = false; const a = new CraneAudio(); a.prepare(); a.unlock(); a.clawOpen(); a.gantry(1, 0);
    expect(fetched).not.toHaveBeenCalled();
    sound.on = true; a.clawOpen(); expect(fetched).toHaveBeenCalled();
  });
});
