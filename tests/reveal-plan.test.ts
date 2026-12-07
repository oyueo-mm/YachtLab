import { describe, expect, it } from "vitest";
import { APPEAR_S, STAGE_MS, stageCues, stageFrame } from "../src/shell/draw/reveal3d/reveal-plan";

describe("3D reveal plan (GACHA-ART-FINAL): presentation only", () => {
  it("lasts 1.4 / 2.2 / 3.2 / 4.4 / 6.0 s and the item appears before the end", () => {
    expect([...STAGE_MS]).toEqual([1400, 2200, 3200, 4400, 6000]);
    STAGE_MS.forEach((ms, i) => { expect(APPEAR_S[i] * 1000).toBeLessThan(ms * 0.6); if (i) expect(ms).toBeGreaterThan(STAGE_MS[i - 1]); });
  });
  it("영웅 and above change camera, light and space; 일반·고급 stay clean", () => {
    for (const rank of [0, 1]) {
      const f = stageFrame(rank, APPEAR_S[rank] + 1);
      expect(f.spot).toBe(0); expect(f.ring.a).toBe(0); expect(f.embers).toBe(0);
    }
    for (const rank of [2, 3, 4]) {
      const early = stageFrame(rank, 0), late = stageFrame(rank, APPEAR_S[rank] + 1.5);
      expect(late.spot).toBeGreaterThan(0.9); expect(late.cam.z).toBeLessThan(early.cam.z); expect(late.cam.fov).toBeLessThan(early.cam.fov);
      expect(late.embers).toBeGreaterThan(0);
    }
  });
  it("신화 goes dark before the reveal, then the spot lights the item", () => {
    const dark = stageFrame(4, APPEAR_S[4] - 0.3), lit = stageFrame(4, APPEAR_S[4] + 0.6);
    expect(dark.exposure).toBeLessThan(0.7); expect(dark.spot).toBe(0);
    expect(lit.exposure).toBeGreaterThan(1); expect(lit.spot).toBeGreaterThan(0.5);
  });
  it("shakes at the landing and settles; still mode never shakes", () => {
    const hit = APPEAR_S[3] + 0.4;
    expect(Math.abs(stageFrame(3, hit).shake.x) + Math.abs(stageFrame(3, hit).shake.y)).toBeGreaterThan(0);
    expect(Math.hypot(stageFrame(3, hit + 2).shake.x, stageFrame(3, hit + 2).shake.y)).toBeLessThan(0.001);
    expect(Math.hypot(stageFrame(3, hit, true).shake.x, stageFrame(3, hit, true).shake.y)).toBe(0);
  });
  it("a plinth item settles: dips and rebounds after the plinth rises, then rests; low tiers and still mode have none", () => {
    const s0 = APPEAR_S[3] + 1.1;
    expect(Math.abs(stageFrame(3, s0).settle)).toBe(0);
    expect(Math.abs(stageFrame(3, s0 + 0.12).settle)).toBeGreaterThan(0.02);
    expect(Math.abs(stageFrame(3, s0 + 3).settle)).toBeLessThan(0.001);
    expect(stageFrame(1, s0 + 0.12).settle).toBe(0);
    expect(stageFrame(3, s0 + 0.12, true).settle).toBe(0);
  });
  it("is a pure function of tier and time: the result is never an input", () => {
    expect(stageFrame(2, 1.234)).toEqual(stageFrame(2, 1.234));
    expect(stageCues(3, false)).toEqual(stageCues(3, false));
  });
  it("sound: the item's cue comes with the item; a duplicate adds the coin; 신화 beats a heartbeat in the dark", () => {
    for (let r = 0; r < 5; r++) {
      const cues = stageCues(r, false);
      expect(cues.length).toBeGreaterThan(0);
      expect(cues.every((c) => c.delay >= 0 && c.delay * 1000 < STAGE_MS[r])).toBe(true);
      expect(stageCues(r, true).some((c) => c.sfx === "fxCoin")).toBe(true);
      expect(cues.some((c) => c.sfx === "fxCoin")).toBe(false);
    }
    expect(stageCues(4, false).filter((c) => c.sfx === "impact" && c.delay < APPEAR_S[4]).length).toBeGreaterThanOrEqual(3);
  });
});
