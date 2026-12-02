import { describe, expect, it } from "vitest";
import { LAUNCH_MAX_SPEED, clampLaunch, finalValue, simulateThrow, throwKey, type Launch, type SimInput } from "../src/dice3d/physics";

const W = 6.4, H = 4.2;
const OFFS: [number, number, number][] = [[-1.25, -1, 0.85], [1.25, -1, 0.85], [-1.25, 1, 0.85], [1.25, 1, 0.85], [0, 0, 2.6]];
function input(speed: number, angle = -Math.PI / 2, seed = 7, values = [3, 6, 1, 4, 2]): SimInput {
  const launch: Record<number, Launch> = {}, starts: SimInput["starts"] = {};
  OFFS.forEach(([ox, oz, y], id) => {
    launch[id] = { x: W / 2 + ox, y, z: H / 2 + oz, vx: Math.cos(angle) * speed, vz: Math.sin(angle) * speed, vy: 1 + speed * 0.2 };
    starts[id] = { x: W / 2 + ox, z: H / 2 + oz };
  });
  return { width: W, height: H, direction: 1, seed, landing: "free", maxAttempts: 14, qualityTries: 1, starts, launch, dice: values.map((value, id) => ({ id, value, held: false, x: W / 2, z: H / 2 })) };
}
/** mean floor-plane path length per die (a hard throw rattles around the tray; a soft one barely moves) */
const travel = (r: ReturnType<typeof simulateThrow>) => r.tracks.reduce((s, t) => {
  let len = 0;
  for (let f = 1; f < r.frameCount; f++) len += Math.hypot(t.frames[f * 7] - t.frames[(f - 1) * 7], t.frames[f * 7 + 2] - t.frames[(f - 1) * 7 + 2]);
  return s + len;
}, 0) / r.tracks.length;
const peak = (r: ReturnType<typeof simulateThrow>) => Math.max(0, ...r.impacts.map((i) => i.strength));

describe("GACHA-FUN-2: the player's throw drives the same pre-simulated engine", () => {
  it("lands every die on the server's value, inside the tray, for weak, medium and strong throws", () => {
    for (const speed of [0.6, 4, 9, 17, 80]) for (const angle of [-Math.PI / 2, 0, Math.PI, Math.PI / 2, 2.3]) {
      const values = [5, 5, 2, 6, 1];
      const r = simulateThrow(input(speed, angle, 11, values));
      expect(r.tracks.map((t) => finalValue(t, r.frameCount))).toEqual(values);
      for (const t of r.tracks) for (let f = 0; f < r.frameCount; f++) {
        const x = t.frames[f * 7], z = t.frames[f * 7 + 2], y = t.frames[f * 7 + 1];
        expect(x).toBeGreaterThan(-0.01); expect(x).toBeLessThan(W + 0.01);
        expect(z).toBeGreaterThan(-0.01); expect(z).toBeLessThan(H + 0.01);
        expect(y).toBeLessThan(8);
      }
      expect(r.frameCount / r.fps).toBeLessThan(4);
    }
  });
  it("weak and strong throws are clearly different (distance and collision strength)", () => {
    const weak = simulateThrow(input(1.5)), strong = simulateThrow(input(17));
    expect(travel(strong)).toBeGreaterThan(travel(weak) * 1.5);
    expect(peak(strong)).toBeGreaterThan(peak(weak) * 1.3);
  });
  it("dice differ from each other (rotation and path), same release", () => {
    const r = simulateThrow(input(10));
    const ends = new Set(r.tracks.map((t) => Math.round(t.frames[(r.frameCount - 1) * 7] * 10)));
    expect(ends.size).toBeGreaterThan(2);
  });
  it("is deterministic for the same input and seed, and the seed changes the throw", () => {
    const a = simulateThrow(input(9, -1, 3)), b = simulateThrow(input(9, -1, 3)), c = simulateThrow(input(9, -1, 4));
    expect(Array.from(a.tracks[0].frames)).toEqual(Array.from(b.tracks[0].frames));
    expect(Array.from(a.tracks[0].frames)).not.toEqual(Array.from(c.tracks[0].frames));
  });
  it("clamps extreme and invalid input", () => {
    const c = clampLaunch({ x: -50, y: 99, z: 500, vx: 1e6, vy: 1e6, vz: -1e6 }, W, H);
    expect(Math.hypot(c.vx, c.vz)).toBeLessThanOrEqual(LAUNCH_MAX_SPEED + 1e-9);
    expect(c.x).toBeGreaterThanOrEqual(0.75); expect(c.z).toBeLessThanOrEqual(H - 0.75); expect(c.y).toBeLessThanOrEqual(4.5);
    const n = clampLaunch({ x: NaN, y: NaN, z: NaN, vx: NaN, vy: NaN, vz: Infinity }, W, H);
    expect(Object.values(n).every(Number.isFinite)).toBe(true);
  });
  it("the throw key follows the release, not the values", () => {
    expect(throwKey(input(9, -1, 1, [1, 1, 1, 1, 1]))).toBe(throwKey(input(9, -1, 2, [6, 5, 4, 3, 2])));
    expect(throwKey(input(9))).not.toBe(throwKey(input(3)));
  });
});

import { handClusterTargets, handReleaseLaunch, handVelocity } from "../src/dice3d/hand-throw";

describe("GACHA-FUN-2: hand gesture helpers", () => {
  const sweep = (dx: number, dz: number, ms: number, n = 6) => Array.from({ length: n + 1 }, (_, i) => ({ t: 1000 + (ms * i) / n, x: 3 + (dx * i) / n, z: 2 + (dz * i) / n }));
  it("measures the release from the last ~100 ms; a pointer that stopped is a drop", () => {
    const h = sweep(-6, -3, 120);
    const v = handVelocity(h, 1120);
    expect(v.vx).toBeLessThan(0); expect(v.vz).toBeLessThan(0);
    expect(handVelocity(h, 1120 + 500)).toEqual({ vx: 0, vz: 0 });
    expect(handVelocity([{ t: 1000, x: 1, z: 1 }], 1000)).toEqual({ vx: 0, vz: 0 });
  });
  it("any direction, strength follows the pointer, never above the hand's limit", () => {
    for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6], [4, 4]]) {
      const v = handVelocity(sweep(dx, dz, 100), 1100);
      expect(Math.sign(v.vx)).toBe(Math.sign(dx)); expect(Math.sign(v.vz)).toBe(Math.sign(dz));
    }
    const slow = Math.hypot(...Object.values(handVelocity(sweep(0.6, 0, 100), 1100))), fast = Math.hypot(...Object.values(handVelocity(sweep(1.5, 0, 100), 1100)));
    expect(fast).toBeGreaterThan(slow * 2);
    const crazy = handVelocity(sweep(900, 900, 100), 1100);
    expect(Math.hypot(crazy.vx, crazy.vz)).toBeLessThanOrEqual(LAUNCH_MAX_SPEED + 1e-9);
  });
  it("the launch of every die is clamped into the tray", () => {
    const dice = [0, 1, 2, 3, 4].map((id) => ({ id, x: id * 50, y: 99, z: -20, }));
    const { launch } = handReleaseLaunch(dice, sweep(900, -900, 100), 1100, W, H);
    for (const l of Object.values(launch)) {
      expect(l.x).toBeLessThanOrEqual(W - 0.75); expect(l.z).toBeGreaterThanOrEqual(0.75); expect(l.y).toBeLessThanOrEqual(4.5);
      expect(Math.hypot(l.vx, l.vz)).toBeLessThanOrEqual(LAUNCH_MAX_SPEED + 1e-9);
    }
  });
  it("the pile and the grab keep every die inside the tray and apart (small phone tray too)", () => {
    for (const [w, h] of [[6.4, 4.2], [5.8, 3.9], [9, 5]]) for (const p of [null, { x: -5, z: -5 }, { x: 99, z: 99 }, { x: w / 2, z: h / 2 }]) {
      const t = handClusterTargets(5, w, h, p);
      for (const d of t) { expect(d.x).toBeGreaterThanOrEqual(0.5); expect(d.x).toBeLessThanOrEqual(w - 0.5); expect(d.z).toBeGreaterThanOrEqual(0.5); expect(d.z).toBeLessThanOrEqual(h - 0.5); }
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
        const horizontal = Math.hypot(t[i].x - t[j].x, t[i].z - t[j].z), vertical = Math.abs(t[i].y - t[j].y);
        expect(Math.max(horizontal, vertical)).toBeGreaterThan(1.05); // never inside each other
      }
    }
  });
});
