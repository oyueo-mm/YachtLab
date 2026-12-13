import { alphaStats, centreCalm, dominantPalette, lumaStats, paletteDistance, paletteGap, seamRatio, sharpness, type PaletteEntry } from "./pixels";
import type { Check, Direction, Evaluation, Kind, Rgba } from "./types";

/**
 * ART-PIPELINE-1: objective checks and a score per asset. These are measurements that catch pictures that are broken (blank, cluttered centre, key
 * colour left in, a seam in a tile, a style that drifted from the others). They do NOT judge whether a picture is beautiful: that is the OWNER's call
 * (VERIFY-SPLIT). The score orders candidates and rejects obvious failures; thresholds are first proposals (see docs/art/ART-PIPELINE-1.md §5).
 */
const ramp = (v: number, bad: number, good: number) => Math.max(0, Math.min(1, (v - bad) / (good - bad)));
const mk = (id: string, score: number, value: number | string, note: string, hard = false): Check => ({ id, score: Math.round(score * 100) / 100, pass: score >= 0.5, value: typeof value === "number" ? Math.round(value * 1000) / 1000 : value, note, hard });

export type EvalCtx = { direction: Direction; anchor?: PaletteEntry[]; keyHex?: string; tile?: boolean; upscale?: number };

export function evaluateAsset(kind: Kind, img: Rgba, ctx: EvalCtx): Evaluation {
  const checks: Check[] = [];
  const pal = dominantPalette(img);
  const ls = lumaStats(img);
  if (kind === "base" || kind === "overlay") {
    checks.push(mk("not-blank", ramp(ls.std, 3, 12), ls.std, "Brightness varies across the picture", true));
    checks.push(mk("exposure", 1 - ramp(ls.clippedLow + ls.clippedHigh, 0.08, 0.35), ls.clippedLow + ls.clippedHigh, "Share of crushed blacks / blown whites"));
  }
  if (kind === "base") {
    checks.push(mk("sharpness", ramp(sharpness(img), 8, 40), sharpness(img), "Fine detail (low = blurred)"));
    const cc = centreCalm(img);
    checks.push(mk("centre-calm", 1 - ramp(cc, 0.9, 1.6), cc, "Detail in the middle (where dice land) relative to the edges; at most about 1"));
    const pd = paletteDistance(pal, ctx.direction.palette);
    checks.push(mk("palette", 1 - ramp(pd, 18, 50), pd, "Distance of the direction's colours from what the picture contains (Lab)"));
    if (ctx.upscale && ctx.upscale > 1.05) checks.push(mk("upscale", 1 - ramp(ctx.upscale, 1.4, 2.6), ctx.upscale, "Enlargement of the generated picture (soft if large)"));
  }
  if (kind === "sprite" || kind === "actor" || kind === "particle") {
    const a = alphaStats(img, ctx.keyHex);
    checks.push(mk("coverage", Math.min(ramp(a.coverage, 0.01, 0.06), 1 - ramp(a.coverage, 0.8, 0.95)), a.coverage, "Opaque share of the picture box (not empty, not filling the box)", true));
    checks.push(mk("key-clean", 1 - ramp(a.keyResidue, 0.01, 0.06), a.keyResidue, "Background key colour left in the object", a.keyResidue > 0.08));
    checks.push(mk("margin", ramp(a.margin, 0, 2), a.margin, "Transparent margin of at least 2 px", true));
    checks.push(mk("single-object", 1 - ramp(a.islands, 3, 8), a.islands, "Separate parts (specks mean the cut-out failed)"));
    checks.push(mk("soft-edge", 1 - ramp(a.semi, 0.1, 0.3), a.semi, "Share of half-transparent pixels"));
    if (kind !== "particle") checks.push(mk("sharpness", ramp(sharpness(img), 2, 25), sharpness(img), "Fine detail"));
  }
  if (kind === "overlay") {
    checks.push(mk("low-contrast", 1 - ramp(ls.std, 55, 95), ls.std, "Overlays stay soft so the board stays readable"));
    if (ctx.tile) { const s = seamRatio(img); checks.push(mk("seamless", 1 - ramp(s, 1.4, 3), s, "Wrap seam compared with neighbouring columns")); }
  }
  if (ctx.anchor && ctx.anchor.length && kind !== "base") {
    const gap = paletteGap(pal, ctx.anchor);
    checks.push(mk("style-match", 1 - ramp(gap, 22, 55), gap, "Colour distance from the direction's concept picture (Lab)"));
  }
  const hardFail = checks.some((c) => c.hard && !c.pass);
  const mean = checks.reduce((s, c) => s + c.score, 0) / Math.max(1, checks.length);
  return { score: Math.round((hardFail ? Math.min(mean, 0.3) : mean) * 1000) / 1000, checks, hardFail };
}

/** Mean closeness of every asset's palette to the concept's (0..1, higher = more consistent). */
export function consistencyScore(evals: Evaluation[]): number {
  const s = evals.map((e) => e.checks.find((c) => c.id === "style-match")?.score).filter((v): v is number => typeof v === "number");
  return s.length ? Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 1000) / 1000 : 1;
}

export function candidateScore(evals: Evaluation[], judge?: { score: number } | null): number {
  const hard = evals.filter((e) => e.hardFail).length;
  const mean = evals.reduce((s, e) => s + e.score, 0) / Math.max(1, evals.length);
  const base = mean * (1 - 0.15 * Math.min(hard, 4));
  return Math.round((judge ? base * 0.7 + (judge.score / 10) * 0.3 : base) * 1000) / 1000;
}
