/**
 * Where a guided-tour card goes (BUG-REVIEW D-327). Pure geometry so it can be unit tested.
 *
 * Candidates: below, above, right, left of the target (each slid along the other axis to stay on screen),
 * then the four corners. The first candidate that fits on screen and does not cover the target wins
 * (in that order, so the familiar "below the target" stays the default). When nothing fits without
 * covering it (short landscape phones, very tall targets), the candidate that hides the least of the
 * target wins. The card never leaves the viewport: callers cap its height (it scrolls inside itself).
 */
export type Rect = { x: number; y: number; w: number; h: number };
export type Placement = { top: number; left: number; side: "below" | "above" | "right" | "left" | "corner" | "centre"; covered: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

export function overlapArea(a: Rect, b: Rect) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

export function placeCoachCard(target: Rect | null, card: { w: number; h: number }, view: { w: number; h: number },
  { margin = 12, gap = 16 }: { margin?: number; gap?: number } = {}): Placement {
  const { w: vw, h: vh } = view;
  const maxTop = vh - card.h - margin, maxLeft = vw - card.w - margin;
  if (!target) return { top: clamp(vh / 2 - card.h / 2, margin, maxTop), left: clamp(vw / 2 - card.w / 2, margin, maxLeft), side: "centre", covered: 0 };
  const cx = clamp(target.x + target.w / 2 - card.w / 2, margin, maxLeft);
  const cy = clamp(target.y + target.h / 2 - card.h / 2, margin, maxTop);
  const raw: [Placement["side"], number, number][] = [
    ["below", target.y + target.h + gap, cx],
    ["above", target.y - gap - card.h, cx],
    ["right", cy, target.x + target.w + gap],
    ["left", cy, target.x - gap - card.w],
    ["corner", maxTop, maxLeft], ["corner", maxTop, margin], ["corner", margin, maxLeft], ["corner", margin, margin],
  ];
  // the visible part of the target only: a target taller than the screen is judged by what is on screen
  const seen: Rect = { x: Math.max(0, target.x), y: Math.max(0, target.y), w: 0, h: 0 };
  seen.w = Math.max(0, Math.min(vw, target.x + target.w) - seen.x);
  seen.h = Math.max(0, Math.min(vh, target.y + target.h) - seen.y);
  const pad = 6; // the spotlight ring around the target
  const ring: Rect = { x: seen.x - pad, y: seen.y - pad, w: seen.w + 2 * pad, h: seen.h + 2 * pad };
  const options = raw.map(([side, top, left]) => {
    const fits = top >= margin - 0.5 && top <= maxTop + 0.5 && left >= margin - 0.5 && left <= maxLeft + 0.5;
    const t = clamp(top, margin, maxTop), l = clamp(left, margin, maxLeft);
    return { side, top: t, left: l, fits, covered: overlapArea({ x: l, y: t, w: card.w, h: card.h }, ring) };
  });
  const clean = options.find((o) => o.fits && o.covered === 0);
  const best = clean ?? options.reduce((a, b) => (b.covered < a.covered ? b : a));
  const area = Math.max(1, ring.w * ring.h);
  return { top: best.top, left: best.left, side: best.side, covered: best.covered / area };
}
