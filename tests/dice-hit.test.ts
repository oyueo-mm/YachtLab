import { describe, expect, it } from "vitest";
import { DIE_HIT_MIN, hitOffset, hitSize } from "../src/dice3d/hit";

/** The 3D tap target of a die stays whole (≥ DIE_HIT_MIN on both sides) wherever the die rests, also against a wall of the smallest tray. */
describe("die hit target", () => {
  it("is never smaller than the minimum", () => {
    expect(hitSize(22)).toBe(DIE_HIT_MIN);
    expect(hitSize(40)).toBe(40);
  });
  for (const [w, h, size] of [[296, 150, 22], [296, 180, 24], [320, 200, 26], [900, 380, 70]] as const) {
    it(`lies wholly inside a ${w}×${h} table with ${size} px dice, for every resting centre incl. half a die from a wall`, () => {
      const hit = hitSize(size);
      for (let cx = size * 0.5; cx <= w - size * 0.5; cx += 0.5) {
        const left = hitOffset(cx, hit, w);
        expect(left).toBeGreaterThanOrEqual(0);
        expect(left + hit).toBeLessThanOrEqual(w);
      }
      for (let cy = size * 0.5; cy <= h - size * 0.5; cy += 0.5) {
        const top = hitOffset(cy, hit, h);
        expect(top).toBeGreaterThanOrEqual(0);
        expect(top + hit).toBeLessThanOrEqual(h);
      }
    });
  }
  it("stays centred on the die away from the walls", () => {
    expect(hitOffset(100, 24, 296)).toBe(88);
  });
});
