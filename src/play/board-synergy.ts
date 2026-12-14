import type { SynergyKind } from "../economy/live/collections";
import { FxCanvas } from "../dice3d/fx-canvas";
import { onFx, type FxEvent } from "../fx-bus";
import { playSfx } from "../sound";
import { rectCache } from "./rect-cache";
import type { LandSound } from "../dice3d/dice-fx";
import { glowSprite, rng } from "./board-scene";
import { addFxLoad, fxTierParams, onFxTier } from "../fx-quality";
import { TrayCanvas, type TrayPainter } from "./tray-canvas";

/**
 * Theme synergy (A1 rework, 2026-11-27): a die and a board of the same collection equipped together.
 *
 * Separated from the board's own effects on purpose:
 *  - the BOARD (Lv.2 / Lv.3, board-scene.ts) reacts *locally*: its environment, and the spot and
 *    strength of each hit;
 *  - the SYNERGY reacts to the *dice and the board together*: the path each die travels is written
 *    onto the board in the theme's material (a live wire, a molten track, a line of blossoms …),
 *    and when the dice come to rest they are joined to each other (chain lightning, a lava river,
 *    a constellation …). Large straight / yacht / win make every link flare.
 *
 * One canvas inside the tray, under the dice (never over pips or buttons). Presentation only: reads
 * the cosmetic event bus (`trail` / `land` / `roll` / big moments), never values, physics or the AI.
 */
type Pt = { x: number; y: number; t: number };
type Mark = { x: number; y: number; t: number; a: number; seed: number };
const SOUND: Record<SynergyKind, LandSound> = { lightning: "zap", meadow: "whoosh", bloom: "chime", sakura: "chime", forest: "thud", abyss: "glass", sea: "whoosh", lava: "fire", frost: "ice", cosmos: "cosmic", aurora: "cosmic", zen: "chime", cafe: "pop", arcade: "spark", nautical: "whoosh", ink: "whoosh", gold: "coin", neon: "zap", silver: "shimmer", bronze: "gild", marble: "shimmer", christmas: "chime", heaven: "chime", hell: "fire" };
/** How long the written path stays on the board (s) and how far apart its marks are (px). */
const PATH_LIFE: Record<SynergyKind, number> = { lightning: 0.7, meadow: 2.6, bloom: 3.2, sakura: 1.6, forest: 3.4, abyss: 2.2, sea: 2.4, lava: 3.6, frost: 3.6, cosmos: 1.4, aurora: 1.8, zen: 3, cafe: 2.4, arcade: 1.2, nautical: 3.2, ink: 2.4, gold: 2.2, neon: 1.8, silver: 1.5, bronze: 3, marble: 2.2, christmas: 2.6, heaven: 2.8, hell: 3 };
const MARK_STEP: Record<SynergyKind, number> = { lightning: 0, meadow: 9, bloom: 22, sakura: 16, forest: 20, abyss: 14, sea: 12, lava: 0, frost: 18, cosmos: 10, aurora: 0, zen: 14, cafe: 18, arcade: 14, nautical: 13, ink: 16, gold: 12, neon: 0, silver: 0, bronze: 11, marble: 20, christmas: 15, heaven: 17, hell: 15 };
const LINK_LIFE = 3.6;
const COLOR: Record<SynergyKind, string> = { lightning: "#a9c6ff", meadow: "#b7e07c", bloom: "#ff8fb0", sakura: "#ffc4d6", forest: "#8cc152", abyss: "#5ff5e4", sea: "#7fe8dc", lava: "#ff7a2a", frost: "#dff6ff", cosmos: "#d9c8ff", aurora: "#7dffcb" , zen: "#e8d9a0", cafe: "#ffb7c9", arcade: "#35f0ff", nautical: "#a33a2a", ink: "#15120f", gold: "#ffd75e", neon: "#ff4fcf", silver: "#e6f2ff", bronze: "#d08a4a", marble: "#d9dee8", christmas: "#ffd27a", heaven: "#ffe9a0", hell: "#ff6a2a" };

export class SynergyLayer implements TrayPainter {
  /** Draws only while a path, link or particle is alive (nothing idle). */
  readonly ambient = false;
  private fx: FxCanvas;
  private paths = new Map<number, Pt[]>();
  private marks: Mark[] = [];
  private rest: { x: number; y: number; at: number; id: number }[] = [];
  private flare = 0;
  private w = 1;
  private h = 1;
  private off: () => void;
  private lastSound = 0;
  private r = rng(5);
  private rect: ReturnType<typeof rectCache>;
  private lease: ReturnType<typeof TrayCanvas.acquire>;
  private host: TrayCanvas;

  constructor(private tray: HTMLElement, private kind: SynergyKind, private power: number, budget: number, private sound: () => boolean, private tone: "light" | "dark" = "light", private cross = false) {
    this.rect = rectCache(tray);
    this.fx = new FxCanvas(null);
    this.fx.budget = budget;
    this.baseBudget = budget;
    // drawn after (over) the board's own scene, in the same canvas
    this.lease = TrayCanvas.acquire(tray, this, 1, { className: "board-synergy-canvas", data: ["synergy", kind], budget });
    this.host = this.lease.host;
    const offFx = onFx((e) => this.on(e));
    const offTier = onFxTier(() => this.applyTier());
    const offLoad = addFxLoad(1);
    this.off = () => (offFx(), offTier(), offLoad());
    this.applyTier();
  }

  private baseBudget = 1;
  private applyTier() {
    const q = fxTierParams();
    this.fx.budget = this.baseBudget * q.particles;
    this.fx.glow = q.glow;
  }

  layout(w: number, h: number) {
    this.rect?.reset();
    this.w = w;
    this.h = h;
    this.fx.layout(w, h);
  }

  private local(e: FxEvent) {
    const r = this.rect.get();
    if (e.x === undefined || e.y === undefined) return null;
    const x = e.x - r.left, y = e.y - r.top;
    return x >= -10 && y >= -10 && x <= this.w + 10 && y <= this.h + 10 ? { x, y } : null;
  }

  private on(e: FxEvent) {
    if (!this.host.isVisible || document.hidden || this.fx.budget <= 0) return;
    const now = performance.now();
    if (e.type === "roll") {
      this.host.hold(); // the dice's first frames first
      this.rest = [];
      this.paths.clear();
      if (this.kind === "sakura") this.fx.emit({ shape: "petal", colors: ["#ffc4d6", "#ffe3ea"], n: 6 * this.power, speed: [120, 200], life: [0.8, 1.2], size: [2.5, 4], spin: 6, drag: 0.6 }, -8, this.h * 0.6);
      return this.host.wake();
    }
    if (e.type === "straight" || e.type === "yacht" || e.type === "win") {
      this.flare = 1;
      for (const p of this.rest) this.restBurst(p.x, p.y, true);
      return this.host.wake();
    }
    const p = this.local(e);
    if (!p) return;
    const id = e.id ?? -1;
    if (e.type === "trail") {
      this.extend(id, p.x, p.y, now);
      return this.host.wake();
    }
    if (e.type !== "land") return;
    // 2.5D sends no path: write a short one from the player's edge to where the die stops.
    if (!this.paths.has(id)) for (let k = 0; k <= 6; k++) this.extend(id, p.x + (1 - k / 6) * 18 * Math.sin(id), this.h + 6 - (k / 6) * (this.h + 6 - p.y), now - (6 - k) * 30);
    this.rest = this.rest.filter((q) => q.id !== id || id < 0);
    this.rest.push({ x: p.x, y: p.y, at: now, id });
    if (this.rest.length > 5) this.rest.shift();
    this.restBurst(p.x, p.y, false);
    if (this.sound() && now - this.lastSound > 700) {
      this.lastSound = now;
      playSfx("boardFx", { land: SOUND[this.kind], intensity: 0.45 });
    }
    this.host.wake();
  }

  /** Add a point to a die's path and drop theme marks along the travelled distance. */
  private extend(id: number, x: number, y: number, t: number) {
    let path = this.paths.get(id);
    if (!path) this.paths.set(id, (path = []));
    const last = path[path.length - 1];
    if (last && Math.hypot(x - last.x, y - last.y) < 2) return;
    path.push({ x, y, t });
    if (path.length > 90) path.shift();
    // fewer marks at lower detail (the path itself stays continuous)
    const step = MARK_STEP[this.kind] / Math.sqrt(fxTierParams().linkDetail);
    if (!step || !last) return;
    const d = Math.hypot(x - last.x, y - last.y);
    const n = Math.floor((d + (this.carry.get(id) ?? 0)) / step);
    this.carry.set(id, (d + (this.carry.get(id) ?? 0)) % step);
    const a = Math.atan2(y - last.y, x - last.x);
    for (let i = 1; i <= Math.min(4, n); i++) {
      if (this.marks.length > 160) this.marks.shift();
      const f = i / Math.max(1, n);
      this.marks.push({ x: last.x + (x - last.x) * f, y: last.y + (y - last.y) * f, t, a, seed: (this.r() * 1e6) | 0 });
    }
    if (this.kind === "sakura") this.fx.emit({ shape: "petal", colors: ["#ffc4d6", "#ff9fba", "#ffffff"], n: 0.8 * this.power, speed: [20, 50], life: [0.6, 1], size: [2, 3.5], spin: 7, drag: 0.5 }, x, y);
    if (this.kind === "christmas") this.fx.emit({ shape: "glow", colors: ["#ffffff", "#e6f4ff"], n: 0.4 * this.power, speed: [4, 16], gravity: 30, life: [0.7, 1.1], size: [1.2, 2.2] }, x, y);
    if (this.kind === "heaven") this.fx.emit({ shape: "petal", colors: this.cross ? ["#ffe9a0", "#ffd27a"] : ["#ffffff", "#fff3c4", "#ffe9a0"], n: 0.6 * this.power, speed: [6, 22], gravity: 22, life: [0.7, 1.2], size: [2, 3.6], spin: 5, drag: 0.5 }, x, y);
    if (this.kind === "hell") this.fx.emit({ shape: "ember", colors: ["#ffcf45", "#ff6a29", "#dc3725"], n: (this.cross ? 0.9 : 0.6) * this.power, speed: [6, 24], gravity: -50, life: [0.5, 0.9], size: [1.6, 3], glow: true }, x, y);
    if (this.kind === "cosmos") this.fx.emit({ shape: "star", colors: ["#ffffff", "#c6a3ff"], n: 0.5 * this.power, speed: [5, 20], life: [0.5, 0.9], size: [1.5, 2.5], glow: true }, x, y);
    if (this.kind === "abyss" || this.kind === "sea") this.fx.emit({ shape: "bubble", colors: ["#bff3ff"], n: 0.35 * this.power, speed: [5, 15], gravity: -60, life: [0.8, 1.2], size: [1.2, 2.6] }, x, y);
  }
  private carry = new Map<number, number>();
  private pops: { x: number; y: number; t: number; txt: string }[] = [];

  private restBurst(x: number, y: number, big: boolean) {
    const n = (big ? 10 : 4) * this.power * (this.kind === "marble" ? 0.6 : 1);
    const spec = {
      lightning: { shape: "spark" as const, colors: ["#ffffff", "#a9c6ff"], speed: [80, 200] as [number, number], glow: true, life: [0.2, 0.4] as [number, number] },
      meadow: { shape: "leaf" as const, colors: ["#8cc152", "#b7e07c"], speed: [30, 70] as [number, number], life: [0.6, 1] as [number, number], spin: 6, gravity: 60 },
      bloom: { shape: "petal" as const, colors: ["#ff8fb0", "#ffd36b"], speed: [30, 80] as [number, number], life: [0.6, 1] as [number, number], spin: 5 },
      sakura: { shape: "petal" as const, colors: ["#ffc4d6", "#ffffff"], speed: [30, 80] as [number, number], life: [0.7, 1.1] as [number, number], spin: 6, drag: 0.5 },
      forest: { shape: "leaf" as const, colors: ["#6fae6a", "#d0b15a"], speed: [20, 60] as [number, number], life: [0.8, 1.2] as [number, number], spin: 4, gravity: 40 },
      sea: { shape: "bubble" as const, colors: ["#d9fffa", "#ffffff"], speed: [14, 38] as [number, number], gravity: -70, life: [0.7, 1.1] as [number, number] },
      abyss: { shape: "bubble" as const, colors: ["#bff3ff", "#ffffff"], speed: [10, 30] as [number, number], gravity: -90, life: [0.9, 1.3] as [number, number] },
      lava: { shape: "ember" as const, colors: ["#ffd08a", "#ff9a3c"], speed: [40, 100] as [number, number], gravity: 160, glow: true, life: [0.4, 0.7] as [number, number] },
      frost: { shape: "crystal" as const, colors: ["#dafbff", "#ffffff"], speed: [20, 60] as [number, number], glow: true, life: [0.5, 0.9] as [number, number] },
      cosmos: { shape: "star" as const, colors: ["#ffffff", "#c6a3ff", "#fddea6"], speed: [20, 60] as [number, number], glow: true, life: [0.7, 1.1] as [number, number] },
      aurora: { shape: "glow" as const, colors: ["#7dffcb", "#9d8cff"], speed: [20, 50] as [number, number], glow: true, hue: true, gravity: -30, life: [0.8, 1.2] as [number, number] },
      zen: { shape: "petal" as const, colors: ["#ffc4d6", "#ffffff"], speed: [20, 60] as [number, number], life: [0.8, 1.2] as [number, number], spin: 5, drag: 0.5 },
      cafe: { shape: "chip" as const, colors: ["#ff7aa2", "#7ad0ff", "#ffd24d", "#8be28b", "#c79bff"], speed: [40, 90] as [number, number], life: [0.5, 0.8] as [number, number], spin: 8, gravity: 160 },
      arcade: { shape: "spark" as const, colors: ["#35f0ff", "#ff2e93", "#ffe36e"], speed: [60, 140] as [number, number], glow: true, gravity: 100, life: [0.3, 0.6] as [number, number] },
      nautical: { shape: "bubble" as const, colors: ["#ffffff", "#bfe0e6"], speed: [10, 30] as [number, number], gravity: -40, life: [0.6, 1] as [number, number] },
      ink: { shape: "glow" as const, colors: ["#15120f", "#55534f"], speed: [10, 36] as [number, number], gravity: 20, life: [0.5, 0.9] as [number, number] },
      gold: { shape: "spark" as const, colors: ["#ffd75e", "#fff0b3", "#c09226"], speed: [50, 130] as [number, number], glow: true, gravity: 200, life: [0.5, 0.9] as [number, number] },
      silver: { shape: "spark" as const, colors: ["#ffffff", "#cfe6ff", "#9fb6cc"], speed: [90, 190] as [number, number], glow: true, life: [0.15, 0.35] as [number, number] },
      bronze: { shape: "ember" as const, colors: ["#ffb060", "#d0701e", "#7a4a1a"], speed: [40, 110] as [number, number], gravity: 220, glow: true, life: [0.4, 0.8] as [number, number] },
      neon: { shape: "spark" as const, colors: ["#ff4fcf", "#27d7ff", "#ffffff"], speed: [70, 160] as [number, number], glow: true, life: [0.2, 0.45] as [number, number] },
      // COLLECTION-6: marble is stone, not light — a few fine chips, no glow; Christmas is soft snow with a few warm lights
      marble: { shape: "chip" as const, colors: this.tone === "dark" ? ["#e8eef8", "#9aa6bb", "#5d6678"] : ["#ffffff", "#d7dce6", "#9aa3b2"], speed: [20, 55] as [number, number], life: [0.35, 0.65] as [number, number], spin: 3, gravity: 90 },
      heaven: { shape: "petal" as const, colors: this.cross ? ["#ffe9a0", "#ffd27a", "#fff3c4"] : ["#ffffff", "#fff3c4", "#ffe9a0"], speed: [24, 70] as [number, number], life: [0.8, 1.3] as [number, number], spin: 5, gravity: 30, drag: 0.5 },
      hell: { shape: "ember" as const, colors: ["#ffd27a", "#ff7a2e", "#dc3725"], speed: [40, 110] as [number, number], gravity: -40, glow: true, life: [0.5, 0.9] as [number, number] },
      christmas: { shape: "glow" as const, colors: ["#ffffff", "#e6f4ff", "#ffd27a", "#ff8a7a"], speed: [14, 46] as [number, number], gravity: 38, life: [0.8, 1.3] as [number, number] },
    }[this.kind];
    if (this.kind === "arcade") {
      // a pixel "+score" and a CRT stripe flash at each stop
      if (this.pops.length < 12) this.pops.push({ x, y, t: performance.now(), txt: "+" + (50 * (1 + ((x + y) | 0) % 3)) });
      if (big) this.flare = Math.max(this.flare, 0.6);
    }
    this.fx.emit({ size: [2, 4], ...spec, n }, x, y);
  }

  busy(now: number) {
    const life = PATH_LIFE[this.kind] * 1000;
    return this.fx.busy || this.flare > 0 || this.pops.length > 0 || this.rest.some((p) => now - p.at < LINK_LIFE * 1000) || this.marks.some((m) => now - m.t < life) || [...this.paths.values()].some((p) => p.length && now - p[p.length - 1].t < life);
  }

  paint(g: CanvasRenderingContext2D, now: number, dt: number) {
    if (!this.busy(now)) {
      // nothing to draw: the shared canvas is cleared and its loop stops until the next event
      this.paths.clear();
      this.marks = [];
      return;
    }
    dt = Math.min(0.05, dt);
    this.flare = Math.max(0, this.flare - dt * 0.6);
    const life = PATH_LIFE[this.kind] * 1000;
    this.marks = this.marks.filter((m) => now - m.t < life);
    g.save();
    for (const pts of this.paths.values()) {
      while (pts.length && now - pts[0].t > life) pts.shift();
      if (pts.length > 1) this.drawPath(g, pts, now, life);
    }
    for (const m of this.marks) this.drawMark(g, m, (now - m.t) / life, now);
    const rest = this.rest.filter((p) => now - p.at < LINK_LIFE * 1000).sort((a, b) => a.x - b.x);
    if (rest.length > 1) this.drawLinks(g, rest, now);
    if (this.pops.length) this.drawPops(g, now);
    g.restore();
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    this.fx.drawInto(g, now);
  }

  /** The path itself, written in the theme's material (newest part brightest). */
  private drawPath(g: CanvasRenderingContext2D, pts: Pt[], now: number, life: number) {
    const k = this.kind;
    g.lineCap = "round";
    g.lineJoin = "round";
    const seg = (fn: (a: Pt, b: Pt, f: number) => void) => {
      for (let i = 1; i < pts.length; i++) fn(pts[i - 1], pts[i], 1 - (now - pts[i].t) / life);
    };
    if (k === "lightning") {
      // a live wire: the path jitters every frame and flickers
      g.globalCompositeOperation = "lighter";
      for (const [lw, color, alpha] of [[4, "#6f8fff", 0.25], [1.4, "#e6eeff", 0.9]] as const) {
        if (lw > 2 && !fxTierParams().glow) continue; // halo only
        g.strokeStyle = color;
        g.lineWidth = lw;
        g.beginPath();
        pts.forEach((p, i) => {
          const f = 1 - (now - p.t) / life;
          const jx = (Math.random() - 0.5) * 6 * f, jy = (Math.random() - 0.5) * 6 * f;
          if (i) g.lineTo(p.x + jx, p.y + jy);
          else g.moveTo(p.x, p.y);
        });
        g.globalAlpha = alpha * (0.6 + 0.4 * Math.random());
        g.stroke();
      }
      return;
    }
    // Segments are bucketed into 4 age bands and stroked once per band (was one stroke per segment).
    const banded = (style: (f: number) => void) => {
      const bands: (Path2D | null)[] = [null, null, null, null];
      for (let i = 1; i < pts.length; i++) {
        const f = 1 - (now - pts[i].t) / life;
        if (f <= 0) continue;
        const b = Math.min(3, Math.floor(f * 4));
        const path = (bands[b] ??= new Path2D());
        path.moveTo(pts[i - 1].x, pts[i - 1].y);
        path.lineTo(pts[i].x, pts[i].y);
      }
      bands.forEach((path, b) => {
        if (!path) return;
        style((b + 0.5) / 4);
        g.stroke(path);
      });
    };
    if (k === "lava") {
      // a molten track that cools from white-hot to dark rock behind the die
      banded((f) => {
        g.globalCompositeOperation = f > 0.35 ? "lighter" : "source-over";
        g.strokeStyle = f > 0.8 ? "#fff0c8" : f > 0.55 ? "#ffb067" : f > 0.35 ? "#ff6a1a" : "#3a1d14";
        g.lineWidth = 2 + 3 * f;
        g.globalAlpha = f > 0.35 ? 0.85 : 0.5 * (f / 0.35) + 0.1;
      });
      return;
    }
    if (k === "zen") {
      // a rake pulled through the sand: a dark furrow with a light ridge beside it
      g.strokeStyle = "#5a4a2a";
      g.lineWidth = 3;
      banded((f) => (g.globalAlpha = 0.28 * f));
      g.strokeStyle = "#fff4d0";
      g.lineWidth = 1;
      banded((f) => (g.globalAlpha = 0.3 * f));
      return;
    }
    if (k === "frost") {
      g.globalCompositeOperation = "lighter";
      g.strokeStyle = "#dff6ff";
      g.lineWidth = 2.2;
      banded((f) => (g.globalAlpha = 0.5 * f));
      return;
    }
    if (k === "aurora") {
      g.globalCompositeOperation = "lighter";
      banded((f) => {
        // hue by the band's age (the path keeps its colour gradient, in 4 steps)
        g.strokeStyle = `hsl(${(140 + ((now - (1 - f) * life) / 8) % 120) | 0} 90% 65%)`;
        g.lineWidth = 6 * f + 1;
        g.globalAlpha = 0.28 * f;
      });
      return;
    }
    if (k === "cosmos" || k === "abyss" || k === "sea") {
      // comet tail / glowing wake
      g.globalCompositeOperation = "lighter";
      g.strokeStyle = COLOR[k];
      banded((f) => {
        g.lineWidth = 3.5 * f + 0.5;
        g.globalAlpha = 0.5 * f * f;
      });
      return;
    }
    if (k === "forest") {
      // a vine growing along the path
      g.strokeStyle = "#5f9a36";
      g.lineWidth = 1.6;
      seg((a, b, f) => {
        g.globalAlpha = 0.75 * Math.min(1, f * 3);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.quadraticCurveTo((a.x + b.x) / 2 + Math.sin(b.t / 90) * 4, (a.y + b.y) / 2 + Math.cos(b.t / 90) * 4, b.x, b.y);
        g.stroke();
      });
      return;
    }
    if (k === "meadow") {
      // a wind lane: a pale band where the grass was combed by the die
      g.strokeStyle = "#e4f5b8";
      g.lineWidth = 9;
      banded((f) => (g.globalAlpha = 0.12 * f));
      return;
    }
    if (k === "arcade") {
      // a stepped pixel line: horizontal and vertical runs only
      g.strokeStyle = "#35f0ff";
      g.lineWidth = 2;
      g.lineJoin = "miter";
      g.lineCap = "butt";
      banded((f) => (g.globalAlpha = 0.45 * f));
      return;
    }
    if (k === "nautical") {
      // the route being inked: a dashed line in the chart's red
      g.strokeStyle = "#a33a2a";
      g.lineWidth = 1.8;
      g.setLineDash([4, 5]);
      banded((f) => (g.globalAlpha = 0.8 * f));
      g.setLineDash([]);
      return;
    }
    if (k === "silver") {
      // a mirror streak: a hard white line with a cold halo, gone quickly
      g.lineCap = "round";
      g.strokeStyle = "#9fc4ff";
      g.lineWidth = 6;
      banded((f) => (g.globalAlpha = 0.14 * f));
      g.strokeStyle = "#ffffff";
      g.lineWidth = 1.4;
      banded((f) => (g.globalAlpha = 0.9 * f));
      return;
    }
    if (k === "bronze") {
      // a copper scuff with a faint green bloom at its edge
      g.lineCap = "round";
      g.strokeStyle = "#4aa58a";
      g.lineWidth = 6;
      banded((f) => (g.globalAlpha = 0.12 * f));
      g.strokeStyle = "#d08a4a";
      g.lineWidth = 2.4;
      banded((f) => (g.globalAlpha = 0.6 * f));
      return;
    }
    if (k === "marble") {
      // a polished sheen that follows the stone's grain: a hairline vein beside a soft gloss streak (no glow, no sparkle)
      const dark = this.tone === "dark";
      g.strokeStyle = dark ? "#000000" : "#8d97a6";
      g.lineWidth = 5;
      banded((f) => (g.globalAlpha = (dark ? 0.2 : 0.1) * f));
      g.strokeStyle = dark ? "#dfe6f2" : "#ffffff";
      g.lineWidth = 1.5;
      banded((f) => (g.globalAlpha = 0.55 * f));
      g.strokeStyle = dark ? "#9aa6bb" : "#7b8593";
      g.lineWidth = 0.8;
      seg((a, b, f) => {
        const o = Math.sin(b.t / 140) * 2.6;
        g.globalAlpha = 0.4 * Math.min(1, f * 2);
        g.beginPath();
        g.moveTo(a.x + o, a.y - o);
        g.lineTo(b.x + o, b.y - o);
        g.stroke();
      });
      return;
    }
    if (k === "heaven") {
      // a soft golden wake with a pale core (over the dark hell board the gold runs brighter, as if poured into the cracks)
      g.globalCompositeOperation = "lighter";
      g.strokeStyle = this.cross ? "#ffd27a" : "#ffe9a0";
      g.lineWidth = this.cross ? 6 : 5;
      banded((f) => (g.globalAlpha = (this.cross ? 0.22 : 0.14) * f));
      g.strokeStyle = "#fffbe8";
      g.lineWidth = 1.4;
      banded((f) => (g.globalAlpha = 0.6 * f));
      g.globalCompositeOperation = "source-over";
      return;
    }
    if (k === "hell") {
      // a smouldering wake: a dark scorch with an ember core (on the heaven board the marble is charred under it)
      g.strokeStyle = this.cross ? "#1a0d08" : "#3a0c10";
      g.lineWidth = this.cross ? 6 : 5;
      banded((f) => (g.globalAlpha = (this.cross ? 0.34 : 0.22) * f));
      g.globalCompositeOperation = "lighter";
      g.strokeStyle = "#ff6a2a";
      g.lineWidth = 1.8;
      banded((f) => (g.globalAlpha = 0.55 * f * (0.8 + 0.2 * Math.sin(now / 120))));
      g.globalCompositeOperation = "source-over";
      return;
    }
    if (k === "christmas") {
      // a warm string-light wake: a dim amber halo under the die's path
      g.strokeStyle = "#ffb35a";
      g.lineWidth = 5;
      banded((f) => (g.globalAlpha = 0.1 * f));
      g.strokeStyle = "#fff2d0";
      g.lineWidth = 1.2;
      banded((f) => (g.globalAlpha = 0.5 * f));
      return;
    }
    if (k === "neon") {
      // a neon tube lighting up behind the die: pink core with a cyan halo
      g.lineCap = "round";
      g.strokeStyle = "#27d7ff";
      g.lineWidth = 5;
      banded((f) => (g.globalAlpha = 0.18 * f));
      g.strokeStyle = "#ff4fcf";
      g.lineWidth = 2;
      banded((f) => (g.globalAlpha = 0.7 * f));
      return;
    }
    if (k === "ink") {
      // a dark brush stroke along the path
      g.strokeStyle = "#15120f";
      g.lineWidth = 3;
      g.lineCap = "round";
      banded((f) => (g.globalAlpha = 0.5 * f));
      return;
    }
    // bloom / sakura: a faint coloured wake under the marks
    g.strokeStyle = COLOR[k];
    g.lineWidth = 2;
    banded((f) => (g.globalAlpha = 0.25 * f));
  }

  private drawMark(g: CanvasRenderingContext2D, m: Mark, k: number, now: number) {
    const fade = Math.min(1, (1 - k) * 2.5);
    const grow = Math.min(1, (now - m.t) / 350);
    g.globalCompositeOperation = "source-over";
    switch (this.kind) {
      case "meadow": {
        // combed blades along the lane, leaning the way the die went
        g.strokeStyle = "#cfe8a6";
        g.lineWidth = 1.2;
        g.globalAlpha = 0.6 * fade;
        for (const s of [-1, 1]) {
          const ox = Math.cos(m.a + Math.PI / 2) * 5 * s, oy = Math.sin(m.a + Math.PI / 2) * 5 * s;
          g.beginPath();
          g.moveTo(m.x + ox, m.y + oy);
          g.lineTo(m.x + ox + Math.cos(m.a) * 8, m.y + oy + Math.sin(m.a) * 8);
          g.stroke();
        }
        break;
      }
      case "bloom":
      case "sakura": {
        const s = (this.kind === "bloom" ? 5 : 3.5) * grow * this.power;
        const colors = this.kind === "bloom" ? [["#ff8fb0", "#ffd0e0"], ["#ffd36b", "#fff2b8"], ["#c9a0ff", "#ecdcff"]][m.seed % 3] : ["#ffc4d6", "#ffe3ea"];
        g.save();
        g.translate(m.x, m.y);
        g.rotate(m.seed);
        g.globalAlpha = 0.85 * fade;
        for (let i = 0; i < 5; i++) {
          g.rotate((Math.PI * 2) / 5);
          g.fillStyle = colors[i % 2];
          g.beginPath();
          g.ellipse(0, -s * 0.6, s * 0.35, s * 0.6, 0, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
        break;
      }
      case "forest": {
        g.fillStyle = m.seed % 2 ? "#a9dd67" : "#6fae6a";
        g.globalAlpha = 0.85 * fade;
        g.save();
        g.translate(m.x, m.y);
        g.rotate(m.a + (m.seed % 2 ? 0.9 : -0.9));
        g.beginPath();
        g.ellipse(4 * grow, 0, 4 * grow, 1.8 * grow, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
        break;
      }
      case "frost": {
        g.globalCompositeOperation = "lighter";
        g.strokeStyle = "#ffffff";
        g.lineWidth = 1;
        g.globalAlpha = 0.7 * fade;
        for (let i = 0; i < 3; i++) {
          const a = m.a + Math.PI / 2 + (i * Math.PI) / 3;
          const r = 5 * grow;
          g.beginPath();
          g.moveTo(m.x - Math.cos(a) * r, m.y - Math.sin(a) * r);
          g.lineTo(m.x + Math.cos(a) * r, m.y + Math.sin(a) * r);
          g.stroke();
        }
        break;
      }
      case "zen": {
        // a small raked arc on both sides of the track
        g.strokeStyle = "#5a4a2a";
        g.lineWidth = 1;
        g.globalAlpha = 0.5 * fade;
        for (const side of [-1, 1]) {
          g.beginPath();
          g.arc(m.x, m.y, 5 * grow + 2, m.a + Math.PI / 2 * side - 0.7, m.a + Math.PI / 2 * side + 0.7);
          g.stroke();
        }
        break;
      }
      case "cafe": {
        // a sprinkle dropped on the cloth
        g.strokeStyle = ["#ff7aa2", "#7ad0ff", "#ffd24d", "#8be28b", "#c79bff"][m.seed % 5];
        g.lineWidth = 2;
        g.lineCap = "round";
        g.globalAlpha = 0.9 * fade;
        g.beginPath();
        g.moveTo(m.x, m.y);
        g.lineTo(m.x + Math.cos(m.seed) * 4 * grow, m.y + Math.sin(m.seed) * 4 * grow);
        g.stroke();
        break;
      }
      case "bronze": {
        // a hammered dimple: a dark bowl with a bright lip and a speck of verdigris
        g.strokeStyle = "#e0a868";
        g.lineWidth = 1.2;
        g.globalAlpha = 0.7 * fade;
        g.beginPath();
        g.arc(m.x, m.y, 2 + 3 * grow, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = m.seed % 3 === 0 ? "#4aa58a" : "#5a3516";
        g.globalAlpha = 0.6 * fade;
        g.beginPath();
        g.arc(m.x + 1, m.y + 1, 1.6 * grow, 0, Math.PI * 2);
        g.fill();
        break;
      }
      case "marble": {
        // a short vein branch off the path with a kink and a pinpoint of polish at its tip
        const dark = this.tone === "dark", d = (m.seed % 2 ? 1 : -1), len = 6 + (m.seed % 5);
        const bx = m.x + Math.cos(m.a + d * 1.1) * len * grow, by = m.y + Math.sin(m.a + d * 1.1) * len * grow;
        g.strokeStyle = dark ? "#9aa6bb" : "#7b8593";
        g.lineWidth = 0.9;
        g.lineCap = "round";
        g.globalAlpha = 0.5 * fade;
        g.beginPath();
        g.moveTo(m.x, m.y);
        g.lineTo((m.x + bx) / 2 + d * 1.5, (m.y + by) / 2 - d * 1.5);
        g.lineTo(bx, by);
        g.stroke();
        g.fillStyle = dark ? "#ffffff" : "#ffffff";
        g.globalAlpha = 0.6 * fade;
        g.beginPath();
        g.arc(bx, by, 1, 0, Math.PI * 2);
        g.fill();
        break;
      }
      case "heaven": {
        // a small feather laid along the path (gold when it falls on the hell board)
        const l = 3 + 3 * grow, c = Math.cos(m.a + (m.seed % 5) * 0.5), sn = Math.sin(m.a + (m.seed % 5) * 0.5);
        g.strokeStyle = this.cross ? "#ffe9a0" : "#ffffff";
        g.lineWidth = 1.1;
        g.lineCap = "round";
        g.globalAlpha = 0.85 * fade;
        g.beginPath(); g.moveTo(m.x - c * l, m.y - sn * l); g.lineTo(m.x + c * l, m.y + sn * l); g.stroke();
        g.lineWidth = 0.7;
        g.globalAlpha = 0.55 * fade;
        g.beginPath(); g.moveTo(m.x - c * l * 0.4 - sn * 2, m.y - sn * l * 0.4 + c * 2); g.lineTo(m.x + c * l * 0.3, m.y + sn * l * 0.3); g.moveTo(m.x - c * l * 0.4 + sn * 2, m.y - sn * l * 0.4 - c * 2); g.lineTo(m.x + c * l * 0.3, m.y + sn * l * 0.3); g.stroke();
        break;
      }
      case "hell": {
        // a scorch ring with a hot speck (charred marble when it falls on the heaven board)
        g.strokeStyle = this.cross ? "#2a1610" : "#4a1218";
        g.lineWidth = 1.6;
        g.globalAlpha = 0.55 * fade;
        g.beginPath(); g.arc(m.x, m.y, 2 + 3 * grow, 0, Math.PI * 2); g.stroke();
        g.fillStyle = "#ff8a2a";
        g.globalAlpha = (0.5 + 0.3 * Math.sin(now / 140 + m.seed)) * fade;
        g.beginPath(); g.arc(m.x, m.y, 1.1 * grow + 0.4, 0, Math.PI * 2); g.fill();
        break;
      }
      case "christmas": {
        // alternating string-light bulbs, and now and then a six-spoke snow crystal
        if (m.seed % 4 === 0) {
          g.strokeStyle = "#ffffff";
          g.lineWidth = 1;
          g.globalAlpha = 0.8 * fade;
          const r = 2.5 + 2.5 * grow;
          g.beginPath();
          for (let q = 0; q < 3; q++) { const an = (q * Math.PI) / 3 + m.seed; g.moveTo(m.x - Math.cos(an) * r, m.y - Math.sin(an) * r); g.lineTo(m.x + Math.cos(an) * r, m.y + Math.sin(an) * r); }
          g.stroke();
        } else {
          g.fillStyle = ["#ff6a5a", "#7fdc9a", "#ffd27a", "#9ad0ff"][m.seed % 4];
          g.globalAlpha = (0.55 + 0.25 * Math.sin(now / 160 + m.seed)) * fade;
          g.beginPath();
          g.arc(m.x, m.y, 1.8 * grow + 0.4, 0, Math.PI * 2);
          g.fill();
        }
        break;
      }
      case "gold": {
        // a four-point glint of gold dust
        g.globalCompositeOperation = "lighter";
        g.strokeStyle = "#fff0b3";
        g.lineWidth = 1.2;
        g.globalAlpha = 0.85 * fade;
        const r = 2 + 4 * grow * (0.6 + 0.4 * ((m.seed % 3) / 2));
        g.beginPath();
        g.moveTo(m.x - r, m.y); g.lineTo(m.x + r, m.y); g.moveTo(m.x, m.y - r); g.lineTo(m.x, m.y + r);
        g.stroke();
        break;
      }
      case "arcade": {
        // a pixel block, alternating pink and cyan
        g.globalAlpha = 0.9 * fade;
        g.fillStyle = m.seed % 2 ? "#ff2e93" : "#35f0ff";
        const q = Math.max(2, Math.round(4 * grow));
        g.fillRect(Math.round(m.x / 4) * 4, Math.round(m.y / 4) * 4, q, q);
        break;
      }
      case "ink": {
        // a small ink dot that bleeds into the paper
        g.fillStyle = "#15120f";
        g.globalAlpha = 0.5 * fade;
        g.beginPath();
        g.arc(m.x, m.y, 1.6 + 1.8 * grow, 0, Math.PI * 2);
        g.fill();
        break;
      }
      case "nautical": {
        // a small wave tick along the route
        g.strokeStyle = "#2a7080";
        g.lineWidth = 1.2;
        g.globalAlpha = 0.6 * fade;
        g.beginPath();
        g.moveTo(m.x - 4, m.y + 3);
        g.quadraticCurveTo(m.x - 2, m.y, m.x, m.y + 3);
        g.quadraticCurveTo(m.x + 2, m.y + 6, m.x + 4, m.y + 3);
        g.stroke();
        break;
      }
      case "abyss":
      case "sea":
      case "cosmos":
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.6 * fade;
        g.drawImage(glowSprite(COLOR[this.kind]), m.x - 4, m.y - 4, 8, 8);
        break;
    }
  }

  /** The resting dice joined to each other in the theme's way. */
  private drawLinks(g: CanvasRenderingContext2D, pts: { x: number; y: number; at: number }[], now: number) {
    const youngest = Math.max(...pts.map((p) => p.at));
    const fade = Math.min(1, (LINK_LIFE * 1000 - (now - youngest)) / 1200) * (1 + this.flare);
    const grow = Math.min(1, (now - youngest) / 450);
    const k = this.kind;
    g.globalCompositeOperation = "lighter";
    g.lineCap = "round";
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const bx = a.x + (b.x - a.x) * grow, by = a.y + (b.y - a.y) * grow;
      const mx = (a.x + bx) / 2, my = (a.y + by) / 2;
      switch (k) {
        case "lightning": {
          // chain lightning hopping from die to die
          for (const [lw, color, al] of [[4, "#6f8fff", 0.3], [1.3, "#ffffff", 0.95]] as const) {
            if (lw > 2 && !fxTierParams().glow) continue; // halo only
            g.strokeStyle = color;
            g.lineWidth = lw;
            g.globalAlpha = al * Math.min(1, fade) * (0.5 + 0.5 * Math.random());
            g.beginPath();
            g.moveTo(a.x, a.y);
            for (let s = 1; s <= 6; s++) {
              const t = s / 6;
              g.lineTo(a.x + (bx - a.x) * t + (s < 6 ? (Math.random() - 0.5) * 14 : 0), a.y + (by - a.y) * t + (s < 6 ? (Math.random() - 0.5) * 14 : 0));
            }
            g.stroke();
          }
          break;
        }
        case "lava":
          g.strokeStyle = "#ff6a1a";
          g.lineWidth = 5;
          g.globalAlpha = 0.25 * Math.min(1, fade);
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.quadraticCurveTo(mx + Math.sin(now / 400 + i) * 8, my + 12, bx, by);
          g.stroke();
          g.strokeStyle = "#ffd08a";
          g.lineWidth = 1.6;
          g.setLineDash([5, 9]);
          g.lineDashOffset = -now / 40;
          g.globalAlpha = 0.8 * Math.min(1, fade);
          g.stroke();
          g.setLineDash([]);
          break;
        case "cosmos":
          g.strokeStyle = "#d9c8ff";
          g.lineWidth = 0.9;
          g.setLineDash([3, 4]);
          g.globalAlpha = 0.6 * Math.min(1, fade);
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.lineTo(bx, by);
          g.stroke();
          g.setLineDash([]);
          break;
        case "abyss":
        case "sea":
        case "aurora":
          g.strokeStyle = k === "abyss" ? "#5ff5e4" : k === "sea" ? "#7fe8dc" : `hsl(${(150 + now / 30) % 360} 85% 65%)`;
          g.lineWidth = 2;
          g.globalAlpha = 0.45 * Math.min(1, fade);
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.quadraticCurveTo(mx, my + (k === "aurora" ? -26 : Math.sin(now / 240 + i) * 14), bx, by);
          g.stroke();
          break;
        case "zen": {
          // two raked lines curving around the gap, with a ripple halfway
          g.globalCompositeOperation = "source-over";
          g.strokeStyle = "#e8d9a0";
          g.lineWidth = 1.2;
          g.globalAlpha = 0.65 * Math.min(1, fade);
          for (const o of [-4, 4]) {
            g.beginPath();
            g.moveTo(a.x, a.y + o);
            g.quadraticCurveTo(mx, my + o + Math.sin(now / 500 + i) * 5, bx, by + o);
            g.stroke();
          }
          g.beginPath();
          g.ellipse(mx, my, 7 + 3 * Math.sin(now / 400 + i), 5, 0, 0, Math.PI * 2);
          g.stroke();
          g.globalCompositeOperation = "lighter";
          break;
        }
        case "arcade": {
          // a dashed cyan line with a pixel node on each die
          g.globalCompositeOperation = "source-over";
          g.strokeStyle = "#35f0ff";
          g.lineWidth = 1.6;
          g.setLineDash([4, 4]);
          g.lineDashOffset = -now / 60;
          g.globalAlpha = 0.8 * Math.min(1, fade);
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.lineTo(bx, by);
          g.stroke();
          g.setLineDash([]);
          g.fillStyle = "#ff2e93";
          g.fillRect(Math.round(a.x) - 3, Math.round(a.y) - 3, 6, 6);
          g.globalCompositeOperation = "lighter";
          break;
        }
        case "ink": {
          // a brush line curves between the resting dice
          g.globalCompositeOperation = "source-over";
          g.strokeStyle = "#15120f";
          g.lineWidth = 2.2;
          g.lineCap = "round";
          g.globalAlpha = 0.6 * Math.min(1, fade);
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.quadraticCurveTo(mx, my - 10, bx, by);
          g.stroke();
          g.globalCompositeOperation = "lighter";
          break;
        }
        case "nautical": {
          // the route joins the dice; a little boat sails along each leg
          g.globalCompositeOperation = "source-over";
          g.strokeStyle = "#a33a2a";
          g.lineWidth = 1.6;
          g.setLineDash([4, 5]);
          g.globalAlpha = 0.85 * Math.min(1, fade);
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.quadraticCurveTo(mx, my - 14, bx, by);
          g.stroke();
          g.setLineDash([]);
          const u = (now / 1800 + i * 0.37) % 1, ux = (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * mx + u * u * bx, uy = (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * (my - 14) + u * u * by;
          g.fillStyle = "#f6ecd2";
          g.strokeStyle = "#5a3a12";
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(ux, uy - 9);
          g.lineTo(ux + 5, uy);
          g.lineTo(ux - 1, uy);
          g.closePath();
          g.fill();
          g.stroke();
          g.fillStyle = "#5a3a12";
          g.fillRect(ux - 6, uy, 12, 3);
          g.globalCompositeOperation = "lighter";
          break;
        }
        case "silver": {
          // a thin chrome wire with a bright glint running along it
          g.strokeStyle = "#cfe6ff";
          g.lineWidth = 1.6;
          g.globalAlpha = 0.8 * Math.min(1, fade);
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(bx, by); g.stroke();
          g.strokeStyle = "#ffffff";
          g.lineWidth = 0.7;
          g.globalAlpha = 0.9 * Math.min(1, fade);
          g.beginPath(); g.moveTo(a.x, a.y - 1); g.lineTo(bx, by - 1); g.stroke();
          const u = (now / 900 + i * 0.4) % 1;
          g.fillStyle = "#ffffff";
          g.globalAlpha = 0.95 * Math.min(1, fade);
          g.beginPath(); g.arc(a.x + (bx - a.x) * u, a.y + (by - a.y) * u, 2.4, 0, Math.PI * 2); g.fill();
          break;
        }
        case "bronze": {
          // a riveted copper strap between the dice
          g.strokeStyle = "#5a3516";
          g.lineWidth = 4;
          g.globalAlpha = 0.75 * Math.min(1, fade);
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(bx, by); g.stroke();
          g.strokeStyle = "#d08a4a";
          g.lineWidth = 2;
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(bx, by); g.stroke();
          g.fillStyle = "#f0c890";
          const rv = Math.max(2, Math.round(5 * fxTierParams().linkDetail));
          for (let s = 1; s < rv; s++) { const t = s / rv; g.beginPath(); g.arc(a.x + (bx - a.x) * t, a.y + (by - a.y) * t, 1.5, 0, Math.PI * 2); g.fill(); }
          break;
        }
        case "marble": {
          // a hairline vein with a few kinks between the dice, and a soft gloss that slides along it
          const dark = this.tone === "dark", dx = bx - a.x, dy = by - a.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
          g.strokeStyle = dark ? "#9aa6bb" : "#7b8593";
          g.lineWidth = 1;
          g.globalAlpha = 0.55 * Math.min(1, fade);
          g.beginPath();
          g.moveTo(a.x, a.y);
          for (let s = 1; s < 5; s++) { const t = s / 5, o = Math.sin(i * 3 + s * 2.3) * 4; g.lineTo(a.x + dx * t + nx * o, a.y + dy * t + ny * o); }
          g.lineTo(bx, by);
          g.stroke();
          const u = (now / 1400 + i * 0.37) % 1;
          g.strokeStyle = dark ? "#e8eef8" : "#ffffff";
          g.lineWidth = 2.2;
          g.globalAlpha = 0.65 * Math.min(1, fade);
          g.beginPath();
          g.moveTo(a.x + dx * Math.max(0, u - 0.08), a.y + dy * Math.max(0, u - 0.08));
          g.lineTo(a.x + dx * Math.min(1, u + 0.08), a.y + dy * Math.min(1, u + 0.08));
          g.stroke();
          break;
        }
        case "heaven": {
          // a thread of light with a small halo ring that glides between the dice
          g.globalCompositeOperation = "lighter";
          g.strokeStyle = this.cross ? "#ffd27a" : "#ffe9a0";
          g.lineWidth = 4;
          g.globalAlpha = 0.16 * Math.min(1, fade);
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(bx, by); g.stroke();
          g.strokeStyle = "#fffbe8";
          g.lineWidth = 1.2;
          g.globalAlpha = 0.8 * Math.min(1, fade);
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(bx, by); g.stroke();
          const hu = (now / 1400 + i * 0.37) % 1;
          g.lineWidth = 1.4;
          g.beginPath(); g.ellipse(a.x + (bx - a.x) * hu, a.y + (by - a.y) * hu, 5, 2.4, 0, 0, Math.PI * 2); g.stroke();
          g.globalCompositeOperation = "source-over";
          break;
        }
        case "hell": {
          // a jagged red crack between the dice, breathing
          const dx = bx - a.x, dy = by - a.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
          const segs = Math.max(4, Math.round(8 * fxTierParams().linkDetail));
          const zig = () => {
            g.beginPath(); g.moveTo(a.x, a.y);
            for (let q = 1; q < segs; q++) { const t = q / segs, off = (((q * 7 + i * 3) % 5) - 2) * 2.6; g.lineTo(a.x + dx * t + nx * off, a.y + dy * t + ny * off); }
            g.lineTo(bx, by);
          };
          g.globalCompositeOperation = "lighter";
          g.strokeStyle = "#ff3a1c";
          g.lineWidth = 4;
          g.globalAlpha = 0.16 * Math.min(1, fade) * (0.7 + 0.3 * Math.sin(now / 200 + i));
          zig(); g.stroke();
          g.strokeStyle = "#ffcf7a";
          g.lineWidth = 1.2;
          g.globalAlpha = 0.85 * Math.min(1, fade);
          zig(); g.stroke();
          g.globalCompositeOperation = "source-over";
          break;
        }
        case "christmas": {
          // a string of lights sagging between the dice, bulbs twinkling in turn
          g.strokeStyle = "#3d5a45";
          g.lineWidth = 1.2;
          g.globalAlpha = 0.7 * Math.min(1, fade);
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.quadraticCurveTo(mx, my + 12, bx, by);
          g.stroke();
          const bulbs = Math.max(3, Math.round(6 * fxTierParams().linkDetail));
          for (let s = 1; s < bulbs; s++) {
            const t = s / bulbs, x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mx + t * t * bx, y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * (my + 12) + t * t * by;
            g.fillStyle = ["#ff6a5a", "#7fdc9a", "#ffd27a", "#9ad0ff"][s % 4];
            g.globalAlpha = (0.55 + 0.4 * Math.max(0, Math.sin(now / 280 + s * 1.7 + i))) * Math.min(1, fade);
            g.beginPath();
            g.arc(x, y, 2.2, 0, Math.PI * 2);
            g.fill();
          }
          break;
        }
        case "neon": {
          // a straight neon line, pink with a cyan halo, flickering like a sign
          const flick = 0.75 + 0.25 * Math.sin(now / 90 + i * 2);
          g.strokeStyle = "#27d7ff";
          g.lineWidth = 5;
          g.globalAlpha = 0.18 * Math.min(1, fade) * flick;
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(bx, by); g.stroke();
          g.strokeStyle = "#ff4fcf";
          g.lineWidth = 1.8;
          g.globalAlpha = 0.9 * Math.min(1, fade) * flick;
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(bx, by); g.stroke();
          break;
        }
        case "frost":
          g.strokeStyle = "#dff6ff";
          g.lineWidth = 1.2;
          g.globalAlpha = 0.65 * Math.min(1, fade);
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.lineTo(bx, by);
          g.stroke();
          const ticks = Math.max(2, Math.round(6 * fxTierParams().linkDetail));
          for (let s = 1; s < ticks; s++) {
            const t = s / ticks, x = a.x + (bx - a.x) * t, y = a.y + (by - a.y) * t, n = Math.atan2(by - a.y, bx - a.x) + Math.PI / 2;
            g.beginPath();
            g.moveTo(x - Math.cos(n) * 4, y - Math.sin(n) * 4);
            g.lineTo(x + Math.cos(n) * 4, y + Math.sin(n) * 4);
            g.stroke();
          }
          break;
        default: {
          // meadow / bloom / sakura / forest: a garland or root between the dice
          g.globalCompositeOperation = "source-over";
          g.strokeStyle = k === "forest" ? "#6b4a2a" : k === "meadow" ? "#8cc152" : k === "cafe" ? "#fff0f4" : k === "gold" ? "#d9a62a" : "#b56a7a";
          g.lineWidth = 1.4;
          g.globalAlpha = 0.6 * Math.min(1, fade);
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.quadraticCurveTo(mx, my + 10, bx, by);
          g.stroke();
          g.fillStyle = k === "forest" ? "#a9dd67" : k === "meadow" ? "#ffffff" : k === "gold" ? "#fff0b3" : COLOR[k];
          const dots = Math.max(2, Math.round(5 * fxTierParams().linkDetail));
          for (let s = 1; s < dots; s++) {
            const t = s / dots, x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mx + t * t * bx, y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * (my + 10) + t * t * by;
            g.beginPath();
            g.arc(x, y, 2.2, 0, Math.PI * 2);
            g.fill();
          }
          g.globalCompositeOperation = "lighter";
        }
      }
    }
  }

  /** Pixel "+score" glyphs rising from the dice that stopped (arcade). */
  private drawPops(g: CanvasRenderingContext2D, now: number) {
    this.pops = this.pops.filter((p) => now - p.t < 900);
    g.globalCompositeOperation = "source-over";
    g.font = "700 13px ui-monospace, monospace";
    g.textAlign = "center";
    for (const p of this.pops) {
      const k = (now - p.t) / 900;
      g.globalAlpha = 1 - k * k;
      g.fillStyle = "#ffe36e";
      g.fillText(p.txt, p.x, p.y - 14 - k * 24);
    }
    g.globalAlpha = 1;
  }

  dispose() {
    this.off();
    this.rect.dispose();
    this.fx.dispose();
    this.lease.release();
  }
}
