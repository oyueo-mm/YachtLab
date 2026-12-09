import { DiceInput } from "./input";
import { probeCaps, FULLSCREEN_VS, type GL } from "./gl";

/**
 * ENGINE-NEXT-2B runtime: one WebGL2 canvas inside the dice tray (under the dice), one board scene, a fixed-step
 * simulation clock, and the measurements the lab shows. Nothing here is mounted by the game: the lab loads it on demand.
 *
 *  Lv.1  still life: one frame, redrawn only when something changes (also what a reduced-motion player would see).
 *  Lv.2  the environment moves (current, wind, grass, mist, light).
 *  Lv.3  + the dice act on it (ripples, gusts and vortices, pressed grass, ink drops, sand craters).
 */
export type Level = 1 | 2 | 3;
export type QualityName = "low" | "mid" | "high";
export type QualityParams = {
  /** Height in cells of the simulation grids (width follows the tray's aspect). */
  sim: number;
  /** Multiplier on particle counts. */
  particles: number;
  /** Multiplier on instanced blade counts. */
  blades: number;
  /** Iterations of the caustic / light functions. */
  detail: number;
  aa: boolean;
};
export const QUALITY: Record<QualityName, QualityParams> = {
  low: { sim: 72, particles: 0.35, blades: 0.35, detail: 2, aa: false },
  mid: { sim: 108, particles: 0.7, blades: 0.65, detail: 3, aa: true },
  high: { sim: 156, particles: 1, blades: 1, detail: 4, aa: true },
};
export const QUALITY_LABEL: Record<QualityName, string> = { low: "낮음", mid: "보통", high: "높음" };

export type Rt = {
  gl: GL;
  canvas: HTMLCanvasElement;
  /** An empty vertex array for full-screen triangles. */
  vao: WebGLVertexArrayObject;
  /** Drawing buffer size in pixels. */
  w: number;
  h: number;
  /** Tray aspect (w / h): world x runs 0..A, world y 0..1. */
  A: number;
  level: Level;
  q: QualityParams;
  /** Scene clock in seconds (frozen at Lv.1). */
  t: number;
  input: DiceInput;
  /** A baked floor from the legacy board art, as a canvas (null when it cannot be made). */
  art: (key: string) => Promise<HTMLCanvasElement | null>;
  /** Marks the still frame stale (artwork arrived, level changed). */
  invalidate: () => void;
};
export interface NextScene {
  readonly id: string;
  init(rt: Rt): void;
  /** The buffer or the aspect changed. */
  resize(rt: Rt): void;
  /** `n` fixed steps of 1/60 s are due (0..3); `dt` is the frame time (clamped). */
  update(rt: Rt, dt: number, n: number): void;
  draw(rt: Rt): void;
  dispose(): void;
}
export type SceneFactory = () => NextScene;

export const STEP = 1 / 60;
const STILL_T = 3.2;

export type Stat = { mean: number; p50: number; p95: number; p99: number; max: number };
const stat = (xs: number[]): Stat => {
  if (!xs.length) return { mean: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const s = [...xs].sort((a, b) => a - b), q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { mean: xs.reduce((a, b) => a + b, 0) / xs.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: s[s.length - 1] };
};
export type Snapshot = {
  /** JS time spent recording the frame (simulation passes + draw calls). */
  cpuMs: Stat;
  /** GPU time of the frame (EXT_disjoint_timer_query_webgl2), null when the browser does not offer it. */
  gpuMs: Stat | null;
  buffer: string;
  renderer: string;
  software: boolean;
  gpuTimer: boolean;
};

const RING = 480;
class Ring {
  private a: number[] = [];
  push(v: number) { this.a.push(v); if (this.a.length > RING) this.a.shift(); }
  get values() { return this.a; }
  clear() { this.a = []; }
}

/** GPU frame time through EXT_disjoint_timer_query_webgl2 (results arrive a few frames late). */
class GpuTimer {
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private pending: WebGLQuery[] = [];
  private open: WebGLQuery | null = null;
  readonly ring = new Ring();
  constructor(private gl: GL) {
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as GpuTimer["ext"];
  }
  get available() { return !!this.ext; }
  begin() {
    if (!this.ext || this.open || this.pending.length > 4) return;
    const q = this.gl.createQuery()!;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.open = q;
  }
  end() {
    if (!this.ext || !this.open) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.open);
    this.open = null;
  }
  poll() {
    const gl = this.gl;
    if (!this.ext) return;
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.pending.length) {
      const q = this.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      if (!disjoint) this.ring.push(Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 1e6);
      gl.deleteQuery(q);
      this.pending.shift();
    }
  }
}

export type NextGfxOptions = {
  tray: HTMLElement;
  factory: SceneFactory;
  level: Level;
  quality: QualityName;
  /** Drawing-buffer pixels per CSS pixel (before the device pixel ratio cap). */
  scale: number;
  art: Rt["art"];
  onLost?: (why: string) => void;
};

export class NextGfx {
  readonly canvas: HTMLCanvasElement;
  private gl: GL;
  private rt: Rt;
  private scene: NextScene;
  private input: DiceInput;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private clock = 0;
  private dirty = true;
  private visible = true;
  private disposed = false;
  private lostWhy = "";
  private ro: ResizeObserver;
  private io: IntersectionObserver | null = null;
  private onVis = () => this.wake();
  private cpu = new Ring();
  private timer: GpuTimer;
  private measuring = false;
  private bufferLabel = "";

  constructor(private o: NextGfxOptions) {
    const caps = probeCaps();
    if (!caps.ok) throw new Error(caps.reason);
    this.canvas = document.createElement("canvas");
    this.canvas.className = "board-fx-canvas nextgfx-canvas";
    this.canvas.setAttribute("aria-hidden", "true");
    const q = QUALITY[o.quality];
    const gl = this.canvas.getContext("webgl2", { alpha: false, antialias: q.aa, depth: true, premultipliedAlpha: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 컨텍스트를 만들 수 없어요.");
    gl.getExtension("EXT_color_buffer_float");
    gl.getExtension("EXT_color_buffer_half_float");
    gl.getExtension("OES_texture_float_linear");
    this.gl = gl;
    this.timer = new GpuTimer(gl);
    this.input = new DiceInput(o.tray, () => this.wake());
    this.rt = {
      gl, canvas: this.canvas, vao: gl.createVertexArray()!, w: 1, h: 1, A: 1, level: o.level, q, t: STILL_T, input: this.input,
      art: o.art, invalidate: () => { this.dirty = true; this.wake(); },
    };
    this.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.fail("그래픽 컨텍스트가 끊겼어요."); });
    o.tray.prepend(this.canvas);
    this.scene = o.factory();
    this.measure();
    try {
      this.scene.init(this.rt);
      this.scene.resize(this.rt);
    } catch (e) {
      this.dispose();
      throw e;
    }
    this.ro = new ResizeObserver(() => { this.measure(); this.scene.resize(this.rt); this.dirty = true; this.wake(); });
    this.ro.observe(o.tray);
    if (typeof IntersectionObserver !== "undefined") {
      this.io = new IntersectionObserver((en) => { this.visible = en.some((x) => x.isIntersecting); this.wake(); });
      this.io.observe(o.tray);
    }
    document.addEventListener("visibilitychange", this.onVis);
    this.wake();
  }

  private fail(why: string) {
    if (this.disposed || this.lostWhy) return;
    this.lostWhy = why;
    this.o.onLost?.(why);
  }

  /** Sizes the drawing buffer: CSS size × device pixel ratio × the lab's resolution scale, capped to 2.6 million pixels. */
  private measure() {
    const r = this.o.tray.getBoundingClientRect();
    const cw = Math.max(1, r.width), ch = Math.max(1, r.height);
    let k = Math.min(window.devicePixelRatio || 1, 2) * this.o.scale;
    const cap = 2.6e6;
    if (cw * ch * k * k > cap) k = Math.sqrt(cap / (cw * ch));
    const w = Math.max(2, Math.round(cw * k)), h = Math.max(2, Math.round(ch * k));
    this.canvas.style.width = cw + "px";
    this.canvas.style.height = ch + "px";
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.rt.w = w; this.rt.h = h; this.rt.A = cw / ch;
    this.input.setAspect(this.rt.A);
    this.bufferLabel = `${w}×${h}`;
  }

  setLevel(level: Level) {
    if (this.rt.level === level) return;
    this.rt.level = level;
    this.input.clear();
    this.dirty = true;
    this.wake();
  }
  get level() { return this.rt.level; }

  /** Starts / stops collecting frame statistics (cleared on start). */
  setMeasuring(on: boolean) {
    this.measuring = on;
    if (on) { this.cpu.clear(); this.timer.ring.clear(); }
  }
  snapshot(): Snapshot {
    const caps = probeCaps();
    return {
      cpuMs: stat(this.cpu.values),
      gpuMs: this.timer.available && this.timer.ring.values.length ? stat(this.timer.ring.values) : null,
      buffer: this.bufferLabel,
      renderer: caps.renderer,
      software: caps.software,
      gpuTimer: this.timer.available,
    };
  }

  private wake() {
    if (this.raf || this.disposed) return;
    if (!this.visible || document.hidden) return;
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private frame(now: number) {
    this.raf = 0;
    if (this.disposed || this.lostWhy) return;
    const gl = this.gl;
    if (gl.isContextLost()) { this.fail("그래픽 컨텍스트가 끊겼어요."); return; }
    const moving = this.rt.level >= 2;
    const dtRaw = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    if (!moving && !this.dirty) { this.last = 0; return; }
    const a = performance.now();
    this.timer.begin();
    let n = 0;
    if (moving) {
      this.clock += dtRaw;
      this.acc += dtRaw;
      n = Math.min(3, Math.floor(this.acc / STEP));
      this.acc -= n * STEP;
      if (this.acc > STEP * 2) this.acc = 0;
      this.rt.t = this.clock;
      this.input.update(now);
      if (this.rt.level < 3) this.input.clear();
    } else this.rt.t = STILL_T;
    try {
      this.scene.update(this.rt, dtRaw, n);
      this.scene.draw(this.rt);
    } catch (e) {
      this.fail(e instanceof Error ? e.message : String(e));
      return;
    }
    this.timer.end();
    this.timer.poll();
    if (this.measuring) this.cpu.push(performance.now() - a);
    this.dirty = false;
    if (moving) this.raf = requestAnimationFrame((t) => this.frame(t));
    else this.last = 0;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.io?.disconnect();
    document.removeEventListener("visibilitychange", this.onVis);
    this.input.dispose();
    try { this.scene.dispose(); } catch { /* the context may be gone */ }
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.canvas.remove();
  }
}

export { FULLSCREEN_VS };
