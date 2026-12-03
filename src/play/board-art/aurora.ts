import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, clamp, fit, mk, now, rng } from "./kit";

/**
 * 오로라 (board.aurora), BOARD-ART-1: layered light curtains over an ice field.
 *  Lv.1  a glacier surface — cracked ice, frost, the faint reflection of the curtains — one baked bitmap (`--art-aurora`);
 *        the curtains themselves are painted once.
 *  Lv.2  the curtains move like a fluid (layers drift at different speeds) and their reflection follows on the ice.
 *  Lv.3  a hit pulls the curtains toward it and sends out a spectral ring; a combo turns the colour of the whole sky.
 * The curtains are drawn into a small offscreen bitmap (96 columns) that is scaled up with smoothing: the haze of an
 * aurora does not need more pixels, and it costs a fraction of drawing the rays at full size. The bitmap covers the tray
 * (tray-virtual coordinates); the baked floor is 960×600 centred on the tray (`--art-k`).
 */
export const AURORA_W = 960, AURORA_H = 600;
const COLS = 96, ROWS = 40;

export function auroraFloor(W = AURORA_W, H = AURORA_H, scale = 1) {
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  g.scale(scale, scale);
  const r = rng(61);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#0e2a3a"); bg.addColorStop(0.5, "#0c2234"); bg.addColorStop(1, "#071423");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // frozen surface: faint colour pools where the curtains reflect
  for (const [x, y, rad, col] of [[W * 0.3, H * 0.35, 260, "rgba(90,240,190,0.10)"], [W * 0.7, H * 0.5, 300, "rgba(120,130,255,0.09)"], [W * 0.5, H * 0.8, 240, "rgba(80,220,255,0.07)"]] as const) {
    const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, col); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // ice plates: long cracks that branch (one path per brightness)
  const crack = (x: number, y: number, a: number, len: number, depth: number, out: number[][]) => {
    const pts = [x, y]; let px = x, py = y;
    for (let i = 0; i < 6; i++) { a += (r() - 0.5) * 0.7; px += Math.cos(a) * len / 6; py += Math.sin(a) * len / 6; pts.push(px, py); if (depth < 2 && r() < 0.35) crack(px, py, a + (r() < 0.5 ? 0.8 : -0.8), len * 0.5, depth + 1, out); }
    out.push(pts);
  };
  const cracks: number[][] = [];
  for (let i = 0; i < 9; i++) crack(r() * W, r() * H, r() * TAU, 150 + r() * 160, 0, cracks);
  const stroke = (col: string, lw: number, dy: number) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); for (const p of cracks) { g.moveTo(p[0], p[1] + dy); for (let i = 1; i < p.length / 2; i++) g.lineTo(p[i * 2], p[i * 2 + 1] + dy); } g.stroke(); };
  g.lineJoin = "round";
  stroke("rgba(2,12,24,0.55)", 3, 1.5); stroke("rgba(190,240,255,0.32)", 1.2, 0);
  // frost: clusters of tiny crystals and sparkles
  for (let i = 0; i < 90; i++) { const x = r() * W, y = r() * H, n = 4 + Math.floor(r() * 6); g.strokeStyle = `rgba(210,245,255,${0.1 + r() * 0.2})`; g.lineWidth = 0.8; g.beginPath(); for (let k = 0; k < n; k++) { const a = (k / n) * TAU, l = 3 + r() * 6; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); } g.stroke(); }
  g.fillStyle = "rgba(255,255,255,0.5)"; g.beginPath(); for (let i = 0; i < 160; i++) { const x = r() * W, y = r() * H; g.rect(x, y, 1.4, 1.4); } g.fill();
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.7); vg.addColorStop(0, "rgba(2,8,18,0)"); vg.addColorStop(1, "rgba(2,8,18,0.6)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return c;
}

type Bend = { x: number; t0: number; s: number };
type Ring = { x: number; y: number; t0: number; s: number };

export class AuroraScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = false;
  envMs = 66;
  private w = 640; private h = 400; private k = 1; private VW = 640; private VH = 400;
  private lo: HTMLCanvasElement | null = null;
  private bends: Bend[] = [];
  private rings: Ring[] = [];
  private shift = { t0: -9, s: 0 };
  private painted = false;
  constructor(private budget: number) {}
  layout(w: number, h: number) {
    this.w = w; this.h = h; this.k = fit(w, h); this.VW = w / this.k; this.VH = h / this.k;
    this.painted = false;
  }
  private moving() { return this.level >= 2; }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3) return;
    const t = now();
    this.bends.push({ x: x / this.k, t0: t, s: clamp(s, 0.4, 1.3) });
    if (kind === "land") this.rings.push({ x: x / this.k, y: y / this.k, t0: t, s: clamp(s, 0.4, 1.3) });
    if (this.bends.length > 8) this.bends.shift();
    if (this.rings.length > 8) this.rings.shift();
  }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (this.level < 3 || kind === "small") return;
    this.shift = { t0: now(), s: kind === "yacht" || kind === "win" ? 1 : 0.6 };
  }
  busy() {
    return this.bends.length > 0 || this.rings.length > 0 || now() - this.shift.t0 < 2.8;
  }
  /** The curtains into the small bitmap: three layers of rays, each ray a 1-column bar. */
  private paintLow(t: number) {
    const lo = this.lo ?? (this.lo = mk(COLS, ROWS)), g = lo.getContext("2d")!;
    g.clearRect(0, 0, COLS, ROWS);
    g.globalCompositeOperation = "lighter";
    const sh = clamp((t - this.shift.t0) / 2.8, 0, 1), shiftAmt = this.shift.s * Math.sin(sh * Math.PI);
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < COLS; i++) {
        const x = (i / COLS) * this.VW;
        let bx = i;
        for (const b of this.bends) {
          const age = t - b.t0, d = x - b.x;
          bx -= (d / this.VW) * COLS * 0.35 * b.s * Math.exp(-Math.abs(d) / 70) * Math.sin(Math.min(1, age * 3) * Math.PI) * Math.max(0, 1 - age / 1.4);
        }
        const hue = 150 + c * 45 + Math.sin(t * 0.1 + c) * 20 + shiftAmt * 150 * Math.sin(x / this.VW * 3 + t);
        const top = ROWS * (0.12 + c * 0.14) + Math.sin(i / 7 + t * 0.5 + c) * 2.4;
        const k = 0.5 + 0.5 * Math.sin(i / 3.4 - t * (0.9 + c * 0.3) + c * 2);
        g.globalAlpha = 0.5 + 0.5 * k;
        g.fillStyle = `hsl(${hue} 85% ${50 + 12 * k}%)`;
        g.fillRect(bx, top, 1, 13 + 8 * k);
      }
    }
    // rays hang from the top: bright at the top, fading downwards
    g.globalAlpha = 1;
    g.globalCompositeOperation = "destination-in";
    const fade = g.createLinearGradient(0, 0, 0, ROWS); fade.addColorStop(0, "rgba(0,0,0,0.25)"); fade.addColorStop(0.2, "rgba(0,0,0,1)"); fade.addColorStop(0.7, "rgba(0,0,0,0.35)"); fade.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = fade; g.fillRect(0, 0, COLS, ROWS);
    g.globalCompositeOperation = "source-over";
  }
  ambient(g: CanvasRenderingContext2D, _t: number, _dt: number) {
    const t = now(), m = this.moving(), VW = this.VW, VH = this.VH;
    if (m || !this.painted) { this.paintLow(m ? t : 3); this.painted = true; }
    g.save();
    g.scale(this.k, this.k);
    const lo = this.lo!, rows = VH * 0.55;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "medium";
    g.globalAlpha = 0.55; g.drawImage(lo, 0, 0, VW, rows);
    // the reflection on the ice, dimmer and upside down
    g.save(); g.translate(0, VH); g.scale(1, -1); g.globalAlpha = 0.18; g.drawImage(lo, 0, 0, VW, rows * 0.7); g.restore();
    g.globalAlpha = 1;
    // Lv.3: a spectral ring where the dice landed, and the curtains' bend decays by time (bends are consumed by paintLow)
    this.bends = this.bends.filter((b) => t - b.t0 < 1.4);
    this.rings = this.rings.filter((r) => t - r.t0 < 1.4);
    g.lineWidth = 1.6;
    for (const r of this.rings) {
      const a = t - r.t0, k = a / 1.4;
      for (let i = 0; i < 3; i++) { const rad = 8 + a * 90 * (0.6 + 0.5 * r.s) + i * 4; g.strokeStyle = `hsl(${130 + i * 60} 90% 68%)`; g.globalAlpha = 0.5 * (1 - k); g.beginPath(); g.ellipse(r.x, r.y, rad, rad * 0.8, 0, 0, TAU); g.stroke(); }
    }
    g.globalAlpha = 1;
    g.restore();
    void this.budget;
  }
}
