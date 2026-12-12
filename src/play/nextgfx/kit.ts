import { drawFullscreen, type Prog, type Target } from "./gl";
import type { Rt } from "./core";

/** Runs a full-screen pass of `prog` into `target` (or the canvas when null). The caller has set the uniforms. */
export function runPass(rt: Rt, target: Target | null, prog: Prog) {
  const gl = rt.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
  gl.viewport(0, 0, target ? target.w : rt.w, target ? target.h : rt.h);
  prog.use();
  drawFullscreen(gl, rt.vao);
}

export const MAX_SPLATS = 12;
/** Distance (board units, tray height = 1) from a resting die's centre to where the board answers it: just outside the die. */
export const RIM = 0.1;
/** A packed list of disturbances for one simulation step: (x, y, radius, a) and (b, c, d, e) per splat. */
export class Splats {
  readonly a = new Float32Array(MAX_SPLATS * 4);
  readonly b = new Float32Array(MAX_SPLATS * 4);
  n = 0;
  clear() { this.n = 0; }
  add(x: number, y: number, r: number, a: number, b = 0, c = 0, d = 0, e = 0) {
    if (this.n >= MAX_SPLATS) return;
    const i = this.n++ * 4;
    this.a[i] = x; this.a[i + 1] = y; this.a[i + 2] = r; this.a[i + 3] = a;
    this.b[i] = b; this.b[i + 1] = c; this.b[i + 2] = d; this.b[i + 3] = e;
  }
  /**
   * A disturbance for a die that lies still, placed on two points of its rim instead of its centre: the die covers its own footprint (a resting die
   * hides what is drawn under it), so the board answers around it. `(x, y)` is the die; the rest is `add` (the radius is kept at 80 %).
   */
  addRim(x: number, y: number, id: number, r: number, a: number, b = 0, c = 0, d = 0, e = 0) {
    const f = id * 1.7;
    for (let k = 0; k < 2; k++) {
      const t = f + k * Math.PI;
      this.add(x + Math.cos(t) * RIM, y + Math.sin(t) * RIM, r * 0.8, a, b, c, d, e);
    }
  }
  upload(p: Prog) {
    p.v4a("uSplatA", this.a).v4a("uSplatB", this.b).i("uN", this.n);
  }
}

/** GLSL for reading a splat list: `uSplatA[i]` = (xy world, radius, a), `uSplatB[i]` = (b, c, d, e). */
export const SPLAT_UNIFORMS = `
#define MAXS ${MAX_SPLATS}
uniform vec4 uSplatA[MAXS];
uniform vec4 uSplatB[MAXS];
uniform int uN;
`;

/** The simulation grid for a tray of aspect A at the quality's height. */
export const gridSize = (rt: Rt) => ({ w: Math.max(24, Math.min(512, Math.round(rt.q.sim * rt.A))), h: rt.q.sim });

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Cover-fit of a picture of aspect `art` into a tray of aspect `A` (GLSL, returns the picture's uv). */
export const GLSL_COVER = `
vec2 coverUV(vec2 uv, float A, float art){ float aa = A / art; vec2 c = uv - .5; if (aa > 1.) c.y /= aa; else c.x *= aa; return c + .5; }
`;
