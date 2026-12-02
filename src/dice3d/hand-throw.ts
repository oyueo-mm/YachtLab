/**
 * GACHA-FUN-2 (direct throw): pure helpers of the hand gesture. The player grabs the dice pile, moves it and lets go;
 * where and how fast the pointer moved at release becomes the physics' launch (`SimInput.launch`). Presentation only:
 * the faces always come from the server's values, so no gesture can change a result.
 */
import { LAUNCH_MAX_SPEED, clampLaunch, type Launch } from "./physics";

/** Pointer position in tray units (die edges) and the time it was seen (ms). */
export type HandSample = { t: number; x: number; z: number };
/** Most a release waits for the worker to prepare its physics before the throw starts anyway. */
export const HAND_RELEASE_WAIT_MS = 450;
/** Pointer speed → die speed (a flick of 20 edges/s on screen leaves the hand at 17). */
const SPEED_GAIN = 0.85;
/** Only the last stretch of the movement is the release (older movement is carrying, not throwing). */
const WINDOW_MS = 100;
/** A pointer that stopped this long before release is a drop, not a throw. */
const STALE_MS = 90;

/** Dice at rest in the hand's pile: [dx, dz, height of the die's centre]. Ring of four low, one on top (gap > cube diagonal). */
const GRAB: readonly (readonly [number, number, number])[] = [[-1.25, -1, 0.85], [1.25, -1, 0.85], [-1.25, 1, 0.85], [1.25, 1, 0.85], [0, 0, 2.6]];
const PILE: readonly (readonly [number, number])[] = [[-1.45, -1.15], [1.45, -1.15], [-1.45, 1.15], [1.45, 1.15], [0, 0]];

/**
 * Where each die wants to be: lying in a pile (nobody holds it) or lifted around the pointer. Small trays pull the
 * pile together so every die stays inside the walls.
 */
export function handClusterTargets(n: number, W: number, H: number, pointer: { x: number; z: number } | null): { x: number; y: number; z: number }[] {
  const k = Math.min(1, (H - 1.8) / 2, (W - 1.8) / 2.5);
  const cx = pointer ? Math.min(W - 0.75 - 1.25 * k, Math.max(0.75 + 1.25 * k, pointer.x)) : W / 2;
  const cz = pointer ? Math.min(H - 0.75 - k, Math.max(0.75 + k, pointer.z)) : H * 0.55;
  return Array.from({ length: n }, (_, i) => {
    const j = i % 5;
    if (pointer) return { x: cx + GRAB[j][0] * k, y: GRAB[j][2], z: cz + GRAB[j][1] * k };
    return { x: Math.min(W - 0.75, Math.max(0.75, cx + PILE[j][0] * k)), y: 0.5, z: Math.min(H - 0.75, Math.max(0.75, cz + PILE[j][1] * k)) };
  });
}

/** Pointer velocity at release (tray units per second): the last ~100 ms of the movement; a stopped pointer is 0. */
export function handVelocity(hist: readonly HandSample[], now: number): { vx: number; vz: number } {
  const last = hist[hist.length - 1];
  if (!last || now - last.t > STALE_MS) return { vx: 0, vz: 0 };
  const first = hist.find((s) => last.t - s.t <= WINDOW_MS) ?? last;
  const dt = (last.t - first.t) / 1000;
  if (dt < 0.016) return { vx: 0, vz: 0 };
  const vx = ((last.x - first.x) / dt) * SPEED_GAIN, vz = ((last.z - first.z) / dt) * SPEED_GAIN;
  const sp = Math.hypot(vx, vz);
  return sp > LAUNCH_MAX_SPEED ? { vx: (vx / sp) * LAUNCH_MAX_SPEED, vz: (vz / sp) * LAUNCH_MAX_SPEED } : { vx, vz };
}

/** The launch of every die at release: where it is now, the pointer's velocity, a lift that grows with speed. */
export function handReleaseLaunch(dice: readonly { id: number; x: number; y: number; z: number }[], hist: readonly HandSample[], now: number, W: number, H: number): { launch: Record<number, Launch>; speed: number; direction: -1 | 1 } {
  const { vx, vz } = handVelocity(hist, now);
  const speed = Math.hypot(vx, vz);
  const vy = 0.8 + Math.min(speed, LAUNCH_MAX_SPEED) * 0.22;
  const launch: Record<number, Launch> = {};
  for (const d of dice) launch[d.id] = clampLaunch({ x: d.x, y: d.y, z: d.z, vx, vy, vz }, W, H);
  return { launch, speed, direction: vx < 0 ? -1 : 1 };
}
