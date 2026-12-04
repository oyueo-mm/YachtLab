import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, fit, glow, mk, now, rng } from "./kit";

/**
 * 폭풍 번개 (board.storm), BOARD-ART-1: wet slate under a thunderstorm.
 *  Lv.1  slate slabs with a wet sheen, puddles and old lightning scars — one baked bitmap (`--art-storm`); nothing moves.
 *  Lv.2  cloud shadows drift over the slate, rain streaks fall, drops ring in the puddles, distant lightning lights the floor
 *        for a moment.
 *  Lv.3  a hit gathers charge and discharges into a chain of bolts; hits close together in time are joined by a bolt
 *        (a discharge between the dice); a combo splits the sky — a yacht strikes the middle.
 * The baked floor is 960×600 centred on the tray (`--art-k`); everything drawn here is in tray-virtual coordinates.
 */
export const STORM_W = 960, STORM_H = 600;

export function stormFloor(W = STORM_W, H = STORM_H, scale = 1) {
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  g.scale(scale, scale);
  const r = rng(91);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#232a45"); bg.addColorStop(0.55, "#171c36"); bg.addColorStop(1, "#0c1024");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // slate slabs: rows of irregular rectangles, each a little lighter or darker, with a bevel
  let y = 0;
  while (y < H) {
    const rh = 70 + r() * 36; let x = -r() * 80;
    while (x < W) {
      const sw = 110 + r() * 90, shade = r();
      g.fillStyle = shade < 0.5 ? `rgba(120,140,200,${0.03 + shade * 0.08})` : `rgba(0,0,10,${0.06 + (shade - 0.5) * 0.2})`;
      g.fillRect(x + 1, y + 1, sw - 2, rh - 2);
      g.strokeStyle = "rgba(2,4,14,0.8)"; g.lineWidth = 3; g.strokeRect(x, y, sw, rh);
      g.strokeStyle = "rgba(160,185,255,0.12)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 2, y + rh - 1); g.lineTo(x + 2, y + 2); g.lineTo(x + sw - 1, y + 2); g.stroke();
      x += sw;
    }
    y += rh;
  }
  // wet streaks (sheen) and fine grain
  g.beginPath(); g.strokeStyle = "rgba(170,195,255,0.06)"; g.lineWidth = 2;
  for (let i = 0; i < 90; i++) { const x = r() * W, yy = r() * H; g.moveTo(x, yy); g.lineTo(x - 14 - r() * 22, yy + 60 + r() * 100); }
  g.stroke();
  g.beginPath(); g.fillStyle = "rgba(150,170,230,0.14)"; for (let i = 0; i < 700; i++) g.rect(r() * W, r() * H, 1.2, 1.2); g.fill();
  // puddles: dark ovals with a pale rim and a sky reflection
  for (let i = 0; i < 9; i++) {
    const x = r() * W, yy = r() * H, rx = 36 + r() * 60, ry = rx * (0.35 + r() * 0.2);
    g.fillStyle = "rgba(6,10,28,0.55)"; g.beginPath(); g.ellipse(x, yy, rx, ry, 0, 0, TAU); g.fill();
    const gr = g.createLinearGradient(0, yy - ry, 0, yy + ry); gr.addColorStop(0, "rgba(150,175,255,0.32)"); gr.addColorStop(1, "rgba(150,175,255,0)");
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, yy, rx * 0.92, ry * 0.8, 0, 0, TAU); g.fill();
    g.strokeStyle = "rgba(190,210,255,0.35)"; g.lineWidth = 1.2; g.beginPath(); g.ellipse(x, yy, rx, ry, 0, 0, TAU); g.stroke();
  }
  // lightning scars: old branching burn lines, dark with a pale thread
  const scar: number[][] = [];
  const branch = (x: number, yy: number, a: number, len: number, depth: number) => {
    const pts = [x, yy]; let px = x, py = yy;
    for (let i = 0; i < 7; i++) { a += (r() - 0.5) * 1.1; px += Math.cos(a) * len / 7; py += Math.sin(a) * len / 7; pts.push(px, py); if (depth < 2 && r() < 0.3) branch(px, py, a + (r() < 0.5 ? 0.9 : -0.9), len * 0.5, depth + 1); }
    scar.push(pts);
  };
  for (let i = 0; i < 4; i++) branch(r() * W, r() * H, r() * TAU, 120 + r() * 90, 0);
  const drawScar = (col: string, lw: number) => { g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = "round"; g.beginPath(); for (const p of scar) { g.moveTo(p[0], p[1]); for (let i = 1; i < p.length / 2; i++) g.lineTo(p[i * 2], p[i * 2 + 1]); } g.stroke(); };
  drawScar("rgba(0,0,6,0.6)", 4); drawScar("rgba(190,210,255,0.28)", 1.1);
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.7); vg.addColorStop(0, "rgba(2,4,14,0)"); vg.addColorStop(1, "rgba(2,4,14,0.55)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return c;
}

/** A cloud shadow: one soft dark bitmap, scaled up with smoothing (it is blurry anyway). */
let shadowSpr: HTMLCanvasElement | null = null;
function shadow() {
  if (shadowSpr) return shadowSpr;
  const c = mk(64, 32), g = c.getContext("2d")!, r = rng(5);
  for (let i = 0; i < 9; i++) { const x = 14 + r() * 36, y = 12 + r() * 8, rad = 6 + r() * 5, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, "rgba(2,4,14,0.55)"); gr.addColorStop(1, "rgba(2,4,14,0)"); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  return (shadowSpr = c);
}

type Bolt = { pts: number[]; t0: number; life: number; w: number };
type Charge = { x: number; y: number; t0: number; s: number; fired: boolean };
type Ripple = { x: number; y: number; t0: number };

export class StormScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = false;
  envMs = 48;
  private w = 640; private h = 400; private k = 1; private VW = 640; private VH = 400;
  private r = rng(17);
  private rain: number[][] = [];
  private clouds = [{ x: 0.1, y: 0.2, s: 7, sc: 340 }, { x: 0.6, y: 0.65, s: 5, sc: 420 }];
  private ripples: Ripple[] = [];
  private bolts: Bolt[] = [];
  private charges: Charge[] = [];
  private lastHit = { x: 0, y: 0, t: -9 };
  private flash = { t0: -9, s: 0 };
  private nextFlash = 4;
  private nextRipple = 0;
  constructor(private budget: number) {}
  layout(w: number, h: number) {
    this.w = w; this.h = h; this.k = fit(w, h); this.VW = w / this.k; this.VH = h / this.k;
    const r = rng(3), n = Math.round(30 * Math.min(1, 0.5 + this.budget / 2));
    this.rain = Array.from({ length: n }, () => [r() * this.VW, r() * this.VH, 0.7 + r() * 0.6]);
  }
  private moving() { return this.level >= 2; }
  private jag(x0: number, y0: number, x1: number, y1: number, wob: number) {
    const pts = [x0, y0], n = 8, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
    for (let i = 1; i < n; i++) { const f = i / n, o = (this.r() - 0.5) * wob * Math.sin(f * Math.PI); pts.push(x0 + dx * f - (dy / L) * o, y0 + dy * f + (dx / L) * o); }
    pts.push(x1, y1);
    return pts;
  }
  private addBolt(pts: number[], life: number, w: number) {
    this.bolts.push({ pts, t0: now(), life, w });
    if (this.bolts.length > 40) this.bolts.shift();
  }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3) return;
    const t = now(), vx = x / this.k, vy = y / this.k;
    s = clamp(s, 0.4, 1.3);
    this.charges.push({ x: vx, y: vy, t0: t, s, fired: false });
    if (this.charges.length > 8) this.charges.shift();
    // two hits close in time: a discharge between them
    if (t - this.lastHit.t < 0.6 && Math.hypot(this.lastHit.x - vx, this.lastHit.y - vy) > 20) this.addBolt(this.jag(this.lastHit.x, this.lastHit.y, vx, vy, 36), 0.35, 2);
    this.lastHit = { x: vx, y: vy, t };
    void kind;
  }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (this.level < 3 || kind === "small") return;
    const VW = this.VW, VH = this.VH, t = now();
    this.flash = { t0: t, s: kind === "yacht" || kind === "win" ? 0.9 : 0.55 };
    if (kind === "yacht" || kind === "win") this.addBolt(this.jag(VW * 0.5 + (this.r() - 0.5) * 60, -10, VW * 0.5, VH * 0.5, 60), 0.5, 4);
    else for (let i = 0; i < 3; i++) { const x = VW * (0.2 + 0.3 * i + 0.08 * this.r()); this.addBolt(this.jag(x, -10, x + (this.r() - 0.5) * 60, VH * (0.5 + 0.3 * this.r()), 40), 0.4, 2.4); }
  }
  busy() {
    return this.bolts.length > 0 || this.charges.length > 0 || now() - this.flash.t0 < 0.5;
  }
  ambient(g: CanvasRenderingContext2D, _t: number, dt: number) {
    const t = now(), m = this.moving(), VW = this.VW, VH = this.VH, slow = Math.min(dt, 0.05);
    g.save();
    g.scale(this.k, this.k);
    g.imageSmoothingEnabled = true;
    // cloud shadows
    const sh = shadow();
    for (const c of this.clouds) {
      const x = ((c.x * VW + (m ? t * c.s : 0)) % (VW + c.sc * 2)) - c.sc;
      g.globalAlpha = 0.7; g.drawImage(sh, x, c.y * VH - c.sc * 0.25, c.sc * 1.6, c.sc * 0.8);
    }
    g.globalAlpha = 1;
    if (m) {
      // rain: one path
      g.strokeStyle = "rgba(185,205,245,0.3)"; g.lineWidth = 1; g.beginPath();
      for (const d of this.rain) {
        d[1] += 360 * d[2] * slow; d[0] -= 50 * d[2] * slow;
        if (d[1] > VH) { d[1] = -10; d[0] = this.r() * (VW + 60); }
        g.moveTo(d[0], d[1]); g.lineTo(d[0] + 2.5, d[1] - 9 * d[2]);
      }
      g.stroke();
      // drops ringing in the puddles
      if (t > this.nextRipple) { this.nextRipple = t + 0.07; this.ripples.push({ x: this.r() * VW, y: this.r() * VH, t0: t }); }
      this.ripples = this.ripples.filter((p) => t - p.t0 < 0.7);
      g.strokeStyle = "rgba(200,220,255,0.55)"; g.lineWidth = 0.9;
      for (const p of this.ripples) { const a = (t - p.t0) / 0.7, rad = 2 + a * 9; g.globalAlpha = 0.6 * (1 - a); g.beginPath(); g.ellipse(p.x, p.y, rad, rad * 0.55, 0, 0, TAU); g.stroke(); }
      g.globalAlpha = 1;
      // distant lightning
      if (t > this.nextFlash) { this.nextFlash = t + 5 + this.r() * 6; if (this.flash.s === 0 || t - this.flash.t0 > 0.5) this.flash = { t0: t, s: 0.35 }; }
    }
    // a flash lights the floor for a moment
    const fa = t - this.flash.t0;
    if (fa < 0.5) { const k = fa < 0.08 ? fa / 0.08 : Math.max(0, 1 - (fa - 0.08) / 0.42), second = fa > 0.16 && fa < 0.26 ? 0.5 : 0; g.fillStyle = "rgba(200,220,255,1)"; g.globalAlpha = Math.min(0.5, (k * 0.3 + second * 0.2) * (this.flash.s + 0.3)); g.fillRect(0, 0, VW, VH); g.globalAlpha = 1; }
    // Lv.3: charge gathers, then discharges
    this.charges = this.charges.filter((c) => t - c.t0 < 0.6);
    for (const c of this.charges) {
      const a = t - c.t0;
      if (a < 0.14) { blob(g, c.x, c.y, 8 + 22 * (a / 0.14) * c.s, "rgba(190,210,255,0.9)", 0.4 + 0.5 * (a / 0.14)); }
      else {
        if (!c.fired) {
          c.fired = true;
          const n = 2 + Math.round(2 * c.s);
          for (let i = 0; i < n; i++) { const an = this.r() * TAU, len = 40 + 90 * c.s * (0.6 + this.r() * 0.6); this.addBolt(this.jag(c.x, c.y, c.x + Math.cos(an) * len, c.y + Math.sin(an) * len * 0.8, 24), 0.4, 1.8); }
        }
        blob(g, c.x, c.y, 18 + 12 * c.s, "rgba(170,195,255,0.9)", 0.4 * (1 - a / 0.6));
      }
    }
    this.bolts = this.bolts.filter((b) => t - b.t0 < b.life);
    g.lineCap = "round"; g.lineJoin = "round";
    if (this.bolts.length) {
      const stroke = (lw: number, col: string, alphaScale: number) => {
        g.lineWidth = lw; g.strokeStyle = col;
        for (const b of this.bolts) {
          const a = (t - b.t0) / b.life, grow = Math.min(1, (t - b.t0) / 0.1), flick = 0.7 + 0.3 * Math.sin((t - b.t0) * 120), n = Math.max(2, Math.floor((b.pts.length / 2) * grow));
          g.globalAlpha = (1 - a) * flick * alphaScale; g.beginPath(); g.moveTo(b.pts[0], b.pts[1]);
          for (let i = 1; i < n; i++) g.lineTo(b.pts[i * 2], b.pts[i * 2 + 1]);
          g.stroke();
        }
      };
      if (this.quality.glow) stroke(5, "#6f8fff", 0.3);
      stroke(1.6, "#eaf0ff", 0.95);
      g.globalAlpha = 1;
    }
    g.restore();
    void glow;
  }
}
