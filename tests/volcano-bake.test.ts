import { describe, expect, it } from "vitest";
import { renderVolcano, volcanoStats } from "../src/play/volcano-render";

/** VOLCANO-DESIGN-3 (2026-12-01): the pre-rendered obsidian-crack floor. */
describe("volcano floor bitmaps", () => {
  const a = renderVolcano(192, 7);
  it("is deterministic for a seed and different for another", () => {
    const b = renderVolcano(192, 7);
    expect(Buffer.from(b.rock).equals(Buffer.from(a.rock))).toBe(true);
    expect(Buffer.from(b.hot).equals(Buffer.from(a.hot))).toBe(true);
    expect(Buffer.from(renderVolcano(192, 8).rock).equals(Buffer.from(a.rock))).toBe(false);
  });
  it("keeps the rock dark enough for pips and the cracks thin (dice readability)", () => {
    const s = volcanoStats(a);
    expect(s.crackShare).toBeGreaterThan(0.03);
    expect(s.crackShare).toBeLessThan(0.14);
    expect(s.rockMean).toBeLessThan(0.09);
    expect(s.rockP99).toBeLessThan(0.16);
  });
  it("is opaque rock + a lava glow that exists only along the cracks, in orange/red (no blue)", () => {
    let transparent = 0, lit = 0, warm = 0;
    for (let i = 0; i < a.size * a.size; i++) {
      expect(a.rock[i * 4 + 3]).toBe(255);
      if (a.hot[i * 4 + 3] < 16) transparent++;
      else if (a.hot[i * 4 + 3] > 128) {
        lit++;
        if (a.hot[i * 4] >= a.hot[i * 4 + 1] && a.hot[i * 4 + 1] >= a.hot[i * 4 + 2]) warm++;
      }
    }
    expect(transparent / (a.size * a.size)).toBeGreaterThan(0.5);
    expect(warm).toBe(lit);
  });
  it("has no repeating tile: the bitmap is not made of one block copied across", () => {
    // compare the top-left quarter with the other quarters: a tiled texture would match; a fracture field does not
    const q = a.size / 2;
    const diff = (ox: number, oy: number) => {
      let d = 0;
      for (let y = 0; y < q; y += 3) for (let x = 0; x < q; x += 3) d += Math.abs(a.hot[(y * a.size + x) * 4 + 3] - a.hot[((y + oy) * a.size + x + ox) * 4 + 3]);
      return d / ((q / 3) * (q / 3));
    };
    expect(diff(q, 0)).toBeGreaterThan(4);
    expect(diff(0, q)).toBeGreaterThan(4);
    expect(diff(q, q)).toBeGreaterThan(4);
  });
});
