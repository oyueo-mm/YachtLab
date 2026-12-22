import { describe, expect, it } from "vitest";
import { DIE_HIT_MIN, hitOffset, hitSize, hitSpread } from "../src/dice3d/hit";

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

describe("hitSpread: dice that touch keep non-overlapping tap targets on the smallest tray", () => {
  const overlapArea = (a: { x: number; z: number }, b: { x: number; z: number }, size: number) => {
    const hit = hitSize(size);
    const s = (p: { x: number; z: number }, others: { x: number; z: number }[]) => hitSpread(p, others, size, hit);
    const oa = s(a, [b]), ob = s(b, [a]);
    const ox = hit - Math.abs(a.x * size + oa.x - (b.x * size + ob.x));
    const oz = hit - Math.abs(a.z * size + oa.z - (b.z * size + ob.z));
    return Math.max(0, ox) * Math.max(0, oz);
  };
  it("touching dice (1 edge apart, die 21.3px) no longer overlap; the drawn die stays inside its target", () => {
    for (const size of [20, 21.33, 22, 23])
      for (const [dx, dz] of [[1, 0], [1, 0.4], [0.9, 0.2], [0, 1], [0.3, 1]]) {
        const a = { x: 3, z: 3 }, b = { x: 3 + dx, z: 3 + dz };
        expect(overlapArea(a, b, size)).toBeLessThanOrEqual(0.1 * 24 * 24); // visual-qa control-overlap: > 10 % of the smaller target fails
        const o = hitSpread(a, [b], size, hitSize(size));
        expect(Math.abs(o.x)).toBeLessThanOrEqual((hitSize(size) - size) / 2 + 1e-9);
        expect(Math.abs(o.z)).toBeLessThanOrEqual((hitSize(size) - size) / 2 + 1e-9);
      }
  });
  it("far-apart dice are not moved", () => {
    expect(hitSpread({ x: 1, z: 1 }, [{ x: 3, z: 3 }], 22, 24)).toEqual({ x: 0, z: 0 });
  });
});
