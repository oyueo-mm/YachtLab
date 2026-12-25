import { DiceInput } from "./input";
import { probeCaps, FULLSCREEN_VS, perf, programsReady, resetGlState, type GL } from "./gl";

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
  /** Edge of a die in tray heights, where the dice on this tray are not the size the game's table gives them. */
  die?: number;
  /** Spots a scene leaves free of tall growth, [x 0..A, y 0..1 from the bottom, radius in tray heights]; asked for whenever the scene is laid out. */
  clear?: () => [number, number, number][];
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
  /** False while the scene still waits for pictures it cannot do without: the first frame is held and the tray keeps the floor it had. Throws when they will not come. */
  picturesReady?(): boolean;
  dispose(): void;
}
export type SceneFactory = () => NextScene;

export const STEP = 1 / 60;
export const STILL_T = 3.2;
/** How long a board may wait for its pictures before the tray falls back (a slow line; the tray shows its floor meanwhile). */
const PICTURES_MS = 20000;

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


/**
 * ENGINE-NEXT-PERF-1 context pool. A WebGL context (and the programs compiled in it) is the expensive part of entering a board, so a finished mount
 * parks its canvas + context instead of losing it, and the next mount (another board, another level, a quality change, the same board again) takes
 * it over: no second context, no second shader compile. At most POOL_MAX contexts are parked, each is dropped after PARK_MS of disuse, and a parked
 * canvas shrinks to 1×1 so it holds no drawing buffer. `antialias` is a context attribute, so a parked context serves only mounts of the same kind.
 */
type Slot = { canvas: HTMLCanvasElement; gl: GL; vao: WebGLVertexArrayObject; aa: boolean; busy: boolean; timer: number; owned: Map<object, string> };
const KINDS = ["Texture", "Buffer", "Framebuffer", "Renderbuffer", "TransformFeedback", "VertexArray", "Query"] as const;
/**
 * A pooled context outlives its scenes, so whatever a scene forgot to delete would pile up in it (a lost context used to hide that). The slot records
 * every GPU object a mount creates and deletes the leftovers when the mount ends; `perf.leaked` counts them so a scene that leaks is visible in the numbers.
 * Programs are not tracked: they belong to the context's program store.
 */
function trackOwned(gl: GL, owned: Map<object, string>) {
  const g = gl as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const k of KINDS) {
    const make = g["create" + k].bind(gl), drop = g["delete" + k].bind(gl);
    g["create" + k] = () => { const o = make() as object | null; if (o) owned.set(o, k); return o; };
    g["delete" + k] = (o: unknown) => { owned.delete(o as object); return drop(o); };
  }
}
function sweepOwned(s: Slot) {
  const proto = WebGL2RenderingContext.prototype as unknown as Record<string, (this: GL, o: unknown) => void>;
  for (const [o, k] of s.owned) { perf.leaked++; try { proto["delete" + k].call(s.gl, o); } catch { /* context gone */ } }
  s.owned.clear();
}
const POOL_MAX = 2;
const PARK_MS = 180000;
const pool: Slot[] = [];
const dropSlot = (s: Slot) => {
  window.clearTimeout(s.timer);
  const i = pool.indexOf(s);
  if (i >= 0) pool.splice(i, 1);
  try { s.gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* already gone */ }
  s.canvas.remove();
};
function acquireSlot(aa: boolean): { slot: Slot; reused: boolean } {
  for (const s of pool) {
    if (s.busy || s.aa !== aa) continue;
    if (s.gl.isContextLost()) { dropSlot(s); break; }
    window.clearTimeout(s.timer);
    s.busy = true;
    perf.reused++;
    perf.parked = pool.filter((x) => !x.busy).length;
    return { slot: s, reused: true };
  }
  const canvas = document.createElement("canvas");
  canvas.className = "board-fx-canvas nextgfx-canvas";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: aa, depth: true, premultipliedAlpha: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("Cannot create a WebGL2 context.");
  gl.getExtension("KHR_parallel_shader_compile");
  gl.getExtension("EXT_color_buffer_float");
  gl.getExtension("EXT_color_buffer_half_float");
  gl.getExtension("OES_texture_float_linear");
  perf.contexts++;
  const slot: Slot = { canvas, gl, vao: gl.createVertexArray()!, aa, busy: true, timer: 0, owned: new Map() };
  trackOwned(gl, slot.owned);
  pool.push(slot);
  return { slot, reused: false };
}
function releaseSlot(s: Slot) {
  s.busy = false;
  if (s.gl.isContextLost() || pool.filter((x) => !x.busy).length > POOL_MAX) return dropSlot(s);
  sweepOwned(s);
  resetGlState(s.gl);
  s.canvas.remove();
  s.canvas.width = 1;
  s.canvas.height = 1;
  perf.parked = pool.filter((x) => !x.busy).length;
  s.timer = window.setTimeout(() => dropSlot(s), PARK_MS);
}

/** Warms the context for a scene without drawing it: the scene creates its programs (compiled in parallel by the driver), then lets go. */
export function prewarmScene(factory: SceneFactory, q: QualityName, art: Rt["art"]): void {
  const caps = probeCaps();
  if (!caps.ok) return;
  const par = QUALITY[q];
  // A mount holds the pool's context right now (the player is already on a board): warming would not find a free slot and would create a second
  // context for nothing (two at once is what a phone's WebGL limit counts), so the warm-up is skipped; the mount compiled what it needs itself.
  if (pool.some((s) => s.busy)) return;
  const { slot } = acquireSlot(par.aa);
  const scene = factory();
  try {
    const rt = {
      gl: slot.gl, canvas: slot.canvas, vao: slot.vao, w: 2, h: 2, A: 1.6, level: 1, q: par, t: STILL_T, input: null as unknown as DiceInput, art, invalidate: () => {},
    } as Rt;
    scene.init(rt);
  } catch { /* the real mount reports it */ }
  try { scene.dispose(); } catch { /* ignore */ }
  releaseSlot(slot);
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
  /** Smallest gap (ms) between frames while the table is at rest; 0 or absent draws every frame. Asked on each frame. */
  restMs?: () => number;
  /** See `Rt.clear`. */
  clear?: Rt["clear"];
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
  private clock = STILL_T;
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

  private slot: Slot;
  private waitSince = performance.now();
  private shown = false;
  private mountedAt = performance.now();
  private onCtxLost = (e: Event) => { e.preventDefault(); this.fail("The graphics context was lost."); };

  constructor(private o: NextGfxOptions) {
    const caps = probeCaps();
    if (!caps.ok) throw new Error(caps.reason);
    const q = QUALITY[o.quality];
    const got = acquireSlot(q.aa);
    this.slot = got.slot;
    const gl = (this.gl = got.slot.gl);
    this.canvas = got.slot.canvas;
    // hidden until the first frame: while the driver finishes compiling, the tray shows its Canvas2D / CSS floor instead of an empty black canvas
    this.canvas.style.visibility = "hidden";
    this.timer = new GpuTimer(gl);
    this.input = new DiceInput(o.tray, () => this.wake());
    this.rt = {
      gl, canvas: this.canvas, vao: got.slot.vao, w: 1, h: 1, A: 1, level: o.level, q, t: STILL_T, input: this.input,
      art: o.art, clear: o.clear, invalidate: () => { this.dirty = true; this.wake(); },
    };
    this.canvas.addEventListener("webglcontextlost", this.onCtxLost);
    o.tray.prepend(this.canvas);
    this.scene = o.factory();
    this.measure();
    const t0 = performance.now();
    try {
      this.scene.init(this.rt);
      this.scene.resize(this.rt);
    } catch (e) {
      this.dispose();
      throw e;
    }
    perf.lastMount = { reusedContext: got.reused ? 1 : 0, initMs: performance.now() - t0 };
    this.ro = new ResizeObserver(() => { this.measure(); this.scene.resize(this.rt); this.dirty = true; this.wake(); });
    this.ro.observe(o.tray);
    if (typeof IntersectionObserver !== "undefined") {
      this.io = new IntersectionObserver((en) => { this.visible = en.some((x) => x.isIntersecting); this.wake(); });
      this.io.observe(o.tray);
    }
    document.addEventListener("visibilitychange", this.onVis);
    this.wake();
  }

  /** Tells the scene how large the dice on it are (edge in CSS pixels). */
  setDie(px: number) { this.rt.die = px / Math.max(1, this.canvas.clientHeight || 1); }

  /** A quality change in place (the effect tier moved): same context, same programs; only the simulation grids, counts and buffer density follow. */
  setQuality(quality: QualityName, scale: number): boolean {
    const q = QUALITY[quality];
    if (q.aa !== this.slot.aa) return false; // antialiasing belongs to the context: the caller rebuilds
    this.o.scale = scale;
    this.rt.q = q;
    this.measure();
    this.scene.resize(this.rt);
    this.dirty = true;
    this.wake();
    return true;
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
    const was = this.rt.level;
    this.rt.level = level;
    this.input.clear();
    // back to the still world: drop what the dice stirred up (heat, pools, wakes) so Lv.1 is always the base environment
    if (level === 1 && was > 1) this.scene.resize(this.rt);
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

  private held = false;
  /** Draws the scene's first frame and then rests on it, whatever the level, until it is let go (a scene waiting behind something else costs nothing). */
  hold(on: boolean) { this.held = on; if (!on) this.wake(); }

  private wake() {
    if (this.raf || this.disposed) return;
    if (this.held && this.shown && !this.dirty) return;
    if (!this.visible || document.hidden) return;
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private frame(now: number) {
    this.raf = 0;
    if (this.disposed || this.lostWhy) return;
    const gl = this.gl;
    if (gl.isContextLost()) { this.fail("The graphics context was lost."); return; }
    // the driver compiles the programs in parallel: hold the first frame (never longer than 10 s) instead of blocking the main thread on the link
    if (!this.shown && !programsReady(gl) && now - this.waitSince < 10000) { this.raf = requestAnimationFrame((t) => this.frame(t)); return; }
    if (!this.shown && this.scene.picturesReady) {
      try {
        if (!this.scene.picturesReady()) {
          if (now - this.waitSince > PICTURES_MS) this.fail("The board's pictures did not arrive in time.");
          else this.raf = requestAnimationFrame((t) => this.frame(t));
          return;
        }
      } catch (e) { this.fail(e instanceof Error ? e.message : String(e)); return; }
    }
    const moving = this.rt.level >= 2;
    // at rest a slow device may ask for fewer frames; a throw, a moment or a change draws at once (the 4 ms allow for the display's own timing)
    const gap = moving && !this.dirty && this.last ? this.o.restMs?.() ?? 0 : 0;
    if (gap && now >= this.input.busyUntil && now - this.last < gap - 4) { this.raf = requestAnimationFrame((t) => this.frame(t)); return; }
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
    if (!this.shown) {
      this.shown = true;
      this.canvas.style.visibility = "";
      if (perf.lastMount) { perf.lastMount.firstFrameAfterMountMs = performance.now() - this.mountedAt; perf.readyWaitMs = performance.now() - this.waitSince; }
    }
    if (this.measuring) this.cpu.push(performance.now() - a);
    this.dirty = false;
    if (moving && !this.held) this.raf = requestAnimationFrame((t) => this.frame(t));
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
    this.canvas.removeEventListener("webglcontextlost", this.onCtxLost);
    this.canvas.style.visibility = "";
    releaseSlot(this.slot);
  }
}

export { FULLSCREEN_VS };
