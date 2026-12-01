import { describe, expect, it } from "vitest";
import { ELIG, FNS, REF_RATE, attack, baseCoins, minutes, type Mode, type Policy } from "../scripts/economy/econ-multi-sim";

/** ECON-MULTI research tool (D-660~669): invariants of the candidate functions. Nothing here is a live value. */
describe("econ-multi candidates", () => {
  it("two seats never get a bonus, bonuses never fall as eligible players grow, and none is paid for a lone player", () => {
    for (const f of FNS)
      for (const m of ["seq", "sim"] as Mode[]) {
        expect(f.bonus(2, m), f.id).toBe(0);
        let prev = 0;
        for (let n = 2; n <= 20; n++) {
          const b = f.bonus(n, m);
          if (f.id !== "TIME") expect(b, `${f.id} ${m} ${n}`).toBeGreaterThanOrEqual(prev);
          prev = b;
        }
      }
  });

  it("rank pools favour better ranks but the last player keeps at least half of the pool where a floor exists", () => {
    const f = FNS.find((x) => x.id === "MODE-T+RANKF")!;
    for (const n of [3, 6, 10, 20]) {
      const top = f.rank!(n, 1, "seq"), last = f.rank!(n, n, "seq");
      expect(top).toBeGreaterThanOrEqual(last);
      expect(last).toBeGreaterThanOrEqual(Math.floor(top / 2) - 1);
    }
    expect(f.rank!(2, 1, "seq")).toBe(0);
  });

  it("time model: a 2-seat match is the live 9 minutes; a sequential room grows with seats, a simultaneous one barely does", () => {
    expect(minutes(2, "seq")).toBe(9);
    expect(minutes(20, "seq")).toBeGreaterThan(8 * minutes(2, "seq"));
    expect(minutes(20, "sim")).toBeLessThan(2 * minutes(2, "sim"));
    expect(REF_RATE).toBeCloseTo((baseCoins() / 9) * 60, 5);
  });

  it("a daily cap bounds what a controlled room can take, and guest-weighted eligibility shrinks the guest-key take", () => {
    const fn = FNS.find((x) => x.id === "MODE-T+RANKF")!;
    const done = ELIG.find((e) => e.id === "E-DONE")!, guest = ELIG.find((e) => e.id === "E-GUEST")!;
    const pol = (elig: Policy["elig"], cap: number): Policy => ({ fn, elig, dailyCap: cap, perMatchCap: 24 });
    expect(attack("ring", 20, pol(done, 40)).bonusPerDay).toBeLessThanOrEqual(40);
    expect(attack("guestKeys", 20, pol(guest, 40)).bonusPerDay).toBeLessThan(attack("guestKeys", 20, pol(done, 40)).bonusPerDay);
  });
});
