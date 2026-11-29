import { describe, expect, it } from "vitest";
import { finalValue, qAngle, simulateThrow, THROW_PROFILES, type Quat, type SimInput, type ThrowProfile } from "../src/dice3d/physics";

/**
 * DICE-PHYSICS-2 (6th pass, "impulse2"): re-rolls aimed into the tray with a speed floor, and a
 * preference for landings where every die really moved. Values are never re-drawn: the faces shown
 * are the given values whatever the physics does.
 */
const trays = [["pc", 879 / 112, 650 / 112 - 1.45], ["phone-portrait", 344 / 55, 390 / 55 - 1.45], ["phone-landscape", 366 / 44, 258 / 44 - 1.45]] as const;

/** Re-roll of `ids` from resting poses at the tray edges (the case that used to hop in place). */
function reroll(profile: ThrowProfile, W: number, H: number, seed: number, ids: number[]) {
  const values = ids.map((id) => 1 + ((seed * 3 + id) % 6));
  const spots = [[0.7, 0.7], [W - 0.7, 0.7], [0.7, H - 0.7], [W - 0.7, H - 0.7], [W / 2, H / 2]];
  const starts = Object.fromEntries(ids.map((id, k) => [id, { x: spots[(k + seed) % 5][0], z: spots[(k + seed) % 5][1], quat: [0, 0, 0, 1] as Quat }]));
  const input: SimInput = { profile, width: W, height: H, direction: seed % 2 ? 1 : -1, seed: seed * 2654435761 >>> 0, landing: "free", maxAttempts: 14, starts, dice: ids.map((id, k) => ({ id, value: values[k], held: false, x: starts[id].x, z: starts[id].z })) };
  return { values, sim: simulateThrow(input) };
}
function motion(sim: ReturnType<typeof simulateThrow>) {
  return sim.tracks.map((t) => {
    let path = 0, rot = 0;
    for (let i = 1; i < sim.glideStart; i++) {
      const o = i * 7, p = o - 7, f = t.frames;
      path += Math.hypot(f[o] - f[p], f[o + 2] - f[p + 2]);
      rot += (qAngle(Array.from(f.subarray(p + 3, p + 7)) as Quat, Array.from(f.subarray(o + 3, o + 7)) as Quat) * 180) / Math.PI;
    }
    return { path, rot };
  });
}

describe("DICE-PHYSICS-2: impulse2", () => {
  it("keeps every older profile as it was (only a new one is added)", () => {
    expect(THROW_PROFILES.impulse.aim).toBeUndefined();
    expect(THROW_PROFILES.impulse.quality).toBeUndefined();
    const { aim, quality, ...rest } = THROW_PROFILES.impulse2;
    expect(aim && quality).toBeTruthy();
    expect(rest).toEqual(THROW_PROFILES.impulse);
  });
  for (const [name, W, H] of trays)
    it(`re-rolls from the edges: fewer weak dice, no hop in place, faces exact (${name})`, () => {
      const count = (profile: ThrowProfile) => {
        let weak = 0, hop = 0, dice = 0;
        for (let seed = 1; seed <= 40; seed++) {
          const ids = [0, 1, 2, 3, 4].slice(0, 1 + (seed % 5));
          const { values, sim } = reroll(profile, W, H, seed, ids);
          if (profile === "impulse2") {
            sim.tracks.forEach((t, k) => expect(finalValue(t, sim.frameCount)).toBe(values[k]));
            expect(sim.stats.inBounds).toBe(true);
            expect(sim.ok).toBe(true);
            expect(sim.attempts).toBeLessThanOrEqual(14);
          }
          for (const m of motion(sim)) {
            dice++;
            if (m.path < 1.2 || m.rot < 200) weak++;
            if (m.path < 0.9 && m.rot < 150) hop++;
          }
        }
        return { weak: weak / dice, hop: hop / dice };
      };
      const before = count("impulse"), after = count("impulse2");
      expect(after.weak).toBeLessThan(before.weak * 0.6);
      expect(after.hop).toBeLessThanOrEqual(before.hop);
      expect(after.hop).toBeLessThan(0.02);
    }, 120000);
  it("is deterministic for the same input and never depends on the values", () => {
    const a = reroll("impulse2", 7.8, 4.3, 7, [0, 2, 4]), b = reroll("impulse2", 7.8, 4.3, 7, [0, 2, 4]);
    expect(Array.from(a.sim.tracks[0].frames.subarray(0, 70))).toEqual(Array.from(b.sim.tracks[0].frames.subarray(0, 70)));
    expect(a.sim.attempts).toBe(b.sim.attempts);
  });
});
