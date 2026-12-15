/**
 * ENGINE-NEXT-2B: the thin WebGL2 layer of the next-generation board lab (no library; the cost of a thin layer is the point).
 * Coordinates everywhere in this folder are GL-style: origin bottom-left, y up. Only `DiceInput` flips the dice's y.
 */
export type GL = WebGL2RenderingContext;

export type Caps = {
  ok: boolean;
  /** Why the next-generation layer cannot run here (shown in the lab; the board then keeps its Canvas2D scene). */
  reason: string;
  renderer: string;
  /** A software rasteriser (SwiftShader, llvmpipe, …): the frame times then say nothing about a real GPU. */
  software: boolean;
  maxTexture: number;
};

let cached: Caps | null = null;
/** A context that could not be created may be a moment's refusal (too many contexts alive), not the device: it is remembered briefly, not for the tab. */
let refusedAt = -Infinity;
let refused: Caps | null = null;
const REFUSAL_MS = 4000;
/** One throw-away context: WebGL2 with render-to-half-float, the two things every simulation here needs. */
export function probeCaps(): Caps {
  if (cached) return cached;
  if (refused && performance.now() - refusedAt < REFUSAL_MS) return refused;
  const fail = (reason: string, renderer = ""): Caps => (cached = { ok: false, reason, renderer, software: false, maxTexture: 0 });
  if (typeof document === "undefined") return fail("Not a browser.");
  const canvas = document.createElement("canvas");
  let gl: GL | null = null;
  try {
    gl = canvas.getContext("webgl2");
  } catch {
    gl = null;
  }
  if (!gl) {
    // WebGL2 is missing altogether (permanent) or the browser refused one more context (temporary): only a refusal on a browser that has WebGL2 is retried
    if (typeof WebGL2RenderingContext === "undefined") return fail("WebGL2 is not available.");
    refusedAt = performance.now();
    return (refused = { ok: false, reason: "The WebGL2 context could not be created.", renderer: "", software: false, maxTexture: 0 });
  }
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  const hasFloat = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
  let result: Caps;
  if (!hasFloat) result = { ok: false, reason: "Float render targets (EXT_color_buffer_float) are not available.", renderer, software: false, maxTexture: 0 };
  else {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 4, 4, 0, gl.RGBA, gl.HALF_FLOAT, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    result = {
      ok: complete,
      reason: complete ? "" : "Cannot build a half-float render target.",
      renderer,
      software: /swiftshader|llvmpipe|software|softpipe|microsoft basic/i.test(renderer),
      maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
    };
  }
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return (cached = result);
}

export const FULLSCREEN_VS = `#version 300 es
out vec2 vUv;
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

/** Shared GLSL: hashes, value noise, fbm, curl noise. Prepended to every fragment and update shader. */
export const GLSL_COMMON = `
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.02 + vec2(17.3, 9.1); a *= .5; } return s; }
float fbm3(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(5.2, 1.3); a *= .5; } return s; }
vec2 curl(vec2 p){ float e = .05; float a = fbm3(p + vec2(0., e)), b = fbm3(p - vec2(0., e)), c = fbm3(p + vec2(e, 0.)), d = fbm3(p - vec2(e, 0.)); return vec2(a - b, -(c - d)) / (2. * e); }
`;

/* ENGINE-NEXT-PERF-1: programs are shared per GL context (the same shader pair is compiled once per context, whatever scene or mount asks for it),
 * compiled without waiting (KHR_parallel_shader_compile: compile + link are queued here, the status is read only when the program is first used, and
 * the runtime holds the first frame back until the driver reports every program done), and evicted by reference count + age beyond a small cap. */
const COMPLETION_STATUS_KHR = 0x91b1;
const MAX_PROGRAMS = 24;
type Entry = { p: WebGLProgram; v: WebGLShader; f: WebGLShader; name: string; refs: number; ok: boolean; done: boolean; loc: Map<string, WebGLUniformLocation | null> };
type Store = { map: Map<string, Entry>; parallel: boolean };
const stores = new WeakMap<GL, Store>();

/** Counters the runtime reports (window.__yachtlabNextPerf, written by the board mount); they cost nothing to keep. */
export const perf = { contexts: 0, parked: 0, reused: 0, programsBuilt: 0, programHits: 0, programEvicted: 0, leaked: 0, readyWaitMs: 0, lastMount: null as null | Record<string, number> };

function storeOf(gl: GL): Store {
  let s = stores.get(gl);
  if (!s) {
    s = { map: new Map(), parallel: !!gl.getExtension("KHR_parallel_shader_compile") };
    stores.set(gl, s);
  }
  return s;
}

function build(gl: GL, vs: string, fs: string, name: string, varyings?: string[]): Entry {
  const v = gl.createShader(gl.VERTEX_SHADER)!, f = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(v, vs);
  gl.compileShader(v);
  gl.shaderSource(f, fs);
  gl.compileShader(f);
  const p = gl.createProgram()!;
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  if (varyings) gl.transformFeedbackVaryings(p, varyings, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(p);
  perf.programsBuilt++;
  return { p, v, f, name, refs: 0, ok: false, done: false, loc: new Map() };
}

/** Reads the (possibly still pending) link result once; throws with the shader log when the program is bad. */
function verify(gl: GL, st: Store, key: string, e: Entry) {
  if (e.ok) return;
  if (!gl.getProgramParameter(e.p, gl.LINK_STATUS)) {
    const log = (s: WebGLShader, tag: string) => (gl.getShaderParameter(s, gl.COMPILE_STATUS) ? "" : `Shader compile failed (${e.name}.${tag}): ${(gl.getShaderInfoLog(s) ?? "").split("\n").slice(0, 3).join(" ")}`);
    const why = log(e.v, "vs") || log(e.f, "fs") || `Shader link failed (${e.name}): ${gl.getProgramInfoLog(e.p)}`;
    gl.deleteProgram(e.p);
    gl.deleteShader(e.v);
    gl.deleteShader(e.f);
    st.map.delete(key);
    throw new Error(why);
  }
  e.ok = true;
  gl.deleteShader(e.v);
  gl.deleteShader(e.f);
}

/** True when the driver has finished compiling every program of this context (always true without KHR_parallel_shader_compile). */
export function programsReady(gl: GL): boolean {
  const st = stores.get(gl);
  if (!st || !st.parallel) return true;
  for (const e of st.map.values()) {
    if (e.ok || e.done) continue;
    if (!gl.getProgramParameter(e.p, COMPLETION_STATUS_KHR)) return false;
    e.done = true;
  }
  return true;
}

/** A linked program with cached uniform locations and small typed setters. */
export class Prog {
  readonly p: WebGLProgram;
  private e: Entry;
  private st: Store;
  private key: string;
  private released = false;
  constructor(private gl: GL, vs: string, fs: string, name: string, varyings?: string[]) {
    const st = (this.st = storeOf(gl));
    const key = (this.key = `${name}\u0001${varyings ? varyings.join(",") : ""}\u0001${vs}\u0001${fs}`);
    let e = st.map.get(key);
    if (e) {
      perf.programHits++;
      st.map.delete(key); // re-insert: the map's order is the age order
    } else e = build(gl, vs, fs, name, varyings);
    st.map.set(key, e);
    e.refs++;
    this.e = e;
    this.p = e.p;
    if (st.map.size > MAX_PROGRAMS) for (const [k, o] of st.map) {
      if (st.map.size <= MAX_PROGRAMS) break;
      if (o.refs > 0) continue;
      gl.deleteProgram(o.p);
      if (!o.ok) { gl.deleteShader(o.v); gl.deleteShader(o.f); }
      st.map.delete(k);
      perf.programEvicted++;
    }
  }
  private ready() { if (!this.e.ok) verify(this.gl, this.st, this.key, this.e); }
  use() {
    this.ready();
    this.gl.useProgram(this.p);
    return this;
  }
  u(n: string) {
    this.ready();
    let l = this.e.loc.get(n);
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.p, n);
      this.e.loc.set(n, l);
    }
    return l;
  }
  f(n: string, v: number) { const l = this.u(n); if (l) this.gl.uniform1f(l, v); return this; }
  i(n: string, v: number) { const l = this.u(n); if (l) this.gl.uniform1i(l, v); return this; }
  v2(n: string, a: number, b: number) { const l = this.u(n); if (l) this.gl.uniform2f(l, a, b); return this; }
  v3(n: string, a: number, b: number, c: number) { const l = this.u(n); if (l) this.gl.uniform3f(l, a, b, c); return this; }
  v4(n: string, a: number, b: number, c: number, d: number) { const l = this.u(n); if (l) this.gl.uniform4f(l, a, b, c, d); return this; }
  v4a(n: string, data: Float32Array) { const l = this.u(n); if (l) this.gl.uniform4fv(l, data); return this; }
  /** Binds `tex` to unit `unit` and points the sampler `n` at it. */
  tex(n: string, unit: number, tex: WebGLTexture | null) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const l = this.u(n);
    if (l) gl.uniform1i(l, unit);
    return this;
  }
  /** Gives the program back to the context's store: it stays compiled for the next scene that asks for it and is evicted only when unused and old. */
  dispose() {
    if (this.released) return;
    this.released = true;
    this.e.refs = Math.max(0, this.e.refs - 1);
  }
}

/** Puts the context's shared state back to the defaults, so a context handed to another scene carries nothing over from the last one. */
export function resetGlState(gl: GL) {
  for (const cap of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.RASTERIZER_DISCARD, gl.POLYGON_OFFSET_FILL, gl.SAMPLE_ALPHA_TO_COVERAGE]) gl.disable(cap);
  gl.blendFunc(gl.ONE, gl.ZERO);
  gl.blendEquation(gl.FUNC_ADD);
  gl.depthMask(true);
  gl.depthFunc(gl.LESS);
  gl.colorMask(true, true, true, true);
  gl.clearColor(0, 0, 0, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
  gl.useProgram(null);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  const units = Math.min(8, gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) as number);
  for (let i = units - 1; i >= 0; i--) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
}

export type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };

/** An RGBA16F render target (bilinear, clamped unless `repeat`). */
export function makeTarget(gl: GL, w: number, h: number, repeat = false, linear = true): Target {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  const f = linear ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return { tex, fbo, w, h };
}
export const freeTarget = (gl: GL, t: Target) => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); };

/** Two targets that swap after every pass: `read` is the previous state, `write` the one being drawn. */
export class Pingpong {
  a: Target;
  b: Target;
  constructor(private gl: GL, readonly w: number, readonly h: number, repeat = false) {
    this.a = makeTarget(gl, w, h, repeat);
    this.b = makeTarget(gl, w, h, repeat);
  }
  get read() { return this.a; }
  get write() { return this.b; }
  swap() { const t = this.a; this.a = this.b; this.b = t; }
  clear() {
    const gl = this.gl;
    for (const t of [this.a, this.b]) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  }
  dispose() { freeTarget(this.gl, this.a); freeTarget(this.gl, this.b); }
}

/** A canvas as a texture (y flipped so that GL's bottom-left origin reads the picture upright), mipmapped. */
export function textureFromCanvas(gl: GL, src: TexImageSource, opts: { repeat?: boolean; mip?: boolean } = {}) {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  const mip = opts.mip !== false;
  if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const wrap = opts.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return tex;
}

/** A 1×1 colour texture: stands in for artwork that is still loading. */
export function solidTexture(gl: GL, r: number, g: number, b: number) {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([r, g, b, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

/** Draws the full-screen triangle with the currently bound program (an empty VAO: the vertex shader uses gl_VertexID). */
export function drawFullscreen(gl: GL, vao: WebGLVertexArrayObject) {
  gl.bindVertexArray(vao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
}

/** A particle system whose state lives on the GPU: one transform-feedback pass updates it, one instanced draw paints it. */
export class TfBuffers {
  private bufs: WebGLBuffer[];
  private tfs: WebGLTransformFeedback[];
  private cur = 0;
  constructor(private gl: GL, readonly count: number, readonly floatsPerParticle: number, init: Float32Array) {
    this.bufs = [0, 1].map(() => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, init, gl.DYNAMIC_COPY);
      return b;
    });
    this.tfs = this.bufs.map((b) => {
      const tf = gl.createTransformFeedback()!;
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, b);
      return tf;
    });
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, null);
  }
  get read() { return this.bufs[this.cur]; }
  /** Runs `update` (a program with transform-feedback varyings, attributes already pointed at `read`) into the other buffer. */
  step(setup: (read: WebGLBuffer) => void) {
    const gl = this.gl;
    setup(this.read);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.tfs[1 - this.cur]);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, this.count);
    gl.endTransformFeedback();
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    gl.disable(gl.RASTERIZER_DISCARD);
    this.cur = 1 - this.cur;
  }
  dispose() {
    for (const b of this.bufs) this.gl.deleteBuffer(b);
    for (const t of this.tfs) this.gl.deleteTransformFeedback(t);
  }
}
