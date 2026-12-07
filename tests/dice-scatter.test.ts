import { describe, expect, it } from "vitest";
import { SCATTER_EDGE, SCATTER_MIN_GAP, scatterSpots } from "../src/dice3d/scatter";

/** DAILY-UX-4: the puzzle's resting layout never overlaps and never leaves the tray, on every tray from a 320 px phone to a desktop board. */
const TRAYS: [string, number, number][] = [
  ["320 portrait (small dice)", 6.2, 3.0], ["320 portrait", 6.2, 3.9], ["360 portrait", 6.4, 3.9], ["390 portrait", 6.2, 4.2],
  ["landscape phone", 7.5, 3.4], ["tablet", 8, 4.3], ["PC", 12, 5.2], ["PC wide", 18, 6],
];
const idHash = (id: string) => [...id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

describe("scatterSpots", () => {
  for (const [name, W, H] of TRAYS) {
    it(`${name}: no overlap, inside the walls, for 500 puzzle seeds and 1..5 free dice`, () => {
      for (let n = 0; n < 500; n++) {
        const seed = idHash(`puzzle-${n}`);
        for (const count of [1, 2, 3, 4, 5]) {
          const spots = scatterSpots(count, W, H, seed);
          expect(spots).toHaveLength(count);
          for (const p of spots) {
            expect(p.x).toBeGreaterThanOrEqual(SCATTER_EDGE - 1e-9);
            expect(p.x).toBeLessThanOrEqual(W - SCATTER_EDGE + 1e-9);
            expect(p.z).toBeGreaterThanOrEqual(SCATTER_EDGE - 1e-9);
            expect(p.z).toBeLessThanOrEqual(H - SCATTER_EDGE + 1e-9);
          }
          for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) expect(Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z)).toBeGreaterThanOrEqual(SCATTER_MIN_GAP - 1e-9);
        }
      }
    });
  }
  it("is deterministic per seed and differs between seeds", () => {
    expect(scatterSpots(5, 8, 4.3, 42)).toEqual(scatterSpots(5, 8, 4.3, 42));
    expect(scatterSpots(5, 8, 4.3, 42)).not.toEqual(scatterSpots(5, 8, 4.3, 43));
  });
  it("is not a tidy row: the depths and turns vary", () => {
    const s = scatterSpots(5, 8, 4.3, idHash("puzzle-7"));
    expect(new Set(s.map((p) => Math.round(p.z * 10))).size).toBeGreaterThan(2);
    expect(new Set(s.map((p) => Math.round(p.yaw * 10))).size).toBeGreaterThan(2);
  });
});
