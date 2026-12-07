import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, fit, mk, now, rng } from "./kit";

/**
 * 우주 (board.space), BOARD-ART-1: a nebula sky with planets on their orbits.
 *  Lv.1  nebula layers, a dense star field and the orbit lines — one baked bitmap (`--art-space`); the planets stand still.
 *  Lv.2  the planets and a moon go round their orbits, stars twinkle, a satellite crosses now and then, a shooting star.
 *  Lv.3  a hit becomes a gravity well (the bright stars near it bend toward it for a moment); the points of one throw are
 *        joined into a constellation; a yacht gives birth to a star.
 * Same 960×600 virtual space as the baked floor (centred on the tray centre, scaled by `--art-k`).
 */
export const SPACE_W = 960, SPACE_H = 600;
const OX = 480, OY = 300; // the system's centre = the bitmap centre = the tray centre
const ORBITS = [{ rx: 110, ry: 46, tilt: -0.28, sp: 0.16, r: 11, hue: "#7fd0ff" }, { rx: 200, ry: 84, tilt: -0.28, sp: 0.1, r: 17, hue: "#ff9d7a" }, { rx: 290, ry: 120, tilt: -0.28, sp: 0.06, r: 22, hue: "#c9a0ff" }];

export function spaceFloor(W = SPACE_W, H = SPACE_H, scale = 1) {
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  g.scale(scale, scale);
  const r = rng(71);
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#0a0b24"); bg.addColorStop(0.5, "#130f33"); bg.addColorStop(1, "#070818");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // nebula: layers of big soft clouds in three hues
  const cloud = (x: number, y: number, rad: number, col: string) => { const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, col); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 26; i++) { const x = W * (0.1 + 0.8 * r()), y = H * (0.1 + 0.8 * r()), hue = [["rgba(110,70,230,0.10)"], ["rgba(240,100,200,0.07)"], ["rgba(60,140,230,0.08)"]][i % 3][0]; cloud(x, y, 90 + r() * 170, hue); }
  g.globalCompositeOperation = "source-over";
  // dark dust lane
  g.save(); g.translate(W * 0.35, H * 0.5); g.rotate(-0.35);
  const dg = g.createLinearGradient(0, -50, 0, 50); dg.addColorStop(0, "rgba(4,4,14,0)"); dg.addColorStop(0.5, "rgba(4,4,14,0.45)"); dg.addColorStop(1, "rgba(4,4,14,0)"); g.fillStyle = dg; g.fillRect(-W * 0.7, -50, W * 1.4, 100); g.restore();
  // stars: many small, a few with a halo
  for (let i = 0; i < 1500; i++) { const a = 0.15 + r() * 0.6, s = r() < 0.9 ? 1 : 2; g.fillStyle = r() < 0.2 ? `rgba(200,180,255,${a})` : `rgba(255,255,255,${a})`; g.fillRect(r() * W, r() * H, s, s); }
  for (let i = 0; i < 26; i++) { const x = r() * W, y = r() * H; const gr = g.createRadialGradient(x, y, 0, x, y, 7); gr.addColorStop(0, "rgba(255,255,255,0.9)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(x - 7, y - 7, 14, 14); }
  // orbit lines and the central star glow
  g.strokeStyle = "rgba(190,180,255,0.18)"; g.lineWidth = 1.2; g.setLineDash([3, 7]);
  for (const o of ORBITS) { g.beginPath(); g.ellipse(OX, OY, o.rx, o.ry, o.tilt, 0, TAU); g.stroke(); }
  g.setLineDash([]);
  cloud(OX, OY, 70, "rgba(255,220,150,0.35)");
  const sun = g.createRadialGradient(OX, OY, 0, OX, OY, 16); sun.addColorStop(0, "#fffbe6"); sun.addColorStop(0.5, "#ffd98a"); sun.addColorStop(1, "rgba(255,190,100,0)");
  g.fillStyle = sun; g.beginPath(); g.arc(OX, OY, 16, 0, TAU); g.fill();
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.7); vg.addColorStop(0, "rgba(2,2,10,0)"); vg.addColorStop(1, "rgba(2,2,10,0.55)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return c;
}

/** A shaded planet (lit from the upper left), drawn once per size. */
const planetCache = new Map<string, HTMLCanvasElement>();
function planet(rad: number, hue: string, S: number, ringed = false) {
  const key = `${rad}|${hue}|${S}|${ringed}`;
  let c = planetCache.get(key);
  if (c) return c;
  const px = Math.ceil((rad * 2 + (ringed ? rad * 1.4 : 0) + 6) * S);
  c = mk(px, px);
  const g = c.getContext("2d")!;
  g.translate(px / 2, px / 2); g.scale(S, S);
  if (ringed) { g.save(); g.rotate(-0.4); g.strokeStyle = "rgba(240,220,180,0.55)"; g.lineWidth = 3; g.beginPath(); g.ellipse(0, 0, rad * 1.6, rad * 0.5, 0, 0, TAU); g.stroke(); g.restore(); }
  const gr = g.createRadialGradient(-rad * 0.4, -rad * 0.4, rad * 0.1, 0, 0, rad);
  gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.25, hue); gr.addColorStop(1, "#0a0a1c");
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rad, 0, TAU); g.fill();
  g.globalAlpha = 0.18; g.strokeStyle = "#000"; g.lineWidth = rad * 0.18;
  for (let i = -1; i <= 1; i++) { g.beginPath(); g.ellipse(0, i * rad * 0.35, rad * 0.95, rad * 0.14, 0, 0, TAU); g.stroke(); }
  planetCache.set(key, c);
  return c;
}

type Well = { x: number; y: number; t0: number; s: number };
type Birth = { x: number; y: number; t0: number; s: number };

export class SpaceScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = false;
  envMs = 66; // orbits and twinkles are slow: 15 fps is enough
  private w = 640; private h = 400; private k = 1;
  private r = rng(13);
  private twinkle: { x: number; y: number; ph: number; s: number }[] = [];
  private wells: Well[] = [];
  private births: Birth[] = [];
  private pts: { x: number; y: number; t0: number }[] = [];
  private meteor = { at: 3, x: 0, y: 0 };
  private sat = { at: 8, y: 0 };
  constructor(private budget: number) {}
  layout(w: number, h: number) {
    this.w = w; this.h = h; this.k = fit(w, h);
    const r = rng(29), n = Math.round(54 * Math.min(1, 0.5 + this.budget / 2));
    this.twinkle = Array.from({ length: n }, () => ({ x: r() * w / this.k, y: r() * h / this.k, ph: r() * 6, s: 0.8 + r() * 1.4 }));
  }
  private moving() { return this.level >= 2; }
  roll() {
    // a new throw starts a new constellation
    this.pts = [];
  }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3) return;
    const t = now(), vx = x / this.k, vy = y / this.k;
    this.wells.push({ x: vx, y: vy, t0: t, s: clamp(s, 0.4, 1.3) });
    if (this.wells.length > 12) this.wells.shift();
    if (kind === "land") { this.pts.push({ x: vx, y: vy, t0: t }); if (this.pts.length > 6) this.pts.shift(); }
  }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (this.level < 3 || kind === "small") return;
    const t = now(), VW = this.w / this.k, VH = this.h / this.k;
    if (kind === "yacht" || kind === "win") this.births.push({ x: VW * 0.5, y: VH * 0.45, t0: t, s: 1.2 });
    else this.births.push({ x: VW * (0.3 + 0.4 * this.r()), y: VH * (0.3 + 0.4 * this.r()), t0: t, s: 0.7 });
    if (this.births.length > 3) this.births.shift();
  }
  busy() {
    return this.wells.length > 0 || this.births.length > 0 || this.pts.length > 1;
  }
  ambient(g: CanvasRenderingContext2D, _t: number, _dt: number) {
    const t = now(), m = this.moving(), VW = this.w / this.k, VH = this.h / this.k;
    g.save();
    g.scale(this.k, this.k);
    const R = g.getTransform().a, S = Math.min(2, Math.max(0.5, Math.ceil(R * 4) / 4));
    // planets on their orbits (still at Lv.1)
    ORBITS.forEach((o, i) => {
      const a = (m ? t * o.sp : 0) + i * 2.1, ex = Math.cos(a) * o.rx, ey = Math.sin(a) * o.ry, c = Math.cos(o.tilt), s = Math.sin(o.tilt);
      const x = VW / 2 + ex * c - ey * s, y = VH / 2 + ex * s + ey * c, spr = planet(o.r, o.hue, S, i === 2);
      g.drawImage(spr, x - spr.width / (2 * S), y - spr.height / (2 * S), spr.width / S, spr.height / S);
      if (i === 1) { // a moon
        const ma = (m ? t * 0.9 : 0) + 1, mx = x + Math.cos(ma) * 34, my = y + Math.sin(ma) * 14, ms = planet(5, "#cfd6e6", S);
        g.drawImage(ms, mx - ms.width / (2 * S), my - ms.height / (2 * S), ms.width / S, ms.height / S);
      }
    });
    if (m) {
      // twinkling stars on top of the baked sky
      g.fillStyle = "#fff";
      for (const s of this.twinkle) {
        let x = s.x, y = s.y;
        for (const wl of this.wells) { const age = t - wl.t0, dx = wl.x - x, dy = wl.y - y, d = Math.hypot(dx, dy) + 0.01, pull = 26 * wl.s * Math.exp(-d / 90) * Math.sin(clamp(age / 1.4, 0, 1) * Math.PI); x += (dx / d) * pull; y += (dy / d) * pull; }
        const tw = 0.3 + 0.7 * Math.max(0, Math.sin(t * (0.9 + s.s * 0.4) + s.ph));
        g.globalAlpha = 0.2 + 0.7 * tw; g.fillRect(x - s.s * 0.5, y - s.s * 0.5, s.s * 1.3, s.s * 1.3);
      }
      g.globalAlpha = 1;
      // a shooting star now and then, a satellite crossing slowly
      if (t > this.meteor.at) this.meteor = { at: t + 6 + this.r() * 7, x: this.r() * VW * 0.6, y: this.r() * VH * 0.4 };
      const mm = 1 - (this.meteor.at - t) / 1.2;
      if (mm > 0 && mm < 1) { const x = this.meteor.x + mm * 200, y = this.meteor.y + mm * 80; g.strokeStyle = "#fff"; g.globalAlpha = 0.8 * (1 - mm); g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 60, y - 24); g.stroke(); g.globalAlpha = 1; }
      if (t > this.sat.at + 14) this.sat = { at: t + 9 + this.r() * 10, y: VH * (0.15 + 0.6 * this.r()) };
      const sp = (t - this.sat.at) / 14;
      if (sp > 0 && sp < 1) { const x = -10 + sp * (VW + 20), y = this.sat.y + Math.sin(sp * 3) * 10; g.fillStyle = "#cfe7ff"; g.fillRect(x - 3, y - 1, 6, 2); g.fillStyle = "#6bb4ff"; g.fillRect(x - 8, y - 1.5, 4, 3); g.fillRect(x + 4, y - 1.5, 4, 3); blob(g, x, y, 5, "rgba(160,210,255,0.8)", 0.5); }
    }
    // Lv.3: gravity wells (a bright core and a lensing ring), the constellation, a birth
    this.wells = this.wells.filter((w) => t - w.t0 < 1.6);
    g.lineWidth = 1.6;
    for (const w of this.wells) {
      const a = t - w.t0, k = a / 1.6, rad = 10 + a * 110 * (0.6 + 0.5 * w.s);
      blob(g, w.x, w.y, 16 + 14 * w.s, "rgba(190,160,255,0.9)", 0.6 * (1 - k));
      g.strokeStyle = "#cdb8ff"; g.globalAlpha = 0.6 * (1 - k); g.beginPath(); g.ellipse(w.x, w.y, rad, rad * 0.8, 0, 0, TAU); g.stroke();
      g.strokeStyle = "#ffffff"; g.globalAlpha = 0.25 * (1 - k); g.beginPath(); g.ellipse(w.x, w.y, rad * 0.7, rad * 0.56, 0, 0, TAU); g.stroke();
    }
    g.globalAlpha = 1;
    this.pts = this.pts.filter((p) => t - p.t0 < 5);
    if (this.pts.length > 1) {
      g.strokeStyle = "#d6c8ff"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(this.pts[0].x, this.pts[0].y);
      for (let i = 1; i < this.pts.length; i++) g.lineTo(this.pts[i].x, this.pts[i].y);
      g.globalAlpha = 0.5; g.stroke(); g.globalAlpha = 1;
      for (const p of this.pts) blob(g, p.x, p.y, 9, "rgba(230,220,255,0.9)", 0.7 * (1 - (t - p.t0) / 5));
    }
    this.births = this.births.filter((b) => t - b.t0 < 3);
    for (const b of this.births) {
      const a = t - b.t0, k = a / 3, f = Math.min(1, a / 0.6);
      blob(g, b.x, b.y, 30 + 140 * f * b.s, "rgba(255,226,160,0.9)", 0.7 * (1 - k));
      blob(g, b.x, b.y, 12 + 40 * f, "rgba(255,255,255,1)", 0.9 * (1 - k * k));
      g.strokeStyle = "#ffe9b0"; g.lineWidth = 2; g.globalAlpha = 0.8 * (1 - k);
      g.beginPath(); for (let i = 0; i < 4; i++) { const an = (i * Math.PI) / 2 + 0.4, L = (40 + 140 * f * b.s); g.moveTo(b.x - Math.cos(an) * L * 0.3, b.y - Math.sin(an) * L * 0.3); g.lineTo(b.x + Math.cos(an) * L, b.y + Math.sin(an) * L); } g.stroke();
      g.globalAlpha = 1;
    }
    g.restore();
  }
}
