import { describe, expect, it } from "vitest";
import { DIE_HIT_MIN, hitLayout, hitOffset, hitSize } from "../src/dice3d/hit";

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

describe("hitLayout: dice that touch keep non-overlapping tap targets on the smallest tray", () => {
  type P = { x: number; z: number };
  const W = 296, H = 150;
  /** Largest share of a target covered by another one; visual-qa control-overlap fails above 10 %. */
  const worst = (dice: P[], size: number) => {
    const hit = hitSize(size), at = hitLayout(dice, size, hit, W, H);
    let max = 0;
    at.forEach((a, i) => at.slice(i + 1).forEach((b) => { max = Math.max(max, (Math.max(0, hit - Math.abs(a.x - b.x)) * Math.max(0, hit - Math.abs(a.y - b.y))) / (hit * hit)); }));
    at.forEach((a, i) => {
      expect(a.x).toBeGreaterThanOrEqual(0); expect(a.x + hit).toBeLessThanOrEqual(W + 1e-9);
      expect(a.y).toBeGreaterThanOrEqual(0); expect(a.y + hit).toBeLessThanOrEqual(H + 1e-9);
      const cx = dice[i].x * size, cy = dice[i].z * size; // the die's centre always belongs to its own target
      expect(cx).toBeGreaterThan(a.x); expect(cx).toBeLessThan(a.x + hit);
      expect(cy).toBeGreaterThan(a.y); expect(cy).toBeLessThan(a.y + hit);
    });
    return max;
  };
  it("two touching dice in the open", () => {
    for (const size of [20, 21.33, 22, 23])
      for (const [dx, dz] of [[1, 0], [1, 0.4], [0.9, 0.45], [0, 1], [0.3, 1]]) expect(worst([{ x: 3, z: 3 }, { x: 3 + dx, z: 3 + dz }], size)).toBeLessThan(0.01);
  });
  it("a touching pair against a wall or in a corner (the wall used to push one target back over the other)", () => {
    for (const size of [20, 21.33, 22, 23]) {
      const right = W / size - 0.5, bottom = H / size - 0.5;
      expect(worst([{ x: 0.5, z: 3 }, { x: 1.5, z: 3.2 }], size)).toBeLessThan(0.01);
      expect(worst([{ x: right, z: 3 }, { x: right - 1, z: 3 }], size)).toBeLessThan(0.01);
      expect(worst([{ x: 0.5, z: 0.5 }, { x: 1.5, z: 0.5 }, { x: 0.5, z: 1.5 }], size)).toBeLessThan(0.01);
      expect(worst([{ x: 4, z: bottom }, { x: 4.1, z: bottom - 1 }], size)).toBeLessThan(0.01);
    }
  });
  it("2,000 random throws that rest on a 296×150 table stay under the limit", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let n = 0; n < 2000; n++) {
      const size = 21.33, dice: P[] = [];
      while (dice.length < 5) {
        // crowded on purpose: every die lies within 3 edges of the corner
        const p = { x: 0.5 + rnd() * 3, z: 0.5 + rnd() * 3 };
        if (dice.every((q) => Math.max(Math.abs(q.x - p.x), Math.abs(q.z - p.z)) >= 1)) dice.push(p);
        else if (rnd() < 0.02) dice.length = 0;
      }
      expect(worst(dice, size), JSON.stringify(dice)).toBeLessThanOrEqual(0.1);
    }
  });
  it("far-apart dice are not moved", () => {
    expect(hitLayout([{ x: 1, z: 1 }, { x: 3, z: 3 }], 22, 24, W, H)).toEqual([{ x: 10, y: 10 }, { x: 54, y: 54 }]);
  });
});
