import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { seatDensity, seatRanks } from "../src/play/TableSeats";

/** MULTI-UX (NEXT-4 Track B): seat chips on the board — ranks, density tiers and the one-tap record path. */
describe("TableSeats", () => {
  const p = (id: string, total: number, status = "active") => ({ playerId: id, name: id, total, card: {}, status });
  it("shares ranks on equal totals and puts resigned seats last", () => {
    const r = seatRanks([p("a", 10), p("b", 30), p("c", 10), p("d", 50, "resigned")]);
    expect([r.get("b"), r.get("a"), r.get("c"), r.get("d")]).toEqual([1, 2, 2, 4]);
  });
  it("picks the density by seat count", () => {
    expect([3, 4, 5, 8, 9, 20].map(seatDensity)).toEqual(["full", "full", "mini", "mini", "focus", "focus"]);
  });
});

describe("multi table wiring", () => {
  const multi = readFileSync(new URL("../src/play/OnlineMulti.tsx", import.meta.url), "utf8");
  const game = readFileSync(new URL("../src/play/OnlineGame.tsx", import.meta.url), "utf8");
  it("records on one tap (select = onScore) and keeps only the keyboard preview's confirm step", () => {
    expect(multi).toMatch(/select=\{p\.can \? p\.onScore : undefined\}/);
    expect(multi).toMatch(/onConfirm=\{p\.can && p\.selectedScore \?/);
  });
  it("no ranking list under the board while playing", () => {
    expect(multi).not.toMatch(/<OnlineStandings view=\{view\} me=\{p\.me\} online=\{p\.online\} looks=\{p\.looks\} final/);
  });
  it("a double tap sends one score command per server view", () => {
    expect(game).toMatch(/scoredAt\.current === view\.version/);
  });
});
