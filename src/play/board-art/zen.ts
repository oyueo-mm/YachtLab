import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, ease, fbmFn, fit, lerp, mk, now, rng, smooth } from "./kit";

/**
 * 가산수 정원 (board.zen_garden), BOARD-FEEDBACK-1: raked white sand with three weathered stones and moss.
 *  Lv.1  one baked bitmap (`--art-zen`, 960×600 centred on the tray): the rake lines are a flow field — they run straight
 *        and slightly wandering far from the stones and close into rings around them, meeting in natural seams — over
 *        grainy sand, with irregular stones lit from the top-left, moss and a soft contact shadow.
 *  Lv.2  the garden is alive but quiet: dappled light from leaves above drifts over the sand and a few petals fall
 *        (they fade in while falling, rest, and fade away slowly — nothing pops in or out).
 *  Lv.3  + a hit presses a few soft rings into the sand and nudges the petals near it.
 */
export const ZEN_W = 960, ZEN_H = 600;
/** Stones in the 960×600 floor space: centre, radii, rotation, seed. */
export const STONES = [
  { x: 300, y: 330, rx: 62, ry: 40, rot: -0.25, seed: 4 },
  { x: 420, y: 215, rx: 34, ry: 24, rot: 0.5, seed: 9 },
  { x: 640, y: 350, rx: 74, ry: 46, rot: 0.15, seed: 15 },
];

function stoneShape(s: (typeof STONES)[number], grow = 1) {
  const f = fbmFn(s.seed), n = 40, pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, w = 1 + (f(Math.cos(a) * 1.6 + 5, Math.sin(a) * 1.6 + 5, 3) - 0.5) * 0.5;
    const x = Math.cos(a) * s.rx * w * grow, y = Math.sin(a) * s.ry * w * grow;
    pts.push(s.x + x * Math.cos(s.rot) - y * Math.sin(s.rot), s.y + x * Math.sin(s.rot) + y * Math.cos(s.rot));
  }
  return pts;
}
function path(g: CanvasRenderingContext2D, p: number[]) {
  const n = p.length / 2;
  g.beginPath();
  g.moveTo((p[0] + p[(n - 1) * 2]) / 2, (p[1] + p[(n - 1) * 2 + 1]) / 2);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; g.quadraticCurveTo(p[i * 2], p[i * 2 + 1], (p[i * 2] + p[j * 2]) / 2, (p[i * 2 + 1] + p[j * 2 + 1]) / 2); }
  g.closePath();
}
/** Distance (in px) from a point to the nearest stone edge, measured on the stretched ellipse so rings follow the stone's shape. */
function stoneDist(x: number, y: number) {
  let best = 1e9;
  for (const s of STONES) {
    const dx = x - s.x, dy = y - s.y, c = Math.cos(-s.rot), sn = Math.sin(-s.rot), lx = (dx * c - dy * sn) / s.rx, ly = (dx * sn + dy * c) / s.ry;
    const d = (Math.hypot(lx, ly) - 1) * Math.min(s.rx, s.ry) * 1.15;
    if (d < best) best = d;
  }
  return best;
}

export function zenFloor(W = ZEN_W, H = ZEN_H, scale = 1) {
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  const cw = W * scale, ch = H * scale, img = g.createImageData(cw, ch), d = img.data;
  const warp = fbmFn(3), grain = fbmFn(8), patch = fbmFn(14);
  const SP = 11; // rake spacing, px
  let o = 0;
  for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++) {
    const x = px / scale, y = py / scale;
    const sd = stoneDist(x, y);
    // phase of the rake: straight lines with a lazy wander away from the stones, rings around them
    const wob = (warp(x * 0.006, y * 0.006, 3) - 0.5) * 70 + (warp(x * 0.02 + 4, y * 0.02, 2) - 0.5) * 6;
    const lineP = (y + wob + Math.sin(x * 0.004) * 14) / SP;
    const ringP = Math.max(0, sd) / SP + 0.35;
    const wr = 1 - smooth(70, 150, sd); // 1 close to a stone → rings, 0 far → lines
    const p = lineP * (1 - wr) + ringP * wr;
    const ph = p - Math.floor(p), prof = Math.sin(ph * TAU); // ridge profile
    const lit = Math.cos(ph * TAU + 0.6); // light from the upper left: ridges bright on one flank, dark on the other
    const gr = grain(x * 0.9, y * 0.9, 2) - 0.5, fine = (grain(x * 3.1 + 7, y * 3.1, 1) - 0.5);
    const blot = patch(x * 0.01, y * 0.01, 4) - 0.5;
    let v = 168 + gr * 22 + fine * 26 + blot * 14;
    const rakeAmt = sd < 0 ? 0 : 1;
    v += lit * 20 * rakeAmt - (prof > 0.7 ? 6 : 0);
    // the sand is slightly warm and pools darker in the grooves
    const groove = smooth(0.55, 1, -prof) * rakeAmt;
    v -= groove * 22;
    d[o++] = v + 8; d[o++] = v + 1; d[o++] = v - 26; d[o++] = 255;
  }
  g.putImageData(img, 0, 0);
  g.scale(scale, scale);
  // stones: contact shadow, body, light from the top-left, moss on the top-right shoulders, hairline cracks
  const r = rng(7);
  for (const s of STONES) {
    const sh = stoneShape(s, 1.12);
    g.save(); g.translate(7, 11); path(g, sh); g.fillStyle = "rgba(40,28,10,0.32)"; g.filter = "none"; g.fill(); g.restore();
    blob(g, s.x + 6, s.y + 10, s.rx * 1.5, "rgba(40,28,10,0.5)", 0.35);
    const pts = stoneShape(s);
    path(g, pts);
    const gr = g.createLinearGradient(s.x - s.rx, s.y - s.ry * 1.2, s.x + s.rx * 0.8, s.y + s.ry * 1.2);
    gr.addColorStop(0, "#9a988c"); gr.addColorStop(0.45, "#6f6e66"); gr.addColorStop(1, "#33332f");
    g.fillStyle = gr; g.fill();
    g.save(); path(g, pts); g.clip();
    const f = fbmFn(s.seed + 40);
    for (let i = 0; i < 260; i++) { const a = r() * TAU, dd = Math.sqrt(r()), px = s.x + Math.cos(a) * s.rx * dd, py = s.y + Math.sin(a) * s.ry * dd; g.fillStyle = f(px * 0.08, py * 0.08, 2) > 0.5 ? "rgba(255,255,240,0.07)" : "rgba(0,0,0,0.10)"; g.fillRect(px, py, 2 + r() * 3, 1.5 + r() * 2); }
    for (let i = 0; i < 90; i++) { // moss: green clusters gather on the upper right
      const a = -0.8 + (r() - 0.5) * 1.8, dd = 0.55 + r() * 0.5, px = s.x + Math.cos(a) * s.rx * dd, py = s.y + Math.sin(a) * s.ry * dd;
      blob(g, px, py, 3 + r() * 6, "rgba(92,128,56,0.8)", 0.18 + r() * 0.2);
    }
    // top-left rim light and bottom-right shade, so it reads as a rounded boulder
    const rim = g.createRadialGradient(s.x - s.rx * 0.35, s.y - s.ry * 0.45, 2, s.x, s.y, s.rx * 1.1);
    rim.addColorStop(0, "rgba(255,255,240,0.22)"); rim.addColorStop(0.55, "rgba(255,255,240,0)"); rim.addColorStop(1, "rgba(0,0,0,0.3)");
    g.fillStyle = rim; g.fillRect(s.x - s.rx * 1.3, s.y - s.ry * 1.5, s.rx * 2.6, s.ry * 3);
    g.restore();
    g.strokeStyle = "rgba(20,18,12,0.35)"; g.lineWidth = 1.2; path(g, pts); g.stroke();
    // the rake settles into a darker rim where it touches the stone
    g.strokeStyle = "rgba(60,44,20,0.18)"; g.lineWidth = 4; path(g, stoneShape(s, 1.06)); g.stroke();
  }
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.66); vg.addColorStop(0, "rgba(30,20,6,0)"); vg.addColorStop(1, "rgba(30,20,6,0.42)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return c;
}

type Petal = { x: number; y: number; ph: number; t0: number; rest: number; rot: number; s: number; vx: number; vy: number; landed: boolean; ty: number };
type Press = { x: number; y: number; t0: number; s: number };

let dapple: HTMLCanvasElement | null = null;
/** Tileable dappled light (soft bright patches), scrolled very slowly over the sand. */
function dappleSpr() {
  if (dapple) return dapple;
  const S = 256, c = mk(S, S), g = c.getContext("2d")!, r = rng(31);
  for (let i = 0; i < 16; i++) {
    const x = r() * S, y = r() * S, rad = 22 + r() * 34;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) blob(g, x + ox, y + oy, rad, "rgba(255,246,214,1)", 0.5 + r() * 0.4);
  }
  return (dapple = c);
}

export class ZenScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = true;
  envMs = 50;
  private w = 640; private h = 400; private k = 1; private VW = 640; private VH = 400;
  private r = rng(12);
  private petals: Petal[] = [];
  private press: Press[] = [];
  private spawn = 2;
  constructor(private budget: number) {}
  layout(w: number, h: number) { this.w = w; this.h = h; this.k = fit(w, h); this.VW = w / this.k; this.VH = h / this.k; }
  private moving() { return this.level >= 2; }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3 || (kind === "impact" && s < 0.35)) return;
    x /= this.k; y /= this.k;
    this.press.push({ x, y, t0: now(), s: clamp(s, 0.35, 1.3) });
    if (this.press.length > 6) this.press.shift();
    for (const p of this.petals) { const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) + 1; if (d < 110 + 60 * s) { const f = (1 - d / (110 + 60 * s)) * 70 * s; p.vx += (dx / d) * f; p.vy += (dy / d) * f * 0.6; } }
  }
  big() {
    if (this.level < 3) return;
    for (let i = 0; i < 3; i++) this.press.push({ x: this.VW * (0.25 + 0.25 * i), y: this.VH * (0.4 + 0.2 * this.r()), t0: now() + i * 0.2, s: 1 });
  }
  busy() { return this.press.length > 0; }
  ambient(g: CanvasRenderingContext2D, _t: number, dt: number) {
    if (!this.moving()) return;
    const t = now(), slow = Math.min(dt, 0.05), VW = this.VW, VH = this.VH, ox = (VW - ZEN_W) / 2, oy = (VH - ZEN_H) / 2;
    g.save();
    g.scale(this.k, this.k);
    // dappled light drifting: two layers moving at slightly different slow speeds, so it never repeats visibly
    const sp = dappleSpr();
    g.globalCompositeOperation = "lighter";
    for (const [vx, vy, al, sc] of [[3.2, 1.4, 0.1, 1.5], [-2, 2.2, 0.07, 2.1]] as const) {
      g.globalAlpha = al * (0.8 + 0.2 * Math.sin(t * 0.17 + vx));
      const S = 256 * sc, x0 = ((t * vx) % S + S) % S - S, y0 = ((t * vy) % S + S) % S - S;
      for (let x = x0; x < VW; x += S) for (let y = y0; y < VH; y += S) g.drawImage(sp, x, y, S, S);
    }
    g.globalCompositeOperation = "source-over";
    // petals: fade in while falling, drift on a lazy sway, rest, fade out over many seconds
    this.spawn -= slow * Math.min(1, this.budget * this.quality.particles);
    if (this.spawn <= 0 && this.petals.length < 9) {
      this.spawn = 3.5 + this.r() * 4;
      const x = VW * (0.45 + this.r() * 0.55);
      this.petals.push({ x, y: -10, ph: this.r() * 6, t0: t, rest: 0, rot: this.r() * TAU, s: 3.4 + this.r() * 1.6, vx: 0, vy: 0, landed: false, ty: VH * (0.2 + this.r() * 0.7) });
    }
    this.petals = this.petals.filter((p) => {
      const age = t - p.t0;
      if (!p.landed) {
        p.ph += slow * 1.4;
        p.x += (-9 + Math.sin(p.ph) * 14 + p.vx) * slow; p.y += (15 + p.vy + Math.abs(Math.sin(p.ph * 0.8)) * 8) * slow; p.rot += Math.sin(p.ph) * slow * 1.2;
        if (p.y >= p.ty) { p.landed = true; p.rest = t; p.vx = p.vy = 0; }
      } else { p.x += p.vx * slow; p.y += p.vy * slow; p.vx *= Math.exp(-slow * 3); p.vy *= Math.exp(-slow * 3); }
      p.vx *= Math.exp(-slow * 0.8); p.vy *= Math.exp(-slow * 0.8);
      const fadeIn = smooth(0, 1.2, age), fadeOut = p.landed ? 1 - smooth(14, 24, t - p.rest) : 1;
      if (fadeOut <= 0.01 || p.x < -20) return false;
      const a = 0.85 * fadeIn * fadeOut;
      g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
      g.globalAlpha = a * 0.25; g.fillStyle = "#3a2a10"; g.beginPath(); g.ellipse(1.2, 1.6, p.s, p.s * 0.55, 0, 0, TAU); g.fill(); // contact shadow
      g.globalAlpha = a; g.fillStyle = "#f6b9c8"; g.beginPath(); g.ellipse(0, 0, p.s, p.s * 0.58, 0, 0, TAU); g.fill();
      g.globalAlpha = a * 0.5; g.fillStyle = "#fde3ea"; g.beginPath(); g.ellipse(-p.s * 0.25, -p.s * 0.1, p.s * 0.55, p.s * 0.25, 0, 0, TAU); g.fill();
      g.restore();
      return true;
    });
    // Lv.3: a hit presses soft rings into the sand (a light flank and a shaded flank, like a groove), widening slowly
    this.press = this.press.filter((p) => t - p.t0 < 2.6);
    for (const p of this.press) {
      const a = t - p.t0;
      if (a < 0) continue;
      const k = a / 2.6, grow = ease(Math.min(1, a / 1.2)), fade = (1 - k) * Math.min(1, a / 0.15);
      for (let i = 0; i < 4; i++) {
        const R = (14 + i * 11) * (0.7 + p.s * 0.5) * (0.3 + 0.7 * grow);
        g.lineWidth = 2.2; g.strokeStyle = "rgba(60,42,16,1)"; g.globalAlpha = 0.3 * fade * (1 - i * 0.2);
        g.beginPath(); g.ellipse(p.x + 0.8, p.y + 1, R, R * 0.75, 0, 0, TAU); g.stroke();
        g.lineWidth = 1.6; g.strokeStyle = "rgba(255,248,222,1)"; g.globalAlpha = 0.34 * fade * (1 - i * 0.2);
        g.beginPath(); g.ellipse(p.x - 0.8, p.y - 1, R, R * 0.75, 0, 0, TAU); g.stroke();
      }
    }
    g.restore();
    g.globalAlpha = 1;
    void ox; void oy;
  }
}
