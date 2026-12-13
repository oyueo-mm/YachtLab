import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, fit, mk, now, rng } from "./kit";
import { METAL_H, METAL_W, metalMap, type MetalKind } from "./metal-art";

/**
 * 실버 플레이트 (board.silver_plate) and 브론즈 플레이트 (board.bronze_plate), COLLECTION-4. Two metal sheets with their own surface:
 *  silver = mirror-polished chrome with a diamond tread, cold light; bronze = hammered copper-brown with dimples, rivets and green patina at the seams, warm light.
 *  Lv.1  the still sheet (one baked bitmap `--art-silver` / `--art-bronze`).  Lv.2  the same sheet moving: a band of light crosses it and the tread / dimples glint in turn.
 *  Lv.3  the same sheet reacting: a landing presses the metal (silver: thin mirror rings run out; bronze: a dull dent, one heavy ring and sparks); a combo flares the whole sheet.
 * Same 960×600 virtual space as the other baked floors (centred on the tray, scaled by `--art-k`).
 */
export { METAL_H, METAL_W, type MetalKind };

const GL: [number, number][] = (() => { const r = rng(515), o: [number, number][] = []; for (let i = 0; i < 14; i++) o.push([70 + r() * (METAL_W - 140), 50 + r() * (METAL_H - 100)]); return o; })();

export function metalFloor(kind: MetalKind, W = METAL_W, H = METAL_H, scale = 1) {
  return metalMap(kind, "floor", W, H, scale);
}

type Press = { x: number; y: number; t0: number; s: number };
let spr: HTMLCanvasElement | null = null;
const star = () => {
  if (spr) return spr;
  const c = mk(40, 40), g = c.getContext("2d")!; g.translate(20, 20);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 20); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(-20, -20, 40, 40);
  g.strokeStyle = "rgba(255,255,255,0.95)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-18, 0); g.lineTo(18, 0); g.moveTo(0, -18); g.lineTo(0, 18); g.stroke();
  return (spr = c);
};

export class MetalScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = false;
  envMs = 48;
  private w = 640; private h = 400; private k = 1;
  private presses: Press[] = [];
  private flare = { t0: 0, s: 0 };
  private glintAt: number[] = GL.map(() => 0);
  constructor(private kind: MetalKind, private budget: number) {}
  layout(w: number, h: number) { this.w = w; this.h = h; this.k = fit(w, h); }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3) return;
    const fx = x / this.k - (this.w / this.k / 2 - METAL_W / 2), fy = y / this.k - (this.h / this.k / 2 - METAL_H / 2), t = now();
    this.presses.push({ x: fx, y: fy, t0: t, s: clamp(s, 0.4, 1.3) * (kind === "land" ? 1 : 0.7) });
    if (this.presses.length > 10) this.presses.shift();
    GL.forEach((p, i) => { if (Math.hypot(p[0] - fx, p[1] - fy) < 150) this.glintAt[i] = t + 0.04 * i; });
  }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (this.level < 3 || kind === "small") return;
    this.flare = { t0: now(), s: kind === "yacht" || kind === "win" ? 1.2 : kind === "straight" ? 0.9 : kind === "full" ? 0.48 : 0.6 };
    GL.forEach((_, i) => (this.glintAt[i] = now() + 0.05 * i));
  }
  busy() { const t = now(); return this.presses.length > 0 || (this.flare.s > 0 && t - this.flare.t0 < 2.2); }
  ambient(g: CanvasRenderingContext2D, _t: number, _dt: number) {
    const t = now(), VW = this.w / this.k, VH = this.h / this.k, silver = this.kind === "silver";
    g.save();
    g.scale(this.k, this.k);
    g.translate(VW / 2 - METAL_W / 2, VH / 2 - METAL_H / 2);
    const s = star();
    if (this.level >= 2) {
      // silver: a quick, cold, wide band; bronze: a slow, warm, narrow one
      const period = silver ? 5.5 : 9, p = (t % period) / period, x = -260 + p * (METAL_W + 520), wd = silver ? 130 : 70;
      g.globalAlpha = silver ? 0.2 : 0.13; g.fillStyle = silver ? "#f4faff" : "#ffd9a0";
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + wd, 0); g.lineTo(x + wd - METAL_H * 0.5, METAL_H); g.lineTo(x - METAL_H * 0.5, METAL_H); g.closePath(); g.fill();
      g.globalAlpha = 1;
      for (let i = 0; i < GL.length; i++) {
        const [gx, gy] = GL[i], near = Math.exp(-Math.pow((gx - gy * 0.5 - x) / 50, 2)), tw = Math.pow(Math.max(0, Math.sin(t * 1.1 + i * 2.9)), silver ? 20 : 40), a = Math.max(near, tw * 0.7, this.glintAt[i] <= t ? clamp(1 - (t - this.glintAt[i]) / 0.7, 0, 1) : 0);
        if (a > 0.06) { const z = (silver ? 8 : 6) + (silver ? 16 : 11) * a; g.globalAlpha = Math.min(1, a) * (silver ? 1 : 0.8); g.drawImage(s, GL[i][0] - z, GL[i][1] - z, z * 2, z * 2); }
      }
      g.globalAlpha = 1;
    }
    this.presses = this.presses.filter((p) => t - p.t0 < 1.5);
    for (const p of this.presses) {
      const a = t - p.t0, k = a / 1.5, rad = 12 + a * 150 * (0.6 + 0.5 * p.s);
      if (silver) {
        // mirror: several thin bright rings run out, one after another
        g.strokeStyle = "#ffffff"; g.lineWidth = 1.4;
        for (let j = 0; j < 4; j++) { const rj = rad - j * 16; if (rj < 4) continue; g.globalAlpha = 0.75 * (1 - k) * (1 - j * 0.2); g.beginPath(); g.ellipse(p.x, p.y, rj, rj * 0.8, 0, 0, TAU); g.stroke(); }
        if (a < 0.25) { const z = 10 + 14 * p.s; g.globalAlpha = 1 - a / 0.25; g.drawImage(s, p.x - z, p.y - z, z * 2, z * 2); }
      } else {
        // bronze: a dull dent and one heavy ring, with a few orange sparks
        const dent = Math.max(0, 1 - a / 0.6);
        if (dent > 0) { g.globalAlpha = 0.5 * dent * p.s; g.fillStyle = "#1c0d02"; g.beginPath(); g.ellipse(p.x, p.y, 20 + 14 * p.s, (20 + 14 * p.s) * 0.8, 0, 0, TAU); g.fill(); }
        g.strokeStyle = "#e0a868"; g.lineWidth = 3.5; g.globalAlpha = 0.6 * (1 - k); g.beginPath(); g.ellipse(p.x, p.y, rad * 0.8, rad * 0.64, 0, 0, TAU); g.stroke();
        g.fillStyle = "#ffb060"; g.globalAlpha = Math.max(0, 1 - a / 0.5);
        for (let j = 0; j < 6; j++) { const ang = j * 1.05 + p.t0 * 7, d = 10 + a * 110 * p.s; g.fillRect(p.x + Math.cos(ang) * d, p.y + Math.sin(ang) * d * 0.8 + 90 * a * a, 2, 2); }
      }
    }
    g.globalAlpha = 1;
    const fa = t - this.flare.t0;
    if (this.flare.s > 0 && fa < 2.2) blob(g, METAL_W / 2, METAL_H / 2, 180 + 280 * (fa / 2.2) * this.flare.s, silver ? "rgba(230,242,255,0.9)" : "rgba(255,190,110,0.9)", 0.45 * (1 - fa / 2.2));
    else this.flare.s = 0;
    g.restore();
    void this.budget;
  }
}
