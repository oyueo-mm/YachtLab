import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, fit, mk, now, rng, Queue } from "./kit";

/**
 * 심해 (board.deep_sea), BOARD-ART-1: a seabed seen from above.
 *  Lv.1  still life: sand ripples (baked floor), caustics, light shafts, kelp, moon jellyfish and a still school of fish.
 *  Lv.2  caustics ripple, jellyfish pulse and drift, a school passes, kelp sways, plankton ride a current; a throw and
 *        every landing push the water.
 *  Lv.3  + an impact sends a ring of light through the water: plankton and jellyfish glow, the school scatters and
 *        regroups; big combos are waves of bioluminescence.
 */
export function deepFloor(W = 640, H = 400, scale = 2) {
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  g.scale(scale, scale);
  const r = rng(33);
  const bg = g.createRadialGradient(W * 0.55, H * 0.4, 20, W * 0.5, H * 0.5, W * 0.75);
  bg.addColorStop(0, "#0f5a6e"); bg.addColorStop(0.55, "#0a3a53"); bg.addColorStop(1, "#04121f");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 46; i++) {
    const y0 = (i / 46) * (H + 40) - 20, amp = 6 + r() * 6, ph = r() * 6, fq = 0.012 + r() * 0.008;
    g.strokeStyle = i % 2 ? "rgba(150,230,225,.055)" : "rgba(0,12,24,.22)"; g.lineWidth = 1.4 + r() * 1.6; g.beginPath();
    for (let x = -10; x <= W + 10; x += 10) { const y = y0 + Math.sin(x * fq + ph) * amp + Math.sin(x * 0.031 + i) * 3; if (x < 0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 1800; i++) { g.fillStyle = r() < 0.5 ? "rgba(170,240,235,.06)" : "rgba(0,10,20,.15)"; g.fillRect(r() * W, r() * H, 1, 1); }
  const rock = (cx: number, cy: number, rad: number, n: number) => {
    g.beginPath();
    for (let k = 0; k < n; k++) { const a = (k / n) * TAU, rr = rad * (0.7 + r() * 0.4); const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr * 0.7; if (k) g.lineTo(px, py); else g.moveTo(px, py); }
    g.closePath();
    const gr = g.createLinearGradient(cx - rad, cy - rad, cx + rad, cy + rad); gr.addColorStop(0, "#1c5360"); gr.addColorStop(1, "#04101a");
    g.fillStyle = gr; g.fill(); g.strokeStyle = "rgba(130,230,225,.22)"; g.lineWidth = 1; g.stroke();
  };
  rock(40, H - 24, 70, 11); rock(100, H + 6, 56, 9); rock(W - 36, 20, 66, 10); rock(W - 110, -12, 52, 9); rock(W + 4, H * 0.45, 40, 8);
  const coral = (x: number, y: number, ang: number, len: number, depth: number, col: string): void => {
    if (depth > 5) return;
    const nx = x + Math.cos(ang) * len, ny = y + Math.sin(ang) * len;
    g.strokeStyle = col; g.lineWidth = Math.max(1, 5 - depth); g.lineCap = "round"; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
    if (depth === 5) { g.fillStyle = "rgba(120,255,235,.55)"; g.beginPath(); g.arc(nx, ny, 1.6, 0, TAU); g.fill(); return; }
    coral(nx, ny, ang - 0.45 - r() * 0.2, len * 0.72, depth + 1, col); coral(nx, ny, ang + 0.45 + r() * 0.2, len * 0.72, depth + 1, col);
  };
  coral(30, H - 30, -1.15, 34, 0, "#2d1f4f"); coral(76, H - 20, -1.5, 28, 0, "#1d3f5e"); coral(W - 50, 26, 2.1, 32, 0, "#34214f"); coral(W - 100, 10, 1.7, 26, 0, "#1d3f5e");
  for (const [x, y] of [[148, H - 12], [W - 160, 8]]) for (let k = 0; k < 26; k++) {
    const a = (k / 26) * TAU; g.strokeStyle = "rgba(190,120,255,.35)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 12); g.stroke();
    g.fillStyle = "rgba(150,255,240,.7)"; g.beginPath(); g.arc(x + Math.cos(a) * 18, y + Math.sin(a) * 12, 1.2, 0, TAU); g.fill();
  }
  // light shafts (still: they are part of the floor)
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 4; i++) { const x = W * (0.1 + i * 0.27); const gr = g.createLinearGradient(x, 0, x - 150, H); gr.addColorStop(0, "rgba(150,255,240,.09)"); gr.addColorStop(1, "rgba(150,255,240,0)"); g.fillStyle = gr; g.beginPath(); g.moveTo(x - 24, 0); g.lineTo(x + 40, 0); g.lineTo(x - 110, H); g.lineTo(x - 210, H); g.fill(); }
  g.globalCompositeOperation = "source-over";
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, W * 0.7);
  vg.addColorStop(0, "rgba(2,10,20,0)"); vg.addColorStop(1, "rgba(2,10,20,.72)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return c;
}

const CAU_STEP = 1.6, CAU_RATE = 0.16, CAU_T0 = 2;
/** Water caustics on a small periodic grid (so it loops), upscaled additively. */
class Caustics {
  private cv: HTMLCanvasElement | null = null;
  private img: ImageData | null = null;
  constructor(private cw: number, private ch: number) {}
  frame(t: number, amp: number, into?: HTMLCanvasElement) {
    if (!this.img) this.img = new ImageData(this.cw, this.ch);
    this.cv = into && into.width === this.cw && into.height === this.ch ? into : mk(this.cw, this.ch);
    const d = this.img!.data, { cw, ch } = this; let o = 0;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const px = ((x / cw) * TAU * 2) % TAU - 250, py = ((y / ch) * TAU * 1.25) % TAU - 250; let ix = px, iy = py, c = 1; const inten = 0.005, tt = t * 0.5 + 23;
      for (let n = 0; n < 4; n++) { const t2 = tt * (1 - 3.5 / (n + 1)); ix = px + Math.cos(t2 - ix) + Math.sin(t2 + iy); iy = py + Math.sin(t2 - iy) + Math.cos(t2 + ix); c += 1 / Math.hypot(px / (Math.sin(ix + t2) / inten), py / (Math.cos(iy + t2) / inten)); }
      c /= 4; c = 1.17 - Math.pow(c, 1.4); const v = Math.pow(Math.abs(c), 8) * amp;
      d[o++] = 140 * v; d[o++] = 255 * v; d[o++] = 240 * v; d[o++] = 255 * Math.min(1, v);
    }
    this.cv.getContext("2d")!.putImageData(this.img, 0, 0);
    return this.cv;
  }
}
const spriteCache = new Map<string, HTMLCanvasElement>();
/** Moon-jelly bell with its four rings and fringe, drawn once per colour (the bell is rotated and scaled per frame). */
function bellSprite(col: string) {
  let c = spriteCache.get(col);
  if (c) return c;
  const S = 120, M = S / 2, R = 44;
  c = mk(S, S);
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(M, M, R * 0.1, M, M, R);
  gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.6, col + "22"); gr.addColorStop(1, col + "66");
  g.fillStyle = gr; g.beginPath(); g.arc(M, M, R, 0, TAU); g.fill();
  g.strokeStyle = col; g.globalAlpha = 0.6; g.lineWidth = 1.5; g.beginPath(); g.arc(M, M, R, 0, TAU); g.stroke();
  g.lineWidth = 2.4; g.globalAlpha = 0.8;
  for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(M + Math.cos(k * 1.57 + 0.78) * R * 0.38, M + Math.sin(k * 1.57 + 0.78) * R * 0.38, R * 0.2, R * 0.28, k * 1.57, 0, TAU); g.stroke(); }
  g.lineWidth = 1; g.globalAlpha = 0.45; g.setLineDash([1.2, 2.2]); g.beginPath(); g.arc(M, M, R + 2.5, 0, TAU); g.stroke();
  spriteCache.set(col, c);
  return c;
}
let fishSprite: HTMLCanvasElement | null = null;
const fishSpr = () => {
  if (fishSprite) return fishSprite;
  const c = mk(40, 24), g = c.getContext("2d")!, len = 7 * 2, cx = 22, cy = 12;
  g.translate(cx, cy); g.scale(2, 2);
  g.fillStyle = "#0d3a4a"; g.beginPath(); g.moveTo(7, 0); g.quadraticCurveTo(2.1, -2.4, -3.5, -0.35); g.lineTo(-6.65, -2.1); g.lineTo(-5.6, 0); g.lineTo(-6.65, 2.1); g.lineTo(-3.5, 0.35); g.quadraticCurveTo(2.1, 2.4, 7, 0); g.fill();
  g.strokeStyle = "rgba(130,230,230,.3)"; g.lineWidth = 0.5; g.beginPath(); g.moveTo(4.9, -0.35); g.quadraticCurveTo(0, -1.4, -3.5, -0.14); g.stroke();
  void len;
  return (fishSprite = c);
};
let shaftSprite: HTMLCanvasElement | null = null;
const shaftSpr = () => {
  if (shaftSprite) return shaftSprite;
  const c = mk(256, 256), g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, "rgba(150,255,240,.09)"); gr.addColorStop(1, "rgba(150,255,240,0)");
  g.fillStyle = gr; g.beginPath(); g.moveTo(80, 0); g.lineTo(160, 0); g.lineTo(60, 256); g.lineTo(0, 256); g.fill();
  return (shaftSprite = c);
};
function drawFish(g: CanvasRenderingContext2D, R: number, x: number, y: number, ang: number, a: number, glint: number) {
  const cs = Math.cos(ang) * R, sn = Math.sin(ang) * R;
  g.setTransform(cs, sn, -sn, cs, x * R, y * R);
  g.globalAlpha = a;
  g.drawImage(fishSpr(), -22, -12, 40, 24);
  if (glint > 0.05) { g.globalAlpha = 0.35 + 0.6 * glint; g.strokeStyle = "rgba(220,255,255,1)"; g.lineWidth = 0.8; g.beginPath(); g.moveTo(5, -0.4); g.quadraticCurveTo(0, -1.5, -3.5, -0.15); g.stroke(); }
}

type Plank = { x: number; y: number; ph: number; g: number; s: number; vx: number; vy: number };
type Jelly = { x: number; y: number; vx: number; vy: number; ph: number; col: string; rad: number; e: number; h: number };
type Fish = { ox: number; oy: number; fx: number; fy: number; ph: number; glint: number };
type Ring = { x: number; y: number; t0: number; str: number; speed: number };
type Wave = { kind: "ring" | "line"; x: number; y: number; dx: number; dy: number; t0: number; speed: number; w: number; str: number };
type Bubble = { x: number; y: number; r: number; vx: number; vy: number; t0: number; life: number };

export class DeepScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = true;
  calmReactions = false;
  envMs = 66;
  private w = 640; private h = 400; private k = 1; private VW = 640; private VH = 400;
  private r = rng(77);
  private plank: Plank[] = [];
  private jelly: Jelly[] = [];
  private fish: Fish[] = [];
  private rings: Ring[] = [];
  private waves: Wave[] = [];
  private bubbles: Bubble[] = [];
  private swirl = 0;
  private kelp: { x: number; y: number; ph: number; len: number; up: boolean }[] = [];
  private cau: Caustics | null = null;
  /** Two keyframes of the caustics, cross-faded every paint: the light net drifts slowly and never steps. */
  private cauA: HTMLCanvasElement | null = null;
  private cauB: HTMLCanvasElement | null = null;
  private cauAt = -1;
  private cauDim = 0;
  private q = new Queue();
  private bubbleAcc = 0;
  constructor(private budget: number) {
    const r = this.r;
    this.fish = Array.from({ length: 12 }, (_, i) => ({ ox: -(i % 4) * 13 - r() * 8, oy: (Math.floor(i / 5) - 1) * 14 + (r() - 0.5) * 8, fx: 0, fy: 0, ph: r() * 6, glint: 0 }));
  }
  layout(w: number, h: number) {
    this.w = w; this.h = h; this.k = fit(w, h); this.VW = w / this.k; this.VH = h / this.k;
    const r = rng(19), n = Math.round(40 * Math.min(1, 0.5 + this.budget / 2));
    this.plank = Array.from({ length: n }, () => ({ x: r() * this.VW, y: r() * this.VH, ph: r() * 6, g: 0, s: 0.6 + r(), vx: 0, vy: 0 }));
    this.jelly = ([[0.19, 0.3, "#7be8ff", 34], [0.73, 0.72, "#c9a0ff", 28], [0.5, 0.52, "#ffb3e6", 22]] as const).map(([fx, fy, col, rad]) => ({ x: fx * this.VW, y: fy * this.VH, vx: (r() - 0.5) * 8, vy: (r() - 0.5) * 8, ph: r() * 6, col, rad, e: 0, h: r() * TAU }));
    const VW = this.VW, VH = this.VH;
    this.kelp = ([[10, VH, false], [34, VH, false], [VW - 18, 0, true], [VW - 44, 0, true], [VW - 4, 120, true]] as const).map(([x, y, up], i) => ({ x, y, ph: i * 1.3, len: 70 + r() * 40, up }));
  }
  private moving() { return this.level >= 2; }
  roll() { if (this.moving()) this.pushWater(this.VW - 40, this.VH - 40, 1.3); }
  hold() {}
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (!this.moving()) return;
    x /= this.k; y /= this.k;
    this.pushWater(x, y, s * 0.8);
    if (this.level < 3) return;
    const kk = clamp(s, 0.3, 1.4), t = now();
    this.rings.push({ x, y, t0: t, str: kk, speed: 150 + 90 * kk });
    this.exciteJelly(x, y, 150 * kk + 40);
    this.scatter(x, y, 130 * kk + 40, 1);
    if (kind === "land") for (let i = 0; i < 4 + 5 * kk; i++) this.bubbles.push({ x: x + (this.r() - 0.5) * 20, y: y + (this.r() - 0.5) * 12, r: 1 + this.r() * 2, vy: -(14 + this.r() * 26), vx: (this.r() - 0.5) * 12, t0: t + this.r() * 0.3, life: 2.2 });
  }
  private pushWater(x: number, y: number, k: number) { for (const p of this.plank) { const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) + 1; if (d < 200) { p.vx += (dx / d) * 80 * k * (1 - d / 200); p.vy += (dy / d) * 80 * k * (1 - d / 200); if (this.level >= 3) p.g = Math.max(p.g, 0.35 * k * (1 - d / 200)); } } }
  private exciteJelly(x: number, y: number, R: number) { for (const j of this.jelly) { const dx = j.x - x, dy = j.y - y, d = Math.hypot(dx, dy) + 1; if (d < R) { j.e = Math.max(j.e, 1 - d / R + 0.3); j.vx += (dx / d) * 50 * (1 - d / R); j.vy += (dy / d) * 50 * (1 - d / R); } } }
  private leader(t: number): [number, number] {
    if (!this.moving()) return [78, this.VH * 0.82];
    if (this.swirl > 0) { const a = t * 1.6; return [this.VW / 2 + Math.cos(a) * 110, this.VH / 2 + Math.sin(a) * 80]; }
    const span = this.VW + 300, cyc = (t * 42 + 60) % span;
    return [cyc - 120, this.VH * 0.3 + Math.sin(t * 0.35) * 40 + (Math.floor((t * 42 + 60) / span) % 3) * 50];
  }
  private scatter(x: number, y: number, R: number, kk: number) { const [lx, ly] = this.leader(now()); for (const f of this.fish) { const dx = lx + f.ox - x, dy = ly + f.oy - y, d = Math.hypot(dx, dy) + 1; if (d < R + 90) { f.fx += (dx / d) * 120 * kk; f.fy += (dy / d) * 120 * kk; f.glint = 1; } } }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (this.level < 3) return;
    const c = now(), VW = this.VW, VH = this.VH, n = (b: number) => Math.round(b * Math.min(1, 0.4 + this.budget * this.quality.particles));
    if (kind === "small" || kind === "bonus") { this.waves.push({ kind: "line", x: -20, y: 40, dx: 0.85, dy: 0.5, t0: c, speed: 420, w: 60, str: 0.7 }); return; }
    if (kind === "straight") this.waves.push({ kind: "line", x: -20, y: 40, dx: 0.85, dy: 0.5, t0: c, speed: 420, w: 70, str: 1 });
    else if (kind === "full") { this.waves.push({ kind: "ring", x: 0, y: VH / 2, dx: 0, dy: 0, t0: c, speed: 300, w: 60, str: 0.9 }, { kind: "ring", x: VW, y: VH / 2, dx: 0, dy: 0, t0: c, speed: 300, w: 60, str: 0.9 }); this.exciteJelly(VW / 2, VH / 2, 800); }
    else {
      const cnt = kind === "win" ? 4 : 3;
      for (let i = 0; i < cnt; i++) this.waves.push({ kind: "ring", x: VW / 2, y: VH / 2, dx: 0, dy: 0, t0: c + i * 0.35, speed: 360, w: 80, str: 1 });
      this.swirl = kind === "win" ? 5 : 3.5; this.exciteJelly(VW / 2, VH / 2, 900);
      if (kind === "win") for (let i = 0; i < n(40); i++) this.bubbles.push({ x: this.r() * VW, y: VH + this.r() * 40, r: 1 + this.r() * 3, vy: -(30 + this.r() * 50), vx: (this.r() - 0.5) * 20, t0: c + this.r() * 1.2, life: 4 });
    }
  }
  busy() { return this.rings.length > 0 || this.waves.length > 0 || this.bubbles.some((b) => b.life >= 4) || this.swirl > 0; }
  private drawJelly(g: CanvasRenderingContext2D, j: Jelly, t: number, m: boolean) {
    const pulse = m ? Math.sin(t * 1.7 + j.ph) : 0.3, R = j.rad * (1 + 0.1 * pulse), hx = Math.cos(j.h), hy = Math.sin(j.h);
    g.strokeStyle = j.col; g.globalAlpha = 0.22 + 0.4 * j.e; g.lineWidth = 1.1;
    for (let k = 0; k < 5; k++) {
      g.beginPath(); const off = (k - 2) * 0.36;
      for (let s = 0; s <= 6; s++) { const q = s / 6, wob = m ? Math.sin(t * 2 + q * 5 + k + j.ph) * 6 * q : 0; const px = j.x - hx * (R * 0.7 + q * R * 2.2) - hy * (off * R * 0.7 + wob), py = j.y - hy * (R * 0.7 + q * R * 2.2) + hx * (off * R * 0.7 + wob); if (s) g.lineTo(px, py); else g.moveTo(px, py); }
      g.stroke();
    }
    g.save(); g.translate(j.x, j.y); g.rotate(j.h); g.globalAlpha = 0.5 + j.e * 0.5; g.drawImage(bellSprite(j.col), -R * 1.36, -R * 1.36, R * 2.72, R * 2.72); g.restore();
    g.globalAlpha = 1;
    if (j.e > 0.05) { g.globalCompositeOperation = "lighter"; blob(g, j.x, j.y, R * 2.4, "rgba(150,255,240,0.6)", j.e * 0.5); g.globalCompositeOperation = "source-over"; }
  }
  ambient(g: CanvasRenderingContext2D, _t: number, dt: number) {
    const t = now(), m = this.moving(), lv3 = this.level >= 3, VW = this.VW, VH = this.VH, slow = Math.min(dt, 0.05);
    this.q.run();
    g.save(); g.scale(this.k, this.k);
    // caustics (BOARD-FEEDBACK-1): the net drifts slowly (a keyframe per CAU_STEP seconds, cross-faded each paint) so it is the
    // water's light, not an effect layer; the grid follows the quality tier. Lv.1 holds the first keyframe.
    const dim = Math.max(40, Math.round(64 * this.quality.linkDetail));
    if (!this.cau || this.cauDim !== dim) { this.cau = new Caustics(dim, Math.round(dim * 0.625)); this.cauDim = dim; this.cauA = null; this.cauB = null; }
    let mix = 0;
    if (!m) { if (!this.cauA) this.cauA = this.cau.frame(CAU_T0, 0.8); }
    else {
      const idx = Math.floor(t / CAU_STEP);
      if (!this.cauA || !this.cauB || this.cauAt !== idx) {
        const recycle = this.cauAt === idx - 1 ? this.cauA : null;
        this.cauA = this.cauAt === idx - 1 && this.cauB ? this.cauB : this.cau.frame(CAU_T0 + idx * CAU_STEP * CAU_RATE, 0.8);
        this.cauB = this.cau.frame(CAU_T0 + (idx + 1) * CAU_STEP * CAU_RATE, 0.8, recycle ?? undefined);
        this.cauAt = idx;
      }
      mix = (t - idx * CAU_STEP) / CAU_STEP; mix = mix * mix * (3 - 2 * mix);
    }
    g.imageSmoothingEnabled = true;
    g.globalAlpha = m ? 0.34 * (1 - mix) : 0.4; g.drawImage(this.cauA!, 0, 0, VW, VH);
    if (m && this.cauB) { g.globalAlpha = 0.34 * mix; g.drawImage(this.cauB, 0, 0, VW, VH); }
    g.globalAlpha = 1;
    // kelp
    g.lineCap = "round"; g.strokeStyle = "rgba(30,90,80,.7)"; g.lineWidth = 3;
    for (const kp of this.kelp) { g.beginPath(); for (let s = 0; s <= 8; s++) { const q = s / 8, sw = (m ? Math.sin(t * 0.9 + kp.ph + q * 2.4) : 0.4) * 14 * q, px = kp.x + sw, py = kp.y + (kp.up ? q : -q) * kp.len; if (s) g.lineTo(px, py); else g.moveTo(px, py); } g.stroke(); }
    // plankton (source-over: additive blits are several times dearer in a software raster)
    for (const p of this.plank) {
      if (m) {
        const f = Math.exp(-slow * 1.6); p.vx *= f; p.vy *= f;
        p.x += (Math.sin(t * 0.2 + p.y * 0.01) * 5 + 6 + p.vx) * slow; p.y += (Math.cos(t * 0.17 + p.x * 0.012) * 4 + p.vy) * slow;
        if (p.x > VW + 6) p.x = -6; else if (p.x < -6) p.x = VW + 6; if (p.y > VH + 6) p.y = -6; else if (p.y < -6) p.y = VH + 6;
      }
      p.g = Math.max(0, p.g - slow * 0.9);
      const tw = 0.45 + 0.4 * Math.sin(t * 1.2 + p.ph);
      blob(g, p.x, p.y, 2 + p.s * 1.5 + p.g * 4.5, p.g > 0.1 ? "rgba(170,255,245,0.9)" : "rgba(110,235,235,0.7)", 0.3 * tw + p.g * 0.6);
    }
    // jellyfish
    for (const j of this.jelly) {
      if (m) { j.h += Math.sin(t * 0.3 + j.ph) * slow * 0.4; const sp = 5 + 5 * Math.max(0, Math.sin(t * 1.7 + j.ph)); j.vx += (Math.cos(j.h) * sp - j.vx) * slow * 0.8; j.vy += (Math.sin(j.h) * sp - j.vy) * slow * 0.8; j.x += j.vx * slow; j.y += j.vy * slow; if (j.x < 40 || j.x > VW - 40) j.h = Math.PI - j.h; if (j.y < 40 || j.y > VH - 40) j.h = -j.h; j.x = clamp(j.x, 20, VW - 20); j.y = clamp(j.y, 20, VH - 20); j.e = Math.max(0, j.e - slow * 0.5); }
      this.drawJelly(g, j, t, m);
    }
    // fish school (sprites: one setTransform + drawImage each)
    const base = g.getTransform(), R = base.a;
    if (this.swirl > 0) this.swirl = Math.max(0, this.swirl - slow);
    const [lx, ly] = this.leader(t), ahead = m ? (this.swirl > 0 ? t * 1.6 + 1.57 : Math.atan2(Math.cos(t * 0.35) * 14, 42)) : -0.3, ca = Math.cos(ahead), sa = Math.sin(ahead);
    for (const f of this.fish) {
      f.fx *= Math.exp(-slow * 1.2); f.fy *= Math.exp(-slow * 1.2); f.glint = Math.max(0, f.glint - slow * 1.5);
      const wob = m ? Math.sin(t * 3 + f.ph) * 2 : 0, ox = f.ox + wob * 0.3, oy = f.oy + wob;
      const x = lx + ca * ox - sa * oy + f.fx, y = ly + sa * ox + ca * oy + f.fy, flee = Math.hypot(f.fx, f.fy), ang = flee > 20 ? Math.atan2(f.fy, f.fx) : ahead + (m ? Math.sin(t * 3 + f.ph) * 0.12 : 0);
      if (x > -30 && x < VW + 30 && y > -30 && y < VH + 30) drawFish(g, R, x, y, ang, 0.9, f.glint);
    }
    g.setTransform(base); g.globalAlpha = 1;
    // bubbles (vents and landings)
    g.lineWidth = 0.9;
    this.bubbles = this.bubbles.filter((b) => { const a = t - b.t0; if (a < 0) return true; if (a > b.life) return false; b.x += b.vx * slow; b.y += b.vy * slow; g.strokeStyle = `rgba(200,255,250,${0.55 * (1 - a / b.life)})`; g.beginPath(); g.arc(b.x, b.y, b.r + a * 0.8, 0, TAU); g.stroke(); return b.y > -20; });
    if (m) { this.bubbleAcc += slow * 1.3; if (this.bubbleAcc > 1) { this.bubbleAcc = 0; const i = Math.floor(this.r() * 3); this.bubbles.push({ x: [26, 148, VW - 160][i] + (this.r() - 0.5) * 8, y: [VH - 40, VH - 14, 12][i], r: 1 + this.r() * 2, vy: -(10 + this.r() * 14), vx: (this.r() - 0.5) * 8, t0: t, life: 3 }); } }
    // light rings (impacts) and big waves
    g.globalCompositeOperation = "lighter";
    this.rings = this.rings.filter((r) => {
      const a = t - r.t0, rad = a * r.speed; if (a > 1.1) return false;
      g.strokeStyle = `rgba(150,255,240,${(1 - a / 1.1) * 0.32 * r.str})`; g.lineWidth = 2; g.beginPath(); g.ellipse(r.x, r.y, rad, rad * 0.8, 0, 0, TAU); g.stroke();
      for (const p of this.plank) { const d = Math.hypot(p.x - r.x, (p.y - r.y) / 0.8); if (Math.abs(d - rad) < 18) p.g = Math.max(p.g, 0.9 * r.str); }
      return true;
    });
    this.waves = this.waves.filter((w) => {
      const a = t - w.t0; if (a < 0) return true; const front = a * w.speed; if (a > 2.4) return false;
      const dist = (x: number, y: number) => (w.kind === "ring" ? Math.hypot(x - w.x, (y - w.y) / 0.8) : (x - w.x) * w.dx + (y - w.y) * w.dy);
      for (const p of this.plank) { const q = 1 - Math.abs(dist(p.x, p.y) - front) / w.w; if (q > 0) p.g = Math.max(p.g, q * w.str); }
      for (const j of this.jelly) { const q = 1 - Math.abs(dist(j.x, j.y) - front) / w.w; if (q > 0) j.e = Math.max(j.e, q * w.str); }
      const al = (1 - a / 2.4) * 0.5 * w.str; g.strokeStyle = `rgba(160,255,245,${al})`; g.lineWidth = 3; g.beginPath();
      if (w.kind === "ring") g.ellipse(w.x, w.y, front, front * 0.8, 0, 0, TAU);
      else { const px = w.x + w.dx * front, py = w.y + w.dy * front; g.moveTo(px - w.dy * 900, py + w.dx * 900); g.lineTo(px + w.dy * 900, py - w.dx * 900); }
      g.stroke();
      return true;
    });
    g.globalCompositeOperation = "source-over";
    void lv3;
    g.restore();
  }
}
