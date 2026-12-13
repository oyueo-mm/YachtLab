import { alphaBounds, blankRgba, crop } from "./pixels";
import type { Check, Evaluation, Rgba } from "./types";

/**
 * ART-PIPELINE-1: animation automation. AI pictures of the "same creature in another pose" never line up exactly: the body drifts by a few pixels and
 * the size wobbles. `registerFrames` shifts every pose so the centres of mass agree (so a loop does not jitter), `loopFrames` fills the count with
 * dissolved in-between frames so two or three poses give a smooth cycle, and `evaluateFrames` measures drift, size stability and the seam of the loop.
 * Everything here works on pixels only; whether the motion looks good stays the OWNER's call.
 */
export function alphaCentroid(img: Rgba): { x: number; y: number; area: number } | null {
  let sx = 0, sy = 0, s = 0;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) { const a = img.data[(y * img.w + x) * 4 + 3]; if (a > 8) { sx += x * a; sy += y * a; s += a; } }
  return s ? { x: sx / s, y: sy / s, area: s / 255 } : null;
}

/** Moves each frame so its centre of mass sits on the mean one (shift limited to maxFrac of the frame size), on a canvas padded by that limit; trim afterwards with unionTrim. */
export function registerFrames(frames: Rgba[], maxFrac = 0.06): Rgba[] {
  const cs = frames.map(alphaCentroid);
  if (frames.length < 2 || cs.some((c) => !c)) return frames;
  const mx = cs.reduce((s, c) => s + c!.x, 0) / cs.length, my = cs.reduce((s, c) => s + c!.y, 0) / cs.length;
  const w = frames[0].w, h = frames[0].h, px = Math.ceil(w * maxFrac), py = Math.ceil(h * maxFrac);
  return frames.map((f, i) => {
    const dx = Math.max(-px, Math.min(px, Math.round(mx - cs[i]!.x))), dy = Math.max(-py, Math.min(py, Math.round(my - cs[i]!.y)));
    const out = blankRgba(w + px * 2, h + py * 2);
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const s = (y * f.w + x) * 4, d = ((y + py + dy) * out.w + x + px + dx) * 4;
      out.data[d] = f.data[s]; out.data[d + 1] = f.data[s + 1]; out.data[d + 2] = f.data[s + 2]; out.data[d + 3] = f.data[s + 3];
    }
    return out;
  });
}

/** Cross-dissolve of two same-size pictures, colours weighted by alpha so a fading edge does not turn dark. */
export function dissolve(a: Rgba, b: Rgba, t: number): Rgba {
  const out = blankRgba(a.w, a.h);
  for (let i = 0; i < a.w * a.h; i++) {
    const o = i * 4, wa = a.data[o + 3] * (1 - t), wb = b.data[o + 3] * t, sum = wa + wb;
    out.data[o + 3] = Math.round(sum);
    if (sum > 0) for (let c = 0; c < 3; c++) out.data[o + c] = Math.round((a.data[o + c] * wa + b.data[o + c] * wb) / sum);
  }
  return out;
}

/**
 * The loop of `count` frames through the poses and back (0,1,..,n-1,..,1), with dissolved in-between frames. The last frame leads into the first, so the
 * cycle has no jump. One pose gives `count` copies.
 */
export function loopFrames(poses: Rgba[], count: number, tween = true): Rgba[] {
  const n = poses.length;
  if (n <= 1) return Array.from({ length: count }, () => poses[0]);
  const cycle: number[] = [];
  for (let i = 0; i < n; i++) cycle.push(i);
  for (let i = n - 2; i >= 1; i--) cycle.push(i);
  const L = cycle.length;
  return Array.from({ length: count }, (_, f) => {
    const u = (f * L) / count, seg = Math.floor(u), t = u - seg, a = poses[cycle[seg % L]], b = poses[cycle[(seg + 1) % L]];
    if (!tween || t < 1e-6) return a;
    const s = t * t * (3 - 2 * t); // smoothstep, so the motion eases at the poses
    return dissolve(a, b, s);
  });
}

const ramp = (v: number, bad: number, good: number) => Math.max(0, Math.min(1, (v - bad) / (good - bad)));
const mk = (id: string, score: number, value: number, note: string): Check => ({ id, score: Math.round(score * 100) / 100, pass: score >= 0.5, value: Math.round(value * 1000) / 1000, note });
const diff = (a: Rgba, b: Rgba) => { let s = 0; for (let i = 0; i < a.w * a.h; i++) { const o = i * 4, wa = a.data[o + 3] / 255, wb = b.data[o + 3] / 255; s += Math.abs(wa - wb) * 255 + wa * wb * (Math.abs(a.data[o] - b.data[o]) + Math.abs(a.data[o + 1] - b.data[o + 1]) + Math.abs(a.data[o + 2] - b.data[o + 2])) / 3; } return s / (a.w * a.h); };

/** Checks for an actor's animation: `poses` are the registered pose pictures, `loop` the final ordered frames. */
export function evaluateFrames(poses: Rgba[], loop: Rgba[]): Evaluation {
  const checks: Check[] = [];
  const cs = poses.map(alphaCentroid).filter((c): c is NonNullable<typeof c> => !!c);
  if (cs.length >= 2) {
    const diag = Math.hypot(poses[0].w, poses[0].h);
    const drift = Math.max(...cs.map((c) => Math.hypot(c.x - cs[0].x, c.y - cs[0].y))) / diag;
    checks.push(mk("frame-drift", 1 - ramp(drift, 0.02, 0.08), drift, "Shift of the body between poses (share of the frame diagonal)"));
    const areas = cs.map((c) => c.area), ratio = Math.min(...areas) / Math.max(...areas);
    checks.push(mk("frame-size", ramp(ratio, 0.55, 0.85), ratio, "Smallest pose area against the largest (size must not jump)"));
  }
  if (loop.length >= 3) {
    const steps: number[] = [];
    for (let i = 0; i < loop.length; i++) steps.push(diff(loop[i], loop[(i + 1) % loop.length]));
    const mean = steps.reduce((a, b) => a + b, 0) / steps.length, seam = steps[steps.length - 1];
    const r = mean > 0.01 ? seam / mean : 1;
    checks.push(mk("loop-seam", 1 - ramp(r, 1.6, 3), r, "Change from the last frame to the first against the average change (a jump shows as a high ratio)"));
  }
  const score = checks.length ? checks.reduce((s, c) => s + c.score, 0) / checks.length : 1;
  return { score: Math.round(score * 1000) / 1000, checks, hardFail: false };
}
export { alphaBounds, crop };
