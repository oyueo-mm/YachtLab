/**
 * 얼음 착지 균열 (BOARD-TUNING-2 §6). One plan for the crack that opens when a die hits the ice hard, shared by the WebGL2 scene, its Canvas2D
 * fallback and the sound, so the three move together. Presentation only: no dice physics, rolls, judgement or score read or change.
 *
 *  - The crack opens at the landing point and runs outward in jerks ("쩌적… 쩌저적"): the front stalls, then jumps. `iceCrackFront(u)` is that
 *    progress (0..1) for the time fraction u; `ticks` are the instants each jump starts, which the sound plays on.
 *  - A harder hit cracks bigger, faster (0.9 s → 0.5 s) and splits more (5..8 main cracks, side cracks that start where the front has passed).
 */
export const ICE_CRACK_MIN = 0.45;
export const ICE_CRACK_EASE = 1.6;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export type IceCrackPlan = {
  /** Seconds from the landing to the finished crack. */
  dur: number;
  /** Main cracks (5..8). */
  rays: number;
  /** Jumps of the front. */
  steps: number;
  /** Start of each jump, seconds after the landing. */
  ticks: number[];
};

/** 0 at the weakest crack-opening hit, 1 at the hardest. */
export const iceCrackPower = (s: number) => clamp01((s - ICE_CRACK_MIN) / (1.3 - ICE_CRACK_MIN));

export function iceCrackPlan(s: number): IceCrackPlan {
  const t = iceCrackPower(s);
  const steps = 4 + Math.round(2 * t);
  const dur = 0.9 - 0.4 * t;
  const ticks: number[] = [];
  for (let i = 0; i < steps; i++) ticks.push(dur * (1 - Math.pow(1 - i / steps, 1 / ICE_CRACK_EASE)));
  return { dur, rays: 5 + Math.round(3 * t), steps, ticks };
}

/** Front progress 0..1 at time fraction `u` (0..1). Mirrors the GLSL `crackFront` in the ice scene. */
export function iceCrackFront(u: number, steps: number): number {
  const w = 1 - Math.pow(1 - clamp01(u), ICE_CRACK_EASE);
  const x = w * steps, f = Math.floor(x), fr = x - f;
  const e = clamp01(fr / 0.45);
  return Math.min(1, (f + e * e * (3 - 2 * e)) / steps);
}
