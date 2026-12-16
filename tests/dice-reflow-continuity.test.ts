import { describe, expect, it } from "vitest";
import { FPS, simulateThrow } from "../src/dice3d/physics";

/**
 * OWNER-FEEDBACK-1216 §2: when the tray changes size while dice are in the air, PhysicalDice plans the rest of the throw again, starting from the pose each die is
 * drawn at (its height kept, even if it is already past the new edge). That plan must start where the die is, and never move a die faster than a toss does:
 * a die past the new edge glides in, it does not jump. Measured on the tracks themselves (fixed 60 frames per second), so a loaded browser cannot blur the result.
 */
const TRAY = { W: 8.88, trayH: 3.96 };
const MAX_STEP = 36 / FPS; // die edges per frame: 36 edges per second (a toss peaks around 25-30, measured below)

function plan(seed: number, past: number, y: number) {
  const dice = [0, 1, 2, 3, 4].map((id) => ({ id, value: 1 + ((seed + id) % 6), held: false, x: 0, z: 0 }));
  const starts: Record<number, { x: number; z: number; y: number; quat: [number, number, number, number] }> = {};
  for (const d of dice) starts[d.id] = { x: TRAY.W - 0.6 + past * (d.id % 2) + d.id * 0.1, z: TRAY.trayH / 2 + (d.id - 2) * 0.5, y, quat: [0, 0, 0, 1] };
  const sim = simulateThrow({ width: TRAY.W, height: TRAY.trayH, direction: seed % 2 ? 1 : -1, seed: seed * 7919, landing: "free", maxAttempts: 14, starts, dice, qualityTries: 1 } as never);
  return { sim, starts };
}

describe("re-planned throw (tray resized mid-flight)", () => {
  for (const [past, y] of [[1.5, 1.2], [2.5, 2]]) {
      it(`dice start ${past} edges past the new edge at height ${y}: first frame at the drawn pose, no step faster than a toss`, () => {
        let worst = 0;
        let firstGap = 0;
        for (let seed = 1; seed <= 6; seed++) {
          const { sim, starts } = plan(seed, past, y);
          for (const t of sim.tracks) {
            const s = starts[t.id];
            firstGap = Math.max(firstGap, Math.hypot(t.frames[0] - s.x, t.frames[1] - s.y, t.frames[2] - s.z));
            for (let f = 1; f < sim.frameCount; f++) worst = Math.max(worst, Math.hypot(t.frames[f * 7] - t.frames[(f - 1) * 7], t.frames[f * 7 + 2] - t.frames[(f - 1) * 7 + 2]));
          }
        }
        expect(firstGap, "the first drawn frame of the new toss is where the die was drawn (die edges)").toBeLessThan(0.35);
        expect(worst, "largest step between two frames (die edges)").toBeLessThan(MAX_STEP);
      }, 60_000);
  }
});
