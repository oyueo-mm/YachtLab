import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, ease, fbmFn, fit, mk, now, rng, smooth } from "./kit";

/**
 * 고지도 해도 (board.sea_chart), BOARD-FEEDBACK-1: one sheet of an old sea chart.
 *  Lv.1  one baked bitmap (`--art-chart`, 960×600 centred on the tray): stained, creased parchment; a coastline whose
 *        shore is echoed by hatched water lines; rhumb lines from two compass roses; wave ticks; hills; a dotted course.
 *  Lv.2  the sheet is alive: wave ticks breathe in and out of the ink, the needle of the rose settles and drifts, and a
 *        ship sails the course — the course is inked behind it as it goes (no leftover trail), and fades at both ends.
 *  Lv.3  + a hit rings the water in ink contours; the ship heels and bears away from it.
 */
export const CHART_W = 960, CHART_H = 600;
export const ROSE = { x: 800, y: 470, r: 78 };
const INK = "109,74,22";
/** The course (960×600 space): a smooth curve from the open sea toward the headland, through the water only. */
const COURSE: [number, number][] = [[110, 520], [230, 420], [330, 450], [470, 380], [560, 290], [670, 250], [780, 175], [880, 110]];
export function courseAt(u: number): [number, number, number] {
  const n = COURSE.length - 1, f = clamp(u, 0, 0.9999) * n, i = Math.floor(f), t = f - i;
  const P = (k: number) => COURSE[clamp(k, 0, n)];
  const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
  const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  const dr = (a: number, b: number, c: number, d: number) => 0.5 * ((-a + c) + (4 * a - 10 * b + 8 * c - 2 * d) * t + (-3 * a + 9 * b - 9 * c + 3 * d) * t * t);
  return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1]), Math.atan2(dr(p0[1], p1[1], p2[1], p3[1]), dr(p0[0], p1[0], p2[0], p3[0]))];
}
/** Land mask: an organic landmass in the upper left plus a headland at the right edge (distance < 0 = land). */
function landD(x: number, y: number, f: (x: number, y: number, o?: number) => number) {
  const a = Math.hypot((x - 215) / 255, (y - 120) / 175), b = Math.hypot((x - 985) / 150, (y - 15) / 150);
  const w = (f(x * 0.012, y * 0.012, 4) - 0.5) * 0.55;
  return Math.min(a, b) - 1 + w;
}

function rose(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, rot: number) {
  g.save(); g.translate(cx, cy); g.rotate(rot);
  g.strokeStyle = `rgba(${INK},0.6)`; g.lineWidth = 1.2;
  for (const r of [R, R * 0.8, R * 0.18]) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); }
  for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, l = i % 9 === 0 ? 0.88 : 0.93; g.beginPath(); g.moveTo(Math.cos(a) * R * l, Math.sin(a) * R * l); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke(); }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU - Math.PI / 2, major = i % 4 === 0, half = i % 2 === 0, L = R * (major ? 0.98 : half ? 0.72 : 0.5), w = R * (major ? 0.13 : 0.08);
    for (const side of [1, -1]) {
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a + side * 0.2) * w, Math.sin(a + side * 0.2) * w); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.closePath();
      g.fillStyle = side > 0 ? `rgba(${INK},0.78)` : `rgba(${INK},0.22)`; g.fill(); g.lineWidth = 0.7; g.stroke();
    }
  }
  g.restore();
}

export function chartFloor(W = CHART_W, H = CHART_H, scale = 1) {
  const cw = W * scale, ch = H * scale, c = mk(cw, ch), g = c.getContext("2d")!;
  const img = g.createImageData(cw, ch), d = img.data;
  const stain = fbmFn(2), fib = fbmFn(6), shore = fbmFn(17), sea = fbmFn(29);
  let o = 0;
  for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++) {
    const x = px / scale, y = py / scale;
    const s = stain(x * 0.006, y * 0.006, 5), fi = fib(x * 0.8, y * 0.05, 2) - 0.5, gr = fib(x * 2.2 + 9, y * 2.2, 1) - 0.5;
    const ld = landD(x, y, shore);
    let r = 233, gg = 214, b = 168;
    const age = (s - 0.5) * 70 + fi * 14 + gr * 10;
    r += age * 0.5; gg += age * 0.55; b += age * 0.7;
    // the sea is a touch cooler and has faint wash banding going out from the shore; the land stays warm paper
    if (ld > 0) { const wash = smooth(0, 0.7, ld); r -= 16 * wash; gg -= 6 * wash; b += 6 * wash; r += (sea(x * 0.01, y * 0.01, 3) - 0.5) * 14; }
    const e = Math.min(x, W - x, y, H - y); // burnt, stained edges
    const edge = 1 - smooth(0, 90, e + (s - 0.5) * 100);
    r -= edge * 70; gg -= edge * 88; b -= edge * 86;
    d[o++] = r; d[o++] = gg; d[o++] = b; d[o++] = 255;
  }
  g.putImageData(img, 0, 0);
  g.scale(scale, scale);
  const r = rng(77);
  // folds: one vertical and one horizontal crease with a light and a dark flank
  for (const [x0, y0, x1, y1] of [[W * 0.5, 0, W * 0.5 + 6, H], [0, H * 0.5, W, H * 0.5 - 8]]) {
    g.strokeStyle = "rgba(60,36,10,0.13)"; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.strokeStyle = "rgba(255,248,226,0.2)"; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 + 2, y0 + 1); g.lineTo(x1 + 2, y1 + 1); g.stroke();
  }
  g.lineCap = "round"; g.lineJoin = "round";
  // rhumb lines from the rose and a second hub: long thin lines across the sea only
  const hubs: [number, number, number][] = [[ROSE.x, ROSE.y, 0], [250, 520, 0.2]];
  g.save();
  g.beginPath(); g.rect(0, 0, W, H); g.clip();
  g.strokeStyle = `rgba(${INK},0.2)`; g.lineWidth = 0.8;
  for (const [hx, hy, ph] of hubs) for (let i = 0; i < 32; i++) { const a = (i / 32) * TAU + ph; g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + Math.cos(a) * 1200, hy + Math.sin(a) * 1200); g.stroke(); }
  g.restore();
  // coast: contour found by marching the land field; drawn as a wobbling inked line + hatching water lines that thin out seaward
  const coast = (lvl: number) => {
    const pts: number[][] = [], step = 6;
    const seg: number[] = [];
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
      const v00 = landD(x, y, shore) - lvl, v10 = landD(x + step, y, shore) - lvl, v01 = landD(x, y + step, shore) - lvl;
      if ((v00 < 0) !== (v10 < 0)) { const t = v00 / (v00 - v10); seg.push(x + t * step, y); }
      if ((v00 < 0) !== (v01 < 0)) { const t = v00 / (v00 - v01); seg.push(x, y + t * step); }
    }
    for (let i = 0; i < seg.length; i += 2) pts.push([seg[i], seg[i + 1]]);
    return pts;
  };
  const dotsAt = (lvl: number, a: number, size: number) => { g.fillStyle = `rgba(${INK},${a})`; for (const [x, y] of coast(lvl)) { g.beginPath(); g.arc(x + (r() - 0.5) * 1.6, y + (r() - 0.5) * 1.6, size * (0.7 + r() * 0.6), 0, TAU); g.fill(); } };
  dotsAt(0.28, 0.2, 0.9); dotsAt(0.2, 0.28, 1); dotsAt(0.12, 0.4, 1.1); dotsAt(0.05, 0.55, 1.2); dotsAt(0, 0.9, 1.5);
  // hills and trees on the land: small ink hump clusters scattered by the land field
  for (let i = 0; i < 90; i++) {
    const x = r() * W, y = r() * H;
    if (landD(x, y, shore) > -0.18) continue;
    g.strokeStyle = `rgba(${INK},0.55)`; g.lineWidth = 1;
    const s = 5 + r() * 6;
    g.beginPath(); g.moveTo(x - s, y); g.quadraticCurveTo(x - s * 0.4, y - s * 1.2, x, y - s * 0.2); g.quadraticCurveTo(x + s * 0.5, y - s * 1.4, x + s, y); g.stroke();
    g.strokeStyle = `rgba(${INK},0.22)`; g.beginPath(); g.moveTo(x + 1, y - s * 0.4); g.lineTo(x + s * 0.6, y - 1); g.moveTo(x + 2, y - s * 0.2); g.lineTo(x + s * 0.8, y - 0.5); g.stroke();
  }
  // wave ticks, scattered by a noise so they cluster instead of sitting on a grid
  g.strokeStyle = `rgba(40,100,120,0.42)`; g.lineWidth = 1.1;
  for (let i = 0; i < 520; i++) {
    const x = r() * W, y = r() * H;
    if (landD(x, y, shore) < 0.22 || sea(x * 0.008, y * 0.008, 2) < 0.4) continue;
    const s = 6 + r() * 5;
    g.beginPath(); g.moveTo(x - s, y); g.quadraticCurveTo(x - s / 2, y - 3.4, x, y); g.quadraticCurveTo(x + s / 2, y + 3.4, x + s, y); g.stroke();
  }
  // the dotted course
  g.setLineDash([2, 7]); g.strokeStyle = `rgba(163,58,42,0.55)`; g.lineWidth = 1.6;
  g.beginPath(); for (let i = 0; i <= 80; i++) { const [x, y] = courseAt(i / 80); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); g.setLineDash([]);
  const [ex, ey] = courseAt(0.9999);
  g.strokeStyle = "rgba(163,58,42,0.8)"; g.lineWidth = 2; g.beginPath(); g.moveTo(ex - 6, ey - 6); g.lineTo(ex + 6, ey + 6); g.moveTo(ex + 6, ey - 6); g.lineTo(ex - 6, ey + 6); g.stroke();
  // compass rose and border
  rose(g, ROSE.x, ROSE.y, ROSE.r, 0);
  g.strokeStyle = `rgba(${INK},0.6)`; g.lineWidth = 3; g.strokeRect(26, 26, W - 52, H - 52); g.lineWidth = 1; g.strokeRect(34, 34, W - 68, H - 68);
  // sea-chart hand: faint degree ticks along the border
  g.lineWidth = 1; for (let x = 34; x < W - 34; x += 16) { g.beginPath(); g.moveTo(x, 34); g.lineTo(x, 40); g.moveTo(x, H - 34); g.lineTo(x, H - 40); g.stroke(); }
  for (let y = 34; y < H - 34; y += 16) { g.beginPath(); g.moveTo(34, y); g.lineTo(40, y); g.moveTo(W - 34, y); g.lineTo(W - 40, y); g.stroke(); }
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.66); vg.addColorStop(0, "rgba(60,36,10,0)"); vg.addColorStop(1, "rgba(60,36,10,0.3)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return c;
}

/** A small ship drawn like an engraving: curved hull, two billowing sails, rigging and a pennant. Drawn once, facing right. */
function shipSprite() {
  const S = 3, w = 60, h = 60, c = mk(w * S, h * S), g = c.getContext("2d")!;
  g.scale(S, S); g.translate(30, 44); g.lineJoin = "round"; g.lineCap = "round";
  const ink = `rgb(${INK})`;
  // hull
  g.beginPath(); g.moveTo(-20, -3); g.quadraticCurveTo(-18, 7, -9, 9); g.lineTo(11, 9); g.quadraticCurveTo(19, 7, 23, -5); g.quadraticCurveTo(0, 0, -20, -3); g.closePath();
  g.fillStyle = "rgba(92,58,18,0.92)"; g.fill(); g.strokeStyle = ink; g.lineWidth = 1; g.stroke();
  g.strokeStyle = "rgba(240,224,186,0.55)"; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-17, 1); g.quadraticCurveTo(0, 5, 20, -1); g.stroke();
  // masts
  g.strokeStyle = ink; g.lineWidth = 1.3; g.beginPath(); g.moveTo(-5, -3); g.lineTo(-5, -38); g.moveTo(9, -4); g.lineTo(9, -30); g.moveTo(23, -5); g.lineTo(30, -9); g.stroke();
  // sails: filled, billowed to the right, hatched
  const sail = (x: number, top: number, bot: number, wd: number) => {
    g.beginPath(); g.moveTo(x, top); g.quadraticCurveTo(x + wd * 1.15, (top + bot) / 2 - 2, x + wd * 0.1, bot); g.lineTo(x, bot); g.closePath();
    g.fillStyle = "rgba(246,236,208,0.96)"; g.fill(); g.lineWidth = 0.9; g.strokeStyle = ink; g.stroke();
    g.lineWidth = 0.5; g.strokeStyle = `rgba(${INK},0.4)`;
    for (let i = 1; i < 5; i++) { const y = top + ((bot - top) * i) / 5; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + wd * 0.6, y - 1.5, x + wd * 0.85, y + 0.5); g.stroke(); }
  };
  sail(-5, -36, -7, 17); sail(9, -28, -7, 14);
  // pennant and rigging
  g.beginPath(); g.moveTo(-5, -38); g.quadraticCurveTo(-11, -40, -16, -37); g.lineTo(-5, -35); g.closePath(); g.fillStyle = "rgba(163,58,42,0.9)"; g.fill();
  g.strokeStyle = `rgba(${INK},0.55)`; g.lineWidth = 0.5; g.beginPath(); g.moveTo(-5, -38); g.lineTo(-20, -3); g.moveTo(-5, -38); g.lineTo(23, -5); g.moveTo(9, -30); g.lineTo(23, -5); g.stroke();
  return c;
}
let shipCv: HTMLCanvasElement | null = null;

type Ring = { x: number; y: number; t0: number; s: number; seed: number };
type Tick = { x: number; y: number; s: number; ph: number };

export class ChartScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = true;
  envMs = 50;
  private w = 640; private h = 400; private k = 1; private VW = 640; private VH = 400;
  private r = rng(8);
  private rings: Ring[] = [];
  private ticks: Tick[] = [];
  private needle = 0;
  private needleV = 0;
  private heel = 0;
  private bear = 0;
  private lastT = 0;
  constructor(private budget: number) {}
  layout(w: number, h: number) {
    this.w = w; this.h = h; this.k = fit(w, h); this.VW = w / this.k; this.VH = h / this.k;
    const r = rng(41), shore = fbmFn(17), n = Math.round(46 * Math.min(1, 0.5 + this.budget / 2));
    this.ticks = [];
    while (this.ticks.length < n) { const x = 60 + r() * (CHART_W - 120), y = 60 + r() * (CHART_H - 120); if (landD(x, y, shore) > 0.3) this.ticks.push({ x, y, s: 7 + r() * 5, ph: r() * TAU }); }
  }
  private moving() { return this.level >= 2; }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3 || (kind === "impact" && s < 0.35)) return;
    this.rings.push({ x: x / this.k - (this.VW - CHART_W) / 2, y: y / this.k - (this.VH - CHART_H) / 2, t0: now(), s: clamp(s, 0.35, 1.3), seed: Math.floor(this.r() * 1e6) });
    if (this.rings.length > 6) this.rings.shift();
  }
  big() {
    if (this.level < 3) return;
    for (let i = 0; i < 3; i++) this.rings.push({ x: CHART_W * (0.3 + 0.2 * i), y: CHART_H * (0.45 + 0.1 * Math.sin(i * 2)), t0: now() + i * 0.2, s: 1, seed: i * 99 });
  }
  busy() { return this.rings.length > 0 || Math.abs(this.heel) > 0.01; }
  ambient(g: CanvasRenderingContext2D, _t: number, dt: number) {
    if (!this.moving()) return;
    const t = now(), slow = Math.min(dt, 0.05), VW = this.VW, VH = this.VH;
    g.save();
    g.scale(this.k, this.k);
    g.translate((VW - CHART_W) / 2, (VH - CHART_H) / 2);
    g.lineCap = "round";
    // wave ticks breathe: each one is inked in and out on its own slow cycle, so the sea shimmers without anything moving across it
    g.strokeStyle = "rgb(40,100,120)"; g.lineWidth = 1.2;
    for (const k of this.ticks) {
      const a = Math.pow(0.5 + 0.5 * Math.sin(t * 0.45 + k.ph), 2) * 0.55;
      if (a < 0.03) continue;
      g.globalAlpha = a;
      g.beginPath(); g.moveTo(k.x - k.s, k.y); g.quadraticCurveTo(k.x - k.s / 2, k.y - 3.4, k.x, k.y); g.quadraticCurveTo(k.x + k.s / 2, k.y + 3.4, k.x + k.s, k.y); g.stroke();
    }
    g.globalAlpha = 1;
    // the compass needle: a spring settling around north, nudged by the ship's passing and by hits
    this.needleV += (-this.needle * 14 - this.needleV * 2.4) * slow; this.needle += this.needleV * slow;
    g.save(); g.translate(ROSE.x, ROSE.y); g.rotate(this.needle + Math.sin(t * 0.6) * 0.04);
    g.fillStyle = "rgba(163,58,42,0.95)"; g.beginPath(); g.moveTo(0, -ROSE.r * 0.62); g.lineTo(5, 0); g.lineTo(-5, 0); g.closePath(); g.fill();
    g.fillStyle = "rgba(60,40,14,0.8)"; g.beginPath(); g.moveTo(0, ROSE.r * 0.62); g.lineTo(5, 0); g.lineTo(-5, 0); g.closePath(); g.fill();
    g.restore();
    // the ship: eases along the course; the part of the course already sailed is inked behind it and fades after, no teleport
    const cyc = 70, ph = (t % cyc) / cyc, u = ph, fadeA = smooth(0, 0.05, ph) * (1 - smooth(0.93, 1, ph));
    const [sx, sy, ang] = courseAt(u);
    if (this.level >= 2) {
      g.strokeStyle = "rgba(163,58,42,1)"; g.lineWidth = 1.7; g.setLineDash([2, 6]);
      g.globalAlpha = 0.7 * fadeA; g.beginPath();
      const from = Math.max(0, u - 0.18);
      for (let i = 0; i <= 28; i++) { const [x, y] = courseAt(from + ((u - from) * i) / 28); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke(); g.setLineDash([]);
    }
    this.heel += (this.bear - this.heel) * Math.min(1, slow * 3); this.bear *= Math.exp(-slow * 1.6);
    for (const rg of this.rings) { const dx = sx - rg.x, dy = sy - rg.y, d = Math.hypot(dx, dy), a = t - rg.t0; if (a > 0 && a < 0.1 && d < 260) this.bear = Math.max(this.bear, rg.s * 0.2 * (1 - d / 260) * Math.sign(dx || 1)); }
    if (!shipCv) shipCv = shipSprite();
    const flip = Math.cos(ang) < 0 ? -1 : 1, bob = Math.sin(t * 1.3) * 1.3, roll = Math.sin(t * 0.9) * 0.035 + this.heel, sw = 60, sh = 60;
    g.save(); g.translate(sx, sy + bob); g.rotate(roll + Math.atan2(Math.sin(ang), Math.abs(Math.cos(ang))) * 0.18 * flip); g.scale(flip, 1);
    g.globalAlpha = 0.18 * fadeA; g.fillStyle = "rgb(30,60,70)"; g.beginPath(); g.ellipse(0, 12, 22, 4, 0, 0, TAU); g.fill();
    g.globalAlpha = fadeA; g.drawImage(shipCv, -sw / 2, -44, sw, sh);
    // an inked wake: two short strokes trailing the stern
    g.strokeStyle = "rgba(60,110,125,0.55)"; g.lineWidth = 1.2; g.globalAlpha = 0.6 * fadeA;
    for (let i = 0; i < 3; i++) { const o = (t * 0.7 + i / 3) % 1; g.beginPath(); g.moveTo(-18 - o * 26, 11 + i * 1.5); g.quadraticCurveTo(-24 - o * 26, 9 + i * 1.5, -30 - o * 26, 11 + i * 1.5); g.globalAlpha = 0.55 * (1 - o) * fadeA; g.stroke(); }
    g.restore();
    // Lv.3: a hit rings the water in inked contours (each ring slightly hand-wobbled), widening and fading
    this.rings = this.rings.filter((r) => t - r.t0 < 2.4);
    for (const r of this.rings) {
      const a = t - r.t0;
      if (a < 0) continue;
      const k = a / 2.4, grow = 1 - Math.pow(1 - Math.min(1, a / 1.6), 2), fade = (1 - k) * Math.min(1, a / 0.12), rr = rng(r.seed);
      g.strokeStyle = "rgb(40,100,120)";
      for (let i = 0; i < 3; i++) {
        const R = (12 + i * 12) * (0.7 + r.s * 0.6) * (0.25 + 0.75 * grow) * (1 + 0.02 * i), ph0 = rr() * TAU;
        g.lineWidth = 1.5 - i * 0.25; g.globalAlpha = 0.6 * fade * (1 - i * 0.22);
        g.beginPath();
        for (let j = 0; j <= 28; j++) { const an = (j / 28) * TAU, w = 1 + Math.sin(an * 3 + ph0) * 0.05; const px = r.x + Math.cos(an) * R * w, py = r.y + Math.sin(an) * R * w * 0.72; if (j) g.lineTo(px, py); else g.moveTo(px, py); }
        g.stroke();
      }
      blob(g, r.x, r.y, 20 + 20 * r.s, "rgba(40,100,120,1)", 0.12 * fade);
      if (a < 0.1) this.needleV += r.s * 1.2 * (rr() < 0.5 ? 1 : -1);
    }
    g.restore();
    g.globalAlpha = 1;
    this.lastT = t;
    void ease;
  }
}
