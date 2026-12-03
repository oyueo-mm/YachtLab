import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, fit, mk, now, rng, Queue } from "./kit";

/**
 * 화산 (board.volcano), BOARD-ART-1: the shipped obsidian floor, crack lava, collision heat and eruptions
 * (VOLCANO-FX-2 / DESIGN-3, `Volcano` in board-scene.ts) are kept as they are and run underneath. This layer adds
 *  Lv.1  a lava river along the bottom edge with a drifting crust, a basalt bank and the glow it throws on the floor;
 *  Lv.2  the crust plates drift with the flow and the river breathes (the inner scene is the Lv.2 of before);
 *  Lv.3  a hard hit opens a vent (crater, spurt, lava bombs that cool into dark rock) and surges the river; big combos
 *        break the crust and chain eruptions.
 */
type Plate = { x: number; y: number; a: number; va: number; shape: number; vx: number; temp: number; sp: number };
type PlateSpr = { cold: HTMLCanvasElement; hot: HTMLCanvasElement; w: number; h: number };
const RH = 84;
type Vent = { x: number; y: number; t0: number; s: number; splat?: boolean };
type Bomb = { x: number; y: number; z: number; vx: number; vy: number; vz: number; t0: number };
type Surge = { x: number; t0: number; k: number };

export class VolcanoPlus implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  calmReactions = false;
  private _level = 3;
  private w = 640; private h = 400; private k = 1; private VW = 640; private VH = 400;
  private r = rng(61);
  private plates: Plate[] = [];
  private vents: Vent[] = [];
  private bombs: Bomb[] = [];
  private surges: Surge[] = [];
  private ash: { x: number; y: number; vx: number; vy: number; s: number; t0: number }[] = [];
  private blobs: { x: number; y: number; r: number; ph: number }[] = [];
  private q = new Queue();
  onStir?: () => void;
  constructor(readonly inner: Scene, private budget: number) {
    this.inner.onStir = () => this.onStir?.();
  }
  get level() { return this._level; }
  set level(v: number) { this._level = v; this.inner.level = v; }
  get lv2Hits() { return true; }
  private moving() { return this._level >= 2; }
  layout(w: number, h: number) {
    this.w = w; this.h = h; this.k = fit(w, h); this.VW = w / this.k; this.VH = h / this.k;
    this.inner.layout(w, h);
    const r = rng(61);
    this.plates = Array.from({ length: 18 }, () => this.newPlate(r() * (this.VW + 80) - 40, r));
    this.blobs = Array.from({ length: 8 }, () => ({ x: r() * this.VW, y: this.VH - 50 + r() * 46, r: 18 + r() * 26, ph: r() * 6 }));
  }
  private newPlate(x: number, r: () => number): Plate {
    return { x, y: this.VH - 8 - r() * 46, a: r() * TAU, va: (r() - 0.5) * 0.25, shape: Math.floor(r() * 6), vx: 0, temp: 0, sp: 0.8 + r() * 0.5 };
  }
  private plates_: PlateSpr[] | null = null;
  /** Six crust-plate shapes, drawn once (cold: dark rock with a glowing seam; hot: the white-hot underside, added on top). */
  private plateSprites() {
    if (this.plates_) return this.plates_;
    const r = rng(91), out: PlateSpr[] = [];
    for (let i = 0; i < 6; i++) {
      const n = 5 + Math.floor(r() * 3), rad = 9 + r() * 15, pts: number[][] = [];
      for (let k = 0; k < n; k++) { const a = (k / n) * TAU; pts.push([Math.cos(a) * rad * (0.75 + r() * 0.4), Math.sin(a) * rad * 0.62 * (0.75 + r() * 0.4)]); }
      const w = Math.ceil(rad * 2.6), h = Math.ceil(rad * 1.9), S = 2;
      const mkc = (hot: boolean) => {
        const c = mk(w * S, h * S), g = c.getContext("2d")!;
        g.scale(S, S); g.translate(w / 2, h / 2); g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
        if (hot) { g.fillStyle = "rgb(255,150,40)"; g.fill(); } else { g.fillStyle = "#1b0d0a"; g.fill(); g.strokeStyle = "rgba(255,120,50,.6)"; g.lineWidth = 1.6; g.stroke(); }
        return c;
      };
      out.push({ cold: mkc(false), hot: mkc(true), w, h });
    }
    return (this.plates_ = out);
  }
  private glowSpr_: HTMLCanvasElement | null = null;
  private glowSpr() {
    if (this.glowSpr_) return this.glowSpr_;
    const c = mk(4, 190), g = c.getContext("2d")!, gl = g.createLinearGradient(0, 0, 0, 190);
    gl.addColorStop(0, "rgba(255,90,20,0)"); gl.addColorStop(1, "rgba(255,110,30,.34)"); g.fillStyle = gl; g.fillRect(0, 0, 4, 190);
    return (this.glowSpr_ = c);
  }
  private river_: { cv: HTMLCanvasElement; vw: number; vh: number } | null = null;
  /** The river body (lava gradient, bank, glowing rim) drawn once per tray size. */
  private riverCv() {
    if (this.river_ && this.river_.vw === this.VW && this.river_.vh === this.VH) return this.river_.cv;
    const S = 1.5, w = Math.ceil((this.VW + 10) * S), h = Math.ceil((RH + 5) * S), c = mk(w, h), g = c.getContext("2d")!;
    g.scale(S, S); g.translate(5, RH - this.VH);
    g.beginPath(); g.moveTo(-5, this.VH + 5);
    for (let x = -5; x <= this.VW + 5; x += 8) g.lineTo(x, this.edgeY(x, 0));
    g.lineTo(this.VW + 5, this.VH + 5); g.closePath();
    const lg = g.createLinearGradient(0, this.VH - 70, 0, this.VH); lg.addColorStop(0, "#3a0e05"); lg.addColorStop(0.3, "#a82a0a"); lg.addColorStop(0.7, "#ee5a14"); lg.addColorStop(1, "#ff9a3a");
    g.fillStyle = lg; g.fill();
    g.strokeStyle = "rgba(255,150,70,.65)"; g.lineWidth = 1.5; g.beginPath();
    for (let x = -5; x <= this.VW + 5; x += 8) { const y = this.edgeY(x, 0); if (x < -4) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke();
    g.strokeStyle = "rgba(8,3,3,.85)"; g.lineWidth = 3; g.beginPath();
    for (let x = -5; x <= this.VW + 5; x += 8) { const y = this.edgeY(x, 0) - 2.5; if (x < -4) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke();
    this.river_ = { cv: c, vw: this.VW, vh: this.VH };
    return c;
  }
  private edgeY(x: number, t: number) { return this.VH - 62 + Math.sin(x * 0.021 + 1) * 7 + Math.sin(x * 0.053) * 3 + 0 * t; }
  roll() { this.inner.roll?.(); }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (!this.moving()) return;
    this.inner.hit(x, y, s, kind);
    if (this._level < 3) return;
    const vx = x / this.k, vy = y / this.k;
    this.vent(vx, vy, clamp(s, 0.4, 1.3), kind === "land");
    this.surge(vx, 0.5 + s / 3);
  }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (!this.moving()) return;
    this.inner.big?.(kind);
    if (this._level < 3) return;
    const VW = this.VW, VH = this.VH;
    if (kind === "small" || kind === "bonus") return;
    if (kind === "straight") for (let i = 0; i < 6; i++) this.q.add(i * 0.11, () => this.surge(VW * (i / 5), 1.2));
    else if (kind === "full") { this.surge(VW * 0.1, 1.2); this.surge(VW * 0.9, 1.2); this.q.add(0.33, () => this.surge(VW * 0.5, 1.5)); }
    else {
      for (let i = 0; i < 5; i++) this.q.add(i * (kind === "win" ? 0.16 : 0.12), () => { const x = VW * (0.12 + i * 0.19); this.surge(x, 1.4); this.vent(x, VH - 30, 1.2, true); });
      if (kind === "win") { const c = now(); for (let i = 0; i < Math.round(80 * Math.min(1, this.budget)); i++) this.ash.push({ x: this.r() * VW, y: -this.r() * 200, vx: (this.r() - 0.5) * 20, vy: 22 + this.r() * 36, s: 1 + this.r() * 2, t0: c + this.r() * 1.5 }); }
    }
  }
  private vent(x: number, y: number, s: number, strong: boolean) {
    const t = now();
    this.vents.push({ x, y, t0: t, s });
    const n = strong ? 2 + Math.floor(s * 2) : Math.floor(s * 1.6);
    for (let i = 0; i < n; i++) { const a = this.r() * TAU, sp = 40 + this.r() * 90 * s; this.bombs.push({ x, y, z: 4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6, vz: 110 + this.r() * 160 * s, t0: t }); }
    if (this.vents.length > 22) this.vents.shift();
    if (this.bombs.length > 60) this.bombs.splice(0, 20);
  }
  private surge(x: number, k: number) {
    this.surges.push({ x, t0: now(), k });
    for (const p of this.plates) { const dx = p.x - x; if (Math.abs(dx) < 160) { p.vx += Math.sign(dx || 1) * 60 * k * (1 - Math.abs(dx) / 160); p.temp = Math.max(p.temp, 0.8 * k * (1 - Math.abs(dx) / 200)); p.va += (this.r() - 0.5) * 2 * k; } }
  }
  busy() { return this.inner.busy() || this.vents.length > 0 || this.bombs.length > 0 || this.surges.length > 0 || this.ash.length > 0 || this.q.pending; }
  ambient(g: CanvasRenderingContext2D, t0: number, dt: number) {
    const t = now(), m = this.moving(), slow = Math.min(dt, 0.05);
    this.q.run();
    this.inner.clock = this.clock; this.inner.quality = this.quality;
    g.save(); g.scale(this.k, this.k);
    const VW = this.VW, VH = this.VH;
    // glow thrown on the floor above the river (cached vertical gradient, stretched)
    const pulse = m ? 0.8 + 0.2 * Math.sin(t * 1.3) : 0.9;
    g.globalAlpha = pulse; g.drawImage(this.glowSpr(), 0, VH - 190, VW, 190); g.globalAlpha = 1;
    // river body (cached: lava, bank, rim) + a few moving heat patches + the crust plates
    const rc = this.riverCv();
    g.drawImage(rc, -5, VH - RH, VW + 10, RH + 5);
    for (const b of this.blobs) { const kk = m ? 0.5 + 0.5 * Math.sin(t * 0.7 + b.ph) : 0.7, bx = ((b.x + (m ? t * 12 : 0)) % (VW + 80)) - 40; blob(g, bx, b.y, b.r * 0.8, "rgba(255,190,90,0.8)", 0.2 * kk); }
    const base = g.getTransform(), R = base.a, spr = this.plateSprites();
    for (const p of this.plates) {
      if (m) { p.vx *= Math.exp(-slow * 1.4); p.x += (13 * p.sp + p.vx) * slow; p.a += p.va * slow; p.va *= Math.exp(-slow * 0.5); p.temp = Math.max(0, p.temp - slow * 0.7); if (p.x > VW + 40) { p.x = -40; p.y = VH - 8 - this.r() * 46; } else if (p.x < -60) p.x = VW + 40; }
      const cs = Math.cos(p.a) * R, sn = Math.sin(p.a) * R, e = spr[p.shape];
      g.setTransform(cs, sn, -sn, cs, p.x * R, p.y * R);
      g.drawImage(e.cold, -e.w / 2, -e.h / 2, e.w, e.h);
      if (p.temp > 0.05) { g.globalCompositeOperation = "lighter"; g.globalAlpha = Math.min(1, p.temp); g.drawImage(e.hot, -e.w / 2, -e.h / 2, e.w, e.h); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; }
    }
    g.setTransform(base);
    g.restore();
    // the shipped scene (lava beads, embers, ash, collision heat, cracks), drawn in tray px as before
    if (m) this.inner.ambient(g, t0, dt);
    g.save(); g.scale(this.k, this.k);
    this.surges = this.surges.filter((s) => t - s.t0 < 1.4);
    for (const s of this.surges) { const a = t - s.t0, kk = Math.sin(clamp(a / 1.4, 0, 1) * Math.PI) * s.k; g.globalCompositeOperation = "lighter"; blob(g, s.x, VH - 24, 70 + a * 120, "rgba(255,150,50,0.9)", 0.35 * kk); g.globalCompositeOperation = "source-over"; }
    this.vents = this.vents.filter((v) => t - v.t0 < 4.2);
    for (const v of this.vents) {
      const a = t - v.t0, hotk = clamp(1 - a / 2.4, 0, 1), R = (v.splat ? 4 : 7 + v.s * 7) * (0.6 + 0.4 * Math.min(1, a * 4));
      g.save(); g.translate(v.x, v.y); g.scale(1, 0.72);
      g.globalAlpha = clamp((4.2 - a) / 1.4, 0, 1) * (v.splat ? 0.35 : 0.6); g.fillStyle = "#0c0504"; g.beginPath(); g.arc(0, 0, R * (v.splat ? 0.8 : 1.15), 0, TAU); g.fill();
      g.globalAlpha = 1; g.globalCompositeOperation = "lighter";
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, R * 1.2); gr.addColorStop(0, `rgba(255,240,190,${hotk})`); gr.addColorStop(0.5, `rgba(255,110,30,${0.8 * hotk})`); gr.addColorStop(1, "rgba(255,60,10,0)");
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, R * 1.5, 0, TAU); g.fill(); g.restore(); g.globalCompositeOperation = "source-over";
    }
    this.bombs = this.bombs.filter((b) => {
      if (t - b.t0 < 0) return true; b.vz -= 420 * slow; b.z += b.vz * slow; b.x += b.vx * slow; b.y += b.vy * slow;
      if (b.z <= 0) { this.vents.push({ x: b.x, y: b.y, t0: t, s: 0.05, splat: true }); return false; }
      g.globalCompositeOperation = "lighter"; blob(g, b.x, b.y - b.z * 0.6, 7, "rgba(255,170,70,0.95)", 0.9); blob(g, b.x, b.y - b.z * 0.6, 3, "rgba(255,240,200,0.95)", 1); g.globalCompositeOperation = "source-over"; return true;
    });
    this.ash = this.ash.filter((p) => { if (t - p.t0 < 0) return true; p.x += p.vx * slow; p.y += p.vy * slow; g.fillStyle = "rgba(60,40,36,.55)"; g.fillRect(p.x, p.y, p.s, p.s); return p.y < VH + 6; });
    g.restore();
  }
}
