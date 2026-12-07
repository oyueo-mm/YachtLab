import { describe, expect, it } from "vitest";
import { boardLightOf } from "../src/dice3d/board-light";

describe("board light (GRAPHICS §12)", () => {
  it("themed boards give a faint light colour, plain tables none", () => {
    expect(boardLightOf(" board-themed bd-volcano bd-lv2")?.color).toBe(0xff6a1a);
    expect(boardLightOf("game-board board-themed bd-deepsea")?.power).toBeGreaterThan(0);
    expect(boardLightOf("game-board board-themed bd-charcoal")).toBeNull();
    expect(boardLightOf("")).toBeNull();
  });
  it("strengths stay subtle (no board washes the dice)", () => {
    for (const c of ["bd-volcano", "bd-sakura", "bd-deepsea", "bd-space", "bd-aurora", "bd-neon", "bd-gold", "bd-storm"]) expect(boardLightOf(c)!.power).toBeLessThanOrEqual(0.5);
  });
});
