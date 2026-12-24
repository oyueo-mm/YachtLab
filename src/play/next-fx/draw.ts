/** Brushes shared by the moments: soft light, glints, easing and the tumbling sheets. */
export type FxMoment = "win" | "yacht" | "large" | "bonus";
export const FX_SECONDS: Record<FxMoment, number> = { win: 3.4, yacht: 2.1, large: 1.8, bonus: 2.0 };
/** A sheet holds one full tumble in this many frames. */
export const STEPS = 12, TAU = Math.PI * 2;

export const random = (seed: string) => { let s = 7; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
export const clamp = (x: number) => Math.max(0, Math.min(1, x)), ease = (x: number) => 1 - (1 - clamp(x)) ** 3;

/** Soft round light, painted once per colour. */
const glows = new Map<string, HTMLCanvasElement>();
export function glowOf(color: string) {
  let c = glows.get(color);
  if (!c) { c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d")!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, color); g.addColorStop(0.25, color + "88"); g.addColorStop(0.6, color + "22"); g.addColorStop(1, color + "00"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); glows.set(color, c); }
  return c;
}
/** Four-point glint: two crossed slivers of light. */
export function glint(x: CanvasRenderingContext2D, px: number, py: number, r: number, color: string, a: number) {
  if (a <= 0.01) return; x.globalAlpha = a; x.fillStyle = color; x.beginPath();
  for (let i = 0; i < 8; i++) { const q = (i * Math.PI) / 4, k = i % 2 ? r * 0.13 : r; x.lineTo(px + Math.sin(q) * k, py - Math.cos(q) * k); }
  x.closePath(); x.fill(); x.drawImage(glowOf(color), px - r * 0.6, py - r * 0.6, r * 1.2, r * 1.2);
}

export type Draw = (x: CanvasRenderingContext2D, w: number, h: number, t: number) => void;

/** One frame of a tumbling sheet. `turn` counts whole turns. */
export function stamp(x: CanvasRenderingContext2D, img: HTMLImageElement, row: number, turn: number, px: number, py: number, size: number, rot: number, a: number) {
  if (a <= 0.01 || size < 0.5) return; const tile = img.width / STEPS, k = ((Math.floor(turn * STEPS) % STEPS) + STEPS) % STEPS;
  x.globalAlpha = Math.min(1, a); x.save(); x.translate(px, py); x.rotate(rot); x.drawImage(img, k * tile, row * tile, tile, tile, -size / 2, -size / 2, size, size); x.restore();
}
