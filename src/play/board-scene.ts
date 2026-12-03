/**
 * Board scenes (A1, 2026-11-27): what every board does at Lv.2 and Lv.3, drawn procedurally on ONE
 * canvas inside the tray, under the dice (never over pips, buttons or the score sheet).
 *
 *  Lv.1  the board's own surface and material (CSS) — not drawn here.
 *  Lv.2  `ambient`: the environment keeps moving while nobody rolls (wind in the grass, swinging lamp,
 *        flowing lava, circuit pulses …). Each board has its own motion, not a recoloured one.
 *  Lv.3  Lv.2 + `hit`: a local reaction at the real collision point, sized by the real impact strength
 *        (dice-edges per second from the physics; 2.5D sends its planned hits). Many reactions change
 *        the Lv.2 environment itself (grass flattens and springs back, settled petals scatter, marble
 *        veins light up from the hit, stars are lensed by a gravity wave).
 *
 * Presentation only: reads the cosmetic event bus, never dice values, physics, scores or the AI.
 * Cost: soft lights are cached sprites (no gradient per frame), ~30 fps ambient / 60 fps only while a
 * reaction runs, paused off screen / hidden tab, scaled by the effect budget (0 = not mounted).
 */
export type HitKind = "impact" | "land";
import { FX_TIERS, type FxTierParams } from "../fx-quality";
export type Scene = {
  /** Adaptive quality in force (set by the layer). Scenes drop only decorative halos with it. */
  quality: FxTierParams;
  /** Frame time (performance.now ms) set by the layer before `ambient` — read once, not per blade. */
  clock: number;
  /** Reactions that move slowly (springs, ripples of light) do not need 60 fps redraws. */
  calmReactions?: boolean;
  /** Environment-only frame interval override (ms) for slow ambient scenes (66 = 15 fps). */
  envMs?: number;
  /** Called on (re)layout with the tray size in CSS px. */
  layout(w: number, h: number): void;
  /** Lv.2 environment, every ambient frame. `t` seconds since start, `dt` seconds since last frame. */
  ambient(g: CanvasRenderingContext2D, t: number, dt: number): void;
  /** Lv.3 reaction at (x, y); `s` = strength 0.25 … 1.3 (≈ impact speed / 14). */
  hit(x: number, y: number, s: number, kind: HitKind): void;
  /** Big moments (large straight / yacht / win): the scene answers across the board. */
  big?(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win"): void;
  roll?(): void;
  /** A die was kept (x, y in tray px, when the dice table reports where). */
  hold?(x: number, y: number): void;
  /** Board level in force (set by the layer). */
  level?: number;
  /** The scene also wants dice movement and collisions at Lv.2 (drawn as environment, not Lv.3 reactions). */
  lv2Hits?: boolean;
  /** True while a Lv.3 reaction is still animating (the layer then draws at full rate). */
  busy(): boolean;
  /** The scene's "the whole bed is stirred" state is shown by a CSS layer (compositor), not by the canvas: the layer sets this. */
  onStir?: () => void;
};
type Thing = { x: number; y: number; t0: number; life: number; s: number; k: string; seed: number; data?: number[][] };

/* ------------------------------------------------------------------ helpers ------------------------------------------------------------------ */

import { glowSprite } from "../dice3d/fx-canvas";
import { volcanoBake } from "./volcano-bake";
import { SakuraScene } from "./board-art/sakura";
import { DeepScene } from "./board-art/deep";
import { VolcanoPlus } from "./board-art/volcano-plus";
export { glowSprite };
function soft(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number, rx = r) {
  if (alpha <= 0.003 || r <= 0) return;
  g.globalAlpha = Math.min(1, alpha);
  g.drawImage(glowSprite(color), x - rx, y - r, rx * 2, r * 2);
}
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const now = () => performance.now();

/** Base with a list of timed things (reactions) and the board size. */
abstract class Base implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  calmReactions = false;
  w = 1;
  h = 1;
  things: Thing[] = [];
  protected r = rng(97);
  constructor(protected budget: number) {}
  layout(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.build();
  }
  protected build() {}
  abstract ambient(g: CanvasRenderingContext2D, t: number, dt: number): void;
  hit(x: number, y: number, s: number, kind: HitKind) {
    this.react(x, y, s, kind);
  }
  protected abstract react(x: number, y: number, s: number, kind: HitKind): void;
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (kind === "bonus") {
      // Upper bonus (FX-2 §5.1): six answers climbing the board, one per upper row (aces → sixes),
      // then a last one at the top — each board in its own reaction.
      for (let i = 0; i < 6; i++) setTimeout(() => this.react(this.w * (0.3 + 0.08 * i), this.h * (0.85 - 0.12 * i), 0.55 + 0.08 * i, "land"), i * 90);
      setTimeout(() => this.react(this.w * 0.5, this.h * 0.18, 1.1, "land"), 620);
      return;
    }
    if (kind === "small") {
      // Small straight (FX-2, level 2): a short, low sweep of four answers along the bottom edge — the
      // lightest combo reaction (no centre flare).
      for (let i = 0; i < 4; i++) setTimeout(() => this.react(this.w * (0.22 + 0.19 * i), this.h * 0.72, 0.45, "land"), i * 70);
      return;
    }
    if (kind === "full") {
      // Full house (NEXT-2 §5): the triple's side and the pair's side answer, then the two meet in the middle
      // — each board in its own reaction (lava flows, light bands, ripples…), softer than a straight.
      this.react(this.w * 0.26, this.h * 0.5, 0.75, "land");
      this.react(this.w * 0.74, this.h * 0.5, 0.6, "land");
      setTimeout(() => this.react(this.w * 0.5, this.h * 0.5, 0.95, "land"), 280);
      return;
    }
    const n = kind === "straight" ? 3 : 5;
    for (let i = 0; i < n; i++) this.react(this.w * (0.15 + (0.7 * i) / (n - 1)), this.h * (0.4 + 0.22 * Math.sin(i * 2.1)), 1.2, "land");
  }
  protected add(k: string, x: number, y: number, life: number, s: number, data?: number[][]) {
    if (this.things.length > 48) this.things.shift();
    this.things.push({ k, x, y, t0: now(), life, s, seed: (this.r() * 1e9) | 0, data });
  }
  /** Draw the live things with `draw(thing, age, k01)`; drops finished ones. */
  protected each(fn: (t: Thing, age: number, k: number) => void) {
    const n = now();
    this.things = this.things.filter((t) => (n - t.t0) / 1000 < t.life);
    for (const t of this.things) {
      const age = (n - t.t0) / 1000;
      fn(t, age, age / t.life);
    }
  }
  busy() {
    return this.things.length > 0;
  }
}

/* --------------------------------------------------------- shared reactions ----------------------------------------------------------- */

function drawRipple(g: CanvasRenderingContext2D, t: Thing, age: number, color: string, rings: number, speed: number, width = 1.4, squash = 0.78) {
  g.strokeStyle = color;
  for (let i = 0; i < rings; i++) {
    const a = age - i * 0.14;
    if (a <= 0) continue;
    const r = 4 + a * speed * (0.6 + 0.5 * t.s);
    const fade = clamp(1 - a / (t.life - i * 0.14), 0, 1);
    g.globalAlpha = 0.65 * fade * fade * Math.min(1, t.s + 0.3);
    g.lineWidth = width * (1 - a / t.life) + 0.4;
    g.beginPath();
    g.ellipse(t.x, t.y, r, r * squash, 0, 0, Math.PI * 2);
    g.stroke();
  }
}
function jagged(r: () => number, x: number, y: number, a: number, len: number, steps: number, wobble: number) {
  const pts: number[] = [x, y];
  let px = x, py = y;
  for (let i = 1; i <= steps; i++) {
    a += (r() - 0.5) * wobble;
    px += (Math.cos(a) * len) / steps;
    py += (Math.sin(a) * len) / steps;
    pts.push(px, py);
  }
  return pts;
}
/** Stroke several polylines in one call (one path, one stroke) — a stroke per line costs a raster pass each. */
function strokeAll(g: CanvasRenderingContext2D, lines: number[][], upto = 1) {
  g.beginPath();
  for (const pts of lines) {
    const n = Math.max(2, Math.floor((pts.length / 2) * upto));
    g.moveTo(pts[0], pts[1]);
    for (let i = 1; i < n; i++) g.lineTo(pts[i * 2], pts[i * 2 + 1]);
  }
  g.stroke();
}
function strokePts(g: CanvasRenderingContext2D, pts: number[], upto = 1) {
  const n = Math.max(2, Math.floor((pts.length / 2) * upto));
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 1; i < n; i++) g.lineTo(pts[i * 2], pts[i * 2 + 1]);
  g.stroke();
}

/* ======================================================================================================================================= */
/* felts: lamp pools; Lv.3 dents the nap and disturbs the light                                                                             */
/* ======================================================================================================================================= */
type FeltStyle = "pendant" | "candle" | "bar" | "spots" | "blinds";
class Felt extends Base {
  private swing = 0.25;
  private kick = 0;
  private motes: number[][] = [];
  constructor(budget: number, private style: FeltStyle, private light: string, private dent: string) {
    super(budget);
  }
  protected build() {
    const r = rng(11);
    this.motes = Array.from({ length: Math.round(22 * this.budget) + 6 }, () => [r() * this.w, r() * this.h, r() * 6.28, 0.6 + r()]);
  }
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const { w, h } = this;
    this.kick *= Math.exp(-dt * 1.4);
    const amp = this.swing + this.kick;
    let lx = w / 2, ly = h * 0.45;
    if (this.style === "pendant") {
      // a lamp on a cord: its light pool swings like a pendulum (strong hits make it swing harder)
      lx = w / 2 + Math.sin(t * 1.15) * w * 0.16 * amp * 2.2;
      ly = h * 0.42 + Math.cos(t * 2.3) * h * 0.02;
      soft(g, lx, ly, h * 0.6, this.light, 0.26, h * 0.75);
      soft(g, lx, ly, h * 0.25, "#ffffff", 0.08);
    } else if (this.style === "candle") {
      for (const [i, px] of [0.3, 0.72].entries()) {
        const f = 0.75 + 0.25 * Math.sin(t * 9 + i * 3) * Math.sin(t * 4.3 + i) + this.kick * Math.sin(t * 31 + i);
        soft(g, w * px, h * 0.38, h * (0.45 + 0.05 * f), this.light, 0.22 * f);
      }
    } else if (this.style === "bar") {
      // a long billiard bar light, breathing; a slow highlight runs along the cloth
      const breathe = 0.85 + 0.15 * Math.sin(t * 0.8);
      soft(g, w / 2, h * 0.45, h * 0.42, this.light, 0.22 * breathe, w * 0.55);
      const x = ((t * 0.08) % 1.4) * w - w * 0.2;
      soft(g, x, h * 0.45, h * 0.35, "#ffffff", 0.05, w * 0.12);
    } else if (this.style === "spots") {
      const cols = [this.light, "#ff9be0", "#9bd2ff"];
      for (let i = 0; i < 3; i++) {
        const x = w * (0.5 + 0.38 * Math.sin(t * (0.21 + i * 0.07) + i * 2.1) + this.kick * 0.1 * Math.sin(t * 7 + i));
        const y = h * (0.5 + 0.34 * Math.cos(t * (0.17 + i * 0.05) + i));
        soft(g, x, y, h * 0.38, cols[i], 0.2);
      }
    } else {
      // window blinds: slanted bars of sun drifting slowly; a passing cloud dims them
      const cloud = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(t * 0.13));
      g.save();
      g.globalCompositeOperation = "lighter";
      g.fillStyle = this.light;
      g.translate(w * 0.5, h * 0.5);
      g.rotate(-0.5);
      const off = ((t * 6) % 34) - 17;
      for (let i = -8; i <= 8; i++) {
        g.globalAlpha = 0.09 * cloud;
        g.fillRect(-w, i * 34 + off, w * 2, 15);
      }
      g.restore();
      lx = w * 0.4;
    }
    // dust motes drifting through the light (brighter inside the pool)
    g.fillStyle = "#ffffff";
    for (const m of this.motes) {
      m[0] += Math.cos(m[2] + t * 0.2) * 4 * dt + this.kick * Math.cos(m[2]) * 30 * dt;
      m[1] += Math.sin(m[2] + t * 0.15) * 3 * dt - 1.5 * dt;
      if (m[1] < -4) m[1] = this.h + 4;
      if (m[0] < -4) m[0] = this.w + 4;
      if (m[0] > this.w + 4) m[0] = -4;
      const inLight = Math.exp(-Math.pow((m[0] - lx) / (w * 0.35), 2));
      g.globalAlpha = (0.12 + 0.45 * inLight) * (0.6 + 0.4 * Math.sin(t * 2 + m[2]));
      g.fillRect(m[0], m[1], m[3] + 0.4, m[3] + 0.4);
    }
    // Lv.3 dents: a pressed mark in the nap that slowly recovers, with a lighter brushed rim
    this.each((d, age, k) => {
      if (d.k !== "dent") return;
      const rec = 1 - k;
      const r = (9 + 13 * d.s) * (1 + 0.15 * Math.min(1, age * 6));
      soft(g, d.x, d.y + 2, r, this.dent, 0.55 * rec * Math.min(1, d.s + 0.2), r * 1.15);
      g.strokeStyle = this.light;
      g.globalAlpha = 0.22 * rec * rec;
      g.lineWidth = 1;
      g.beginPath();
      g.ellipse(d.x, d.y + 2, r * 1.1, r * 0.8, 0, 0, Math.PI * 2);
      g.stroke();
    });
  }
  protected react(x: number, y: number, s: number, kind: HitKind) {
    this.add("dent", x, y, kind === "land" ? 2.4 : 1.2 + s, s);
    // the room answers: lamp swings, candles gutter, spots and motes are pushed
    this.kick = Math.min(1.2, this.kick + 0.12 * s);
    if (s > 0.6) for (const m of this.motes) if (Math.hypot(m[0] - x, m[1] - y) < 70) m[2] = Math.atan2(m[1] - y, m[0] - x);
  }
}

/* ======================================================================================================================================= */
/* water (navy moonlight, ocean shallows, deep sea)                                                                                         */
/* ======================================================================================================================================= */
class Navy extends Base {
  private glints: number[][] = [];
  protected build() {
    const r = rng(5);
    this.glints = Array.from({ length: Math.round(34 * this.budget) + 10 }, () => [r(), r(), r() * 6.28]);
  }
  ambient(g: CanvasRenderingContext2D, t: number) {
    const { w, h } = this;
    soft(g, w * 0.62, -h * 0.1, h * 0.5, "#cfe0ff", 0.12, w * 0.3);
    // moon glitter path: short horizontal glints sparkling on a column of water
    g.fillStyle = "#e6efff";
    const ripples = this.things.filter((x) => x.k === "ripple");
    for (const [u, v, p] of this.glints) {
      const y = v * h, spread = 0.12 + 0.5 * v;
      const x = w * 0.62 + (u - 0.5) * w * spread + Math.sin(t * 0.7 + p) * 6;
      let k = Math.pow(Math.max(0, Math.sin(t * 2.2 + p * 3)), 8);
      for (const r of ripples) {
        const age = (this.clock - r.t0) / 1000, d = Math.hypot(x - r.x, (y - r.y) / 0.78);
        k += Math.max(0, 1 - Math.abs(d - (4 + age * 70 * (0.6 + 0.5 * r.s))) / 10) * (1 - age / r.life);
      }
      if (k < 0.04) continue;
      g.globalAlpha = Math.min(0.85, 0.7 * k);
      g.fillRect(x - 3 - 3 * k, y, 6 + 6 * k, 1.2);
    }
    g.strokeStyle = "#a6c7ff";
    g.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      g.globalAlpha = 0.05;
      g.beginPath();
      const y0 = h * (0.2 + i * 0.22);
      for (let x = 0; x <= w; x += 16) g.lineTo(x, y0 + Math.sin(x / 55 + t * 0.6 + i) * 4);
      g.stroke();
    }
    this.each((r, age) => drawRipple(g, r, age, "#bcd4ff", 1 + Math.round(r.s * 2), 70));
  }
  protected react(x: number, y: number, s: number) {
    this.add("ripple", x, y, 1.4 + s * 0.5, s);
  }
}

class Ocean extends Base {
  private drops: number[][] = [];
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const { w, h } = this;
    // caustic web: two drifting interference grids drawn as bright wavy lines
    g.save();
    g.globalCompositeOperation = "lighter";
    g.strokeStyle = "#8de5f4";
    g.lineWidth = 1.2;
    const local = this.things.filter((x) => x.k === "splash");
    for (let i = 0; i < 7; i++) {
      g.globalAlpha = 0.07;
      g.beginPath();
      const y0 = ((i + 0.5) / 7) * h;
      for (let x = 0; x <= w; x += 10) {
        let y = y0 + Math.sin(x / 34 + t * 1.1 + i * 1.7) * 7 + Math.sin(x / 13 - t * 1.7 + i) * 2.5;
        for (const r of local) {
          const age = (this.clock - r.t0) / 1000, d = Math.hypot(x - r.x, y - r.y), front = age * 90;
          y += Math.sin((d - front) / 6) * 6 * r.s * Math.exp(-Math.abs(d - front) / 20) * (1 - age / r.life);
        }
        g.lineTo(x, y);
      }
      g.stroke();
    }
    for (let i = 0; i < 6; i++) {
      g.globalAlpha = 0.05;
      g.beginPath();
      const x0 = ((i + 0.5) / 6) * w;
      for (let y = 0; y <= h; y += 10) g.lineTo(x0 + Math.sin(y / 30 - t * 0.9 + i * 2.3) * 9, y);
      g.stroke();
    }
    g.restore();
    // splashes: double ripple, foam ring and droplets falling back
    this.each((r, age) => {
      if (r.k !== "splash") return;
      drawRipple(g, r, age, "#c9f6ff", 2 + Math.round(r.s), 80);
      soft(g, r.x, r.y, 10 + 14 * r.s, "#ffffff", 0.25 * (1 - age / 0.4));
    });
    g.fillStyle = "#e6fbff";
    this.drops = this.drops.filter((d) => (d[4] += dt) < d[5]);
    for (const d of this.drops) {
      d[3] += 260 * dt;
      d[0] += d[2] * dt;
      d[1] += d[3] * dt;
      g.globalAlpha = 0.8 * (1 - d[4] / d[5]);
      g.fillRect(d[0], d[1], 1.6, 1.6);
    }
  }
  protected react(x: number, y: number, s: number) {
    this.add("splash", x, y, 1.1 + 0.4 * s, s);
    const n = Math.round(4 + 6 * s * this.budget);
    for (let i = 0; i < n; i++) {
      const a = this.r() * 6.28, v = 30 + 60 * s * this.r();
      this.drops.push([x, y, Math.cos(a) * v, -60 - 80 * s * this.r(), 0, 0.35 + 0.2 * this.r()]);
    }
  }
  busy() {
    return super.busy() || this.drops.length > 0;
  }
}

class Wood extends Base {
  private motes: number[][] = [];
  private embers: number[][] = [];
  private gutter = 0;
  constructor(budget: number, private walnut: boolean) {
    super(budget);
  }
  protected build() {
    const r = rng(31);
    this.motes = Array.from({ length: Math.round(22 * this.budget) + 6 }, () => [r(), r(), r() * 6.28, 0.5 + r()]);
  }
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const { w, h } = this;
    this.gutter *= Math.exp(-dt * 2);
    if (this.walnut) {
      // a candle off the board: warm pool that flickers (gutters on hard hits) and rare embers
      const f = (0.82 + 0.18 * Math.sin(t * 8.3) * Math.sin(t * 3.1)) * (1 - 0.5 * this.gutter * (0.5 + 0.5 * Math.sin(t * 40)));
      soft(g, w * 0.78, h * 0.25, h * 0.75, "#ffb870", 0.24 * f, w * 0.5);
      if (this.r() < 0.03 * this.budget) this.embers.push([w * (0.6 + 0.35 * this.r()), h + 2, 0, 1.8 + this.r()]);
      this.embers = this.embers.filter((e) => (e[2] += dt) < e[3]);
      for (const e of this.embers) {
        e[1] -= 22 * dt;
        e[0] += Math.sin(t * 3 + e[3] * 7) * 8 * dt;
        soft(g, e[0], e[1], 3, "#ffb870", 0.7 * (1 - e[2] / e[3]));
      }
    } else {
      // a slanted sunbeam with dust motes floating inside it; the beam slowly wanders
      const bx = w * (0.38 + 0.08 * Math.sin(t * 0.09));
      g.save();
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = 0.07;
      g.fillStyle = "#ffd9a0";
      g.beginPath();
      g.moveTo(bx - 40, 0);
      g.lineTo(bx + 30, 0);
      g.lineTo(bx + 130, h);
      g.lineTo(bx + 40, h);
      g.fill();
      g.restore();
      g.fillStyle = "#fff0d2";
      for (const m of this.motes) {
        m[0] += Math.cos(m[2] + t * 0.3) * 0.004 * dt * 60 * 0.1 + this.gutter * Math.cos(m[2]) * 0.01;
        m[1] += (Math.sin(m[2] + t * 0.25) * 0.0008 - 0.0004) * 60 * dt;
        if (m[1] < 0) m[1] = 1;
        if (m[0] < 0 || m[0] > 1) m[0] = this.r();
        const x = m[0] * w, y = m[1] * h;
        const beamX = bx - 5 + (y / h) * 85;
        const inBeam = Math.exp(-Math.pow((x - beamX) / 45, 2));
        g.globalAlpha = 0.08 + 0.6 * inBeam;
        g.fillRect(x, y, m[3], m[3]);
      }
    }
    // Lv.3: the knock travels through the grain — elliptical growth-ring waves along the wood
    this.each((d, age, k) => {
      g.strokeStyle = this.walnut ? "#ffcc8a" : "#ffe2b8";
      for (let i = 0; i < 3; i++) {
        const r = 6 + (age * 70 + i * 9) * (0.6 + 0.5 * d.s);
        g.globalAlpha = 0.3 * (1 - k) * (1 - i * 0.25) * Math.min(1, d.s + 0.2);
        g.lineWidth = 1;
        g.beginPath();
        g.ellipse(d.x, d.y, r * 1.7, r * 0.45, 0, 0, Math.PI * 2);
        g.stroke();
      }
      soft(g, d.x, d.y + 3, 10 + 8 * d.s, "#000000", 0.35 * (1 - k));
    });
  }
  protected react(x: number, y: number, s: number) {
    this.add("knock", x, y, 0.9 + 0.3 * s, s);
    this.gutter = Math.min(1, this.gutter + 0.25 * s);
  }
}

class Leather extends Base {
  constructor(budget: number, private tint: string) {
    super(budget);
  }
  ambient(g: CanvasRenderingContext2D, t: number) {
    const { w, h } = this;
    const y = h * (0.5 + 0.42 * Math.sin(t * 0.3));
    soft(g, w / 2, y, 34, this.tint, 0.1, w * 0.7);
    // a glint travelling along the stitched border
    const per = 2 * (w + h) - 32, p = ((t * 70) % per + per) % per;
    const pt = (q: number) => (q < w - 16 ? [8 + q, 8] : q < w + h - 32 ? [w - 8, 8 + q - (w - 16)] : q < 2 * w + h - 48 ? [w - 8 - (q - (w + h - 32)), h - 8] : [8, h - 8 - (q - (2 * w + h - 48))]);
    for (let i = 0; i < 6; i++) {
      const [x, yy] = pt((p - i * 6 + per) % per);
      soft(g, x, yy, 5 - i * 0.5, this.tint, 0.5 * (1 - i / 6));
    }
    this.each((d, age, k) => {
      // pressed leather: a dark dent, and the stitches near the hit light up
      soft(g, d.x, d.y + 2, 12 + 10 * d.s, "#000000", 0.5 * (1 - k), 16 + 12 * d.s);
      g.strokeStyle = this.tint;
      g.setLineDash([4, 4]);
      g.lineWidth = 1.2;
      const edges: [number, number, number, number][] = [[8, 8, w - 8, 8], [w - 8, 8, w - 8, h - 8], [w - 8, h - 8, 8, h - 8], [8, h - 8, 8, 8]];
      for (const [x0, y0, x1, y1] of edges) {
        const cx = clamp(d.x, Math.min(x0, x1), Math.max(x0, x1)), cy = clamp(d.y, Math.min(y0, y1), Math.max(y0, y1));
        const dist = Math.hypot(d.x - cx, d.y - cy);
        const a = (1 - k) * clamp(1 - dist / (80 + 60 * d.s), 0, 1);
        if (a < 0.05) continue;
        const reach = (age * 260 + 30) * d.s;
        g.globalAlpha = 0.8 * a;
        g.beginPath();
        if (y0 === y1) (g.moveTo(clamp(cx - reach, 8, w - 8), y0), g.lineTo(clamp(cx + reach, 8, w - 8), y0));
        else (g.moveTo(x0, clamp(cy - reach, 8, h - 8)), g.lineTo(x0, clamp(cy + reach, 8, h - 8)));
        g.stroke();
      }
      g.setLineDash([]);
    });
  }
  protected react(x: number, y: number, s: number) {
    this.add("press", x, y, 1 + 0.4 * s, s);
  }
}

/** Marble: a vein network; light glides along it (Lv.2) and floods out from a hit along the veins (Lv.3). */
class Marble extends Base {
  private veins: number[][] = [];
  private glow: number[] = [];
  protected build() {
    const r = rng(41);
    this.veins = [];
    for (let i = 0; i < 7; i++) this.veins.push(jagged(r, r() * this.w, r() * this.h, r() * 6.28, 90 + r() * (this.w * 0.6), 14, 0.9));
    this.glow = this.veins.map(() => 0);
  }
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    g.save();
    g.globalCompositeOperation = "lighter";
    g.lineJoin = "round";
    this.veins.forEach((pts, i) => {
      this.glow[i] = Math.max(0, this.glow[i] - dt * 0.8);
      g.strokeStyle = "#e6defb";
      g.lineWidth = 1;
      g.globalAlpha = 0.06 + this.glow[i] * 0.5;
      strokePts(g, pts);
      // a bead of light gliding along each vein
      const n = pts.length / 2, p = ((t * 0.12 + i * 0.37) % 1) * (n - 1), j = Math.floor(p), f = p - j;
      const x = pts[j * 2] + (pts[j * 2 + 2] - pts[j * 2]) * f, y = pts[j * 2 + 1] + (pts[j * 2 + 3] - pts[j * 2 + 1]) * f;
      soft(g, x, y, 10, "#efe8ff", 0.25);
    });
    // Lv.3: from the hit, light runs outward along nearby veins
    this.each((d, age, k) => {
      this.veins.forEach((pts, i) => {
        let best = 1e9, bi = 0;
        for (let j = 0; j < pts.length / 2; j++) {
          const dd = Math.hypot(pts[j * 2] - d.x, pts[j * 2 + 1] - d.y);
          if (dd < best) (best = dd), (bi = j);
        }
        if (best > 60 + 50 * d.s) return;
        const reach = age * 9 * (0.6 + d.s);
        g.strokeStyle = "#ffffff";
        g.lineWidth = 1.6;
        g.globalAlpha = 0.7 * (1 - k) * (1 - best / (60 + 50 * d.s));
        g.beginPath();
        const a = Math.max(0, Math.floor(bi - reach)), b = Math.min(pts.length / 2 - 1, Math.ceil(bi + reach));
        g.moveTo(pts[a * 2], pts[a * 2 + 1]);
        for (let j = a + 1; j <= b; j++) g.lineTo(pts[j * 2], pts[j * 2 + 1]);
        g.stroke();
        this.glow[i] = Math.max(this.glow[i], 0.3 * (1 - k));
      });
      soft(g, d.x, d.y, 14 + 10 * d.s, "#e6defb", 0.3 * (1 - k));
    });
    g.restore();
  }
  protected react(x: number, y: number, s: number) {
    this.add("vein", x, y, 1.3, s);
  }
}

class Gold extends Base {
  ambient(g: CanvasRenderingContext2D, t: number) {
    const { w, h } = this;
    // a reflection band sweeps across; glints pop where it passes
    const p = (t % 6) / 6, x = -w * 0.3 + p * w * 1.6;
    g.save();
    g.globalCompositeOperation = "lighter";
    soft(g, x, h / 2, h * 0.8, "#ffe0a1", 0.12, 50);
    for (let i = 0; i < 12; i++) {
      const gx = ((i * 0.618) % 1) * w, gy = ((i * 0.377 + 0.1) % 1) * h;
      const k = Math.exp(-Math.pow((gx - x) / 40, 2)) + 0.4 * Math.pow(Math.max(0, Math.sin(t * 1.7 + i * 2.2)), 16);
      if (k > 0.05) star(g, gx, gy, 2 + 4 * k, "#fff4c2", 0.8 * k);
    }
    // Lv.3: the surface wobbles like liquid metal — bright and dark rings alternate outwards
    this.each((d, age, k) => {
      for (let i = 0; i < 3; i++) {
        const r = 5 + (age - i * 0.1) * 90 * (0.6 + 0.5 * d.s);
        if (r < 5) continue;
        g.strokeStyle = i % 2 ? "#7a5a10" : "#fff0b3";
        g.globalCompositeOperation = i % 2 ? "source-over" : "lighter";
        g.globalAlpha = 0.5 * (1 - k) * Math.min(1, d.s + 0.3);
        g.lineWidth = 2.2 - i * 0.5;
        g.beginPath();
        g.ellipse(d.x, d.y, r, r * 0.8, 0, 0, Math.PI * 2);
        g.stroke();
      }
      if (age < 0.25) star(g, d.x, d.y, 6 + 10 * d.s, "#ffffff", 1 - age * 4);
    });
    g.restore();
  }
  protected react(x: number, y: number, s: number) {
    this.add("gold", x, y, 0.9 + 0.3 * s, s);
  }
}
function star(g: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, a: number) {
  g.globalAlpha = clamp(a, 0, 1);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y - s);
  g.quadraticCurveTo(x, y, x + s, y);
  g.quadraticCurveTo(x, y, x, y + s);
  g.quadraticCurveTo(x, y, x - s, y);
  g.quadraticCurveTo(x, y, x, y - s);
  g.fill();
}

/* ======================================================================================================================================= */
/* desert, ice, christmas                                                                                                                   */
/* ======================================================================================================================================= */
class Desert extends Base {
  private grains: number[][] = [];
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const { w, h } = this;
    const craters = this.things.filter((x) => x.k === "crater");
    g.strokeStyle = "#ffcd78";
    g.lineWidth = 1.2;
    for (let i = 0; i < 9; i++) {
      g.globalAlpha = 0.1;
      g.beginPath();
      const y0 = ((i + 0.5) / 9) * h;
      for (let x = 0; x <= w; x += 10) {
        let y = y0 + Math.sin(x / 46 - t * 0.35 + i * 0.8) * 6;
        for (const c of craters) {
          const age = (this.clock - c.t0) / 1000, d = Math.hypot(x - c.x, y - c.y), R = 14 + 22 * c.s;
          if (d < R * 1.6) y += ((y - c.y) / (d + 1)) * (R * 1.6 - d) * 0.35 * Math.min(1, age * 6) * (1 - age / c.life);
        }
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // wind streaks of sand
    g.fillStyle = "#ffe2a8";
    for (let i = 0; i < 5; i++) {
      const x = ((t * (90 + i * 20) + i * 170) % (w + 120)) - 60, y = h * ((i * 0.23 + 0.1) % 1);
      g.globalAlpha = 0.12;
      g.fillRect(x, y, 40 + i * 6, 1);
    }
    // heat haze band
    soft(g, w / 2, h * 0.15 + Math.sin(t * 0.5) * 4, 20, "#fff0c2", 0.06, w * 0.6);
    this.each((c, age, k) => {
      if (c.k !== "crater") return;
      const R = (14 + 22 * c.s) * Math.min(1, age * 6);
      soft(g, c.x, c.y + 2, R, "#4a2e10", 0.35 * (1 - k), R * 1.2);
      g.strokeStyle = "#ffe0a8";
      g.globalAlpha = 0.45 * (1 - k);
      g.beginPath();
      g.ellipse(c.x, c.y, R * 1.15, R * 0.85, 0, 0, Math.PI * 2);
      g.stroke();
    });
    g.fillStyle = "#e8b86a";
    this.grains = this.grains.filter((p) => (p[4] += dt) < p[5]);
    for (const p of this.grains) {
      p[3] += 300 * dt;
      p[0] += p[2] * dt;
      p[1] += p[3] * dt;
      g.globalAlpha = 0.9 * (1 - p[4] / p[5]);
      g.fillRect(p[0], p[1], 1.5, 1.5);
    }
  }
  protected react(x: number, y: number, s: number) {
    this.add("crater", x, y, 2.4, s);
    const n = Math.round((6 + 14 * s) * this.budget);
    for (let i = 0; i < n; i++) {
      const a = this.r() * 6.28, v = 30 + 90 * s * this.r();
      this.grains.push([x, y, Math.cos(a) * v, -80 - 120 * s * this.r(), 0, 0.3 + 0.3 * this.r()]);
    }
  }
  busy() {
    return super.busy() || this.grains.length > 0;
  }
}

class Ice extends Base {
  private ferns: number[][][] = [];
  protected build() {
    const r = rng(53);
    // frost ferns rooted on the edges
    this.ferns = Array.from({ length: 8 }, (_, i) => {
      const side = i % 4, u = r();
      const [x, y, a] = side === 0 ? [u * this.w, 0, Math.PI / 2] : side === 1 ? [this.w, u * this.h, Math.PI] : side === 2 ? [u * this.w, this.h, -Math.PI / 2] : [0, u * this.h, 0];
      const trunk = jagged(r, x, y, a + (r() - 0.5) * 0.6, 40 + r() * 50, 6, 0.3);
      const branches: number[][] = [trunk];
      for (let j = 1; j < 6; j++) for (const sgn of [-1, 1]) branches.push(jagged(r, trunk[j * 2], trunk[j * 2 + 1], a + sgn * 0.9, 14 - j, 2, 0.2));
      return branches;
    });
  }
  ambient(g: CanvasRenderingContext2D, t: number) {
    const { w, h } = this;
    g.save();
    g.globalCompositeOperation = "lighter";
    g.strokeStyle = "#dafbff";
    g.lineWidth = 1;
    // ferns breathe: they creep in and recede
    this.ferns.forEach((f, i) => {
      const grow = 0.55 + 0.45 * Math.sin(t * 0.35 + i * 1.7);
      g.globalAlpha = 0.22;
      f.forEach((pts, j) => strokePts(g, pts, j === 0 ? grow : clamp((grow - j * 0.07) * 1.4, 0, 1)));
    });
    // cold mist sliding over the ice
    for (let i = 0; i < 3; i++) soft(g, ((t * 12 + i * w * 0.4) % (w + 160)) - 80, h * (0.3 + i * 0.25), 40, "#e6f9ff", 0.07, 90);
    this.each((d, age, k) => {
      if (d.k === "crack") {
        g.strokeStyle = "#ffffff";
        g.lineWidth = 1;
        g.globalAlpha = 0.7 * (1 - k * k);
        for (const pts of d.data!) strokePts(g, pts, Math.min(1, age * 8));
      } else {
        const grow = Math.min(1, age / 0.7);
        g.strokeStyle = "#dff6ff";
        g.globalAlpha = 0.75 * (1 - k);
        for (const [x0, y0, x1, y1] of d.data!) {
          g.beginPath();
          g.moveTo(x0, y0);
          g.lineTo(x0 + (x1 - x0) * grow, y0 + (y1 - y0) * grow);
          g.stroke();
        }
        soft(g, d.x, d.y, 30 * grow + 4, "#c8f0ff", 0.2 * (1 - k));
      }
    });
    g.restore();
  }
  protected react(x: number, y: number, s: number, kind: HitKind) {
    if (kind === "land") this.add("crystal", x, y, 3, s, dendrite(x, y, 26 + 22 * s));
    // only real hits crack the ice (soft bumps do not); at most 6 live crack stars
    if (kind === "impact" && s > 0.45) {
      const r = rng((x * 7 + y * 3) | 0);
      const n = 2 + Math.round(2 * s);
      if (this.things.filter((t) => t.k === "crack").length >= 6) this.things.splice(this.things.findIndex((t) => t.k === "crack"), 1);
      this.add("crack", x, y, 1.6 + s, s, Array.from({ length: n }, (_, i) => jagged(r, x, y, (i / n) * 6.28 + r(), 14 + 36 * s, 6, 0.8)));
    }
  }
}
function dendrite(x: number, y: number, reach: number) {
  const out: number[][] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    out.push([x, y, x + Math.cos(a) * reach, y + Math.sin(a) * reach]);
    for (let b = 1; b <= 3; b++) {
      const t = b / 4, bx = x + Math.cos(a) * reach * t, by = y + Math.sin(a) * reach * t, bl = reach * (0.32 - t * 0.06);
      for (const s of [-1, 1]) out.push([bx, by, bx + Math.cos(a + (s * Math.PI) / 3) * bl, by + Math.sin(a + (s * Math.PI) / 3) * bl]);
    }
  }
  return out;
}

class Christmas extends Base {
  private flakes: number[][] = [];
  private mounds: number[][] = [];
  private blink = 0;
  protected build() {
    const r = rng(61);
    this.flakes = Array.from({ length: Math.round(40 * this.budget) + 10 }, () => [r() * this.w, r() * this.h, 0.4 + r() * 0.8, r() * 6]);
  }
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const { w } = this;
    this.blink = Math.max(0, this.blink - dt);
    // fairy lights along the top edge, chasing (a hard hit makes them all flash)
    const cols = ["#ffe6a0", "#e05a74", "#7fd3a0", "#9fc7ff"];
    for (let i = 0; i < 14; i++) {
      const x = ((i + 0.5) / 14) * w, y = 6 + Math.sin(i * 0.9) * 2;
      const on = this.blink > 0 ? 1 : 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.4 - i * 0.7));
      soft(g, x, y, 9, cols[i % 4], 0.9 * on);
    }
    // snow in two depths
    g.fillStyle = "#ffffff";
    for (const f of this.flakes) {
      f[1] += 14 * f[2] * dt;
      f[0] += Math.sin(t * 0.8 + f[3]) * 6 * f[2] * dt;
      if (f[1] > this.h + 3) (f[1] = -3), (f[0] = this.r() * w);
      g.globalAlpha = 0.35 + 0.4 * f[2];
      g.beginPath();
      g.arc(f[0], f[1], 0.8 + 1.4 * f[2], 0, 6.28);
      g.fill();
    }
    // Lv.3: snow thrown up, and a small heap left where a die lands (melts slowly)
    this.mounds = this.mounds.filter((m) => (m[3] += dt) < m[4]);
    for (const m of this.mounds) soft(g, m[0], m[1] + 6, m[2], "#ffffff", 0.45 * (1 - m[3] / m[4]), m[2] * 1.5);
    this.each((d, age, k) => {
      g.fillStyle = "#ffffff";
      for (const [vx, vy] of d.data!) {
        g.globalAlpha = 0.9 * (1 - k);
        g.beginPath();
        g.arc(d.x + vx * age, d.y + vy * age + 120 * age * age, 1.4, 0, 6.28);
        g.fill();
      }
    });
  }
  protected react(x: number, y: number, s: number, kind: HitKind) {
    const n = Math.round((5 + 10 * s) * this.budget);
    this.add("puff", x, y, 0.7, s, Array.from({ length: n }, () => [(this.r() - 0.5) * 120 * s, -30 - 80 * s * this.r()]));
    if (kind === "land") this.mounds.push([x, y, 8 + 4 * s, 0, 6]);
    if (s > 0.8) this.blink = 0.25;
  }
  busy() {
    return super.busy() || this.mounds.length > 0;
  }
}

/* ======================================================================================================================================= */
/* space, neon, aurora                                                                                                                      */
/* ======================================================================================================================================= */
class Space extends Base {
  private stars: number[][] = [];
  private meteor = { at: 4, x: 0, y: 0 };
  protected build() {
    const r = rng(71);
    this.stars = Array.from({ length: Math.round(80 * this.budget) + 30 }, () => [r() * this.w, r() * this.h, r() * 6.28, 0.4 + r() * 1.1]);
  }
  ambient(g: CanvasRenderingContext2D, t: number) {
    const { w, h } = this;
    // nebula drifting
    soft(g, w * (0.3 + 0.08 * Math.sin(t * 0.05)), h * 0.4, h * 0.55, "#7d5cff", 0.08, w * 0.35);
    soft(g, w * (0.75 + 0.06 * Math.cos(t * 0.04)), h * 0.65, h * 0.45, "#ff7ad9", 0.05, w * 0.25);
    // stars, lensed outward by gravity waves (Lv.3)
    const waves = this.things.filter((x) => x.k === "wave");
    g.fillStyle = "#ffffff";
    for (const s of this.stars) {
      let x = s[0], y = s[1];
      for (const wv of waves) {
        const age = (this.clock - wv.t0) / 1000, dx = x - wv.x, dy = y - wv.y, d = Math.hypot(dx, dy) + 0.01, front = age * 140;
        const push = 10 * wv.s * Math.exp(-Math.pow((d - front) / 14, 2)) * (1 - age / wv.life);
        x += (dx / d) * push;
        y += (dy / d) * push;
      }
      const tw = 0.4 + 0.6 * Math.max(0, Math.sin(t * (0.8 + s[3]) + s[2]));
      g.globalAlpha = 0.25 + 0.6 * tw * (s[3] / 1.5);
      g.fillRect(x, y, s[3], s[3]);
    }
    // a shooting star now and then
    if (t > this.meteor.at) {
      this.meteor = { at: t + 5 + this.r() * 6, x: this.r() * w, y: this.r() * h * 0.4 };
    }
    const m = 1 - (this.meteor.at - t) / 1.2;
    if (m > 0 && m < 1) {
      const x = this.meteor.x + m * 160, y = this.meteor.y + m * 60;
      g.strokeStyle = "#ffffff";
      g.globalAlpha = 0.7 * (1 - m);
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - 40, y - 15);
      g.stroke();
    }
    this.each((d, age) => d.k === "wave" && drawRipple(g, d, age, "#c6a3ff", 1, 140, 1.2, 1));
  }
  protected react(x: number, y: number, s: number) {
    this.add("wave", x, y, 1.2, s);
  }
}

class Neon extends Base {
  private traces: number[][] = [];
  private nodes: number[][] = [];
  protected build() {
    const r = rng(83), step = 22;
    this.traces = [];
    for (let i = 0; i < 9; i++) {
      let x = Math.round((r() * this.w) / step) * step, y = Math.round((r() * this.h) / step) * step;
      const pts = [x, y];
      for (let j = 0; j < 6; j++) {
        if (j % 2) x += (r() < 0.5 ? -1 : 1) * step * (1 + Math.floor(r() * 3));
        else y += (r() < 0.5 ? -1 : 1) * step * (1 + Math.floor(r() * 2));
        pts.push(x, y);
      }
      this.traces.push(pts);
    }
    this.nodes = this.traces.flatMap((p) => [[p[0], p[1], 0], [p[p.length - 2], p[p.length - 1], 0]]);
  }
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    g.save();
    g.globalCompositeOperation = "lighter";
    g.lineWidth = 1;
    this.traces.forEach((pts, i) => {
      g.strokeStyle = i % 2 ? "#57dcff" : "#ff70d4";
      g.globalAlpha = 0.12;
      strokePts(g, pts);
      // a pulse running along the trace
      const len = pts.length / 2 - 1, p = ((t * 0.35 + i * 0.29) % 1) * len, j = Math.floor(p), f = p - j;
      const x = pts[j * 2] + (pts[j * 2 + 2] - pts[j * 2]) * f, y = pts[j * 2 + 1] + (pts[j * 2 + 3] - pts[j * 2 + 1]) * f;
      soft(g, x, y, 7, i % 2 ? "#57dcff" : "#ff70d4", 0.8);
    });
    for (const n of this.nodes) {
      n[2] = Math.max(0, n[2] - dt * 1.5);
      soft(g, n[0], n[1], 4 + 8 * n[2], "#ffc4f0", 0.25 + 0.7 * n[2]);
    }
    // Lv.3: an electromagnetic square wave from the hit; nodes it passes flash
    this.each((d, age, k) => {
      for (let i = 0; i < 2; i++) {
        const r = 6 + (age - i * 0.12) * 150 * (0.6 + 0.5 * d.s);
        if (r < 6) continue;
        g.strokeStyle = i ? "#57dcff" : "#ff70d4";
        g.globalAlpha = 0.7 * (1 - k) * Math.min(1, d.s + 0.3);
        g.lineWidth = 1.5;
        g.strokeRect(d.x - r, d.y - r * 0.8, r * 2, r * 1.6);
        for (const n of this.nodes) if (Math.abs(Math.max(Math.abs(n[0] - d.x), Math.abs(n[1] - d.y) / 0.8) - r) < 6) n[2] = Math.max(n[2], d.s);
      }
    });
    g.restore();
  }
  protected react(x: number, y: number, s: number) {
    this.add("em", x, y, 0.9, s);
  }
}

class Aurora extends Base {
  ambient(g: CanvasRenderingContext2D, t: number) {
    const { w, h } = this;
    const bends = this.things;
    g.save();
    g.globalCompositeOperation = "lighter";
    // curtains made of vertical rays whose brightness travels sideways; hits bend them toward the hit
    for (let c = 0; c < 3; c++) {
      const hue = 150 + c * 45 + Math.sin(t * 0.1 + c) * 20;
      g.fillStyle = `hsl(${hue} 85% 62%)`;
      for (let x = 0; x < w; x += 7) {
        let bx = x;
        for (const b of bends) {
          const age = (this.clock - b.t0) / 1000, d = x - b.x;
          bx -= d * 0.25 * b.s * Math.exp(-Math.abs(d) / 60) * Math.sin(Math.min(1, age * 3) * Math.PI) * (1 - age / b.life);
        }
        const top = h * (0.08 + c * 0.1) + Math.sin(x / 60 + t * 0.5 + c) * 14;
        const k = 0.5 + 0.5 * Math.sin(x / 30 - t * (0.9 + c * 0.3) + c * 2);
        g.globalAlpha = 0.035 + 0.06 * k;
        g.fillRect(bx, top, 4, 40 + 26 * k);
      }
    }
    // Lv.3: a spectral ring (light split into colours) around the hit
    this.each((d, age, k) => {
      for (let i = 0; i < 4; i++) {
        const r = 6 + age * 80 * (0.6 + 0.5 * d.s) + i * 3;
        g.strokeStyle = `hsl(${120 + i * 50} 90% 65%)`;
        g.globalAlpha = 0.45 * (1 - k);
        g.lineWidth = 1.4;
        g.beginPath();
        g.ellipse(d.x, d.y, r, r * 0.8, 0, 0, Math.PI * 2);
        g.stroke();
      }
    });
    g.restore();
  }
  protected react(x: number, y: number, s: number) {
    this.add("bend", x, y, 1.4, s);
  }
}

/* ======================================================================================================================================= */
/* the nature & element collection: storm, meadow, flower field, sakura, forest, volcano                                                  */
/* ======================================================================================================================================= */
class Storm extends Base {
  private rain: number[][] = [];
  private flash = 0;
  private next = 3;
  protected build() {
    const r = rng(91);
    this.rain = Array.from({ length: Math.round(40 * this.budget) + 10 }, () => [r() * this.w, r() * this.h, 0.6 + r() * 0.6]);
  }
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const { w, h } = this;
    // clouds rolling, sheet lightning now and then (double flash)
    if (t > this.next) {
      this.next = t + 4 + this.r() * 5;
      this.flash = 1;
    }
    const cyc = this.next - t;
    const second = cyc > 0 && this.flash < 0.05 && this.r() < 0.02 ? 0.6 : 0;
    this.flash = Math.max(second, this.flash - dt * 6);
    for (let i = 0; i < 4; i++) soft(g, ((t * 8 + i * w * 0.33) % (w + 200)) - 100, h * 0.08, 50, "#30364d", 0.5, 120);
    soft(g, w * 0.4, 0, h * 0.7, "#a9c6ff", 0.04 + 0.3 * this.flash, w * 0.6);
    g.strokeStyle = "#b9cdf5";
    g.lineWidth = 1;
    g.globalAlpha = 0.35;
    g.beginPath();
    for (const d of this.rain) {
      d[1] += 380 * d[2] * dt;
      d[0] -= 60 * d[2] * dt;
      if (d[1] > h) (d[1] = -10), (d[0] = this.r() * (w + 60));
      g.moveTo(d[0], d[1]);
      g.lineTo(d[0] + 3, d[1] - 10 * d[2]);
    }
    g.stroke();
    // Lv.3: discharge from the hit — branching bolts (count and reach follow the impact) and a scorch
    this.each((b, age, k) => {
      if (b.k === "scorch") return soft(g, b.x, b.y, 18 + 12 * b.s, "#a9c6ff", 0.35 * (1 - k));
      g.save();
      g.globalCompositeOperation = "lighter";
      for (const [lw, color, a] of [[5, "#6f8fff", 0.25], [1.5, "#e6eeff", 0.95]] as const) {
        if (lw > 2 && !this.quality.glow) continue; // halo only
        g.strokeStyle = color;
        g.lineWidth = lw;
        g.globalAlpha = a * (1 - k) * (0.7 + 0.3 * Math.sin(age * 120));
        strokePts(g, b.data![0], Math.min(1, age / 0.12));
      }
      g.restore();
    });
  }
  protected react(x: number, y: number, s: number) {
    const r = rng(((x * 13 + y * 7) | 0) + this.things.length);
    const n = 1 + Math.round(3 * s);
    for (let i = 0; i < n; i++) this.add("bolt", x, y, 0.45, s, [jagged(r, x, y, r() * 6.28, 30 + 90 * s * (0.6 + r() * 0.6), 7, 1.1)]);
    this.add("scorch", x, y, 1.4, s);
    if (s > 0.9) this.flash = Math.max(this.flash, 0.6);
  }
}

class Meadow extends Base {
  calmReactions = true; // the grass springs back over ~1.5 s: 30 fps is enough (A1.1)
  private blades: number[][] = [];
  private seeds: number[][] = [];
  protected build() {
    const r = rng(7);
    const n = Math.min(320, Math.round(((this.w * this.h) / 700) * (0.5 + 0.5 * this.budget)));
    this.blades = Array.from({ length: n }, () => [r() * this.w, 8 + r() * (this.h - 8), 8 + r() * 10, (r() - 0.5) * 0.4, r() < 0.3 ? 1 : 0]);
  }
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const { w } = this;
    const pushes = this.things;
    g.lineCap = "round";
    g.lineWidth = 1.6;
    // grass over the whole board; a gust wave visibly travels across it every few seconds
    // per push, once per frame: reach and the damped spring factor (not per blade)
    const forces = pushes.map((f) => {
      const age = (this.clock - f.t0) / 1000, R = 50 + 60 * f.s;
      return { x: f.x, y: f.y, R, R2: R * R, k: 1.4 * f.s * Math.exp(-age * 2.2) * Math.cos(age * 6) };
    });
    const gx = ((t * 70) % (w * 2.2)) - w * 0.6;
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? "#cfe8a6" : "#8cc152";
      g.globalAlpha = 0.62;
      g.beginPath();
      for (const b of this.blades) {
        if (b[4] !== pass) continue;
        const gd = b[0] - gx;
        let lean = b[3] + Math.sin(t * 1.4 + b[0] / 45) * 0.15 + (gd > -180 && gd < 180 ? 0.7 * Math.exp(-(gd * gd) / 3600) : 0);
        for (const f of forces) {
          const dx = b[0] - f.x, dy = b[1] - f.y, d2 = dx * dx + dy * dy;
          // flattened outward, then springs back with a damped wobble
          if (d2 < f.R2) lean += Math.sign(dx || 1) * (1 - Math.sqrt(d2) / f.R) * f.k;
        }
        lean = clamp(lean, -1.3, 1.3);
        g.moveTo(b[0], b[1]);
        g.quadraticCurveTo(b[0] + lean * b[2] * 0.4, b[1] - b[2] * 0.6, b[0] + lean * b[2], b[1] - b[2] * Math.cos(lean));
      }
      g.stroke();
    }
    // dandelion fluff
    g.fillStyle = "#ffffff";
    if (this.r() < 0.05 * this.budget) this.seeds.push([this.r() * w, this.h + 2, 0, 5]);
    this.seeds = this.seeds.filter((s) => (s[2] += dt) < s[3]);
    for (const s of this.seeds) {
      s[0] += (18 + Math.sin(t + s[3]) * 8) * dt;
      s[1] -= 10 * dt;
      g.globalAlpha = 0.6 * (1 - s[2] / s[3]);
      g.fillRect(s[0], s[1], 1.6, 1.6);
    }
    this.things = this.things.filter((f) => (this.clock - f.t0) / 1000 < f.life);
  }
  protected react(x: number, y: number, s: number) {
    this.add("push", x, y, 1.6, s);
    if (s > 0.5) for (let i = 0; i < 3; i++) this.seeds.push([x, y, 0, 2 + this.r() * 2]);
  }
  busy() {
    return this.things.length > 0;
  }
}

class Flowers extends Base {
  private heads: number[][] = [];
  protected build() {
    const r = rng(19);
    this.heads = Array.from({ length: Math.round(12 * this.budget) + 6 }, () => [r() * this.w, 10 + r() * (this.h - 10), (r() * 3) | 0, r() * 6, 0]);
  }
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const palette = [["#ff8fb0", "#ffd0e0"], ["#ffd36b", "#fff2b8"], ["#c9a0ff", "#ecdcff"]];
    for (const f of this.heads) {
      f[4] = Math.max(0, f[4] - dt * 1.2);
      const sway = Math.sin(t * 1.3 + f[3]) * 2.5 + f[4] * Math.sin(t * 22 + f[3]) * 4;
      g.strokeStyle = "#6faa52";
      g.globalAlpha = 0.5;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(f[0], f[1] + 14);
      g.quadraticCurveTo(f[0], f[1] + 6, f[0] + sway, f[1]);
      g.stroke();
      flower(g, f[0] + sway, f[1], 7, palette[f[2]], 0.75, t * 0.2 + f[3]);
      // pollen drifting off the flowers (more when shaken)
      if (this.r() < (0.004 + f[4] * 0.2) * this.budget) this.add("pollen", f[0] + sway, f[1], 2.5, 0.5);
    }
    this.each((d, age, k) => {
      if (d.k === "pollen") {
        soft(g, d.x + age * 12 + Math.sin(age * 3 + d.seed) * 5, d.y - age * 10, 2.5, "#fff3a0", 0.7 * (1 - k));
        return;
      }
      // Lv.3: a big bloom opens where a die stops (overshoot), stays, then closes
      const open = Math.min(1, age / 0.5), ease = 1 - Math.pow(1 - open, 3) * (1 - 2.2 * open * (1 - open));
      const close = k > 0.8 ? 1 - (k - 0.8) / 0.2 : 1;
      flower(g, d.x, d.y, (10 + 6 * d.s) * ease * close, palette[d.seed % 3], 0.85 * close, age * 0.15 + d.seed);
    });
  }
  protected react(x: number, y: number, s: number, kind: HitKind) {
    if (kind === "land") this.add("bloom", x, y, 4, s);
    for (const f of this.heads) if (Math.hypot(f[0] - x, f[1] - y) < 50 + 50 * s) f[4] = Math.min(1, f[4] + s);
  }
  busy() {
    return super.busy() || this.heads.some((f) => f[4] > 0.02);
  }
}
function flower(g: CanvasRenderingContext2D, x: number, y: number, s: number, colors: string[], alpha: number, rot: number) {
  if (s < 0.5) return;
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.globalAlpha = alpha;
  for (let i = 0; i < 6; i++) {
    g.rotate(Math.PI / 3);
    g.fillStyle = colors[i % 2];
    g.beginPath();
    g.ellipse(0, -s * 0.62, s * 0.36, s * 0.62, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#ffcf3f";
  g.beginPath();
  g.arc(0, 0, s * 0.28, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Sakura: petals fall (Lv.2) and stay on the floor; a hit blows the settled petals outward (Lv.3). */
class Forest extends Base {
  private flies: number[][] = [];
  protected build() {
    const r = rng(29);
    this.flies = Array.from({ length: Math.round(12 * this.budget) + 5 }, () => [r() * this.w, r() * this.h, r() * 6.28, 0, 0]);
  }
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const { w, h } = this;
    // dappled sunlight through moving leaves
    for (let i = 0; i < 9; i++) {
      const x = w * (((i * 0.37) % 1) + 0.05 * Math.sin(t * 0.35 + i * 1.9)), y = h * (((i * 0.61) % 1) + 0.05 * Math.cos(t * 0.3 + i));
      soft(g, x, y, 20 + 8 * Math.sin(t * 0.8 + i), "#d9f5a8", 0.14 + 0.07 * Math.sin(t * 1.1 + i * 2));
    }
    // fireflies wander and blink; a hit startles them away (they come back)
    for (const f of this.flies) {
      f[2] += (Math.sin(t * 0.7 + f[0] * 0.01) * 0.8) * dt;
      f[3] *= Math.exp(-dt * 1.5);
      f[4] *= Math.exp(-dt * 1.5);
      f[0] += (Math.cos(f[2]) * 12 + f[3]) * dt;
      f[1] += (Math.sin(f[2]) * 9 + f[4]) * dt;
      if (f[0] < 0 || f[0] > w) f[2] = Math.PI - f[2];
      if (f[1] < 0 || f[1] > h) f[2] = -f[2];
      f[0] = clamp(f[0], 0, w);
      f[1] = clamp(f[1], 0, h);
      const blink = Math.pow(Math.max(0, Math.sin(t * 1.6 + f[2] * 3)), 3);
      soft(g, f[0], f[1], 7 + 6 * blink, "#eaff9e", 0.3 + 0.7 * blink);
    }
    // Lv.3: a sprout grows where a die lands; a ring of light spreads through the undergrowth
    this.each((d, age, k) => {
      if (d.k === "light") return drawRipple(g, d, age, "#eaff9e", 1, 70, 1.2);
      const grow = Math.min(1, age / 0.7), hh = (10 + 8 * d.s) * grow, fade = Math.min(1, (1 - k) * 3);
      g.strokeStyle = "#7fbf5a";
      g.lineWidth = 1.8;
      g.globalAlpha = 0.9 * fade;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(d.x, d.y + 8);
      g.quadraticCurveTo(d.x - 2, d.y + 8 - hh * 0.5, d.x, d.y + 8 - hh);
      g.stroke();
      g.fillStyle = "#a9dd67";
      for (const s of [-1, 1]) {
        g.beginPath();
        g.ellipse(d.x + s * 4 * grow, d.y + 8 - hh * 0.8, 4.5 * grow, 2.2 * grow, s * 0.6, 0, Math.PI * 2);
        g.fill();
      }
    });
  }
  protected react(x: number, y: number, s: number, kind: HitKind) {
    if (kind === "land") this.add("sprout", x, y, 4, s);
    this.add("light", x, y, 1, s);
    for (const f of this.flies) {
      const dx = f[0] - x, dy = f[1] - y, d = Math.hypot(dx, dy) + 0.1;
      if (d < 90) (f[3] += (dx / d) * 120 * s), (f[4] += (dy / d) * 120 * s);
    }
  }
}

class Volcano extends Base {
  /**
   * VOLCANO-FX-2. The effects add up, and every level keeps the Lv.1 floor (pitted basalt + the baked crack
   * network, both in CSS):
   * Lv.1: basalt, glowing cracks that breathe, a few embers (CSS only, no canvas).
   * Lv.2: lava flows through those same cracks (a CSS mask sweeping over the crack grain), embers and ash rise,
   *       and the dice stir it: a roll lights the cracks up, every collision lights the cracks near it
   *       (dynamic heat: the baked crack tile is drawn under the heat, so only real cracks glow).
   * Lv.3: collisions also open new cracks that spread out from the hit, flash white-hot and cool to dark rock;
   *       big moments are eruptions of their own kind (straight = a lava river, full = two flows meeting,
   *       bonus = a rising column, yacht = an eruption, win = several eruptions and falling ash).
   * Kept under the dice; pips stay on dark rock.
   */
  lv2Hits = true;
  level = 2;
  private sparks: number[][] = [];
  /** ash flakes: x, y, vx, vy, age, life, size */
  private ash: number[][] = [];
  private stir = 0;
  private flowIn = 0.6;
  /** An offscreen layer (low resolution) where a heat is drawn, masked by the baked cracks, then blitted. */
  private lit: HTMLCanvasElement | null = null;
  private litG: CanvasRenderingContext2D | null = null;
  private litK = 0.5;
  /** The baked crack mask (volcano-bake.ts: same bitmap as the CSS floor, stretched with `cover` over the tray). */
  private heatLayer(): { g: CanvasRenderingContext2D; mask: HTMLCanvasElement; s: number; ox: number; oy: number } | null {
    const bake = volcanoBake();
    if (!bake) return null;
    if (!this.lit) {
      this.lit = document.createElement("canvas");
      this.litG = this.lit.getContext("2d");
    }
    // low resolution: the glow is soft anyway and the mask pass is the costly part on a phone
    const k = this.quality.glow ? 0.5 : 0.34;
    const lw = Math.max(1, Math.round(this.w * k)), lh = Math.max(1, Math.round(this.h * k));
    if (this.lit.width !== lw || this.lit.height !== lh) {
      this.lit.width = lw;
      this.lit.height = lh;
    }
    this.litK = k;
    this.litG!.setTransform(k, 0, 0, k, 0, 0);
    const s = Math.max(this.w, this.h) / bake.size; // CSS `background-size: cover` on a square bitmap, centred
    return { g: this.litG!, mask: bake.mask, s, ox: (this.w - bake.size * s) / 2, oy: (this.h - bake.size * s) / 2 };
  }
  private ember(x: number, y: number, s: number, n: number) {
    for (let i = 0; i < Math.round(n * this.budget * this.quality.particles); i++) {
      const a = this.r() * 6.28, v = 30 + 70 * s * this.r();
      this.sparks.push([x, y, Math.cos(a) * v, -50 - 90 * s * this.r(), 0, 0.5 + 0.4 * this.r()]);
    }
  }
  private puff(x: number, y: number, n: number) {
    for (let i = 0; i < Math.round(n * this.budget * this.quality.particles); i++) this.ash.push([x + (this.r() - 0.5) * 20, y, (this.r() - 0.5) * 14, -14 - 16 * this.r(), 0, 1.6 + this.r(), 1 + this.r() * 1.6]);
    if (this.ash.length > 60) this.ash.splice(0, this.ash.length - 60);
  }
  roll() {
    // a throw stirs the whole bed: every crack warms up
    this.stir = 1;
    this.onStir?.();
  }
  onStir?: () => void;
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const { w, h } = this;
    g.save();
    g.globalCompositeOperation = "lighter";
    g.lineJoin = "round";
    this.stir = Math.max(0, this.stir - dt * 0.8);
    // (the heat under the bed and the "whole bed stirred" glow are CSS layers: a full-width blend per frame was the
    // single costliest op of this scene — see .bd-volcano in items-content.css)
    // rising embers and ash from the bottom edge
    if (this.r() < (0.06 + 0.1 * this.stir) * this.budget) this.sparks.push([this.r() * w, h + 2, (this.r() - 0.5) * 20, -30 - 20 * this.r(), 0, 2]);
    if (this.r() < 0.03 * this.budget) this.puff(this.r() * w, h + 4, 1);
    this.sparks = this.sparks.filter((p) => (p[4] += dt) < p[5]);
    // embers: tiny, so three alpha bands each drawn as ONE path (was one soft sprite blit per ember)
    const bands: (Path2D | null)[] = [null, null, null];
    for (const p of this.sparks) {
      p[3] += (p[5] < 1 ? 220 : -4) * dt;
      p[0] += p[2] * dt;
      p[1] += p[3] * dt;
      const b = Math.min(2, Math.floor(((p[4] / p[5]) * 3)));
      const path = (bands[b] ??= new Path2D());
      path.rect(p[0] - 1.6, p[1] - 1.6, 3.2, 3.2);
    }
    g.fillStyle = "#ffb067";
    bands.forEach((path, b) => {
      if (!path) return;
      g.globalAlpha = [0.9, 0.55, 0.22][b];
      g.fill(path);
    });
    // lava on the move: now and then a hot bead is born at the top and runs down through the cracks (idle flow)
    this.flowIn -= dt;
    if (this.flowIn <= 0) {
      this.flowIn = (1.1 + this.r() * 1.2) / Math.max(0.4, this.budget);
      this.add("heat", this.r() * w, this.r() * h * 0.4, 1.8, 0.45);
      this.things[this.things.length - 1].data = [[0, 24 + 30 * this.r()]]; // drift speed down the board
    }
    // dynamic heat (Lv.2 and Lv.3): the cracks near a hit (and every crack after a throw) light up through the baked
    // crack tile; without the tile (not baked yet) it is a plain glow. Only the part of the layer a heat covers is
    // cleared, masked and blitted (it used to be the whole tray, three passes, every frame of a throw).
    const hl = this.things.some((d) => d.k === "heat" && !d.data) ? this.heatLayer() : null;
    this.each((d, age, k) => {
      if (d.k !== "heat") return;
      const f = 1 - k;
      if (d.data) d.y += d.data[0][1] * dt;
      const r = (22 + 30 * d.s) * (0.7 + 0.3 * f);
      soft(g, d.x, d.y, r, k < 0.15 ? "#ffe2a8" : "#ff6a1a", (d.data ? 0.5 * Math.sin(Math.PI * k) : 0.3 * f) * d.s);
      if (hl && !d.data) { // idle beads only glow on the main canvas: the crack mask is for reactions
        const lg = hl.g;
        const R = r * 2.2;
        const x0 = Math.max(0, d.x - R), y0 = Math.max(0, d.y - R), x1 = Math.min(w, d.x + R), y1 = Math.min(h, d.y + R);
        if (x1 <= x0 || y1 <= y0) return;
        lg.globalCompositeOperation = "source-over";
        lg.clearRect(x0, y0, x1 - x0, y1 - y0);
        lg.globalCompositeOperation = "lighter";
        lg.globalAlpha = Math.min(0.8, f * d.s);
        lg.drawImage(glowSprite(k < 0.2 ? "#ffe9c0" : k < 0.55 ? "#ffa04a" : "#ff6a1a"), d.x - R, d.y - R, R * 2, R * 2);
        lg.globalCompositeOperation = "destination-in";
        lg.globalAlpha = 1;
        lg.drawImage(hl.mask, (x0 - hl.ox) / hl.s, (y0 - hl.oy) / hl.s, (x1 - x0) / hl.s, (y1 - y0) / hl.s, x0, y0, x1 - x0, y1 - y0);
        g.globalAlpha = 1;
        const k2 = this.litK;
        g.drawImage(this.lit!, x0 * k2, y0 * k2, (x1 - x0) * k2, (y1 - y0) * k2, x0, y0, x1 - x0, y1 - y0);
      }
    });
    g.globalCompositeOperation = "source-over";
    this.ash = this.ash.filter((p) => (p[4] += dt) < p[5]);
    // ash flakes: three alpha bands, one path each
    const ashBands: (Path2D | null)[] = [null, null, null];
    for (const p of this.ash) {
      p[0] += (p[2] + Math.sin(t * 2 + p[6] * 5) * 6) * dt;
      p[1] += p[3] * dt;
      const fade = Math.sin(Math.PI * (p[4] / p[5]));
      const b = fade > 0.66 ? 0 : fade > 0.33 ? 1 : 2;
      (ashBands[b] ??= new Path2D()).rect(p[0], p[1], p[6], p[6]);
    }
    g.fillStyle = "#8a7d74";
    ashBands.forEach((path, b) => {
      if (!path) return;
      g.globalAlpha = [0.4, 0.25, 0.1][b];
      g.fill(path);
    });
    g.globalCompositeOperation = "lighter";
    // Lv.3: crack networks — light spreads out from the hit along the cracks, flashes white-hot, then cools to dark rock
    this.each((d, age, k) => {
      if (d.k !== "crack" && d.k !== "erupt") return;
      const heat = Math.max(0, 1 - k * 1.25);
      const color = heat > 0.75 ? "#ffe2a8" : heat > 0.4 ? "#ffb067" : heat > 0 ? "#ff6a1a" : "#3a1d14";
      const reveal = Math.min(1, age / (d.k === "erupt" ? 0.5 : 0.3));
      if (heat > 0.35 && this.quality.glow) {
        g.strokeStyle = "#ff6a1a";
        g.lineWidth = 5 * heat + 1;
        g.globalAlpha = 0.25 * heat;
        strokeAll(g, d.data!, reveal);
      }
      g.globalCompositeOperation = heat > 0 ? "lighter" : "source-over";
      g.strokeStyle = color;
      g.lineWidth = 1.2 + heat * 1.6;
      g.globalAlpha = heat > 0 ? 0.9 : 0.5 * (1 - k) * 4;
      strokeAll(g, d.data!, reveal);
      g.globalCompositeOperation = "lighter";
      // the spreading front: a bright bead at the tip of each crack while it opens
      if (reveal < 1) for (const pts of d.data!) {
        const j = Math.max(0, Math.min(pts.length - 2, (Math.floor((pts.length / 2 - 1) * reveal) * 2)));
        soft(g, pts[j], pts[j + 1], 6, "#ffe2a8", 0.9);
      }
      // flash at the source, then cooling
      if (k < 0.25) soft(g, d.x, d.y, 26 * d.s * (1 + k * 2), "#fff1d0", 0.7 * (1 - k * 4));
    });
    g.restore();
  }
  protected react(x: number, y: number, s: number, kind: HitKind = "impact") {
    // Lv.2: the dice stir the lava — the cracks near the hit light up, a glow, embers, a little ash (no cracks)
    if (kind === "land" || s > 0.35) {
      // at most 6 live reaction heats (each is a blit + a mask pass); the oldest gives way
      const live = this.things.filter((t) => t.k === "heat" && !t.data);
      if (live.length >= 6) this.things.splice(this.things.indexOf(live[0]), 1);
      this.add("heat", x, y, 0.9 + 0.4 * s, Math.min(1, s));
    }
    this.ember(x, y, s, this.level >= 3 ? 4 + 8 * s : 2 + 4 * s);
    if (s > 0.5) this.puff(x, y, 2);
    if (this.level < 3) return;
    // Lv.3: real hits crack the crust (at most 5 live crack networks)
    const r = rng((x * 3 + y * 11) | 0);
    if (s > 0.4) {
      const n = 3 + Math.round(2 * s);
      if (this.things.filter((t) => t.k === "crack").length >= 5) this.things.splice(this.things.findIndex((t) => t.k === "crack"), 1);
      this.add("crack", x, y, 2.4, s, Array.from({ length: n }, (_, i) => jagged(r, x, y, (i / n) * 6.28 + r() * 0.5, 12 + 30 * s, 6, 0.7)));
    }
  }
  /** A vent: a long radial crack burst, a column of embers and ash. */
  private erupt(x: number, y: number, s: number, up = 1) {
    const r = rng((x * 7 + y * 13) | 0);
    const n = 6 + Math.round(3 * s);
    this.add("erupt", x, y, 3, s, Array.from({ length: n }, (_, i) => jagged(r, x, y, (i / n) * 6.28 + r() * 0.4, 30 + 50 * s, 8, 0.8)));
    this.add("heat", x, y, 1.6, 1);
    for (let i = 0; i < Math.round((14 + 10 * s) * this.budget * this.quality.particles); i++) this.sparks.push([x + (this.r() - 0.5) * 10, y, (this.r() - 0.5) * 60, -(140 + 160 * this.r()) * up, 0, 0.7 + 0.5 * this.r()]);
    this.puff(x, y, 6);
  }
  /** A flow along a path of points: heat beads following one after another. */
  private flow(pts: number[], s: number, delay = 0) {
    for (let i = 0; i < pts.length; i += 2) setTimeout(() => this.add("heat", pts[i], pts[i + 1], 1.2, s), delay + i * 35);
  }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    const { w, h } = this;
    if (this.level < 3 || kind === "small") return super.big(kind);
    if (kind === "straight") {
      // a lava river crossing the board left to right
      const pts: number[] = [];
      for (let i = 0; i <= 10; i++) pts.push(w * (0.08 + 0.084 * i), h * (0.55 + 0.12 * Math.sin(i * 0.9)));
      this.flow(pts, 0.9);
    } else if (kind === "full") {
      // two flows (the triple's side and the pair's side) meet in the middle and flare
      const a: number[] = [], b: number[] = [];
      for (let i = 0; i <= 5; i++) a.push(w * (0.1 + 0.08 * i), h * (0.4 + 0.02 * i)), b.push(w * (0.9 - 0.08 * i), h * (0.62 - 0.02 * i));
      this.flow(a, 0.8);
      this.flow(b, 0.65);
      setTimeout(() => this.erupt(w * 0.5, h * 0.5, 0.7), 380);
    } else if (kind === "bonus") {
      // a column rising from the bottom to the top
      for (let i = 0; i < 7; i++) setTimeout(() => (this.add("heat", w * 0.5, h * (0.92 - 0.12 * i), 1.1, 0.8), this.ember(w * 0.5, h * (0.92 - 0.12 * i), 0.8, 3)), i * 90);
      setTimeout(() => this.erupt(w * 0.5, h * 0.16, 0.9), 640);
    } else if (kind === "yacht") {
      // the eruption: a big vent in the centre, cracks running to every vein
      this.erupt(w * 0.5, h * 0.55, 1.3);
      this.stir = 1;
      this.onStir?.();
    } else {
      // win: several vents one after another, then ash falls across the board
      [[0.22, 0.45], [0.78, 0.4], [0.5, 0.62]].forEach(([fx, fy], i) => setTimeout(() => this.erupt(w * fx, h * fy, 1.1), i * 260));
      setTimeout(() => {
        for (let i = 0; i < Math.round(30 * this.budget); i++) this.ash.push([this.r() * w, -4 - this.r() * 20, (this.r() - 0.5) * 10, 14 + 12 * this.r(), 0, 2.4 + this.r(), 1 + this.r() * 2]);
      }, 700);
      this.stir = 1;
      this.onStir?.();
    }
  }
  busy() {
    // the idle lava beads (they carry drift data) are ambient, not a reaction: they do not raise the frame rate
    return this.things.some((t) => !(t.k === "heat" && t.data)) || this.sparks.length > 8 || this.ash.length > 12;
  }
}

/* ======================================================================================================================================= */
/* retro arcade, sea chart (COSMETIC-COLLECTION-2): CSS carries the static surface; these are the moving parts                            */
/* ======================================================================================================================================= */
/** An offscreen sprite drawn once (device-pixel sharp) and blitted per frame: no per-frame path work for static art. */
function bake(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null; // unit tests (no DOM): the scene still tracks its reactions
  const dpr = Math.min(2, typeof devicePixelRatio === "number" ? devicePixelRatio : 1);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * dpr));
  c.height = Math.max(1, Math.round(h * dpr));
  const x = c.getContext("2d");
  if (!x) return null;
  x.scale(dpr, dpr);
  draw(x);
  return c;
}
const INVADER = ["00100000100", "00010001000", "00111111100", "01101110110", "11111111111", "10111111101", "10100000101", "00011011000"];
class Arcade extends Base {
  level = 2;
  private hi: HTMLCanvasElement | null = null;
  /** [row colour][frame] sprite strips of six invaders. */
  private strips: (HTMLCanvasElement | null)[][] = [];
  private px = 2;
  private flash = 0;
  protected build() {
    const { w, h } = this;
    const px = (this.px = Math.max(2, Math.round(h * 0.012)));
    const fs = Math.max(11, Math.round(h * 0.045));
    this.hi = bake(Math.min(w, fs * 11), fs * 1.4, (c) => {
      c.fillStyle = "#35f0ff";
      c.font = `700 ${fs}px ui-monospace, monospace`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("HI-SCORE  128450", Math.min(w, fs * 11) / 2, fs * 0.7);
    });
    const gap = h * 0.15, sw = gap * 5 + px * 11;
    this.strips = ["#7dff8a", "#35f0ff"].map((col) =>
      [0, 1].map((fr) =>
        bake(sw, px * 9, (c) => {
          c.fillStyle = col;
          for (let i = 0; i < 6; i++) INVADER.forEach((row, y) => { for (let x = 0; x < 11; x++) if (row[x] === "1") c.fillRect(i * gap + x * px, y * px + (fr && y > 5 ? px : 0), px, px); });
        }),
      ),
    );
  }
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const { w, h } = this;
    this.flash = Math.max(0, this.flash - dt * 3);
    // the scanline roll: a soft bright band sliding down the screen
    const y = ((t * 0.3) % 1) * h;
    g.globalAlpha = 0.07;
    g.fillStyle = "#ffffff";
    g.fillRect(0, y, w, h * 0.08);
    if (this.hi) {
      g.globalAlpha = 0.9;
      g.drawImage(this.hi, w / 2 - this.hi.width / (2 * Math.min(2, devicePixelRatio || 1)), h * 0.04, this.hi.width / Math.min(2, devicePixelRatio || 1), this.hi.height / Math.min(2, devicePixelRatio || 1));
    }
    if (this.level >= 3) {
      // the invaders march sideways and step down their animation frame
      const dpr = Math.min(2, devicePixelRatio || 1), fr = Math.floor(t * 2) % 2;
      g.globalAlpha = 0.85;
      for (let r = 0; r < 2; r++) {
        const sp = this.strips[r]?.[fr];
        if (!sp) continue;
        g.drawImage(sp, ((t * 14) % 60) - 30 + w * 0.14, h * 0.14 + r * h * 0.1, sp.width / dpr, sp.height / dpr);
      }
      // now and then the screen flickers pink
      if (Math.sin(t * 23) > 0.985) this.flash = Math.max(this.flash, 0.12);
    }
    if (this.flash > 0) {
      g.globalAlpha = Math.min(0.25, this.flash);
      g.fillStyle = "#ff2e93";
      g.fillRect(0, 0, w, h);
    }
    // pixel "+score" pops and a square shock at each hit (Lv.3)
    this.each((d, age, k) => {
      if (d.k === "pop") {
        g.globalAlpha = 1 - k * k;
        g.fillStyle = "#ffe36e";
        g.font = `700 ${Math.round(12 + 6 * d.s)}px ui-monospace, monospace`;
        g.textAlign = "center";
        g.fillText("+" + (d.seed % 4 ? 50 * (1 + (d.seed % 3)) : 100), d.x, d.y - 8 - age * 26);
      } else {
        const r = 6 + age * 120 * (0.6 + 0.5 * d.s);
        g.strokeStyle = "#35f0ff";
        g.globalAlpha = 0.7 * (1 - k) * Math.min(1, d.s + 0.3);
        g.lineWidth = 2;
        g.strokeRect(Math.round(d.x - r), Math.round(d.y - r * 0.8), Math.round(r * 2), Math.round(r * 1.6));
      }
    });
    g.globalAlpha = 1;
  }
  protected react(x: number, y: number, s: number) {
    this.add("pop", x, y, 0.8, s);
    this.add("sq", x, y, 0.55, s);
    if (s > 0.8) this.flash = Math.max(this.flash, 0.2);
  }
}

/** The printed route of the sea chart (same curve as the CSS surface: M30 72 Q50 15 78 28 in board percent). */
const routeAt = (w: number, h: number, u: number) => {
  const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
  return [a * w * 0.3 + b * w * 0.5 + c * w * 0.78, a * h * 0.72 + b * h * 0.15 + c * h * 0.28];
};
class SeaChart extends Base {
  level = 2;
  private ship: HTMLCanvasElement | null = null;
  private dpr = 1;
  protected build() {
    this.dpr = Math.min(2, typeof devicePixelRatio === "number" ? devicePixelRatio : 1);
    this.ship = bake(30, 34, (c) => {
      c.translate(15, 24);
      c.fillStyle = "#5a3a12";
      c.beginPath();
      c.moveTo(-12, 0); c.lineTo(12, 0); c.lineTo(8, 7); c.lineTo(-8, 7);
      c.closePath();
      c.fill();
      c.fillStyle = "#f6ecd2";
      c.strokeStyle = "#5a3a12";
      c.beginPath();
      c.moveTo(0, -20); c.lineTo(11, -2); c.lineTo(-1, -2);
      c.closePath(); c.fill(); c.stroke();
      c.beginPath();
      c.moveTo(-1, -16); c.lineTo(-9, -2); c.lineTo(-1, -2);
      c.closePath(); c.fill(); c.stroke();
    });
  }
  ambient(g: CanvasRenderingContext2D, t: number) {
    const { w, h, dpr } = this;
    const lv3 = this.level >= 3;
    const u = lv3 ? (t * 0.07) % 1 : 0.12;
    const [x, y] = routeAt(w, h, u);
    const bob = Math.sin(t * 2.2) * 1.2;
    if (lv3) {
      // a foam wake behind the ship
      g.fillStyle = "#ffffff";
      for (let k = 1; k <= 5; k++) {
        g.globalAlpha = 0.5 - k * 0.08;
        g.beginPath();
        g.arc(x - k * 7, y + 9 + Math.sin(t * 4 + k) * 1.5, 3.5 - k * 0.4, 0, Math.PI * 2);
        g.fill();
      }
      // the compass needle swings
      g.save();
      g.translate(w * 0.88, h * 0.82);
      g.rotate(Math.sin(t * 1.3) * 0.5);
      g.globalAlpha = 0.95;
      g.fillStyle = "#a33a2a";
      g.beginPath();
      g.moveTo(0, -h * 0.07); g.lineTo(3, 0); g.lineTo(-3, 0);
      g.closePath();
      g.fill();
      g.restore();
    }
    if (this.ship) {
      g.globalAlpha = 1;
      g.drawImage(this.ship, x - 15, y - 24 + bob, 30, 34);
    }
    // Lv.3 hits: ink-blue ripples on the sea
    this.each((d, age) => drawRipple(g, d, age, "#2a7080", 2, 120, 1.6, 0.7));
    g.globalAlpha = 1;
  }
  protected react(x: number, y: number, s: number) {
    this.add("rip", x, y, 1.1, s);
  }
}

/* 수묵화 (COSMETIC-COLLECTION-2, rev 9): CSS carries the ink-wash surface; fog drifts (Lv.2), cranes cross (Lv.3), hits bleed ink */
class Ink extends Base {
  level = 2;
  private fog: HTMLCanvasElement | null = null;
  private crane: HTMLCanvasElement | null = null;
  private dpr = 1;
  protected build() {
    const { w, h } = this;
    this.dpr = Math.min(2, typeof devicePixelRatio === "number" ? devicePixelRatio : 1);
    this.fog = bake(w * 0.9, h * 0.18, (c) => {
      const gr = c.createLinearGradient(0, 0, w * 0.9, 0);
      gr.addColorStop(0, "rgba(239,232,214,0)");
      gr.addColorStop(0.5, "rgba(239,232,214,.8)");
      gr.addColorStop(1, "rgba(239,232,214,0)");
      c.fillStyle = gr;
      c.beginPath();
      c.ellipse(w * 0.45, h * 0.09, w * 0.45, h * 0.07, 0, 0, Math.PI * 2);
      c.fill();
    });
    this.crane = bake(26, 14, (c) => {
      c.strokeStyle = "#1d1c1a";
      c.lineWidth = 1.8;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(1, 9); c.quadraticCurveTo(7, 1, 13, 7); c.quadraticCurveTo(19, 1, 25, 9);
      c.stroke();
    });
  }
  ambient(g: CanvasRenderingContext2D, t: number) {
    const { w, h, dpr } = this;
    if (this.fog) {
      g.globalAlpha = 0.75;
      g.drawImage(this.fog, ((t * 6) % (w * 1.9)) - w * 0.95, h * 0.5, this.fog.width / dpr, this.fog.height / dpr);
      if (this.level >= 3) {
        g.globalAlpha = 0.55;
        g.drawImage(this.fog, w * 0.9 - ((t * 4) % (w * 1.9)), h * 0.72, this.fog.width / dpr, this.fog.height / dpr);
      }
    }
    if (this.level >= 3 && this.crane) {
      g.globalAlpha = 0.85;
      for (let i = 0; i < 4; i++) {
        const u = (t * 0.035 + i * 0.07) % 1.2;
        const x = u * (w + 60) - 30, y = h * (0.1 + 0.03 * i) + Math.sin(t * 0.8 + i) * 4;
        const flap = 0.75 + 0.25 * Math.sin(t * 5 + i * 1.7);
        g.save();
        g.translate(x, y);
        g.scale(1, flap);
        g.drawImage(this.crane, -13, -7, this.crane.width / dpr, this.crane.height / dpr);
        g.restore();
      }
    }
    // a hit bleeds ink into the paper: a dark blot that grows and fades, with a few satellites
    this.each((d, age, k) => {
      const grow = 1 - Math.pow(1 - Math.min(1, age / 0.5), 2);
      const r = (10 + 26 * d.s) * grow;
      soft(g, d.x, d.y, r, "#15120f", 0.55 * (1 - k));
      const rr = rng(d.seed);
      for (let i = 0; i < 3; i++) soft(g, d.x + (rr() - 0.5) * r * 2.2, d.y + (rr() - 0.5) * r * 1.6, r * 0.32, "#15120f", 0.4 * (1 - k));
    });
    g.globalAlpha = 1;
  }
  protected react(x: number, y: number, s: number) {
    this.add("blot", x, y, 1.3, s);
  }
}

/* ------------------------------------------------------------------ registry ------------------------------------------------------------------ */

/* ------------------------------------------- COSMETIC-COLLECTION-2 (2026-12-03) ------------------------------------------- */

function softPetal(g: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number, a: number) {
  g.globalAlpha = a;
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  g.ellipse(0, 0, s, s * 0.6, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** 가산수 정원: the sand's rake lines breathe, a few petals settle, a bamboo shadow sways; a hit sends raked rings out and scatters petals. */
class ZenGarden extends Base {
  private petals: number[][] = [];
  /** The three stones drawn by `.bd-zen` (fractions of the tray). */
  private static STONES = [[0.27, 0.58], [0.42, 0.38], [0.74, 0.6]];
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const { w, h } = this;
    // bamboo shadow swaying in the top-right corner
    g.strokeStyle = "#2a3a1a";
    g.lineWidth = 3;
    g.globalAlpha = 0.14;
    const sw = Math.sin(t * 0.5) * 3;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.moveTo(w * (0.8 + i * 0.07), -4);
      g.quadraticCurveTo(w * (0.78 + i * 0.07) + sw, h * 0.14, w * (0.74 + i * 0.07) + sw * 1.6, h * 0.3);
      g.stroke();
    }
    // a still pond ring now and then around a stone
    const st = ZenGarden.STONES[Math.floor(t / 5) % 3], ph = (t % 5) / 5;
    if (ph < 0.7) {
      g.strokeStyle = "#fff4d0";
      g.lineWidth = 1;
      for (let i = 0; i < 2; i++) {
        const k = ph / 0.7 - i * 0.2;
        if (k <= 0) continue;
        g.globalAlpha = 0.22 * (1 - k);
        g.beginPath();
        g.ellipse(st[0] * w, st[1] * h, 22 + 40 * k, (22 + 40 * k) * 0.72, 0, 0, Math.PI * 2);
        g.stroke();
      }
    }
    // a petal drifts down every few seconds and rests on the sand
    if (this.petals.length < Math.round(10 * this.budget) + 3 && this.r() < 0.025 * this.budget + 0.004) this.petals.push([this.r() * w, -6, this.r() * 6, 0, 0]);
    g.fillStyle = "#ffc4d6";
    this.petals = this.petals.filter((p) => {
      p[4] += dt;
      p[0] += (p[2] > 0 ? 1 : -1) * 6 * dt + p[3] * dt;
      if (p[1] < h * 0.85 && p[4] < 14) p[1] += (14 + (p[2] % 1) * 8) * dt;
      p[3] *= Math.exp(-dt * 2);
      softPetal(g, p[0], p[1], 2.6, p[2] + p[4] * 0.3, p[4] > 22 ? Math.max(0, 0.8 - (p[4] - 22) / 6) : 0.78);
      return p[4] < 28;
    });
    // raked rings from hits
    this.each((d, age, k) => {
      g.strokeStyle = "#5a4a2a";
      g.lineWidth = 1.1;
      for (let i = 0; i < 4; i++) {
        const R = (16 + i * 11) * (0.6 + d.s) * Math.min(1, age * 3.2);
        g.globalAlpha = 0.5 * (1 - k) * (1 - i * 0.18);
        g.beginPath();
        g.ellipse(d.x, d.y, R, R * 0.72, 0, 0, Math.PI * 2);
        g.stroke();
      }
      g.strokeStyle = "#fff4d0";
      g.globalAlpha = 0.22 * (1 - k);
      g.beginPath();
      g.ellipse(d.x, d.y, (20 + 44 * d.s) * Math.min(1, age * 3.2), (20 + 44 * d.s) * 0.72 * Math.min(1, age * 3.2), 0, 0, Math.PI * 2);
      g.stroke();
    });
  }
  protected react(x: number, y: number, s: number) {
    this.add("rake", x, y, 1.5, s);
    for (const p of this.petals) {
      const dx = p[0] - x, dy = p[1] - y, d = Math.hypot(dx, dy) + 0.1;
      if (d < 60 + 60 * s) {
        p[0] += (dx / d) * 24 * s;
        p[1] += (dy / d) * 14 * s;
      }
    }
    for (let i = 0; i < Math.round(2 + 2 * s); i++) this.petals.push([x, y, this.r() * 6, (this.r() - 0.5) * 120 * s, 12]);
  }
  busy() {
    return super.busy();
  }
}

/** 디저트 카페 식탁보: sugar dust falls, steam curls from a cup, the two macarons on the cloth wobble when dice land near them. */
class CafeCloth extends Base {
  private sugar: number[][] = [];
  private wobble = [0, 0];
  private static MACARONS = [[0.1, 0.18, "#ffb7c9"], [0.9, 0.84, "#bfe5c9"]] as const;
  ambient(g: CanvasRenderingContext2D, t: number, dt: number) {
    const { w, h } = this;
    // steam wisps rising from the lower-left corner
    for (let i = 0; i < 3; i++) {
      const k = ((t * 0.18 + i / 3) % 1);
      soft(g, w * 0.07 + Math.sin(t * 0.9 + i * 2) * 7 * k, h * (0.95 - 0.28 * k), 9 + 14 * k, "#fff6ea", 0.2 * Math.sin(k * Math.PI), 9 + 8 * k);
    }
    // sugar dust
    if (this.sugar.length < Math.round(14 * this.budget) + 4 && this.r() < 0.12 * this.budget + 0.02) this.sugar.push([this.r() * w, -4, 0, 10 + this.r() * 14, 0]);
    g.fillStyle = "#ffffff";
    this.sugar = this.sugar.filter((p) => {
      p[4] += dt;
      p[0] += (Math.sin(t * 1.2 + p[3]) * 4 + p[2]) * dt;
      p[1] += p[3] * dt;
      p[2] *= Math.exp(-dt * 2);
      g.globalAlpha = 0.5 * (1 - Math.max(0, p[1] / h - 0.8) * 5);
      g.fillRect(p[0], p[1], 1.6, 1.6);
      return p[1] < h * 0.98 && p[4] < 20;
    });
    // the macarons on the cloth: two shells and a cream filling, a small spring when a die lands near
    CafeCloth.MACARONS.forEach((m, i) => {
      this.wobble[i] *= Math.exp(-dt * 3);
      const wob = Math.sin(t * 22 + i) * this.wobble[i];
      const x = m[0] * w, y = m[1] * h - Math.abs(wob) * 3;
      g.globalAlpha = 0.95;
      g.fillStyle = m[2];
      g.beginPath();
      g.ellipse(x, y - 3, 9, 4.6, 0, Math.PI, 0);
      g.fill();
      g.beginPath();
      g.ellipse(x, y + 3, 9, 4.6, 0, 0, Math.PI);
      g.fill();
      g.fillStyle = "#fff6ea";
      g.fillRect(x - 8, y - 1.6, 16, 3.2);
    });
    this.each((d, age, k) => {
      const R = (10 + 26 * d.s) * Math.min(1, age * 5);
      soft(g, d.x, d.y, R, "#ffffff", 0.3 * (1 - k));
    });
  }
  protected react(x: number, y: number, s: number) {
    this.add("puff", x, y, 0.5, s);
    const n = Math.round((6 + 12 * s) * this.budget);
    for (let i = 0; i < n; i++) {
      const a = this.r() * 6.28, v = 20 + 70 * s * this.r();
      this.sugar.push([x, y, Math.cos(a) * v, 20 + Math.sin(a) * v * 0.6 - 40 * s, 14]);
    }
    CafeCloth.MACARONS.forEach((m, i) => {
      const d = Math.hypot(x - m[0] * this.w, y - m[1] * this.h);
      if (d < 90 + 80 * s) this.wobble[i] = Math.max(this.wobble[i], s);
    });
  }
  busy() {
    return super.busy() || this.wobble.some((v) => v > 0.02);
  }
}

const FACTORY: Record<string, (budget: number) => Scene> = {
  "board.felt": (b) => new Felt(b, "pendant", "#b7f0cf", "#06150d"),
  "board.felt_red": (b) => new Felt(b, "candle", "#ffc4b5", "#1a0606"),
  "board.felt_blue": (b) => new Felt(b, "bar", "#bcd2ff", "#060b1a"),
  "board.felt_purple": (b) => new Felt(b, "spots", "#e2c6ff", "#0f0617"),
  "board.felt_sand": (b) => new Felt(b, "blinds", "#ffe9c2", "#1f170b"),
  "board.navy": (b) => new Navy(b),
  "board.christmas": (b) => new Christmas(b),
  "board.wood_oak": (b) => new Wood(b, false),
  "board.wood_walnut": (b) => new Wood(b, true),
  "board.leather_brown": (b) => new Leather(b, "#f3d1a8"),
  "board.leather_black": (b) => new Leather(b, "#d8dde6"),
  "board.marble": (b) => new Marble(b),
  "board.ocean": (b) => new Ocean(b),
  "board.desert": (b) => new Desert(b),
  "board.ice": (b) => new Ice(b),
  "board.space": (b) => new Space(b),
  "board.neon": (b) => new Neon(b),
  "board.aurora": (b) => new Aurora(b),
  "board.gold_table": (b) => new Gold(b),
  "board.deep_sea": (b) => new DeepScene(b),
  "board.storm": (b) => new Storm(b),
  "board.meadow": (b) => new Meadow(b),
  "board.flower_field": (b) => new Flowers(b),
  "board.sakura": (b) => new SakuraScene(b),
  "board.forest": (b) => new Forest(b),
  "board.volcano": (b) => new VolcanoPlus(new Volcano(b), b),
  "board.cafe": (b) => new CafeCloth(b),
  "board.zen_garden": (b) => new ZenGarden(b),
  "board.arcade_screen": (b) => new Arcade(b),
  "board.sea_chart": (b) => new SeaChart(b),
  "board.ink_landscape": (b) => new Ink(b),
};
export const SCENE_IDS = Object.keys(FACTORY);
export const createScene = (boardId: string, budget: number): Scene | null => FACTORY[boardId]?.(budget) ?? null;
/** Impact speed (dice-edges / s) → reaction strength. */
export const strengthOf = (impact?: number) => clamp((impact ?? 7) / 14, 0.25, 1.3);
