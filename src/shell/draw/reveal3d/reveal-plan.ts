/**
 * The 3D reveal stage's timeline (GACHA-ART-FINAL, D-1170) — pure and deterministic, so it is unit-tested and can never
 * depend on the result: it only reads the tier rank the server's receipt already fixed. The stage is the prototype's
 * space (leather table, brass ring, plinth, studio light) with a camera, light and sound plan per tier.
 */
import type { DrawCue } from "../draw-show";

/** Whole length of the reveal per tier (ms): 일반 1.4 s · 고급 2.2 s · 영웅 3.2 s · 전설 4.4 s · 신화 6.0 s. */
export const STAGE_MS = [1400, 2200, 3200, 4400, 6000] as const;
/** Second (from the start of the reveal) at which the item appears. Before it: the table, the dice, (신화) darkness. */
export const APPEAR_S = [0.3, 0.5, 0.9, 1.4, 2.7] as const;

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
export const eo = (u: number) => 1 - Math.pow(1 - u, 3);
export const eio = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
export const backOut = (u: number) => { const c1 = 1.4, c3 = c1 + 1; return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2); };
export const ap = (t: number, at: number, d: number) => clamp((t - at) / d);

export type StageFrame = {
  /** Camera position / look-at height / field of view. */
  cam: { x: number; y: number; z: number; look: number; fov: number };
  /** Camera shake offset (world units), decays after the impact. */
  shake: { x: number; y: number };
  exposure: number;
  /** 0..1 light intensities (multiplied by the engine's base values). */
  key: number; hemi: number; rim: number; spot: number;
  /** Rim light sweep angle (rad). */
  sweep: number;
  /** Table dice: how far they have been pushed aside (0..1). */
  clear: number;
  /** Plinth rise 0..1, item pop 0..1 (overshoots), item spin seconds since appearing. */
  rise: number; pop: number; turn: number;
  /** Vertical offset (world units) of a plinth item landing: a damped dip-and-rebound once the plinth has risen (영웅+). */
  settle: number;
  /** Shock ring on the brass edge: radius scale + opacity. */
  ring: { s: number; a: number };
  /** Embers / dust strength 0..1 (particles scale with the effect budget). */
  embers: number;
  /** Item has appeared (cues, fog tint). */
  shown: boolean;
};

/** Everything the stage draws at `t` seconds into the reveal, for tier `rank` 0..4. */
export function stageFrame(rank: number, t: number, still = false): StageFrame {
  const A = APPEAR_S[rank];
  const total = STAGE_MS[rank] / 1000;
  const push = eio(ap(t, A - 0.5, 1.6));
  const post = Math.max(0, t - A);
  const orbit = clamp(post / 5);
  // 신화: the room goes dark for the last beats before the item, then a single spot comes on.
  const dark = rank === 4 ? 0.5 * ap(t, 0.5, 0.8) * (1 - ap(t, A - 0.05, 0.12)) : rank === 3 ? 0.18 * ap(t, 0.3, 0.6) * (1 - ap(t, A - 0.05, 0.12)) : 0;
  const spotOn = rank >= 2 ? eo(ap(t, A - 0.05, 0.4)) : 0;
  const amp = still ? 0 : rank >= 3 ? 1.5 : rank === 2 ? 0.8 : 0.3;
  const impactAt = A + 0.35;
  const shakeK = still || rank < 2 ? 0 : Math.exp(-Math.max(0, t - impactAt) * 5) * (t >= impactAt ? 1 : 0) * (rank === 4 ? 0.22 : rank === 3 ? 0.15 : 0.08);
  const wob = Math.sin(t * 61);
  // camera: a high three-quarter view of the table, then it settles in front of the plinth (영웅+ come lower and closer)
  const from = { x: 0, y: 6.6, z: 10.8 };
  const to = { x: 0, y: rank >= 2 ? 2.2 : 2.7, z: rank === 0 ? 8.6 : rank >= 3 ? 7.2 : 7.8 };
  const lookY = lerp(0.2, rank >= 2 ? 1.4 : 1.1, push);
  return {
    cam: {
      x: lerp(from.x, to.x, push) + Math.sin(orbit * 1.4) * amp,
      y: lerp(from.y, to.y, push),
      z: lerp(from.z, to.z, push) + Math.cos(orbit * 1.1) * amp * 0.2,
      look: lookY,
      fov: lerp(34, rank >= 3 ? 27 : 30, push) - (rank >= 3 ? 2 * eo(ap(t, A, 1.2)) : 0),
    },
    shake: { x: wob * shakeK, y: Math.cos(t * 47) * shakeK * 0.8 },
    exposure: (1 - dark) * (rank >= 2 ? lerp(1, 1.08, push) : 1),
    key: 1 - 0.6 * dark,
    hemi: 1 - 0.5 * dark,
    rim: lerp(1, rank >= 2 ? 2.4 : 1.5, push),
    spot: spotOn * (rank === 4 ? 1.5 : 1),
    sweep: post * 0.7,
    clear: eio(ap(t, A - 0.3, 0.7)),
    rise: rank >= 2 ? eo(ap(t, A, 1.1)) : 1,
    pop: ap(t, A, rank === 0 ? 0.9 : 1.3),
    turn: post,
    settle: still || rank < 2 ? 0 : -0.11 * Math.exp(-Math.max(0, t - A - 1.1) * 4.5) * Math.sin(Math.max(0, t - A - 1.1) * 13),
    ring: rank >= 2 ? { s: lerp(0.6, 1.9, eo(ap(t, impactAt, 0.9))), a: 0.9 * (1 - ap(t, impactAt, 0.9)) * (t >= impactAt ? 1 : 0) } : { s: 1, a: 0 },
    embers: rank >= 3 ? clamp(ap(t, A, 0.6)) * (1 - 0.35 * ap(t, total, 2)) : rank === 2 ? 0.35 * ap(t, A, 0.6) : 0,
    shown: t >= A,
  };
}

/**
 * Sound plan from the start of the reveal (delays in seconds, composed of the game's own sounds so mute / volume /
 * bus mix apply). Low impact when the plinth lands, then the tier's chord; 신화 has a heartbeat in the dark first.
 */
export function stageCues(rank: number, duplicate: boolean): DrawCue[] {
  const A = APPEAR_S[rank];
  const c: DrawCue[] = [];
  if (rank === 0) c.push({ sfx: "score", delay: A, intensity: 0.55 });
  if (rank === 1) c.push({ sfx: "fxSparkle", delay: A, intensity: 0.7 }, { sfx: "combo", delay: A + 0.05, intensity: 0.8 });
  if (rank === 2) c.push({ sfx: "fxWhoosh", delay: A - 0.1, intensity: 0.8 }, { sfx: "impact", delay: A + 0.35, intensity: 0.8 }, { sfx: "combo", delay: A + 0.4 }, { sfx: "fxSparkle", delay: A + 0.9, intensity: 0.8 });
  if (rank === 3) c.push({ sfx: "fxWhoosh", delay: A - 0.2, intensity: 0.9 }, { sfx: "impact", delay: A + 0.35, intensity: 1 }, { sfx: "drawLegend", delay: A + 0.3 }, { sfx: "fxSparkle", delay: A + 1.3, intensity: 0.8 });
  if (rank === 4) {
    for (let i = 0; i < 4; i++) c.push({ sfx: "impact", delay: 0.7 + i * 0.5 + (i % 2) * 0.16, intensity: 0.55 + i * 0.1 });
    c.push({ sfx: "impact", delay: A + 0.35, intensity: 1 }, { sfx: "drawMythic", delay: A + 0.3 }, { sfx: "fxSparkle", delay: A + 1.6, intensity: 0.9 });
  }
  if (duplicate) c.push({ sfx: "fxCoin", delay: A + (rank === 0 ? 0.6 : 1.2), intensity: 0.6 });
  return c;
}
