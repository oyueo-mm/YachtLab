import { describe, expect, it } from "vitest";
import { overlapArea, placeCoachCard } from "../src/ui/coach-place";

// BUG-REVIEW D-327: guided-tour card placement (shop, draw, inventory, quests, achievements, game review).
const view = (w: number, h: number) => ({ w, h });
const card = { w: 300, h: 180 };
const inside = (p: { top: number; left: number }, v: { w: number; h: number }, c = card) =>
  p.top >= 12 && p.left >= 12 && p.top + c.h <= v.h - 12 + 1e-9 && p.left + c.w <= v.w - 12 + 1e-9;

describe("placeCoachCard", () => {
  it("keeps the familiar spot below the target when there is room", () => {
    const p = placeCoachCard({ x: 100, y: 80, w: 200, h: 40 }, card, view(1440, 900));
    expect(p.side).toBe("below");
    expect(p.covered).toBe(0);
    expect(p.top).toBeGreaterThan(120);
  });
  it("goes above, then beside, before giving up", () => {
    expect(placeCoachCard({ x: 600, y: 700, w: 200, h: 60 }, card, view(1440, 900)).side).toBe("above");
    // short landscape phone, target filling the height on the left → right side
    const land = view(844, 390);
    const right = placeCoachCard({ x: 12, y: 20, w: 400, h: 350 }, card, land);
    expect(right.side).toBe("right");
    expect(right.covered).toBe(0);
    expect(inside(right, land)).toBe(true);
    // target on the right half → left side
    expect(placeCoachCard({ x: 430, y: 20, w: 400, h: 350 }, card, land).side).toBe("left");
  });
  it("covers as little as possible and never leaves the screen when no side is free", () => {
    const v = view(568, 320);
    const target = { x: 0, y: 0, w: 568, h: 280 };
    const p = placeCoachCard(target, { w: 260, h: 200 }, v);
    expect(inside(p, v, { w: 260, h: 200 })).toBe(true);
    // the bottom corners leave more of the target visible than a centred card would
    const centred = overlapArea({ x: 154, y: 60, w: 260, h: 200 }, target);
    expect(overlapArea({ x: p.left, y: p.top, w: 260, h: 200 }, target)).toBeLessThan(centred);
  });
  it("judges a target taller than the screen by its visible part", () => {
    const p = placeCoachCard({ x: 20, y: -400, w: 380, h: 1400 }, card, view(844, 390));
    expect(p.side).toBe("right");
    expect(p.covered).toBe(0);
  });
  it("centres the card when there is no target, and recalculates for a rotated screen", () => {
    expect(placeCoachCard(null, card, view(390, 844))).toMatchObject({ side: "centre", left: 45 });
    const target = { x: 20, y: 100, w: 340, h: 60 };
    expect(placeCoachCard(target, card, view(390, 844)).side).toBe("below");
    const turned = placeCoachCard({ x: 20, y: 100, w: 340, h: 200 }, card, view(844, 390));
    expect(turned.side).toBe("right");
    expect(inside(turned, view(844, 390))).toBe(true);
  });
});
