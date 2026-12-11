import { describe, expect, it } from "vitest";
import { allDiceHeld, createGame, transition } from "../src/engine";

describe("allDiceHeld (UX-AUDIT-1)", () => {
  it("is false before the first roll even though no die is held", () => {
    expect(allDiceHeld(createGame(7))).toBe(false);
  });
  it("is true only while every die is held after a roll", () => {
    let g = transition(createGame(7), { type: "roll" });
    expect(allDiceHeld(g)).toBe(false);
    g = transition(g, { type: "hold", ids: g.dice.map((d) => d.id) });
    expect(allDiceHeld(g)).toBe(true);
    g = transition(g, { type: "hold", ids: g.dice.slice(1).map((d) => d.id) });
    expect(allDiceHeld(g)).toBe(false);
  });
});
