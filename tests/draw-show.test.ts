import { describe, expect, it } from "vitest";
import { DRAW_TIERS, HANDS, drawHand, type DrawHand } from "../src/economy/live/draw";
import { SKIP_STAMP_MS, batchSummary, burstParticles, flipCues, flipDelay, handDice, handTier, hapticPattern, revealCues, revealLength, skipShow, slowRate, tierShow } from "../src/shell/draw/draw-show";

describe("draw show (NEXT-1 1-A): presentation only", () => {
  it("climbs the ladder exactly to the hand's tier, one step per tier", () => {
    for (const [i, tier] of DRAW_TIERS.entries()) {
      const show = tierShow(tier);
      expect(show.rank).toBe(i);
      expect(show.ladder).toHaveLength(i);
      for (let k = 1; k < show.ladder.length; k++) expect(show.ladder[k]).toBeGreaterThan(show.ladder[k - 1]);
    }
  });
  it("gives each tier its own shape and a longer, bigger moment as the tier rises", () => {
    const shows = DRAW_TIERS.map(tierShow);
    expect(new Set(shows.map((s) => s.burst)).size).toBe(DRAW_TIERS.length);
    for (let i = 1; i < shows.length; i++) {
      expect(revealLength(DRAW_TIERS[i])).toBeGreaterThan(revealLength(DRAW_TIERS[i - 1]));
      expect(shows[i].particles).toBeGreaterThan(shows[i - 1].particles);
      expect(shows[i].slowFinish).toBeGreaterThanOrEqual(shows[i - 1].slowFinish);
    }
    expect(tierShow("mythic").hush).toBeGreaterThan(0);
    expect(tierShow("legendary").hush).toBe(0);
  });
  it("slow motion only changes speed: real time at the start, never stopped", () => {
    expect(slowRate(0.2, 0.62)).toBe(1);
    expect(slowRate(1, 0)).toBe(1);
    expect(slowRate(1, 0.62)).toBeCloseTo(0.38);
    for (let p = 0; p <= 1; p += 0.05) expect(slowRate(p, 0.62)).toBeGreaterThan(0.3);
  });
  it("marks exactly the dice that make the hand, for every possible roll", () => {
    for (let n = 0; n < 6 ** 5; n++) {
      const dice = Array.from({ length: 5 }, (_, i) => Math.floor(n / 6 ** i) % 6 + 1);
      const hand: DrawHand = drawHand(dice);
      const lit = handDice(dice, hand);
      const expected = { none: 0, pair: 2, twoPair: 4, triple: 3, small: 4, full: 5, four: 4, large: 5, yacht: 5 }[hand];
      expect(lit.length, dice.join() + " " + hand).toBe(expected);
      expect(new Set(lit).size).toBe(lit.length);
    }
  });
  it("uses the hand's own tier and plays a coin for a duplicate", () => {
    for (const hand of Object.keys(HANDS) as DrawHand[]) expect(handTier(hand)).toBe(HANDS[hand].tier);
    expect(revealCues("rare", true).some((c) => c.sfx === "fxCoin")).toBe(true);
    expect(revealCues("rare", false).some((c) => c.sfx === "fxCoin")).toBe(false);
  });
  it("lays particles out deterministically", () => {
    expect(burstParticles(12, 7)).toEqual(burstParticles(12, 7));
    expect(burstParticles(12, 7)).not.toEqual(burstParticles(12, 8));
  });
});

describe("draw show: skip stamp, haptics and 10-draw summary (GACHA-FUN-1)", () => {
  it("shrinks every tier to a short stamp when skipped, never to nothing", () => {
    for (const tier of DRAW_TIERS) {
      const show = skipShow(tierShow(tier));
      expect(show.hush).toBe(0);
      expect(show.reveal).toBe(SKIP_STAMP_MS);
      expect(show.rank).toBe(tierShow(tier).rank);
      expect(show.burst).toBe(tierShow(tier).burst);
    }
  });
  it("vibrates harder for higher tiers and not at all for common", () => {
    expect(hapticPattern("common")).toEqual([]);
    const total = DRAW_TIERS.map((t) => hapticPattern(t).reduce((a, b) => a + b, 0));
    for (let i = 2; i < total.length; i++) expect(total[i]).toBeGreaterThan(total[i - 1]);
  });
  it("lets a rarer card linger longer and keeps a common flip to a single quick sound", () => {
    for (let i = 1; i < DRAW_TIERS.length; i++) expect(flipDelay(DRAW_TIERS[i])).toBeGreaterThan(flipDelay(DRAW_TIERS[i - 1]));
    expect(flipCues("common", false)).toHaveLength(1);
    expect(flipCues("legendary", true).some((c) => c.sfx === "fxCoin")).toBe(true);
  });
  it("summarises ten receipts without changing a single number", () => {
    const hands: DrawHand[] = ["none", "pair", "twoPair", "four", "none", "yacht", "pair", "triple", "none", "yacht"];
    const receipts = hands.map((hand, i) => ({ hand, duplicateCoins: i % 2 ? 0 : { common: 25, rare: 50, epic: 100, legendary: 250, mythic: 500 }[HANDS[hand].tier] }));
    const summary = batchSummary(receipts);
    expect(summary.byTier).toEqual([5, 2, 0, 1, 2]);
    expect(summary.fresh + summary.duplicates).toBe(10);
    expect(summary.refund).toBe(receipts.reduce((sum, r) => sum + r.duplicateCoins, 0));
    expect(summary.bestRank).toBe(4);
    expect(summary.bestIndex).toBe(5);
  });
});
