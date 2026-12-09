// Minimal WebGL2 helpers (no library): the whole point of the experiment is the cost of a thin layer.
export function createGL(canvas: HTMLCanvasElement, opts: WebGLContextAttributes = {}) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "high-performance", ...opts });
  if (!gl) throw new Error("webgl2 unavailable");
  return gl;
}
export function program(gl: WebGL2RenderingContext, vs: string, fs: string, tfVaryings?: string[]) {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + "\n" + src);
    return s;
  };
  const p = gl.createProgram()!;
  const v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  if (tfVaryings) gl.transformFeedbackVaryings(p, tfVaryings, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
  gl.deleteShader(v);
  gl.deleteShader(f);
  const uni = new Map<string, WebGLUniformLocation | null>();
  const u = (n: string) => {
    if (!uni.has(n)) uni.set(n, gl.getUniformLocation(p, n));
    return uni.get(n)!;
  };
  return { p, u };
}
export function buffer(gl: WebGL2RenderingContext, data: ArrayBufferView | number, usage = WebGL2RenderingContext.DYNAMIC_DRAW) {
  const b = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data as ArrayBufferView, usage);
  return b;
}
export function texture(gl: WebGL2RenderingContext, src: TexImageSource, wrap = WebGL2RenderingContext.REPEAT) {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}
/** Full-screen triangle vertex shader (no vertex buffer needed). */
export const FULLSCREEN_VS = `#version 300 es
out vec2 vUv;
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv = p; gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;
/** Frame loop with the measurements used by every experiment. */
export type RunStats = { frames: number; seconds: number; fpsAvg: number; fps1Low: number; dtMs: Stat; jsMs: Stat; flushMs?: Stat; workMs: Stat; dtJitterMs: number; longFrames33: number; longFrames50: number };
export type Stat = { mean: number; p50: number; p95: number; p99: number; max: number; sd: number };
export const stat = (xs: number[]): Stat => {
  if (!xs.length) return { mean: 0, p50: 0, p95: 0, p99: 0, max: 0, sd: 0 };
  const s = [...xs].sort((a, b) => a - b), q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return { mean, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: s[s.length - 1], sd: Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length) };
};
/**
 * Runs `frame(dtSeconds, tSeconds)` on rAF for `ms` after `warmMs`. `flush` (optional) forces the rendering work to
 * finish (gl.finish / getImageData) and is timed separately: under software rendering it exposes the raster cost.
 * `everyMs` throttles the frame body (the board layer runs at ~30 fps) while rAF keeps ticking.
 */
export function measure(frame: (dt: number, t: number) => void, opts: { ms: number; warmMs: number; flush?: () => void; everyMs?: number }): Promise<RunStats> {
  return new Promise((resolve) => {
    const dts: number[] = [], js: number[] = [], fl: number[] = [], work: number[] = [];
    let last = performance.now(), start = last, lastRun = -1e9, tPrev = last, measuring = false, t0m = 0;
    const tick = (now: number) => {
      const elapsed = now - start;
      if (!measuring && elapsed >= opts.warmMs) { measuring = true; t0m = now; }
      if (now - lastRun >= (opts.everyMs ?? 0) - 1) {
        const a = performance.now();
        frame(Math.min(0.1, (now - tPrev) / 1000), (now - start) / 1000);
        const b = performance.now();
        let c = b;
        if (opts.flush) { opts.flush(); c = performance.now(); }
        if (measuring) { js.push(b - a); work.push(c - a); if (opts.flush) fl.push(c - b); }
        lastRun = now; tPrev = now;
      }
      if (measuring) dts.push(now - last);
      last = now;
      if (measuring && now - t0m >= opts.ms) {
        const sorted = [...dts].sort((x, y) => y - x);
        const worst = sorted.slice(0, Math.max(1, Math.ceil(sorted.length * 0.01)));
        const mean = dts.reduce((x, y) => x + y, 0) / dts.length;
        const jit = dts.slice(1).reduce((s, v, i) => s + Math.abs(v - dts[i]), 0) / Math.max(1, dts.length - 1);
        resolve({ frames: dts.length, seconds: (now - t0m) / 1000, fpsAvg: 1000 / mean, fps1Low: 1000 / (worst.reduce((x, y) => x + y, 0) / worst.length), dtMs: stat(dts), jsMs: stat(js), flushMs: fl.length ? stat(fl) : undefined, workMs: stat(work), dtJitterMs: jit, longFrames33: dts.filter((v) => v > 33.4).length, longFrames50: dts.filter((v) => v > 50).length });
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
