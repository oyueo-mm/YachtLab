/**
 * Shared helpers for the redrawn legendary / mythic boards (BOARD-ART-1). Drawing happens in a virtual
 * 640×400 space scaled uniformly to the tray (`fit`), so a scene looks the same on a phone and on a wide table.
 */
export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const ease = (t: number) => t * t * (3 - 2 * t);
export const now = () => performance.now() / 1000;
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
export const mk = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};
const glowCache = new Map<string, HTMLCanvasElement>();
/** A soft round sprite (radial gradient), cached per colour. `color` must be rgba(r,g,b,a). */
export function glow(color: string, size = 64) {
  const k = color + size;
  let c = glowCache.get(k);
  if (c) return c;
  c = mk(size, size);
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, color);
  gr.addColorStop(0.35, color.replace(/[\d.]+\)$/, "0.35)"));
  gr.addColorStop(1, color.replace(/[\d.]+\)$/, "0)"));
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  glowCache.set(k, c);
  return c;
}
export function blob(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number) {
  g.globalAlpha = a;
  g.drawImage(glow(color), x - r, y - r, r * 2, r * 2);
  g.globalAlpha = 1;
}
export function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}
/** Uniform scale of the virtual 640×400 space into a tray of w×h CSS px. */
export const fit = (w: number, h: number) => Math.max(0.5, Math.min(w / 640, h / 400));
/** Deferred actions on the performance clock (no setTimeout: a paused tab pauses them). */
export class Queue {
  private items: { at: number; fn: () => void }[] = [];
  add(delay: number, fn: () => void) {
    this.items.push({ at: now() + delay, fn });
  }
  run() {
    if (!this.items.length) return;
    const t = now();
    const due = this.items.filter((i) => i.at <= t);
    if (due.length) {
      this.items = this.items.filter((i) => i.at > t);
      due.forEach((i) => i.fn());
    }
  }
  get pending() {
    return this.items.length > 0;
  }
}
/** Seeded fractal value noise (0..1), for stone, paper, sand and cloud textures baked once. */
export function fbmFn(seed: number) {
  const h = (x: number, y: number) => {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const sm = (t: number) => t * t * (3 - 2 * t);
  const vn = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = sm(x - xi), fy = sm(y - yi);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  return (x: number, y: number, oct = 4) => {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += a * vn(x * f, y * f); n += a; a *= 0.5; f *= 2; }
    return s / n;
  };
}
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
