import { afterEach, describe, expect, it } from "vitest";
import { announceScore, buildScoreFx, clearScoreFx, endScoreFx, getScoreFx } from "../src/score-fx";

/** NEXT-2 §7 (D-390): a record moment is an immutable snapshot of the record, shown once per record. */
const dice = (values: number[]) => values.map((value, id) => ({ id, value }));
afterEach(() => clearScoreFx());

describe("score moment snapshot", () => {
  it("keeps the recorder, the recorded points and the five faces of the record", () => {
    const fx = announceScore(dice([3, 3, 3, 3, 3]), "yacht", { event: "m1:7", owner: "p-opponent", points: 50 })!;
    expect(fx).toMatchObject({ category: "yacht", points: 50, owner: "p-opponent", event: "m1:7", dice: [3, 3, 3, 3, 3], grand: true });
    expect(fx.ids).toEqual([0, 1, 2, 3, 4]);
    expect(Object.values(fx.values)).toEqual([3, 3, 3, 3, 3]);
  });

  it("is a copy: later changes to the live dice never change an announced moment", () => {
    const live = dice([6, 6, 6, 6, 6]);
    const fx = announceScore(live, "yacht", { event: "m1:9", owner: "a", points: 50 })!;
    live.forEach((d) => (d.value = 1)); // the next turn's dice
    expect(fx.dice).toEqual([6, 6, 6, 6, 6]);
    expect(getScoreFx()!.values[0]).toBe(6);
  });

  it("orders faces by die id whatever order the screen passes them in", () => {
    const fx = buildScoreFx([{ id: 4, value: 2 }, { id: 0, value: 5 }, { id: 2, value: 5 }, { id: 1, value: 5 }, { id: 3, value: 2 }], "full");
    expect(fx.dice).toEqual([5, 5, 5, 2, 2]);
  });

  it("uses the recorded points (authority) and celebrates nothing for a 0-point record", () => {
    const zero = announceScore(dice([1, 2, 3, 4, 6]), "yacht", { event: "m1:11", owner: "a", points: 0 })!;
    expect(zero.points).toBe(0);
    expect(zero.ids).toEqual([]);
    expect(zero.grand).toBe(false);
  });

  it("shows one record once: a repeated view or a reconnect does not replay it", () => {
    expect(announceScore(dice([3, 3, 3, 3, 3]), "yacht", { event: "m2:3", owner: "a", points: 50 })).not.toBeNull();
    clearScoreFx();
    expect(announceScore(dice([3, 3, 3, 3, 3]), "yacht", { event: "m2:3", owner: "a", points: 50 })).toBeNull();
    expect(getScoreFx()).toBeNull();
    // another match (rematch) with the same seq is a different record
    expect(announceScore(dice([3, 3, 3, 3, 3]), "yacht", { event: "m3:3", owner: "a", points: 50 })).not.toBeNull();
  });

  it("a newer record replaces the one on screen (no queue builds up) and a new throw ends it", () => {
    const first = announceScore(dice([2, 2, 2, 2, 2]), "yacht", { event: "m4:1", owner: "a", points: 50 })!;
    const second = announceScore(dice([1, 2, 3, 4, 5]), "large", { event: "m4:2", owner: "b", points: 30 })!;
    expect(getScoreFx()!.key).toBe(second.key);
    endScoreFx(first.key); // a stale end does nothing
    expect(getScoreFx()!.key).toBe(second.key);
    endScoreFx(second.key);
    expect(getScoreFx()).toBeNull();
  });
});
