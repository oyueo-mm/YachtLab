import { FULLSCREEN_VS, Prog, freeTarget, makeTarget, type GL, type Target } from "../../gl";
import type { Rt } from "../../core";
import type { LiveCreatures } from "../layer";
import { BODIES, WINGS } from "./bodies";
import { CASTS, LOOKS, type Cast } from "./cast";
import { STRIDE } from "./mesh";
import { BLUR_FS, FS, LAY_FS, LIGHT, TILT, VS } from "./shader";
import { LiveSim, type Body } from "./sim";

const CT = Math.cos(TILT), ST = Math.sin(TILT);
/** The light on the ground plane: the screen-space vector with the viewer's lean taken out. */
const LW: [number, number, number] = [LIGHT[0], LIGHT[1] * CT - LIGHT[2] * ST, LIGHT[1] * ST + LIGHT[2] * CT];
const INST = 16;
type Built = { vao: WebGLVertexArrayObject; vb: WebGLBuffer; ib: WebGLBuffer; n: number; tris: number };

export const liveStats = { bodies: 0, tris: 0, calls: 0, meshMs: 0 };

/**
 * NATURE-CREATURES-3: creatures as lit bodies in the board's own space. Every frame: the bodies' shadows are gathered in a small buffer, blurred and laid on
 * the ground; then the bodies are drawn, far to near, lit by the scene's sun (under water: through the same moving net of light) and tinted by how deep they swim.
 */
export class LiveLayer implements LiveCreatures {
  private cast: Cast;
  private gl!: GL;
  private body!: Prog; private blur!: Prog; private lay!: Prog;
  private built = new Map<string, Built>();
  private ibuf: WebGLBuffer | null = null;
  private data = new Float32Array(INST * 64);
  private sim: LiveSim | null = null;
  private key = "";
  private sh: [Target, Target] | null = null;
  private lean: number[] = [];
  private clock = 0;
  constructor(private seed: string) { this.cast = CASTS[seed]; }

  init(rt: Rt) {
    const gl = (this.gl = rt.gl);
    this.body = new Prog(gl, VS, FS, "live.body");
    this.blur = new Prog(gl, FULLSCREEN_VS, BLUR_FS, "live.blur");
    this.lay = new Prog(gl, FULLSCREEN_VS, LAY_FS, "live.lay");
    this.ibuf = gl.createBuffer();
  }

  private mesh(id: string): Built {
    let b = this.built.get(id);
    if (b) return b;
    const gl = this.gl, t0 = performance.now(), m = BODIES[id]();
    const vao = gl.createVertexArray()!, vb = gl.createBuffer()!, ib = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 4, 32]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, STRIDE * 4, o); });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
    for (let l = 0; l < 4; l++) { gl.enableVertexAttribArray(4 + l); gl.vertexAttribPointer(4 + l, 4, gl.FLOAT, false, INST * 4, l * 16); gl.vertexAttribDivisor(4 + l, 1); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(m.i), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    b = { vao, vb, ib, n: m.i.length, tris: m.i.length / 3 };
    this.built.set(id, b);
    liveStats.meshMs += performance.now() - t0;
    return b;
  }

  update(rt: Rt, dt: number) {
    const level = rt.level < 3 ? 2 : 3, key = `${rt.level}|${rt.A.toFixed(2)}`;
    if (!this.sim || this.key !== key) {
      this.key = key;
      this.sim = new LiveSim(this.cast.kinds, rt.A, level, `${this.seed}#${rt.level}`, Math.max(0.4, rt.q.particles) * Math.min(1, 0.55 + rt.A * 0.25));
      // a few seconds ahead, so that schools have formed and nobody starts in a pose
      for (let t = 0; t < 6; t += 0.05) this.sim.step(0.05);
    }
    if (rt.level < 2) return;
    dt = Math.min(0.1, Math.max(0, dt));
    this.clock += dt;
    const dice = level === 3 ? [...rt.input.dice.values()] : [];
    for (let left = dt; left > 1e-5; left -= 0.034) this.sim.step(Math.min(0.034, left), dice);
    (this.cast.kelp ?? []).forEach((k, i) => {
      let g = 0;
      for (const d of dice) { const dx = k.x * rt.A - d.x, q = Math.hypot(dx, k.y + k.h * 0.5 - d.y); if (q < 0.34) g += Math.sign(dx || 1) * -(1 - q / 0.34) * (d.resting ? 0.5 : 1.3); }
      this.lean[i] = (this.lean[i] ?? 0) + (Math.max(-1, Math.min(1, g)) - (this.lean[i] ?? 0)) * Math.min(1, dt * 3);
    });
  }

  draws(A: number) { return (this.sim?.bodies() ?? []).map((b) => ({ x: b.x, y: b.y, w: (b.size * 0.9) / A, opacity: b.depth > 0.7 ? 0.3 : 1 })); }

  private put(i: number, b: Body, shadow: boolean) {
    const d = this.data, o = i * INST;
    // the higher a body is, the wider and fainter its shadow
    const s = shadow ? Math.max(0.25, 1 - b.z * (b.k.gait === "bird" ? 0.6 : 1.5) - b.depth * 0.25) : b.depth;
    d[o] = b.x; d[o + 1] = b.y; d[o + 2] = b.h; d[o + 3] = b.size;
    d[o + 4] = b.phase; d[o + 5] = b.amp; d[o + 6] = b.bend; d[o + 7] = b.bank;
    d[o + 8] = b.z; d[o + 9] = s; d[o + 10] = b.seed; d[o + 11] = b.fade;
    d[o + 12] = b.pitch; d[o + 13] = b.open; d[o + 14] = b.glide; d[o + 15] = 0;
  }
  private batch(id: string, n: number) {
    const gl = this.gl, L = LOOKS[id], m = this.mesh(L.mesh), P = this.body;
    P.i("uMot", L.mot).i("uSkin", L.skin).i("uPat", L.pat ?? 0);
    L.c.forEach((c, k) => P.v3("uC" + k, c[0], c[1], c[2]));
    const w = WINGS[L.mesh];
    if (w) P.f("uArm", w.arm).f("uFold", 1.5 - w.sweep);
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, n * INST), gl.DYNAMIC_DRAW);
    gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0, n);
    liveStats.tris += m.tris * n; liveStats.calls++;
  }

  draw(rt: Rt) {
    const gl = rt.gl, P = this.body, bodies = this.sim?.bodies() ?? [], C = this.cast;
    liveStats.bodies = bodies.length; liveStats.tris = 0; liveStats.calls = 0;
    const by = new Map<string, Body[]>();
    for (const b of bodies) { const l = by.get(b.k.body); if (l) l.push(b); else by.set(b.k.body, [b]); }
    // whole kinds are layered by height (big gliders under small fish); within a kind the depth buffer sorts
    const order = [...by].sort((a, b) => a[1][0].z - a[1][0].depth - (b[1][0].z - b[1][0].depth));
    const most = Math.max(4, ...order.map(([, l]) => l.length));
    if (this.data.length < most * INST) this.data = new Float32Array(most * INST * 2);
    const common = () => P.use().f("uA", rt.A).f("uT", rt.t).f("uCt", CT).f("uSt", ST).v3("uLw", ...LW).v3("uL", ...LIGHT).i("uWorld", C.world);

    // shadows, at a fifth of the resolution
    const sw = Math.max(64, Math.round(rt.w / 5)), shh = Math.max(48, Math.round(rt.h / 5));
    if (!this.sh || this.sh[0].w !== sw || this.sh[0].h !== shh) { this.sh?.forEach((t) => freeTarget(gl, t)); this.sh = [makeTarget(gl, sw, shh), makeTarget(gl, sw, shh)]; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sh[0].fbo);
    gl.viewport(0, 0, sw, shh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    common().f("uShadow", 1);
    for (const [id, l] of order) { l.forEach((b, i) => this.put(i, b, true)); this.batch(id, l.length); }
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(rt.vao);
    const soft = C.shadow.soft * Math.max(0.6, shh / 150);
    for (const [from, to, x, y] of [[0, 1, 1, 0], [1, 0, 0, 1]] as const) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sh[to].fbo);
      this.blur.use().tex("uS", 0, this.sh[from].tex).v2("uD", (x * soft) / sw, (y * soft) / shh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, rt.w, rt.h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.lay.use().tex("uS", 0, this.sh[0].tex).v3("uTint", ...C.shadow.tint).f("uK", C.shadow.k).f("uWob", C.shadow.wob).f("uT", rt.t).f("uA", rt.A);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // the bodies
    gl.clearDepth(1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    common().f("uShadow", 0);
    for (const [id, l] of order) {
      const jelly = LOOKS[id].mesh.startsWith("jelly");
      if (jelly) gl.disable(gl.DEPTH_TEST); else { gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); }
      l.sort((a, b) => b.depth - a.depth).forEach((b, i) => this.put(i, b, false));
      this.batch(id, l.length);
    }
    if (C.kelp) {
      gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
      C.kelp.forEach((k, i) => { this.data.fill(0, i * INST, i * INST + INST); this.data.set([k.x * rt.A, k.y, k.lean, k.h, this.clock * 0.75 + i * 1.9, 1, this.lean[i] ?? 0, 0, 0, 0.06, i * 7.3, 1], i * INST); });
      this.batch("kelp", C.kelp.length);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
  }

  dispose() {
    const gl = this.gl;
    if (!gl) return;
    for (const p of [this.body, this.blur, this.lay]) p?.dispose();
    for (const b of this.built.values()) { gl.deleteVertexArray(b.vao); gl.deleteBuffer(b.vb); gl.deleteBuffer(b.ib); }
    this.built.clear();
    if (this.ibuf) gl.deleteBuffer(this.ibuf);
    this.sh?.forEach((t) => freeTarget(gl, t));
    this.sh = null; this.sim = null;
  }
}
