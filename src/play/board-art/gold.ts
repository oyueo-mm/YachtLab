import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, fit, mk, now, rng } from "./kit";

/**
 * 황금 테이블 (board.gold_table), BOARD-ART-1: brushed gold with engraved ornament.
 *  Lv.1  brushed metal, a medallion in the middle, filigree corners and a riveted frame — one baked bitmap (`--art-gold`).
 *  Lv.2  a band of reflected light travels over the metal; the engraving glints where the band passes and the medallion's
 *        inner ring turns slowly against the outer one.
 *  Lv.3  a hit presses the metal down (a dark dent ring, then a bright rebound ring); a combo opens the medallion and
 *        throws gold light and coins' glints across the board.
 * Same 960×600 virtual space as the baked floor (anchored top-left, scaled by `--art-k`).
 */
export const GOLD_W = 960, GOLD_H = 600;
const CX = GOLD_W / 2, CY = GOLD_H / 2; // the bitmap is centred on the tray centre
/** Glint points relative to the medallion (= the tray centre): the petal tips and the four small rosettes. */
const SAT: [number, number][] = [[-250, -140], [250, -140], [-250, 140], [250, 140]];
const GLINTS: [number, number][] = (() => {
  const out: [number, number][] = [];
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; out.push([Math.cos(a) * 118, Math.sin(a) * 118]); }
  for (const [x, y] of SAT) out.push([x, y]);
  for (const [x, y] of SAT) out.push([x * 0.55, y * 1.2]);
  return out;
})();

function ring(g: CanvasRenderingContext2D, r: number, n: number, petal: number, width: number, stroke: string, fill?: string) {
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU, a1 = ((i + 0.5) / n) * TAU, a2 = ((i + 1) / n) * TAU;
    if (i === 0) g.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
    g.quadraticCurveTo(Math.cos(a1) * (r + petal), Math.sin(a1) * (r + petal), Math.cos(a2) * r, Math.sin(a2) * r);
  }
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  g.lineWidth = width; g.strokeStyle = stroke; g.stroke();
}

/** The medallion's turning inner ring, a sprite (Lv.2 rotates it a little each frame). */
function innerRing(S: number) {
  const R = 78, c = mk(Math.ceil(R * 2 * S + 8), Math.ceil(R * 2 * S + 8)), g = c.getContext("2d")!;
  g.translate(c.width / 2, c.height / 2); g.scale(S, S);
  ring(g, 56, 16, 16, 2, "rgba(255,226,160,0.85)", "rgba(120,80,18,0.35)");
  ring(g, 36, 8, 12, 1.6, "rgba(255,240,196,0.8)");
  g.fillStyle = "#c79a45"; g.beginPath(); g.arc(0, 0, 14, 0, TAU); g.fill();
  g.strokeStyle = "rgba(255,244,200,0.9)"; g.lineWidth = 2; g.stroke();
  return c;
}

export function goldFloor(W = GOLD_W, H = GOLD_H, scale = 1) {
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  g.scale(scale, scale);
  const r = rng(51);
  const base = g.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, "#4a300c"); base.addColorStop(0.3, "#8a6228"); base.addColorStop(0.5, "#b8903f"); base.addColorStop(0.72, "#7b5522"); base.addColorStop(1, "#4a300c");
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // brushed hairlines: random length and brightness (batched into a few paths: a stroke per line costs a raster pass each)
  for (let pass = 0; pass < 8; pass++) {
    const light = pass % 2 === 0, w = 0.6 + (pass >> 1) * 0.4;
    g.strokeStyle = light ? `rgba(255,236,180,${0.035 + (pass >> 1) * 0.02})` : `rgba(40,22,2,${0.05 + (pass >> 1) * 0.03})`;
    g.lineWidth = w; g.beginPath();
    for (let i = 0; i < 130; i++) { const y = r() * H, x = r() * W, len = 40 + r() * 260; g.moveTo(x, y); g.lineTo(x + len, y + (r() - 0.5) * 2); }
    g.stroke();
  }
  // medallion
  g.save(); g.translate(CX, CY);
  ring(g, 120, 24, 22, 3, "rgba(60,34,4,0.8)", "rgba(40,24,4,0.18)");
  ring(g, 120, 24, 22, 1.4, "rgba(255,226,160,0.8)");
  g.strokeStyle = "rgba(255,226,160,0.55)"; g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, 150, 0, TAU); g.stroke();
  g.strokeStyle = "rgba(50,28,4,0.7)"; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 156, 0, TAU); g.stroke();
  for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; g.fillStyle = "rgba(255,230,170,0.7)"; g.beginPath(); g.arc(Math.cos(a) * 138, Math.sin(a) * 138, 2.2, 0, TAU); g.fill(); }
  g.restore();
  // four small rosettes and guilloche bars (everything is centred: a tray shows 640×400 of this at least)
  for (const [x, y] of SAT) {
    g.save(); g.translate(CX + x, CY + y);
    ring(g, 26, 12, 9, 2.4, "rgba(60,34,4,0.8)", "rgba(40,24,4,0.18)"); ring(g, 26, 12, 9, 1.2, "rgba(255,226,160,0.8)");
    g.fillStyle = "rgba(255,236,180,0.9)"; g.beginPath(); g.arc(0, 0, 4, 0, TAU); g.fill();
    g.restore();
  }
  for (const y of [-176, 176]) {
    g.strokeStyle = "rgba(50,28,4,0.7)"; g.lineWidth = 3; g.beginPath(); g.moveTo(CX - 290, CY + y); g.lineTo(CX + 290, CY + y); g.stroke();
    g.strokeStyle = "rgba(255,226,160,0.7)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(CX - 290, CY + y + 3); g.lineTo(CX + 290, CY + y + 3); g.stroke();
    for (let x = -280; x <= 280; x += 28) { g.fillStyle = "rgba(255,240,196,0.85)"; g.beginPath(); g.arc(CX + x, CY + y - 5, 1.8, 0, TAU); g.fill(); }
  }
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.7);
  vg.addColorStop(0, "rgba(20,10,0,0)"); vg.addColorStop(1, "rgba(20,10,0,0.5)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return c;
}

type Press = { x: number; y: number; t0: number; s: number };
let starSpr: HTMLCanvasElement | null = null;
function star() {
  if (starSpr) return starSpr;
  const c = mk(48, 48), g = c.getContext("2d")!;
  g.translate(24, 24);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 24); gr.addColorStop(0, "rgba(255,250,220,1)"); gr.addColorStop(0.2, "rgba(255,226,150,0.55)"); gr.addColorStop(1, "rgba(255,226,150,0)");
  g.fillStyle = gr; g.fillRect(-24, -24, 48, 48);
  g.fillStyle = "rgba(255,250,224,0.95)";
  g.beginPath(); g.moveTo(0, -22); g.quadraticCurveTo(0, 0, 22, 0); g.quadraticCurveTo(0, 0, 0, 22); g.quadraticCurveTo(0, 0, -22, 0); g.quadraticCurveTo(0, 0, 0, -22); g.fill();
  return (starSpr = c);
}

export class GoldScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = false;
  envMs = 48;
  private w = 640; private h = 400; private k = 1;
  private presses: Press[] = [];
  private open = { t0: 0, s: 0 };
  private glintAt: number[] = GLINTS.map(() => 0);
  private ringSpr: HTMLCanvasElement | null = null;
  private ringS = 0;
  constructor(private budget: number) {}
  layout(w: number, h: number) {
    this.w = w; this.h = h; this.k = fit(w, h);
  }
  private moving() { return this.level >= 2; }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3) return;
    this.presses.push({ x: x / this.k, y: y / this.k, t0: now(), s: clamp(s, 0.4, 1.3) * (kind === "land" ? 1 : 0.8) });
    if (this.presses.length > 14) this.presses.shift();
    for (let i = 0; i < GLINTS.length; i++) if (Math.hypot(this.w / this.k / 2 + GLINTS[i][0] - x / this.k, this.h / this.k / 2 + GLINTS[i][1] - y / this.k) < 130) this.glintAt[i] = now() + 0.05 * i;
  }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (this.level < 3 || kind === "small") return;
    this.open = { t0: now(), s: kind === "yacht" || kind === "win" ? 1.2 : kind === "straight" ? 0.9 : 0.6 };
    GLINTS.forEach((_, i) => (this.glintAt[i] = now() + i * 0.05));
  }
  busy() {
    const t = now();
    return this.presses.length > 0 || t - this.open.t0 < 2.2 && this.open.s > 0;
  }
  ambient(g: CanvasRenderingContext2D, _t: number, _dt: number) {
    const t = now(), m = this.moving(), VW = this.w / this.k, VH = this.h / this.k, CX = VW / 2, CY = VH / 2;
    g.save();
    g.scale(this.k, this.k);
    const R = g.getTransform().a;
    const spr = star();
    if (m) {
      // reflected light band: a soft diagonal bar crossing the board
      const p = (t % 7) / 7, x = -200 + p * (VW + 400);
      g.globalAlpha = 0.1; g.fillStyle = "#fff0c0";
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 70, 0); g.lineTo(x + 70 - VH * 0.45, VH); g.lineTo(x - VH * 0.45, VH); g.closePath(); g.fill();
      g.globalAlpha = 0.07; g.beginPath(); g.moveTo(x + 90, 0); g.lineTo(x + 104, 0); g.lineTo(x + 104 - VH * 0.45, VH); g.lineTo(x + 90 - VH * 0.45, VH); g.closePath(); g.fill();
      g.globalAlpha = 1;
      // the inner ring of the medallion turns
      const S = Math.min(2, Math.max(0.5, Math.ceil(R * 4) / 4));
      if (!this.ringSpr || this.ringS !== S) { this.ringSpr = innerRing(S); this.ringS = S; }
      g.save(); g.translate(VW / 2, VH / 2); g.rotate(t * 0.12); g.drawImage(this.ringSpr, -this.ringSpr.width / (2 * S), -this.ringSpr.height / (2 * S), this.ringSpr.width / S, this.ringSpr.height / S); g.restore();
      // glints where the band is, plus the occasional twinkle
      for (let i = 0; i < GLINTS.length; i++) {
        const gx = VW / 2 + GLINTS[i][0], gy = VH / 2 + GLINTS[i][1], near = Math.exp(-Math.pow((gx - gy * 0.45 - x) / 46, 2)), tw = Math.pow(Math.max(0, Math.sin(t * 1.3 + i * 2.3)), 24), a = Math.max(near, tw * 0.6, clamp(1 - (t - this.glintAt[i]) / 0.7, 0, 1) * (t >= this.glintAt[i] ? 1 : 0));
        if (a > 0.06) { const s = 8 + 14 * a; g.globalAlpha = Math.min(1, a); g.drawImage(spr, gx - s, gy - s, s * 2, s * 2); }
      }
      g.globalAlpha = 1;
    }
    // Lv.3: the metal is pressed down, then springs back
    this.presses = this.presses.filter((p) => t - p.t0 < 1.5);
    g.lineCap = "round";
    for (const p of this.presses) {
      const a = t - p.t0, k = a / 1.5;
      const rad = 12 + a * 120 * (0.6 + 0.5 * p.s), dent = Math.max(0, 1 - a / 0.5);
      if (dent > 0) { g.globalAlpha = 0.5 * dent * p.s; g.fillStyle = "#2a1802"; g.beginPath(); g.ellipse(p.x, p.y, 22 + 14 * p.s, (22 + 14 * p.s) * 0.8, 0, 0, TAU); g.fill(); }
      g.strokeStyle = "#7a5410"; g.globalAlpha = 0.45 * (1 - k); g.lineWidth = 3; g.beginPath(); g.ellipse(p.x, p.y, rad, rad * 0.8, 0, 0, TAU); g.stroke();
      g.strokeStyle = "#fff0b3"; g.globalAlpha = 0.7 * (1 - k); g.lineWidth = 2; g.beginPath(); g.ellipse(p.x, p.y, rad * 0.78, rad * 0.62, 0, 0, TAU); g.stroke();
      if (a < 0.3) { const s = 10 + 16 * p.s; g.globalAlpha = 1 - a / 0.3; g.drawImage(spr, p.x - s, p.y - s, s * 2, s * 2); }
    }
    // a combo: the medallion opens — golden rays from the centre and a bright ring
    const oa = t - this.open.t0;
    if (this.open.s > 0 && oa < 2.2) {
      const k = oa / 2.2, f = Math.sin(clamp(oa / 0.5, 0, 1) * Math.PI * 0.5);
      blob(g, CX, CY, 160 + 220 * k * this.open.s, "rgba(255,214,120,0.9)", 0.5 * (1 - k));
      g.strokeStyle = "#ffe9a8"; g.lineWidth = 3; g.globalAlpha = 0.8 * (1 - k); g.beginPath(); g.ellipse(CX, CY, 60 + 340 * f * this.open.s, (60 + 340 * f * this.open.s) * 0.8, 0, 0, TAU); g.stroke();
      g.fillStyle = "#ffe9a8"; g.globalAlpha = 0.5 * (1 - k);
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU + oa * 0.4, r0 = 40 + 40 * f, r1 = r0 + 160 * f * this.open.s; g.beginPath(); g.moveTo(CX + Math.cos(a - 0.04) * r0, CY + Math.sin(a - 0.04) * r0 * 0.8); g.lineTo(CX + Math.cos(a) * r1, CY + Math.sin(a) * r1 * 0.8); g.lineTo(CX + Math.cos(a + 0.04) * r0, CY + Math.sin(a + 0.04) * r0 * 0.8); g.fill(); }
      g.globalAlpha = 1;
    } else this.open.s = 0;
    g.globalAlpha = 1;
    g.restore();
    void this.budget;
  }
}
