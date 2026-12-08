import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, ease, fit, glow, mk, now, rng, rrect, Queue } from "./kit";

/**
 * 벚꽃길 (board.sakura), BOARD-ART-1.
 *  Lv.1  still life: dappled light, the shadow of a blossom branch, petals lying on the lane, the branch itself.
 *        (The flagstone floor is a baked bitmap, see floor() / bake.ts; this layer is drawn once.)
 *  Lv.2  wind gusts cross the lane, petals fall and settle, the branch sways, light shimmers; a throw sends a gust and
 *        every landing pushes the petals around it a little.
 *  Lv.3  + a hard hit lifts the real petals around it into a spiral, a landing opens a blossom, the branch shakes and a
 *        petal storm crosses the board on big combos.
 */
const COLORS = ["#fff0f4", "#ffd3e0", "#ffbcd0", "#ff9fba"];
function petalPath(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(0, -1);
  g.bezierCurveTo(0.95, -0.85, 0.95, 0.55, 0.2, 1);
  g.lineTo(0, 0.78);
  g.lineTo(-0.2, 1);
  g.bezierCurveTo(-0.95, 0.55, -0.95, -0.85, 0, -1);
  g.closePath();
}
let sprites: HTMLCanvasElement[] | null = null;
/** 48 px sprites: the petal with its contact shadow baked in (one drawImage per petal, no per-petal path or gradient). */
const petalSprites = () =>
  (sprites ??= COLORS.map((c) => {
    const cv = mk(48, 48), g = cv.getContext("2d")!;
    g.translate(24, 24);
    g.save();
    g.translate(1.4, 1.8);
    g.scale(8.5, 9.5);
    g.fillStyle = "rgba(18,5,10,.28)";
    petalPath(g);
    g.fill();
    g.restore();
    g.scale(8.5, 9.5);
    const gr = g.createLinearGradient(0, -1, 0, 1);
    gr.addColorStop(0, c);
    gr.addColorStop(1, "#e87a9f");
    g.fillStyle = gr;
    petalPath(g);
    g.fill();
    g.strokeStyle = "rgba(160,60,100,.35)";
    g.lineWidth = 0.05;
    g.beginPath();
    g.moveTo(0, 0.7);
    g.lineTo(0, -0.5);
    g.stroke();
    return cv;
  }));
/** `R`: device pixels per virtual unit. Sets the transform itself; the caller restores it once after the loop. */
function drawPetal(g: CanvasRenderingContext2D, R: number, x: number, y: number, s: number, rot: number, flip: number, a: number, c: number) {
  const cs = Math.cos(rot) * R, sn = Math.sin(rot) * R, f = Math.max(0.15, Math.abs(flip));
  g.setTransform(cs, sn, -sn * f, cs * f, x * R, y * R);
  g.globalAlpha = a;
  const h = s * 2.3;
  g.drawImage(petalSprites()[c % 4], -h, -h, h * 2, h * 2);
}
function flowerAt(g: CanvasRenderingContext2D, x: number, y: number, s: number, open: number, rot: number, tint: string) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  for (let k = 0; k < 5; k++) {
    g.save();
    g.rotate((k * TAU) / 5);
    g.translate(0, -s * 0.5 * open);
    g.scale(s * 0.42 * (0.4 + 0.6 * open), s * 0.5 * open + 0.01);
    const gr = g.createLinearGradient(0, -1, 0, 1);
    gr.addColorStop(0, tint);
    gr.addColorStop(1, "#ffc3d6");
    g.fillStyle = gr;
    petalPath(g);
    g.fill();
    g.restore();
  }
  g.fillStyle = "#c8456f";
  g.beginPath();
  g.arc(0, 0, s * 0.12 * open + 0.4, 0, TAU);
  g.fill();
  g.fillStyle = "#ffd36b";
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU;
    g.beginPath();
    g.arc(Math.cos(a) * s * 0.2 * open, Math.sin(a) * s * 0.2 * open, 0.9, 0, TAU);
    g.fill();
  }
  g.restore();
}

/** The flagstone lane (baked once into a bitmap and used as the CSS floor, thumbnails included). */
export function sakuraFloor(W = 640, H = 400, scale = 2) {
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  g.scale(scale, scale);
  const r = rng(5);
  g.fillStyle = "#1d1117";
  g.fillRect(0, 0, W, H);
  const cols = 8, rows = 5, cw = W / cols, ch = H / rows;
  for (let j = -1; j <= rows; j++)
    for (let i = -1; i <= cols; i++) {
      const off = (j & 1) * cw * 0.5;
      const x = i * cw + off + (r() - 0.5) * 9 + cw / 2, y = j * ch + (r() - 0.5) * 7 + ch / 2;
      const w = cw * (0.9 + r() * 0.07), h = ch * (0.86 + r() * 0.08);
      g.save();
      g.translate(x, y);
      g.rotate((r() - 0.5) * 0.035);
      const l = 25 + r() * 9, sat = 10 + r() * 10, hue = 328 + r() * 14;
      const gr = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
      gr.addColorStop(0, `hsl(${hue},${sat}%,${l + 4}%)`);
      gr.addColorStop(1, `hsl(${hue},${sat + 4}%,${l - 5}%)`);
      g.fillStyle = gr;
      rrect(g, -w / 2, -h / 2, w, h, 7 + r() * 4);
      g.fill();
      g.strokeStyle = "rgba(255,215,232,.13)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-w / 2 + 6, -h / 2 + 1);
      g.lineTo(w / 2 - 6, -h / 2 + 1);
      g.stroke();
      g.strokeStyle = "rgba(0,0,0,.4)";
      g.beginPath();
      g.moveTo(-w / 2 + 6, h / 2 - 1);
      g.lineTo(w / 2 - 6, h / 2 - 1);
      g.stroke();
      for (let k = 0; k < 34; k++) {
        g.fillStyle = r() < 0.5 ? "rgba(255,225,240,.05)" : "rgba(0,0,0,.09)";
        g.fillRect((r() - 0.5) * w * 0.9, (r() - 0.5) * h * 0.9, 1 + r() * 2, 1 + r());
      }
      if (r() < 0.22) {
        g.strokeStyle = "rgba(15,6,10,.4)";
        g.lineWidth = 0.8;
        g.beginPath();
        const sx = (r() - 0.5) * w * 0.6, sy = (r() - 0.5) * h * 0.5;
        g.moveTo(sx, sy);
        g.lineTo(sx + (r() - 0.5) * 30, sy + (r() - 0.5) * 20);
        g.lineTo(sx + (r() - 0.5) * 40, sy + (r() - 0.5) * 30);
        g.stroke();
      }
      g.restore();
    }
  for (let k = 0; k < 40; k++) blob(g, r() * W, r() * H, 8 + r() * 14, "rgba(88,120,70,0.5)", 0.07);
  g.globalCompositeOperation = "lighter";
  blob(g, W * 0.82, -10, 330, "rgba(255,190,215,0.5)", 0.2);
  blob(g, W * 0.15, H * 1.05, 260, "rgba(255,170,200,0.4)", 0.08);
  g.globalCompositeOperation = "source-over";
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.72);
  vg.addColorStop(0, "rgba(18,6,12,0)");
  vg.addColorStop(1, "rgba(18,6,12,.68)");
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
  return c;
}

type Floor = { live?: boolean; x: number; y: number; a: number; s: number; c: number; vx: number; vy: number; v: null | { cx: number; cy: number; r0: number; th0: number; t0: number; dur: number; lift: number; re: number } };
type Fall = { x: number; y: number; ph: number; fl: number; s: number; c: number; ty: number; rot: number; fast: number };
type Bloom = { x: number; y: number; t0: number; life: number; s: number; done?: boolean };
type Gust = { x0: number; dir: number; speed: number; str: number; t0: number };

export class SakuraScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = true;
  calmReactions = false;
  envMs = 66;
  private w = 640; private h = 400; private k = 1; private VW = 640; private VH = 400;
  private r = rng(21);
  private floor: Floor[] = [];
  private fall: Fall[] = [];
  private blooms: Bloom[] = [];
  private gusts: Gust[] = [];
  private lights = Array.from({ length: 5 }, (_, i) => { const r = rng(40 + i); return { x: r(), y: r(), r: 30 + r() * 36, ph: r() * 6, sp: 0.2 + r() * 0.3 }; });
  private shake = 0;
  private spawn = 0;
  private q = new Queue();
  private limb = [[0, 0], [-70, 26], [-150, 40], [-230, 86]];
  private twigs = [[[-70, 26], [-98, 78], [-120, 112]], [[-150, 40], [-175, 14], [-215, 4]], [[-110, 33], [-128, 62]]];
  private flowers: { x: number; y: number; s: number; rot: number; ph: number; bud: boolean }[] = [];
  private lastPaint = now();
  constructor(private budget: number) {
    const fr = rng(8);
    for (const tw of this.twigs.concat([this.limb])) for (let k = 0; k < 5; k++) { const p = tw[Math.min(tw.length - 1, 1 + (k % (tw.length - 1)))]; this.flowers.push({ x: p[0] + (fr() - 0.5) * 38, y: p[1] + (fr() - 0.5) * 30, s: 9 + fr() * 6, rot: fr() * TAU, ph: fr() * 6, bud: fr() < 0.25 }); }
  }
  layout(w: number, h: number) {
    this.w = w; this.h = h; this.k = fit(w, h); this.VW = w / this.k; this.VH = h / this.k;
    const r = rng(7), n = Math.round(72 * Math.min(1, 0.5 + this.budget / 2));
    this.floor = []; this.restDirty = true;
    for (let i = 0; i < n; i++) this.floor.push({ x: r() * this.VW, y: r() * this.VH, a: r() * TAU, s: 4.6 + r() * 3, c: Math.floor(r() * 4), vx: 0, vy: 0, v: null });
    for (let i = 0; i < 20; i++) this.floor.push({ x: r() * this.VW * 0.35, y: this.VH * (0.55 + r() * 0.45), a: r() * TAU, s: 4.4 + r() * 2.6, c: Math.floor(r() * 4), vx: 0, vy: 0, v: null });
  }
  private moving() { return this.level >= 2; }
  private windAt(x: number, t: number) {
    let w = -(14 + 10 * Math.sin(t * 0.35) + 6 * Math.sin(t * 1.3 + 2));
    for (const gu of this.gusts) { const age = t - gu.t0, fx = gu.x0 + gu.dir * gu.speed * age, d = (x - fx) * gu.dir; if (d > -160 && d < 60) w += gu.dir * gu.str * Math.exp(-Math.abs(d + 50) / 70); }
    return w;
  }
  roll() { if (this.moving()) this.gusts.push({ x0: this.VW + 30, dir: -1, speed: 330, str: 70, t0: now() }); }
  hold(x: number, y: number) { if (this.level >= 3) this.blooms.push({ x: x / this.k, y: y / this.k, t0: now(), life: 2, s: 12 }); }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (!this.moving()) return;
    x /= this.k; y /= this.k;
    this.push(x, y, s * (this.level >= 3 ? 1 : 0.7));
    if (this.level < 3) return;
    this.whirl(x, y, s);
    if (kind === "land" && s > 0.35) this.blooms.push({ x, y, t0: now(), life: 2.8, s: 10 + s * 7 });
  }
  private push(x: number, y: number, s: number) {
    const R = 36 + 40 * s;
    for (const p of this.floor) { const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy); if (d < R && d > 0.1 && !p.v) { this.wake(p); const f = (1 - d / R) * 190 * s; p.vx += (dx / d) * f; p.vy += (dy / d) * f * 0.8; } }
  }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (this.level < 2) return;
    const t = now();
    if (kind === "small") { this.gusts.push({ x0: this.VW + 30, dir: -1, speed: 300, str: 60, t0: t }); return; }
    if (this.level < 3) { this.gusts.push({ x0: this.VW + 30, dir: -1, speed: 300, str: 90, t0: t }); return; }
    this.shake = kind === "win" ? 3.2 : 1.8;
    const n = Math.round(({ bonus: 60, yacht: 120, straight: 80, full: 90, win: 200 }[kind] ?? 80) * Math.min(1, 0.4 + this.budget * this.quality.particles));
    this.gusts.push({ x0: this.VW + 40, dir: -1, speed: kind === "straight" ? 420 : 300, str: 150, t0: t });
    if (kind === "full" || kind === "win") this.gusts.push({ x0: -40, dir: 1, speed: 300, str: 110, t0: t + 0.1 });
    for (let i = 0; i < n; i++) this.fall.push(this.newFall(true, kind === "win" ? this.r() * this.VW : this.VW * (0.4 + this.r() * 0.6)));
    if (kind === "win") for (let i = 0; i < 9; i++) this.q.add(i * 0.12, () => this.blooms.push({ x: this.VW * (0.1 + this.r() * 0.8), y: this.VH * (0.15 + this.r() * 0.7), t0: now(), life: 3.2, s: 12 + this.r() * 8 }));
  }
  private newFall(burst: boolean, x?: number): Fall {
    const r = this.r;
    return { x: x ?? this.VW * (0.6 + r() * 0.45), y: burst ? -r() * 80 : -6 + r() * 40, ph: r() * 6, fl: r() * 6, s: 4.8 + r() * 3, c: Math.floor(r() * 4), ty: this.VH * (0.12 + r() * 0.85), rot: r() * TAU, fast: burst ? 2.2 : 1 };
  }
  private whirl(x: number, y: number, s: number) {
    const R = 56 + 60 * Math.min(1.2, s); let n = 0; const t = now();
    // BOARD-FEEDBACK-1: the swirl gathers, then opens into a ring AROUND the dice (never settles under them): `reach` is the radius it ends on
    const reach = 74 + 46 * Math.min(1.2, s);
    for (const p of this.floor) { const d = Math.hypot(p.x - x, p.y - y); if (d < R && !p.v && n < 40) { n++; this.wake(p); p.v = { cx: x, cy: y, r0: d + 4, th0: Math.atan2(p.y - y, p.x - x), t0: t, dur: 1.2 + this.r() * 0.6, lift: 20 + this.r() * 26, re: reach + this.r() * 26 }; } }
    for (let i = n; i < 10; i++) { const a = this.r() * TAU; this.floor.push({ live: true, x, y, a, s: 4.4 + this.r() * 2, c: Math.floor(this.r() * 4), vx: 0, vy: 0, v: { cx: x, cy: y, r0: 8, th0: a, t0: t, dur: 1.3, lift: 30, re: reach + this.r() * 26 } }); }
    if (this.floor.length > 260) this.floor.splice(0, this.floor.length - 260);
  }
  /** Resting petals live in a cached bitmap; a petal that starts to move leaves it (the bitmap is rebuilt a few frames later). */
  private restCv: HTMLCanvasElement | null = null;
  private restKey = "";
  private restDirty = true;
  private frames = 0;
  private wake(p: Floor) { if (!p.live) { p.live = true; this.restDirty = true; } }
  private stamp(g: CanvasRenderingContext2D, R: number, p: Floor) { drawPetal(g, R, p.x, p.y, p.s, p.a, 0.72, 0.96, p.c); }
  private rebuildRest(w: number, h: number, ratio: number) {
    const key = `${w}x${h}@${ratio}`;
    if (!this.restCv) this.restCv = mk(w, h);
    if (key !== this.restKey) { this.restCv.width = w; this.restCv.height = h; this.restKey = key; }
    const c = this.restCv.getContext("2d")!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    const R = ratio * this.k;
    for (const p of this.floor) if (!p.live && !p.v) this.stamp(c, R, p);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    this.restDirty = false;
  }
  busy() { return this.blooms.length > 0 || this.gusts.length > 0 || this.fall.some((p) => p.fast > 1) || this.shake > 0 || this.q.pending || this.floor.some((p) => p.v || Math.abs(p.vx) + Math.abs(p.vy) > 2); }
  private strokeLimb(g: CanvasRenderingContext2D, shadow: boolean) {
    g.lineJoin = "round";
    const w = shadow ? 0.5 : 1, L = this.limb;
    g.lineWidth = 8 * w;
    g.beginPath(); g.moveTo(L[0][0], L[0][1]);
    for (let i = 1; i < L.length; i++) g.quadraticCurveTo(L[i - 1][0], L[i - 1][1], (L[i][0] + (L[i + 1]?.[0] ?? L[i][0])) / 2, (L[i][1] + (L[i + 1]?.[1] ?? L[i][1])) / 2);
    g.stroke();
    g.lineWidth = 4 * w;
    for (const tw of this.twigs) { g.beginPath(); g.moveTo(tw[0][0], tw[0][1]); tw.slice(1).forEach((p) => g.lineTo(p[0], p[1])); g.stroke(); }
  }
  /** The branch with its flowers (and, separately, its shadow) drawn once; per frame it is one rotated drawImage. */
  private branchCv: HTMLCanvasElement | null = null;
  private shadowCv: HTMLCanvasElement | null = null;
  private static readonly BW = 300;
  private static readonly BH = 150;
  private bakeBranch() {
    const BW = SakuraScene.BW, BH = SakuraScene.BH, S = 2;
    const make = (shadow: boolean) => {
      const cv = mk(BW * S, BH * S), g = cv.getContext("2d")!;
      g.scale(S, S);
      g.translate(BW - 36 + 36 - 6, 8); // anchor near the top-right corner of the sprite
      g.lineCap = "round";
      if (shadow) {
        for (const [lw, al] of [[13, 0.07], [6, 0.12]] as const) {
          g.strokeStyle = `rgba(14,4,9,${al})`; g.lineWidth = lw; this.strokeLimb(g, true);
          g.fillStyle = `rgba(14,4,9,${al * 0.9})`;
          for (const f of this.flowers) { g.beginPath(); g.arc(f.x, f.y, f.s * (lw / 26), 0, TAU); g.fill(); }
        }
      } else {
        g.strokeStyle = "#2c1b17"; this.strokeLimb(g, false);
        for (const f of this.flowers) { if (f.bud) { g.fillStyle = "#ff9fba"; g.beginPath(); g.arc(f.x, f.y, 3.2, 0, TAU); g.fill(); } else flowerAt(g, f.x, f.y, f.s, 1, f.rot, "#fff3f6"); }
      }
      return cv;
    };
    this.branchCv = make(false);
    this.shadowCv = make(true);
  }
  ambient(g: CanvasRenderingContext2D, _t: number, dt: number) {
    const t = now(), m = this.moving();
    this.q.run();
    const base = g.getTransform(), R = base.a * this.k, VW = this.VW, VH = this.VH, slow = Math.min(dt, 0.05);
    const keep = (): void => g.setTransform(base);
    g.save();
    g.scale(this.k, this.k);
    for (const L of this.lights) { const kk = m ? 0.55 + 0.45 * Math.sin(t * L.sp + L.ph) : 0.7; blob(g, L.x * VW + (m ? Math.sin(t * 0.2 + L.ph) * 14 : 0), L.y * VH, L.r, "rgba(255,205,225,0.6)", 0.1 * kk); }
    this.gusts = this.gusts.filter((gu) => t - gu.t0 < 3.2);
    const sway = m ? Math.sin(t * 0.7) * 0.022 + Math.sin(t * 1.9) * 0.008 + (this.shake > 0 ? Math.sin(t * 28) * 0.03 * Math.min(1, this.shake) : 0) : 0;
    this.shake = Math.max(0, this.shake - dt * 1.4);
    if (!this.branchCv) this.bakeBranch();
    const BW = SakuraScene.BW, BH = SakuraScene.BH;
    // branch shadow on the lane, then (below) the branch itself, both rotated about the corner anchor
    g.save(); g.translate(VW - 36, 58); g.rotate(sway * 1.4); g.drawImage(this.shadowCv!, -(BW - 6), -8, BW, BH); g.restore();
    g.restore();
    // petals on the lane: the resting ones are ONE cached bitmap, only moving petals are drawn one by one
    const ratio = base.a, cw = Math.ceil(this.w * ratio), ch = Math.ceil(this.h * ratio);
    this.frames++;
    if (!this.restCv || this.restKey !== `${cw}x${ch}@${ratio}` || (this.restDirty && this.frames % 3 === 0)) this.rebuildRest(cw, ch, ratio);
    g.setTransform(base);
    g.drawImage(this.restCv!, 0, 0, this.w, this.h);
    const rg = this.restCv!.getContext("2d")!;
    for (const p of this.floor) {
      if (!p.live && !p.v) {
        if (!m) continue;
        const w = this.windAt(p.x, t);
        if (Math.abs(w) <= 38) continue;
        this.wake(p);
      }
      if (p.v) {
        p.live = true;
        const q = (t - p.v.t0) / p.v.dur;
        if (q >= 1) { const th = p.v.th0 + TAU * 1.1; p.x = p.v.cx + Math.cos(th) * p.v.re; p.y = p.v.cy + Math.sin(th) * p.v.re * 0.7; p.vx = Math.cos(th) * 34 + Math.cos(th + 1.57) * 18; p.vy = Math.sin(th) * 24 + Math.sin(th + 1.57) * 12; p.v = null; }
        else { const e = ease(q), th = p.v.th0 + TAU * 1.1 * e, rr = q < 0.38 ? p.v.r0 * (1 - 0.35 * (q / 0.38)) : p.v.r0 * 0.65 + (p.v.re - p.v.r0 * 0.65) * ease((q - 0.38) / 0.62), lift = Math.sin(q * Math.PI) * p.v.lift; drawPetal(g, R, p.v.cx + Math.cos(th) * rr, p.v.cy + Math.sin(th) * rr * 0.7 - lift, p.s * (1 + 0.5 * Math.sin(q * Math.PI)), p.a + th * 1.4, Math.cos(q * 14), 0.95, p.c); continue; }
      }
      const w = this.windAt(p.x, t);
      if (Math.abs(w) > 38) { p.vx += w * 1.9 * slow; p.vy += (Math.sin(p.x * 0.05 + t) * 16 + 10) * slow; p.a += w * 0.012 * slow; }
      const f = Math.exp(-slow * 3); p.vx *= f; p.vy *= f; p.x += p.vx * slow; p.y += p.vy * slow;
      if (p.x < -10) p.x = VW + 8; else if (p.x > VW + 10) p.x = -8;
      p.y = clamp(p.y, -8, VH + 8);
      if (Math.abs(p.vx) + Math.abs(p.vy) < 0.6 && Math.abs(w) <= 38) {
        // settled: stamp it into the resting bitmap where it lies
        p.vx = p.vy = 0; p.live = false;
        rg.setTransform(1, 0, 0, 1, 0, 0); this.stamp(rg, R, p); rg.globalAlpha = 1;
        continue;
      }
      drawPetal(g, R, p.x, p.y, p.s, p.a, 0.72, 0.96, p.c);
    }
    keep();
    g.globalAlpha = 1;
    g.save(); g.scale(this.k, this.k);
    // blossoms opened by landings
    this.blooms = this.blooms.filter((b) => t - b.t0 < b.life);
    for (const b of this.blooms) {
      const a = t - b.t0, op = ease(clamp(a / 0.55, 0, 1)), fade = clamp((b.life - a) / 0.9, 0, 1);
      g.globalAlpha = fade; flowerAt(g, b.x, b.y, b.s * 1.5, op, a * 0.15, "#fff6f8"); g.globalAlpha = 1;
      if (!b.done && a > b.life - 0.9) { b.done = true; for (let i = 0; i < 6; i++) this.floor.push({ live: true, x: b.x, y: b.y, a: this.r() * TAU, s: 4.4 + this.r() * 2, c: Math.floor(this.r() * 4), vx: (this.r() - 0.5) * 220, vy: (this.r() - 0.5) * 160, v: null }); }
    }
    g.restore();
    if (this.floor.length > 220) { this.floor.splice(0, this.floor.length - 220); this.restDirty = true; }
    // falling petals
    if (m) {
      const rate = (2.2 + (2 * Math.max(0, -this.windAt(VW * 0.8, t) - 20)) / 20) * Math.min(1, this.budget * this.quality.particles);
      this.spawn += slow * rate;
      while (this.spawn > 1 && this.fall.length < 90) { this.spawn -= 1; this.fall.push(this.newFall(false)); }
      this.fall = this.fall.filter((p) => {
        p.ph += slow * 2.1; p.fl += slow * 3.4; const w = this.windAt(p.x, t);
        p.x += (w * 0.9 * p.fast + Math.sin(p.ph) * 18) * slow; p.y += (20 + 12 * Math.abs(Math.sin(p.ph * 0.7)) + 14 * p.fast) * slow; p.rot += Math.sin(p.ph) * slow * 2;
        if (p.y >= p.ty || p.x < -20) { if (p.x > -10 && this.floor.length < 220) { const np: Floor = { x: p.x, y: p.y, a: p.rot, s: p.s, c: p.c, vx: 0, vy: 0, v: null }; this.floor.push(np); const rc = this.restCv?.getContext("2d"); if (rc) { rc.setTransform(1, 0, 0, 1, 0, 0); this.stamp(rc, ratio * this.k, np); rc.globalAlpha = 1; } } return false; }
        drawPetal(g, R, p.x, p.y, p.s * 1.05, p.rot, Math.cos(p.fl), 0.95, p.c);
        return true;
      });
      keep();
      g.globalAlpha = 1;
    }
    // the branch, lit, in the corner
    g.save(); g.scale(this.k, this.k); g.translate(VW - 36, 2); g.rotate(sway); g.drawImage(this.branchCv!, -(BW - 6), -8, BW, BH); g.restore();
    this.lastPaint = t;
  }
}
void glow;
