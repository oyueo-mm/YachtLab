import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog } from "../gl";
import type { NextScene, Rt } from "../core";
import { SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";
import { BigPulse } from "./big";
import { momentVariant } from "../variants";

/**
 * The shape most boards of ENGINE-NEXT-3 share: one RGBA16F simulation field (a fragment-shader update with the splat list) and one full-screen draw shader that
 * reads it, plus the big-moment pulse. A board supplies the two shaders and how a die event becomes splats; everything else (grids, steps, levels, clean-up) is here.
 * Draw uniforms available to every board: uS (the field), uA (aspect), uT (scene clock, frozen at Lv.1), uMove (0 at Lv.1), uBig (1 → 0), uBigAge (s), uBigKind
 * (1 small, 2 straight, 3 bonus, 4 full house, 5 yacht, 6 win), uTexel.
 */
export const SIM_HEAD = `#version 300 es
precision highp float;
${GLSL_COMMON}
`;
export const UPDATE_HEAD = `${SIM_HEAD}
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
`;
export const DRAW_HEAD = `${SIM_HEAD}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel;
uniform float uA, uT, uMove, uBig, uBigAge, uBigKind, uVar;
`;
export type Gather = (rt: Rt, sp: Splats) => void;

export class SimScene implements NextScene {
  private st!: Pingpong;
  private up!: Prog;
  protected dp!: Prog;
  private splats = new Splats();
  private big = new BigPulse();
  /**
   * `gridScale` multiplies the quality's grid height (a function picks it from the runtime: a board whose field must run at one fixed physical speed
   * whatever the quality). `ambient` adds splats from Lv.2 up (a board that moves on its own); it runs after `gather`.
   */
  constructor(readonly id: string, private updateFs: string, private drawFs: string, private gather: Gather, private gridScale: number | ((rt: Rt) => number) = 1, private ambient?: Gather) {}

  init(rt: Rt) {
    this.up = new Prog(rt.gl, FULLSCREEN_VS, this.updateFs, this.id + ".update");
    this.dp = new Prog(rt.gl, FULLSCREEN_VS, this.drawFs, this.id + ".draw");
  }
  resize(rt: Rt) {
    this.warm = false;
    this.st?.dispose();
    const { w, h } = gridSize(rt);
    const k = typeof this.gridScale === "function" ? this.gridScale(rt) : this.gridScale;
    this.st = new Pingpong(rt.gl, Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k)));
  }
  private warm = false;
  /** Steps run once before the first frame so a settling field (water, sand) starts in its rest state; a field that starts empty needs none. */
  protected warmSteps = 90;
  update(rt: Rt, dt: number, n: number) {
    this.big.push(rt.input.takeBigs());
    if (!this.warm) {
      this.warm = true;
      for (let i = 0; i < this.warmSteps; i++) {
        this.up.use().tex("uS", 0, this.st.read.tex).v2("uTexel", 1 / this.st.w, 1 / this.st.h).f("uA", rt.A);
        this.bindUpdateExtra(this.up);
        if (i === 0) this.splats.upload(this.up); else this.up.i("uN", 0);
        runPass(rt, this.st.write, this.up);
        this.st.swap();
      }
      this.splats.clear();
    }
    if (rt.level < 2) return;
    this.big.step(dt);
    if (rt.level >= 3) this.gather(rt, this.splats);
    else rt.input.clear();
    this.ambient?.(rt, this.splats);
    for (let i = 0; i < n; i++) {
      this.up.use().tex("uS", 0, this.st.read.tex).v2("uTexel", 1 / this.st.w, 1 / this.st.h).f("uA", rt.A);
      this.bindUpdateExtra(this.up);
      if (i === 0) this.splats.upload(this.up); else this.up.i("uN", 0);
      runPass(rt, this.st.write, this.up);
      this.st.swap();
    }
    if (n > 0) this.splats.clear();
  }
  draw(rt: Rt) {
    const gl = rt.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, rt.w, rt.h);
    gl.disable(gl.BLEND);
    this.dp.use().tex("uS", 0, this.st.read.tex).v2("uTexel", 1 / this.st.w, 1 / this.st.h).f("uA", rt.A).f("uT", rt.t).f("uMove", 1)
      .f("uBig", rt.level >= 3 && this.big.active ? this.big.k : 0).f("uBigAge", this.big.age).f("uBigKind", this.big.kind).f("uVar", momentVariant(this.id));
    this.bindExtra(this.dp);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
  /** A board with pictures of its own binds them here (units 1 and up) before the draw. */
  protected bindExtra(_p: Prog) {}
  /** Same for the update pass (units 1 and up; the field is on unit 0). */
  protected bindUpdateExtra(_p: Prog) {}
  dispose() { this.st?.dispose(); this.up?.dispose(); this.dp?.dispose(); }
}
