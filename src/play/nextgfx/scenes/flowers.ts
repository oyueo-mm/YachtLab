import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog } from "../gl";
import type { NextScene, Rt } from "../core";
import { SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";
import { BigPulse } from "./big";

/**
 * 꽃밭 (ENGINE-NEXT-3). A field of flowers seen from above: five-petal blooms in layered rows over green, pollen in the air.
 *  - Lv.1 a still of the field. Lv.2 the wind rolls through (every bloom leans and returns on its own phase), pollen drifts.
 *  - Lv.3 a sway field: a hit shakes the blooms around it, a rolling die pushes them aside; a die that stops OPENS a bloom (closed buds around it open), and
 *    the blooms keep a short memory of being shaken.
 *  - Big moments: straight/small = a wave of petals lifts across the field; full house/bonus = the buds open in a ring that spreads out;
 *    yacht/win = every bloom opens at once in a sweep of colour from the middle and a burst of petals lifts off.
 */
const UPDATE_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
void main(){
  vec4 c = texture(uS, vUv);
  vec2 push = c.rg * .97;                      // sway (x, y), springs back
  float open = max(0., c.b - .0016);          // opened blooms close again slowly (~10 s)
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float q2 = dot(q, q);
    float k = exp(-q2 * .9);
    // outward push (hit) or along the die's travel (sb.xy)
    push += (normalize(q + 1e-4) * sa.w + sb.xy) * k;
    open = max(open, sb.z * smoothstep(1.3, .5, sqrt(q2)));
  }
  o = vec4(clamp(push, -1., 1.), clamp(open, 0., 1.), 1.);
}`;

const DRAW_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec2 vUv; out vec4 o;
uniform sampler2D uS;
uniform float uA, uT, uMove, uBig, uBigAge, uBigKind;
const float TAU = 6.28318530718;
vec3 petalCol(float h){
  vec3 a = vec3(.95, .35, .55), b = vec3(.98, .85, .3), c = vec3(.95, .95, 1.), d = vec3(.7, .5, .95), e = vec3(1., .55, .3);
  float x = fract(h * 5.);
  return h < .2 ? a : h < .4 ? b : h < .6 ? c : h < .8 ? d : e;
}
// one flower layer: returns rgb and coverage in w. cell size in uv units, depth 0 (far) .. 1 (near)
vec4 layer(vec2 p, float cell, float seed, float size, float t, vec2 wind, vec4 s, float bloomK){
  vec2 g = p / cell; vec2 id = floor(g);
  vec3 acc = vec3(0.); float cov = 0.; float best = -1.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 cid = id + vec2(float(i), float(j));
    vec2 h = hash22(cid + seed);
    vec2 cen = (cid + .2 + .6 * h) * cell;
    float hh = hash21(cid + seed + 3.);
    // lean: wind wave + the dice's push, each bloom on its own phase
    float ph = hh * TAU;
    vec2 lean = (vec2(sin(t * 1.1 + cen.x * 6. + ph), cos(t * .9 + cen.y * 5. + ph)) * .22 * wind + s.rg * .9) * cell * .5;
    vec2 q = (p - cen - lean) / (cell * size);
    float r = length(q);
    float a = atan(q.y, q.x) + hh * TAU + s.r * .8;
    // open amount: always partly open, wide open where a die stopped or during the big moments
    float op = clamp(.55 + .45 * s.b + bloomK * (.5 + .5 * hh), 0., 1.);
    float petals = .62 + .38 * cos(a * 5.);
    float rr = r / (mix(.55, 1., op) * petals);
    float pm = smoothstep(1., .82, rr) * step(.015, hh * 0. + 1.);
    float center = smoothstep(.2, .14, r);
    // shade: darker toward the centre and the petal valleys
    float sh = .65 + .5 * smoothstep(.0, 1., rr) - .2 * (1. - petals);
    vec3 pc = petalCol(hash21(cid + seed + 7.)) * sh;
    vec3 c = mix(pc, vec3(.95, .75, .15) * (.8 + .4 * hash21(floor(q * 9.))), center);
    float cv = max(pm, center);
    // nearer (smaller y offset) blooms overdraw
    float z = hash21(cid + seed + 11.);
    if (cv > .02 && z > best) { best = z; acc = mix(acc, c, cv); cov = max(cov, cv); acc = c; }
  }
  return vec4(acc, cov);
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec2 f = p * 560.;
  // grass base
  float g1 = fbm(f * .02), g2 = hash21(floor(f * 1.6));
  vec3 col = mix(vec3(.1, .28, .1), vec3(.26, .5, .2), g1) * (.85 + .3 * g2);
  col = mix(col, vec3(.08, .2, .08), smoothstep(.5, .9, fbm(f * .05 + 6.)) * .6);
  float k = uBig;
  float bloomK = 0.;
  if (k > 0.) {
    if (uBigKind > 4.5) { float r = length(p - vec2(uA * .5, .5)); bloomK = smoothstep(uBigAge * .9 + .1, uBigAge * .9 - .2, r) * k; }
    else if (uBigKind > 2.5) { float r = length(p - vec2(uA * .5, .5)); bloomK = smoothstep(.1, 0., abs(r - uBigAge * .55)) * k; }
  }
  vec2 wind = vec2(uMove);
  // three layers of blooms, far to near
  vec4 l1 = layer(p, .085, 1., .42, t, wind, s, bloomK);
  col = mix(col, l1.rgb * .8, l1.w);
  vec4 l2 = layer(p + vec2(.03, .02), .11, 40., .45, t * 1.1, wind, s, bloomK);
  col = mix(col, l2.rgb * .95, l2.w);
  vec4 l3 = layer(p + vec2(.06, .05), .16, 90., .46, t * .9, wind, s, bloomK);
  col = mix(col, l3.rgb * 1.08, l3.w);
  // light: soft sun from the upper left, and a petal-wave lift in the gust moment
  col *= .88 + .24 * smoothstep(-.2, 1.1, 1. - length(vUv - vec2(.25, .85)));
  if (k > 0. && uBigKind < 2.5) {
    float front = uBigAge * (uA + .6) * .6 - .2;
    col += vec3(1., .95, .9) * smoothstep(.16, 0., abs(p.x - front)) * k * .22;
  }
  if (k > 0. && uBigKind > 4.5) {
    for (int i = 0; i < 24; i++) {
      float id = float(i) + 200.;
      float ang = hash11(id) * TAU, sp = .25 + .6 * hash11(id * 2.1);
      vec2 pos = vec2(uA * .5, .5) + vec2(cos(ang), sin(ang)) * sp * uBigAge * .8 + vec2(0., .1 * uBigAge * uBigAge);
      float d = length(p - pos);
      col = mix(col, petalCol(hash11(id * 3.7)) * 1.1, smoothstep(.014, .006, d) * k);
    }
  }
  // pollen in the air (Lv.2+)
  if (uMove > 0.) {
    float pol = 0.;
    for (int i = 0; i < 14; i++) {
      float id = float(i);
      vec2 pos = vec2(fract(hash11(id * 1.7) + t * (.01 + .015 * hash11(id))) * uA, fract(hash11(id * 4.3) + sin(t * .2 + id) * .03));
      pol += smoothstep(.007, 0., length(p - pos)) * (.5 + .5 * sin(t * 2. + id));
    }
    col += vec3(1., .95, .5) * pol * .6;
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .3;
  o = vec4(max(col, 0.), 1.);
}`;

export class FlowersScene implements NextScene {
  readonly id = "board.flower_field";
  private st!: Pingpong;
  private up!: Prog;
  private dp!: Prog;
  private splats = new Splats();
  private big = new BigPulse();

  init(rt: Rt) {
    this.up = new Prog(rt.gl, FULLSCREEN_VS, UPDATE_FS, "flowers.update");
    this.dp = new Prog(rt.gl, FULLSCREEN_VS, DRAW_FS, "flowers.draw");
  }
  resize(rt: Rt) {
    this.warm = false;
    this.st?.dispose();
    const { w, h } = gridSize(rt);
    this.st = new Pingpong(rt.gl, w, h);
  }

  private gather(rt: Rt) {
    const sp = this.splats, input = rt.input;
    for (const im of input.takeImpacts()) sp.add(im.x, im.y, 0.07 + 0.04 * im.s, 0.5 * im.s, 0, 0, im.kind === "land" ? 1 : 0);
    for (const d of input.dice.values()) {
      if (d.resting) sp.add(d.x, d.y, 0.075, 0, 0, 0, 1);
      else if (d.speed > 0.25) { const n = Math.max(d.speed, 1e-3); sp.add(d.x, d.y, 0.06, 0.1, (d.vx / n) * 0.18, (d.vy / n) * 0.18, 0); }
    }
  }

  private warm = false;
  update(rt: Rt, dt: number, n: number) {
    this.big.push(rt.input.takeBigs());
    if (!this.warm) {
      this.warm = true;
      for (let i = 0; i < 90; i++) {
        this.up.use().tex("uS", 0, this.st.read.tex).v2("uTexel", 1 / this.st.w, 1 / this.st.h).f("uA", rt.A);
        if (i === 0) this.splats.upload(this.up); else this.up.i("uN", 0);
        runPass(rt, this.st.write, this.up);
        this.st.swap();
      }
      this.splats.clear();
    }
    if (rt.level < 2) return;
    this.big.step(dt);
    if (rt.level >= 3) this.gather(rt);
    else rt.input.clear();
    for (let i = 0; i < n; i++) {
      this.up.use().tex("uS", 0, this.st.read.tex).v2("uTexel", 1 / this.st.w, 1 / this.st.h).f("uA", rt.A);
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
    this.dp.use().tex("uS", 0, this.st.read.tex).f("uA", rt.A).f("uT", rt.t).f("uMove", 1)
      .f("uBig", rt.level >= 2 && this.big.active ? this.big.k : 0).f("uBigAge", this.big.age).f("uBigKind", this.big.kind);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
  dispose() { this.st?.dispose(); this.up?.dispose(); this.dp?.dispose(); }
}
