import { describe, expect, it } from "vitest";
import { framesFor } from "../src/fx-clock";
import { LOAD_TIER_1, LOAD_TIER_2, FX_TIERS, loadFloor } from "../src/fx-quality";
import { createScene } from "../src/play/board-scene";

/** COSMETIC-PERF-1 (2026-12-01): the shared frame clock, the combined-equip budget and the volcano scene's frame cost. */
describe("shared frame clock", () => {
  it("maps wanted intervals to 1 / 2 / 4 frames so that slower layers always land on a faster layer's frame", () => {
    expect([8, 15, 16.7, 24].map(framesFor)).toEqual([1, 1, 1, 1]);
    expect([32, 39, 48, 56].map(framesFor)).toEqual([2, 2, 2, 2]);
    expect([66, 100, 250].map(framesFor)).toEqual([4, 4, 4]);
    // every due frame of a 4-frame layer is also due for a 2-frame layer, and of that for a 1-frame layer
    const due = (n: number) => Array.from({ length: 64 }, (_, f) => f + 1).filter((f) => f % n === 0);
    expect(due(4).every((f) => due(2).includes(f))).toBe(true);
    expect(due(2).every((f) => due(1).includes(f))).toBe(true);
  });
  it("every quality tier lands on 1 / 2 / 4 frames (no 3-frame rate that would add its own frames)", () => {
    for (const q of FX_TIERS) {
      expect([1, 2, 4]).toContain(framesFor(q.envMs));
      expect([1, 2, 4]).toContain(framesFor(q.reactMs));
    }
  });
});

describe("combined-equip budget", () => {
  it("starts a heavy stack one or two tiers down on a modest device only", () => {
    expect(loadFloor(0, true)).toBe(0);
    expect(loadFloor(LOAD_TIER_1 - 1, true)).toBe(0); // volcano Lv.3 alone (2), lava dice Lv.3 alone (3)
    expect(loadFloor(LOAD_TIER_1, true)).toBe(1);
    expect(loadFloor(LOAD_TIER_2, true)).toBe(2); // volcano Lv.3 (2) + synergy (1) + lava dice Lv.3 (3)
    expect(loadFloor(LOAD_TIER_2, false)).toBe(0); // a strong device is never pre-degraded
  });
});

describe("volcano scene frame cost", () => {
  type V = { layout(w: number, h: number): void; hit(x: number, y: number, s: number, k: "impact" | "land"): void; roll(): void; things: { k: string; data?: unknown }[]; sparks: unknown[]; onStir?: () => void; level: number; quality: unknown };
  const make = (tier = 0) => {
    const v = ((createScene("board.volcano", 1) as unknown as { inner?: V }).inner ?? createScene("board.volcano", 1)) as unknown as V; // BOARD-ART-1: the shipped scene runs inside VolcanoPlus
    v.level = 3;
    v.quality = FX_TIERS[tier];
    v.layout(400, 300);
    return v;
  };
  it("keeps at most 6 live reaction heats however many collisions arrive", () => {
    const v = make();
    for (let i = 0; i < 40; i++) v.hit(50 + i * 7, 60 + (i % 5) * 30, 0.9, i % 3 ? "impact" : "land");
    expect(v.things.filter((t) => t.k === "heat" && !t.data).length).toBeLessThanOrEqual(6);
  });
  it("a throw tells the layer to flash the stirred-bed CSS state (no full-width canvas pass)", () => {
    const v = make();
    let n = 0;
    v.onStir = () => n++;
    v.roll();
    expect(n).toBe(1);
  });
  it("lower tiers spawn fewer embers for the same hit", () => {
    const a = make(0), b = make(2);
    for (const v of [a, b]) v.hit(200, 150, 1.2, "land");
    expect(b.sparks.length).toBeLessThan(a.sparks.length);
  });
});
