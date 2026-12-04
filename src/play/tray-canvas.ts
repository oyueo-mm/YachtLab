import { framesFor, subscribeClock, wakeClock } from "../fx-clock";
import { fxTierParams, onFxTier } from "../fx-quality";

/**
 * ONE canvas per dice tray for every decorative painter (COSMETIC-PERF-1, 2026-12-01): the board's living
 * scene (BoardFxLayer) and the theme synergy (SynergyFxLayer) both draw into it, in that order, on the
 * shared frame clock (src/fx-clock.ts). Before, each had its own canvas, rAF loop, clear and frame rate, so a
 * volcano board + lava dice stacked two extra full-tray canvases that repainted at different moments.
 *
 * The host owns what is common: the canvas, its size and pixel ratio (adaptive tier), the resize / visibility
 * observers, the frame interval (environment-only vs a reaction running) and the "roll first" hold that lets
 * the dice's first frames go before any decoration. A painter only draws.
 */
export interface TrayPainter {
  /** Tray size in CSS px (also after a pixel-ratio change). */
  layout(w: number, h: number): void;
  /** Draws every frame even when nothing reacts (a living environment). */
  ambient: boolean;
  /** A reaction / particles / path is alive: the host then runs at the reaction rate. */
  busy(now: number): boolean;
  /** Slow ambient scenes ask for a longer environment-only frame interval (ms); the host takes the largest. */
  envMs?: number;
  /** `g` is cleared, transform = pixel ratio, composite = source-over. Leave it so. */
  paint(g: CanvasRenderingContext2D, now: number, dt: number, t: number): void;
}

/** Diagnostics for tests / the perf probe: frames drawn by tray canvases, painters and canvases alive. */
export const trayStats = { frames: 0, layers: 0, canvases: 0 };
if (typeof window !== "undefined") (window as unknown as { __yachtlabBoardFx?: typeof trayStats }).__yachtlabBoardFx = trayStats;

/** Two frames: the dice table draws the start of a throw before any decorative layer redraws. */
export const ROLL_PRIORITY_MS = 40;

const hosts = new WeakMap<HTMLElement, TrayCanvas>();

export class TrayCanvas {
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D | null;
  private painters: { p: TrayPainter; order: number }[] = [];
  private w = 1;
  private h = 1;
  private ratio = 1;
  private visible = true;
  private dirty = false;
  private holdUntil = 0;
  private budget = 1;
  private start = performance.now();
  private io: IntersectionObserver | null = null;
  private ro: ResizeObserver;
  private offClock: () => void;
  private offTier: () => void;
  private onVis = () => wakeClock();

  private constructor(private tray: HTMLElement) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "board-fx-canvas";
    this.canvas.setAttribute("aria-hidden", "true");
    this.g = this.canvas.getContext("2d");
    tray.prepend(this.canvas);
    trayStats.canvases++;
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(tray);
    if (typeof IntersectionObserver !== "undefined") {
      this.io = new IntersectionObserver((en) => {
        this.visible = en.some((x) => x.isIntersecting);
        wakeClock();
      });
      this.io.observe(tray);
    }
    document.addEventListener("visibilitychange", this.onVis);
    // a tier change (set at a throw start) re-sizes the canvas: resolution follows the tier
    this.offTier = onFxTier(() => this.layout());
    this.offClock = subscribeClock({
      want: () => this.want(),
      every: () => this.every(),
      run: (now, dt) => this.frame(now, dt),
    });
    this.layout();
  }

  /** The host of a tray (created on first use) with `p` added; `release()` removes it and, when last, the canvas. */
  static acquire(tray: HTMLElement, p: TrayPainter, order: number, mark: { className?: string; data?: [string, string]; budget: number }) {
    let host = hosts.get(tray);
    if (!host) {
      host = new TrayCanvas(tray);
      hosts.set(tray, host);
    }
    if (mark.className) host.canvas.classList.add(mark.className);
    if (mark.data) host.canvas.dataset[mark.data[0]] = mark.data[1];
    host.budget = mark.budget;
    host.painters.push({ p, order });
    host.painters.sort((a, b) => a.order - b.order);
    trayStats.layers++;
    p.layout(host.w, host.h);
    wakeClock();
    const h = host;
    return {
      host: h,
      release() {
        h.painters = h.painters.filter((x) => x.p !== p);
        trayStats.layers--;
        if (mark.className) h.canvas.classList.remove(mark.className);
        if (mark.data) delete h.canvas.dataset[mark.data[0]];
        if (!h.painters.length) h.dispose();
      },
    };
  }

  /** Decorative drawing pauses this long (a throw started): the dice's first frames come first. */
  hold(ms = ROLL_PRIORITY_MS) {
    this.holdUntil = performance.now() + ms;
  }
  get isVisible() {
    return this.visible;
  }
  get size() {
    return { w: this.w, h: this.h };
  }
  wake() {
    wakeClock();
  }

  private active(now: number) {
    return this.painters.some(({ p }) => p.ambient || p.busy(now));
  }
  private want() {
    return !!this.g && this.visible && !document.hidden && (this.dirty || this.active(performance.now()));
  }
  private every() {
    const q = fxTierParams();
    const now = performance.now();
    const busy = this.painters.some(({ p }) => p.busy(now));
    return framesFor(busy ? q.reactMs : Math.max(q.envMs, this.budget < 0.75 ? 39 : 0, ...this.painters.map(({ p }) => p.envMs ?? 0)));
  }
  private frame(now: number, dt: number) {
    if (now < this.holdUntil) return;
    const g = this.g;
    if (!g) return;
    trayStats.frames++;
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    const t = (now - this.start) / 1000;
    const before = this.active(performance.now());
    for (const { p } of this.painters) {
      p.paint(g, now, dt, t);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }
    // the frame after the last reaction is cleared once more, then the loop stops
    this.dirty = before || this.active(performance.now());
  }

  private layout() {
    const r = this.tray.getBoundingClientRect();
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.ratio = Math.min(fxTierParams().canvas, window.devicePixelRatio || 1);
    const pw = Math.round(this.w * this.ratio), ph = Math.round(this.h * this.ratio);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    this.canvas.style.width = this.w + "px";
    this.canvas.style.height = this.h + "px";
    for (const { p } of this.painters) p.layout(this.w, this.h);
    this.dirty = true;
    wakeClock();
  }

  private dispose() {
    hosts.delete(this.tray);
    this.offClock();
    this.offTier();
    document.removeEventListener("visibilitychange", this.onVis);
    this.io?.disconnect();
    this.ro.disconnect();
    this.canvas.remove();
    trayStats.canvases--;
  }
}
