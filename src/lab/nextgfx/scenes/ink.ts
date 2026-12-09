import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog, solidTexture, textureFromCanvas } from "../gl";
import type { NextScene, Rt } from "../core";
import { GLSL_COVER, SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";

/**
 * 수묵 산수 (ENGINE-NEXT-2B). The ink-wash landscape of the existing board (mountains, sun, seal) is the paper; the ink is a simulation.
 *  - A field holds ink, wetness and the small flow that carries them (RGBA16F). Ink moves only where the paper is wet, and it moves faster along some
 *    fibres than others, so a drop spreads with a feathered, uneven edge instead of a circle; the water evaporates and the spreading stops by itself.
 *  - A landing is a drop of ink, a rolling die draws a dry brushstroke. Ink gathers a little at the edge of a dried stain, and the whole stain fades slowly.
 *  - Drawn as absorption (ink darkens what lies under it, bluish black), with a veil of mist drifting between the ridges at Lv.2.
 */
const UPDATE_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 c0 = texture(uS, vUv);
  vec4 c = texture(uS, vUv - c0.ba * (1. / 60.) / vec2(uA, 1.));
  float ink = c.r, wet = c.g; vec2 vel = c.ba;
  vec4 L = texture(uS, vUv - vec2(uTexel.x, 0.)), R = texture(uS, vUv + vec2(uTexel.x, 0.));
  vec4 D = texture(uS, vUv - vec2(0., uTexel.y)), U = texture(uS, vUv + vec2(0., uTexel.y));
  // fibres: the paper lets ink through more easily along some strands, so the edge of a spreading drop feathers
  float fx = .35 + 1.3 * fbm3(p * vec2(95., 20.)), fy = .35 + 1.3 * fbm3(p * vec2(20., 95.));
  float wetAvg = (wet * 2. + L.g + R.g + D.g + U.g) / 6.;
  float mob = smoothstep(.04, .6, wetAvg);
  ink += mob * .12 * (fx * (L.r + R.r - 2. * ink) + fy * (D.r + U.r - 2. * ink)); // fx, fy <= 1.65: stays under the explicit-diffusion limit
  wet += .26 * ((L.g + R.g + D.g + U.g) * .25 - wet);
  wet = max(0., wet - .0042 - .0055 * wet);
  ink *= .9993;
  vel *= .93;
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = p - sa.xy; float R0 = sa.z, r2 = dot(q, q) / (R0 * R0);
    float e1 = exp(-r2 * 2.0), e2 = exp(-r2 * .9);
    ink += sa.w * e1;
    wet += sb.x * e2;
    vel += normalize(q + 1e-4) * sb.y * e2;
  }
  o = vec4(clamp(ink, 0., 4.), clamp(wet, 0., 1.5), clamp(vel, vec2(-3.), vec2(3.)));
}`;

const DRAW_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${GLSL_COVER}
in vec2 vUv; out vec4 o;
uniform sampler2D uArt, uS;
uniform vec2 uTexel; uniform float uA, uT, uMove, uArtReady;
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec3 paper = texture(uArt, coverUV(vUv, uA, 1.6)).rgb;
  paper = mix(vec3(.94, .92, .85) * (.95 + .05 * fbm(p * 20.)), paper, uArtReady);
  vec3 col = paper;
  // mist drifts between the ridges: two bands at different speeds, soft edges
  float m1 = fbm3(vec2(p.x * 1.1 - uT * .012, p.y * 3.4 + 1.)), m2 = fbm3(vec2(p.x * 1.7 + uT * .02, p.y * 4.2 + 7.));
  float band = smoothstep(.2, .85, 1. - abs(vUv.y - .52) * 1.7);
  float mist = (smoothstep(.45, .8, m1) * .5 + smoothstep(.5, .85, m2) * .35) * band;
  col = mix(col, vec3(.93, .91, .86), mist * .3 * uMove);
  // ink
  vec4 s = texture(uS, vUv);
  float inkL = texture(uS, vUv - vec2(uTexel.x, 0.)).r, inkR = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float inkD = texture(uS, vUv - vec2(0., uTexel.y)).r, inkU = texture(uS, vUv + vec2(0., uTexel.y)).r;
  float fibre = hash21(floor(vUv * vec2(uA, 1.) * 360.)) * .55 + fbm3(p * 70.) * .6;
  float edge = clamp(length(vec2(inkR - inkL, inkU - inkD)) * 3.2, 0., 1.) * (1. - clamp(s.g * 1.2, 0., 1.));
  float dens = (s.r + edge * .22) * (.62 + .75 * fibre);
  vec3 trans = exp(-dens * vec3(3.4, 3.6, 4.0));
  col *= trans;
  col *= 1. - clamp(s.g, 0., 1.) * .05;   // wet paper is a little darker
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1.05, length(vq)) * .16;
  o = vec4(col, 1.);
}`;

export class InkScene implements NextScene {
  readonly id = "board.ink_landscape";
  private ink!: Pingpong;
  private up!: Prog;
  private dp!: Prog;
  private art!: WebGLTexture;
  private ready = 0;
  private splats = new Splats();
  private disposed = false;

  init(rt: Rt) {
    const gl = rt.gl;
    this.up = new Prog(gl, FULLSCREEN_VS, UPDATE_FS, "ink.update");
    this.dp = new Prog(gl, FULLSCREEN_VS, DRAW_FS, "ink.draw");
    this.art = solidTexture(gl, 238, 232, 216);
    void rt.art("ink").then((c) => {
      if (!c || this.disposed) return;
      gl.deleteTexture(this.art);
      this.art = textureFromCanvas(gl, c);
      this.ready = 1;
      rt.invalidate();
    });
  }
  resize(rt: Rt) {
    this.ink?.dispose();
    const { w, h } = gridSize(rt);
    this.ink = new Pingpong(rt.gl, Math.round(w * 1.15), Math.round(h * 1.15));
  }

  private gather(rt: Rt) {
    const sp = this.splats;
    for (const im of rt.input.takeImpacts()) {
      const land = im.kind === "land";
      sp.add(im.x, im.y, 0.055 + 0.035 * im.s, (land ? 0.85 : 0.4) * im.s, land ? 1.3 : 0.7, land ? 1.4 : 0.6);
    }
    for (const d of rt.input.dice.values()) if (!d.resting && d.speed > 0.35) sp.add(d.x, d.y, 0.034, Math.min(0.05, d.speed * 0.006), Math.min(0.5, d.speed * 0.08), 0);
  }

  update(rt: Rt, _dt: number, n: number) {
    if (rt.level < 2) return;
    if (rt.level >= 3) this.gather(rt);
    for (let i = 0; i < n; i++) {
      this.up.use().tex("uS", 0, this.ink.read.tex).v2("uTexel", 1 / this.ink.w, 1 / this.ink.h).f("uA", rt.A);
      if (i === 0) this.splats.upload(this.up); else this.up.i("uN", 0);
      runPass(rt, this.ink.write, this.up);
      this.ink.swap();
    }
    if (n > 0) this.splats.clear();
  }

  draw(rt: Rt) {
    const gl = rt.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, rt.w, rt.h);
    gl.disable(gl.BLEND);
    this.dp.use().tex("uArt", 0, this.art).tex("uS", 1, this.ink.read.tex).v2("uTexel", 1 / this.ink.w, 1 / this.ink.h).f("uA", rt.A).f("uT", rt.t).f("uMove", rt.level >= 2 ? 1 : 0).f("uArtReady", this.ready);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
  dispose() { this.disposed = true; this.ink?.dispose(); this.up?.dispose(); this.dp?.dispose(); }
}
