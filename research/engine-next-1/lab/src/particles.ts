// Particle experiment: ONE simulation (flow field + dice repulsion, wasm/src/lib.rs) drawn / run four ways.
//   canvas2d        JS sim (typed arrays) + Canvas2D drawImage per particle       (how the board layer draws today)
//   gl-js           JS sim + WebGL2 instanced quads (3 bufferSubData uploads per frame)
//   gl-wasm-simd    WASM SIMD sim (memory views, zero copy) + the same WebGL2 renderer
//   gl-tf           GPU simulation with transform feedback (state never leaves the GPU) + instanced quads
import { buffer, createGL, program } from "./gl";
// @ts-expect-error plain .mjs shared with the node benchmark
import { JsParticles, loadWasm } from "../../bench/particles-js.mjs";
import simdUrl from "../../wasm/out/particles-simd.wasm?url";
import scalarUrl from "../../wasm/out/particles-scalar.wasm?url";

const PX = new Uint8Array(4);
export const W = 390, H = 300, RATIO = 1.25;
export const OBST = [[100, 150, 40, 30], [190, 120, 40, 30], [280, 170, 40, 30], [150, 220, 40, 30], [240, 90, 40, 30]];
const DT = 1 / 60;
export type Tech = "canvas2d" | "canvas2d-calls" | "gl-js" | "gl-wasm-scalar" | "gl-wasm-simd" | "gl-tf";
export type Sim = { step(n: number, dt: number, t: number): void; x: Float32Array; y: Float32Array; z: Float32Array; rot: Float32Array };

function seedState(a: { x: Float32Array; y: Float32Array; z: Float32Array; vz: Float32Array; spin: Float32Array; rot: Float32Array }, n: number) {
  let s = 12345;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < n; i++) { a.x[i] = r() * W; a.y[i] = r() * H; a.z[i] = r() * 10; a.vz[i] = (r() - 0.5) * 0.2; a.rot[i] = r() * 6.28; a.spin[i] = (r() - 0.5) * 6; }
}
export async function makeSim(kind: "js" | "wasm-scalar" | "wasm-simd", n: number): Promise<Sim> {
  if (kind === "js") {
    const p = new JsParticles(n);
    seedState(p, n);
    OBST.forEach((o, k) => p.obst.set(o, k * 4));
    return { step: (nn: number, dt: number, t: number) => p.step(nn, dt, t, W, H, OBST.length), x: p.x, y: p.y, z: p.z, rot: p.rot };
  }
  const bytes = await (await fetch(kind === "wasm-simd" ? simdUrl : scalarUrl)).arrayBuffer();
  const w = await loadWasm(bytes);
  const v = (k: string) => w.view(k, n) as Float32Array;
  const st = { x: v("x"), y: v("y"), z: v("z"), vz: v("vz"), rot: v("rot"), spin: v("spin") };
  seedState(st, n);
  new Float32Array(w.mem(), w.e.obst_ptr(), 32).set(OBST.flat());
  return { step: (nn: number, dt: number, t: number) => w.e.step(nn, dt, t, W, H, OBST.length), x: st.x, y: st.y, z: st.z, rot: st.rot };
}

/* ------------------------------------------------------------------ renderers ------------------------------------------------------------------ */
const PETAL_FS = `#version 300 es
precision mediump float;
in vec2 vUv; in float vShade; out vec4 o;
void main(){ vec2 p = vUv*2.0-1.0; float d = length(vec2(p.x*0.9, p.y*0.6 - 0.15*p.x*p.x)); float a = smoothstep(1.0, 0.7, d); o = vec4(mix(vec3(1.0,0.72,0.82), vec3(1.0,0.9,0.94), vShade) , 1.0)*a*0.85; }`;
const PETAL_VS_QUAD = `
const vec2 Q[4] = vec2[4](vec2(-1.,-1.), vec2(1.,-1.), vec2(-1.,1.), vec2(1.,1.));
vec2 quad(float rot, float size){ vec2 c = Q[gl_VertexID]; float cs = cos(rot), sn = sin(rot); return vec2(c.x*cs - c.y*sn, c.x*sn + c.y*cs)*size; }`;
const VS_SOA = `#version 300 es
in float aX; in float aY; in float aRot; in float aZ;
uniform vec2 uRes; out vec2 vUv; out float vShade;
${PETAL_VS_QUAD}
void main(){ vec2 q = quad(aRot, 5.0 + aZ*0.6); vUv = Q[gl_VertexID]*0.5+0.5; vShade = fract(aZ*3.7);
  vec2 px = vec2(aX, aY) + q; gl_Position = vec4(px.x/uRes.x*2.0-1.0, 1.0-px.y/uRes.y*2.0, 0.0, 1.0); }`;

export class GlRenderer {
  gl: WebGL2RenderingContext; canvas: HTMLCanvasElement; prog; bx; by; br; bz; vao; n: number; uploads = 0;
  constructor(parent: HTMLElement, n: number, z: Float32Array) {
    this.canvas = document.createElement("canvas"); this.canvas.width = Math.round(W * RATIO); this.canvas.height = Math.round(H * RATIO);
    this.canvas.style.width = W + "px"; this.canvas.style.height = H + "px"; parent.appendChild(this.canvas);
    this.gl = createGL(this.canvas); const gl = this.gl; this.n = n;
    this.prog = program(gl, VS_SOA, PETAL_FS);
    this.vao = gl.createVertexArray()!; gl.bindVertexArray(this.vao);
    const attr = (name: string, data: ArrayBufferView | number, usage?: number) => { const b = buffer(gl, data, usage); const l = gl.getAttribLocation(this.prog.p, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 1, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(l, 1); return b; };
    this.bx = attr("aX", n * 4); this.by = attr("aY", n * 4); this.br = attr("aRot", n * 4); this.bz = attr("aZ", z.subarray(0, n), gl.STATIC_DRAW);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }
  draw(s: Sim) {
    const gl = this.gl, n = this.n;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bx); gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.x, 0, n);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.by); gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.y, 0, n);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.br); gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.rot, 0, n);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog.p); gl.uniform2f(this.prog.u("uRes"), W, H); gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }
  flush() { this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, PX); }
  dispose() { const gl = this.gl; [this.bx, this.by, this.br, this.bz].forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(this.vao); gl.deleteProgram(this.prog.p); gl.getExtension("WEBGL_lose_context")?.loseContext(); this.canvas.remove(); }
}

export class CanvasRenderer {
  canvas = document.createElement("canvas"); g: CanvasRenderingContext2D; sprite: HTMLCanvasElement; z: Float32Array; n: number;
  constructor(parent: HTMLElement, n: number, z: Float32Array, tiny = false) {
    // `tiny`: the same drawImage/setTransform calls onto a 2x2 canvas = the API-call cost alone, without the raster work (lower bound of the Canvas2D cost)
    this.canvas.width = tiny ? 2 : Math.round(W * RATIO); this.canvas.height = tiny ? 2 : Math.round(H * RATIO); this.canvas.style.width = W + "px"; this.canvas.style.height = H + "px"; parent.appendChild(this.canvas);
    this.g = this.canvas.getContext("2d")!; this.z = z; this.n = n;
    const s = (this.sprite = document.createElement("canvas")); s.width = 32; s.height = 32; const c = s.getContext("2d")!;
    const gr = c.createRadialGradient(16, 16, 1, 16, 16, 15); gr.addColorStop(0, "rgba(255,235,242,.95)"); gr.addColorStop(1, "rgba(255,180,205,0)");
    c.fillStyle = gr; c.beginPath(); c.ellipse(16, 16, 14, 9, 0, 0, 6.2832); c.fill();
  }
  draw(s: Sim) {
    const g = this.g, n = this.n;
    g.setTransform(RATIO, 0, 0, RATIO, 0, 0); g.clearRect(0, 0, W, H);
    for (let i = 0; i < n; i++) {
      const a = s.rot[i], c = Math.cos(a), sn = Math.sin(a), k = (5 + this.z[i] * 0.6) / 16;
      g.setTransform(c * k * RATIO, sn * k * RATIO, -sn * k * RATIO, c * k * RATIO, s.x[i] * RATIO, s.y[i] * RATIO);
      g.drawImage(this.sprite, -16, -16);
    }
  }
  flush() { this.g.getImageData(0, 0, 1, 1); }
  dispose() { this.canvas.remove(); }
}

/* ------------------------------------------------------------------ GPU (transform feedback) ------------------------------------------------------------------ */
const GLSL_FLOW = `
const float TAU = 6.2831855, INV_TAU = 0.15915494;
float psin(float a){ float w = a - floor(a*INV_TAU+0.5)*TAU; return w*(1.2732395 - 0.4052847*abs(w)); }`;
const TF_VS = `#version 300 es
in vec3 aP; in vec2 aV; in vec2 aRS; // x,y,z | vx,vy | rot,spin
uniform float uDt, uT, uW, uH; uniform vec4 uObst[5];
out vec3 oP; out vec2 oV; out vec2 oRS;
${GLSL_FLOW}
void main(){
  float x=aP.x, y=aP.y, z=aP.z;
  float fx = 14.0*psin(y*0.021 + uT*0.7 + 1.3*psin(x*0.013 + z*0.4));
  float fy = 6.0 + 9.0*psin(x*0.017 - uT*0.5 + 0.9*psin(y*0.011 + z*0.3));
  float vx = aV.x + (fx-aV.x)*(1.8*uDt), vy = aV.y + (fy-aV.y)*(1.8*uDt);
  for(int k=0;k<5;k++){ vec4 o=uObst[k]; float dx=x-o.x, dy=y-o.y; float d2=dx*dx+dy*dy+1.0; float r24=o.z*o.z*4.0; float m = d2<r24 ? (r24-d2)/r24 : 0.0; float inv=m*o.w/d2; vx += dx*inv*uDt*60.0; vy += dy*inv*uDt*60.0; }
  float nx=x+vx*uDt, ny=y+vy*uDt; if(nx>uW) nx-=uW; if(nx<0.0) nx+=uW; if(ny>uH) ny-=uH; if(ny<0.0) ny+=uH;
  oP = vec3(nx, ny, z); oV = vec2(vx, vy); oRS = vec2(aRS.x + aRS.y*uDt, aRS.y); gl_Position = vec4(0.0); }`;
const TF_FS = `#version 300 es
precision lowp float; out vec4 o; void main(){ o = vec4(0.0); }`;
const DRAW_VS = `#version 300 es
in vec3 aP; in vec2 aV; in vec2 aRS; uniform vec2 uRes; out vec2 vUv; out float vShade;
${PETAL_VS_QUAD}
void main(){ vec2 q = quad(aRS.x, 5.0 + aP.z*0.6); vUv = Q[gl_VertexID]*0.5+0.5; vShade = fract(aP.z*3.7);
  vec2 px = aP.xy + q; gl_Position = vec4(px.x/uRes.x*2.0-1.0, 1.0-px.y/uRes.y*2.0, 0.0, 1.0); }`;
export class GpuParticles {
  canvas = document.createElement("canvas"); gl: WebGL2RenderingContext; sim; draw_; bufs: WebGLBuffer[]; vaoSim: WebGLVertexArrayObject[] = []; vaoDraw: WebGLVertexArrayObject[] = []; tf; cur = 0; n: number;
  constructor(parent: HTMLElement, n: number, init: Sim & { vz?: Float32Array }) {
    this.canvas.width = Math.round(W * RATIO); this.canvas.height = Math.round(H * RATIO); this.canvas.style.width = W + "px"; this.canvas.style.height = H + "px"; parent.appendChild(this.canvas);
    this.gl = createGL(this.canvas); const gl = this.gl; this.n = n;
    this.sim = program(gl, TF_VS, TF_FS, ["oP", "oV", "oRS"]); this.draw_ = program(gl, DRAW_VS, PETAL_FS);
    const data = new Float32Array(n * 7); let s = 777; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < n; i++) data.set([init.x[i], init.y[i], init.z[i], 0, 0, init.rot[i], (r() - 0.5) * 6], i * 7);
    this.bufs = [buffer(gl, data), buffer(gl, n * 28)];
    for (const prog of [this.sim, this.draw_]) {
      const list = prog === this.sim ? this.vaoSim : this.vaoDraw;
      for (let b = 0; b < 2; b++) {
        const vao = gl.createVertexArray()!; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[b]);
        const set = (name: string, size: number, off: number) => { const l = gl.getAttribLocation(prog.p, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 28, off); if (prog === this.draw_) gl.vertexAttribDivisor(l, 1); };
        set("aP", 3, 0); set("aV", 2, 12); set("aRS", 2, 20); list.push(vao);
      }
    }
    this.tf = gl.createTransformFeedback()!;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }
  step(dt: number, t: number) {
    const gl = this.gl, src = this.cur, dst = 1 - src;
    gl.useProgram(this.sim.p); gl.uniform1f(this.sim.u("uDt"), dt); gl.uniform1f(this.sim.u("uT"), t); gl.uniform1f(this.sim.u("uW"), W); gl.uniform1f(this.sim.u("uH"), H);
    gl.uniform4fv(this.sim.u("uObst"), OBST.flat());
    gl.bindVertexArray(this.vaoSim[src]); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.tf); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, this.bufs[dst]);
    gl.enable(gl.RASTERIZER_DISCARD); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, this.n); gl.endTransformFeedback(); gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    this.cur = dst;
  }
  draw() {
    const gl = this.gl; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.draw_.p); gl.uniform2f(this.draw_.u("uRes"), W, H); gl.bindVertexArray(this.vaoDraw[this.cur]);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
  }
  flush() { this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, PX); }
  dispose() { const gl = this.gl; this.bufs.forEach((b) => gl.deleteBuffer(b)); gl.deleteTransformFeedback(this.tf); this.vaoSim.concat(this.vaoDraw).forEach((v) => gl.deleteVertexArray(v)); gl.deleteProgram(this.sim.p); gl.deleteProgram(this.draw_.p); gl.getExtension("WEBGL_lose_context")?.loseContext(); this.canvas.remove(); }
}

/** One benchmark case. `frame` is the per-frame work (sim + draw), `flush` forces the pending raster work to finish. */
export async function makeParticleCase(parent: HTMLElement, tech: Tech, n: number) {
  const t0 = performance.now();
  if (tech === "gl-tf") {
    const seed = await makeSim("js", n);
    const g = new GpuParticles(parent, n, seed as never);
    g.step(DT, 0); g.draw(); g.flush();
    return { initMs: performance.now() - t0, frame: (dt: number, t: number) => { g.step(Math.min(dt, 0.05), t); g.draw(); }, flush: () => g.flush(), dispose: () => g.dispose(), uploadsBytesPerFrame: 0 };
  }
  const simKind = tech === "gl-wasm-simd" ? "wasm-simd" : tech === "gl-wasm-scalar" ? "wasm-scalar" : "js";
  const sim = await makeSim(simKind, n);
  const r = tech === "canvas2d" || tech === "canvas2d-calls" ? new CanvasRenderer(parent, n, sim.z, tech === "canvas2d-calls") : new GlRenderer(parent, n, sim.z);
  r.draw(sim);
  return { initMs: performance.now() - t0, frame: (dt: number, t: number) => { sim.step(n, Math.min(dt, 0.05), t); r.draw(sim); }, flush: () => r.flush(), dispose: () => r.dispose(), uploadsBytesPerFrame: tech.startsWith("canvas2d") ? 0 : n * 12 };
}
