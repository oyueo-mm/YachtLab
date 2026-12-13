import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog } from "../gl";
import type { NextScene, Rt } from "../core";
import { SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";

/**
 * 가산수 정원 1차 시안(비교용 보존본, ENGINE-NEXT-2B). The garden is a height field lit by a low sun: raked grooves, three stones and whatever the dice did to the sand.
 *  - The same garden as the existing board: rake lines run straight far from the stones and close into rings around them (same stones, same spacing).
 *  - A GPU simulation holds the deformation of the sand (RGBA16F: height change, scuffing). A landing digs a crater with a raised rim, a rolling die ploughs a
 *    furrow, a resting die leaves a footprint. The sand then slumps (angle of repose = diffusion), the scuffing fades and the rake pattern comes back
 *    — the garden is "raked again" in a few seconds, never snapped back.
 */
const UPDATE_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
void main(){
  vec4 c = texture(uS, vUv);
  float h = c.r, sc = c.g;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  // sand slumps: the steeper the slope the faster it relaxes
  float avg = (l + r + d + u) * .25;
  float slope = abs(l - r) + abs(d - u);
  h += (avg - h) * (.16 + min(.55, slope * 7.));
  h *= .9925;
  sc = max(0., sc - .0019);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float q2 = dot(q, q), rr = sqrt(q2);
    // crater (sa.w < 0 digs) with a raised rim; sb.x = scuffing, sb.y = footprint depth held under a resting die
    float k = exp(-q2 * 2.4) - .55 * exp(-pow(rr - 1.55, 2.) * 3.2);
    h += sa.w * k;
    sc = max(sc, sb.x * exp(-q2 * 1.1));
    if (sb.y > 0.) h = min(h, -sb.y * smoothstep(1.15, .55, rr));
  }
  o = vec4(clamp(h, -.2, .2), clamp(sc, 0., 1.), 0., 1.);
}`;

const DRAW_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec2 vUv; out vec4 o;
uniform sampler2D uS;
uniform vec2 uTexel; uniform float uA, uT, uMove, uH;
const float TAU = 6.28318530718;
const float PX = 1. / 600.;
const vec4 ST[3] = vec4[3](vec4(300., 330., 62., 40.), vec4(420., 215., 34., 24.), vec4(640., 350., 74., 46.));
const float STR[3] = float[3](-.25, .5, .15);
const float STH[3] = float[3](.085, .06, .095);
vec2 toFloor(vec2 p){ return vec2(480. + (p.x - uA * .5) * 600., 300. - (p.y - .5) * 600.); }
vec2 stoneLocal(vec2 f, int i){ vec2 d = f - ST[i].xy; float c = cos(-STR[i]), s = sin(-STR[i]); return vec2(d.x * c - d.y * s, d.x * s + d.y * c) / ST[i].zw; }
float stoneD(vec2 f){ float best = 1e9; for (int i = 0; i < 3; i++) { float dd = (length(stoneLocal(f, i)) - 1.) * min(ST[i].z, ST[i].w) * 1.15; best = min(best, dd); } return best; }
// the rake: straight lines far from the stones, rings around them, as in the painted board
float rakePhase(vec2 f, float sd){
  float wob = (fbm3(f * .006) - .5) * 42. + (vnoise(f * .02 + 4.) - .5) * 6.;
  float lineP = (f.y + wob + sin(f.x * .004) * 14.) / 13.;
  float ringP = max(0., sd) / 13. + .35;
  return mix(lineP, ringP, 1. - smoothstep(70., 150., sd));
}
// stone height (world units) and its mask at a floor point
vec2 stone(vec2 f, out int which){
  float best = 0., m = 0.; which = 0;
  for (int i = 0; i < 3; i++) {
    vec2 l = stoneLocal(f, i);
    float rr = length(l) * (1. + (fbm3(f * .035 + float(i) * 7.) - .5) * .42);
    float dome = sqrt(max(0., 1. - rr * rr * .96));
    float hh = pow(dome, .65) * STH[i];
    if (hh > best) { best = hh; which = i; }
    m = max(m, smoothstep(1.02, .94, rr));
  }
  return vec2(best, m);
}
const float ARK = .0017;
float gAA = 1.;
float height(vec2 p, vec4 s){
  vec2 f = toFloor(p);
  float sd = stoneD(f);
  float ph = rakePhase(f, sd);
  float rake = sin(ph * TAU) * ARK * gAA * smoothstep(0., 7., sd) * (1. - smoothstep(.05, .5, s.g));
  int w; vec2 st = stone(f, w);
  return rake + s.r * .5 + st.x;
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec2 f = toFloor(p);
  vec4 s0 = texture(uS, vUv);
  float e = 1.6 * PX;
  vec4 sx = texture(uS, vUv + vec2(e / uA, 0.)), sy = texture(uS, vUv + vec2(0., e));
  // a groove narrower than a few pixels would only alias: where the phase changes fast per pixel it fades to flat sand
  gAA = 1. - smoothstep(.14, .4, fwidth(rakePhase(f, stoneD(f))));
  float h0 = height(p, s0), hx = height(p + vec2(e, 0.), sx), hy = height(p + vec2(0., e), sy);
  vec2 grad = vec2(hx - h0, hy - h0) / e;
  vec3 n = normalize(vec3(-grad * .72, 1.));
  vec3 L = normalize(vec3(-.62, .52, .6));
  float diff = clamp(dot(n, L), 0., 1.);
  float flat0 = L.z;
  float sd = stoneD(f);
  int w; vec2 st = stone(f, w);
  // sand
  float blotch = fbm(f * .01) - .5;
  float grain = hash21(floor(f * 1.9)) - .5, fine = hash21(floor(f * 3.7) + 9.) - .5;
  vec3 sand = vec3(.66, .61, .49) * (1. + blotch * .16 + grain * .09 + fine * .06);
  float scuff = s0.g;
  sand *= 1. - scuff * .05 + (hash21(floor(f * 2.3) + 3.) - .5) * scuff * .22;
  float groove = smoothstep(.2, 1., -sin(rakePhase(f, sd) * TAU)) * smoothstep(0., 7., sd) * (1. - scuff);
  vec3 col = sand * (.28 + .9 * diff / flat0 * .8 + .22 * (1. - groove * .45));
  col *= 1. - groove * .08;
  // dappled light from leaves above (Lv.2+)
  float dap = fbm3(f * .011 + vec2(uT * .011, uT * .006));
  col *= 1. + uMove * (smoothstep(.46, .74, dap) - .32) * .2;
  // stones: rounded boulders with moss on the lit shoulder
  if (st.y > .001) {
    vec2 l = stoneLocal(f, w);
    int w3;
    float gx = (stone(toFloor(p + vec2(e, 0.)), w3).x - st.x) / e, gy = (stone(toFloor(p + vec2(0., e)), w3).x - st.x) / e;
    vec3 ns = normalize(vec3(-vec2(gx, gy) * 2.1, 1.));
    float ds = clamp(dot(ns, L) / L.z, 0., 1.6);
    float rough = fbm(f * .09 + float(w) * 5.) - .5;
    float edge = smoothstep(.55, 1., length(l));
    float grit = hash21(floor(f * 2.6)) - .5;
    vec3 stoneCol = mix(vec3(.24, .24, .23), vec3(.68, .67, .62), clamp(ds * .55 + .1 + rough * .26 + grit * .1, 0., 1.));
    float moss = smoothstep(.5, .72, fbm(f * .045 + vec2(float(w) * 3.)) + (l.x * .5 - l.y * .35) * .22 + ns.x * -.1);
    stoneCol = mix(stoneCol, vec3(.30, .44, .18) * (.5 + ds * .55), moss * .7);
    stoneCol *= (1.12 + rough * .4) * (1. - edge * .12);
    stoneCol += vec3(.55, .54, .5) * pow(max(dot(reflect(-L, ns), vec3(0., 0., 1.)), 0.), 10.) * .16;
    col = mix(col, stoneCol, st.y);
  }
  // contact shadow cast away from the sun
  vec2 fs = f + vec2(9., 10.) * (1.);
  int w2; vec2 stS = stone(fs, w2);
  col *= 1. - clamp(stS.y * (1. - st.y), 0., 1.) * .42 * smoothstep(0., 10., sd + 14.);
  col *= 1. - smoothstep(-.02, .0, -sd) * 0.; // (stones already cover their own footprint)
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.4, 1., length(vq)) * .38;
  o = vec4(max(col, 0.), 1.);
}`;

export class ZenSceneV1 implements NextScene {
  readonly id = "board.zen_garden.v1";
  private sand!: Pingpong;
  private upd!: Prog;
  private drawP!: Prog;
  private splats = new Splats();
  private rolls = 0;
  private resting = new Set<number>();

  init(rt: Rt) {
    this.upd = new Prog(rt.gl, FULLSCREEN_VS, UPDATE_FS, "zen.update");
    this.drawP = new Prog(rt.gl, FULLSCREEN_VS, DRAW_FS, "zen.draw");
  }
  resize(rt: Rt) {
    this.sand?.dispose();
    const { w, h } = gridSize(rt);
    this.sand = new Pingpong(rt.gl, w, h);
  }

  private gather(rt: Rt) {
    const sp = this.splats, input = rt.input;
    for (const im of input.takeImpacts()) {
      const land = im.kind === "land";
      sp.add(im.x, im.y, 0.055 + 0.04 * im.s, -(land ? 0.05 : 0.035) * im.s, land ? 0.95 : 0.7);
    }
    for (const d of input.dice.values()) {
      if (d.resting) {
        if (!this.resting.has(d.id)) { this.resting.add(d.id); }
        sp.addRim(d.x, d.y, d.id, 0.085, 0, 0.35, 0.012);
      } else if (d.speed > 0.25) sp.add(d.x, d.y, 0.05, -Math.min(0.012, d.speed * 0.0022), Math.min(0.8, d.speed * 0.2));
    }
    if (this.rolls !== input.rolls) { this.rolls = input.rolls; this.resting.clear(); }
  }

  update(rt: Rt, _dt: number, n: number) {
    if (rt.level < 2 || this.sand.read.w !== gridSize(rt).w) return;
    if (rt.level >= 3) this.gather(rt);
    for (let i = 0; i < n; i++) {
      this.upd.use().tex("uS", 0, this.sand.read.tex).v2("uTexel", 1 / this.sand.w, 1 / this.sand.h).f("uA", rt.A);
      if (i === 0) this.splats.upload(this.upd); else this.upd.i("uN", 0);
      runPass(rt, this.sand.write, this.upd);
      this.sand.swap();
    }
    if (n > 0) this.splats.clear();
  }

  draw(rt: Rt) {
    const gl = rt.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, rt.w, rt.h);
    gl.disable(gl.BLEND);
    this.drawP.use().tex("uS", 0, this.sand.read.tex).v2("uTexel", 1 / this.sand.w, 1 / this.sand.h).f("uA", rt.A).f("uT", rt.t).f("uMove", 1).f("uH", rt.h);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
  dispose() { this.sand?.dispose(); this.upd?.dispose(); this.drawP?.dispose(); }
}
