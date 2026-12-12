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
  return h < .2 ? a : h < .4 ? b : h < .6 ? c : h < .8 ? d : e;
}
vec2 rot(vec2 v, float a){ float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
// one bloom in its own space (radius 1 = the bloom's extent). species: 0 daisy, 1 poppy, 2 cosmos, 3 bluebell spike, 4 buttercup. returns rgb, alpha in w
vec4 bloom(vec2 q, float sp, float op, float hh, float a0){
  float r = length(q), a = atan(q.y, q.x) + a0;
  float k = mix(.5, 1., op);
  vec3 c = vec3(0.); float cv = 0.;
  if (sp < .5) {
    float pet = pow(abs(cos(a * 6.5)), .55);
    float rad = k * (.5 + .5 * pet);
    cv = smoothstep(1., .9, r / max(rad, .05));
    c = mix(vec3(.82, .86, .95), vec3(1.), smoothstep(.2, .95, r)) * (.86 + .14 * cos(a * 13.));
    float dc = smoothstep(.3, .24, r);
    c = mix(c, vec3(.98, .78, .12) * (.8 + .35 * hash21(floor(q * 11.))), dc); cv = max(cv, dc);
  } else if (sp < 1.5) {
    float rad = k * (.78 + .22 * cos(a * 4.)) * 1.02;
    cv = smoothstep(1., .92, r / rad);
    c = mix(vec3(.7, .08, .06), vec3(.98, .3, .14), smoothstep(.15, .9, r)) * (.88 + .12 * sin(a * 24.));
    float cr = smoothstep(.22, .15, r);
    c = mix(c, vec3(.1, .05, .1), cr);
    c += vec3(.12, .06, .02) * smoothstep(.05, .0, abs(r - .27)) * step(.5, hash11(floor(a * 3. + hh * 20.)));
    cv = max(cv, cr);
  } else if (sp < 2.5) {
    float rad = k * (.72 + .28 * pow(abs(cos(a * 2.5)), .85));
    cv = smoothstep(1., .9, r / rad);
    c = mix(vec3(.82, .3, .55), vec3(1., .72, .84), smoothstep(.25, 1., r)) * (.9 + .1 * cos(a * 10.));
    float dc = smoothstep(.17, .12, r);
    c = mix(c, vec3(.95, .72, .12), dc); cv = max(cv, dc);
  } else if (sp < 3.5) {
    // a spike of small bells along one direction
    vec2 d = vec2(cos(a0), sin(a0));
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      vec2 cn = d * (fi * .3 - .75) * k + vec2(-d.y, d.x) * (.08 * sin(fi * 2.4 + hh * 9.));
      float rr = length(q - cn) / (.24 - fi * .018);
      float m = smoothstep(1., .8, rr);
      vec3 bc = mix(vec3(.4, .36, .86), vec3(.68, .6, 1.), hash11(fi + hh * 7.)) * (.7 + .4 * smoothstep(1., .0, rr));
      c = mix(c, bc, m); cv = max(cv, m);
    }
  } else {
    float rad = k * (.86 + .14 * cos(a * 5.));
    cv = smoothstep(1., .9, r / rad);
    c = mix(vec3(.95, .68, .05), vec3(1., .92, .3), smoothstep(.1, .9, r));
    c += vec3(1., .96, .7) * smoothstep(.3, .0, length(q - vec2(-.25, .28))) * .35;   // a waxy highlight
  }
  return vec4(c, cv);
}
// one layer of flowers: rgb + coverage, and a soft ground shadow in sh. cell size in uv units
vec4 layer(vec2 p, float cell, float seed, float size, float t, float wind, vec4 s, float bloomK, out float sh){
  vec2 g = p / cell; vec2 id = floor(g);
  vec3 acc = vec3(0.); float cov = 0.; float best = -1.; sh = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 cid = id + vec2(float(i), float(j));
    vec2 h = hash22(cid + seed);
    float hh = hash21(cid + seed + 3.);
    // clumps: flowers gather in patches and leave grass between them
    float dens = smoothstep(.28, .68, fbm((cid + seed) * .55)) * .75 + .12;
    if (hh > dens) continue;
    vec2 cen = (cid + .2 + .6 * h) * cell;
    float ph = hh * TAU;
    vec2 lean = (vec2(sin(t * 1.1 + cen.x * 6. + ph), cos(t * .9 + cen.y * 5. + ph)) * .2 * wind + s.rg * .9) * cell * .5;
    float sz = size * (.72 + .5 * hash21(cid + seed + 5.));
    vec2 q = (p - cen - lean) / (cell * sz);
    float sp = floor(hash21(cid + seed + 7.) * 5.);
    float a0 = hash21(cid + seed + 9.) * TAU;
    float op = clamp(.5 + .5 * s.b + bloomK * (.5 + .5 * hh), 0., 1.);
    // leaves beneath the bloom: two or three pointed ovals
    vec3 lc = vec3(0.); float lm = 0.;
    for (int l = 0; l < 3; l++) {
      float fl = float(l);
      vec2 lq = rot(q, a0 * 1.7 + fl * 2.1 + 1.) - vec2(0., 1.05);
      lq *= vec2(2.4, .95);
      float m = smoothstep(1., .85, length(lq)) * step(-.0, 1.9 - fl * .2 - length(q));
      vec3 gc = mix(vec3(.08, .3, .09), vec3(.25, .56, .2), clamp(lq.y * .5 + .5, 0., 1.)) * (1. - .35 * smoothstep(.06, .0, abs(lq.x)) * 0.);
      gc *= .85 + .3 * smoothstep(.1, .0, abs(lq.x * .6));
      lc = mix(lc, gc, m); lm = max(lm, m);
    }
    sh = max(sh, smoothstep(1.35, .4, length(q - vec2(.22, -.28))) * .5);
    vec4 bl = bloom(q, sp, op, hh, a0);
    vec3 c = mix(lc, bl.rgb, bl.w);
    float cv = max(lm, bl.w);
    float z = hash21(cid + seed + 11.) + .6 * (1. - cen.y);   // nearer rows (lower on screen) overdraw
    if (cv > .03 && z > best) { best = z; acc = mix(acc, c, cv); cov = max(cov, cv); acc = c; }
  }
  return vec4(acc, cov);
}
// a butterfly: position, heading, size; flap closes and opens the wings
vec4 butterfly(vec2 p, vec2 pos, vec2 dir, float sz, float t, float id, vec3 tint){
  vec2 q = rot(p - pos, -atan(dir.y, dir.x) + 1.5708) / sz;
  float flap = .35 + .65 * abs(sin(t * 8. + id * 3.));
  float w = abs(q.x);
  float up = length(vec2((w - .75 * flap) / (.8 * flap + .08), (q.y - .35) / .62));
  float lo = length(vec2((w - .55 * flap) / (.6 * flap + .08), (q.y + .4) / .5));
  float m = max(smoothstep(1., .85, up), smoothstep(1., .85, lo));
  float edge = smoothstep(.6, 1., min(up, lo));
  vec3 c = mix(tint, vec3(.12, .06, .04), edge * .8);
  c += vec3(1., .95, .8) * smoothstep(.3, .0, abs(length(vec2(w - .5 * flap, q.y - .3)) - .22)) * .25;
  float body = smoothstep(.1, .05, w) * smoothstep(.95, .8, abs(q.y));
  c = mix(c, vec3(.1, .07, .05), body);
  return vec4(c, max(m, body));
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  // ground: broad patches of short grass and clover, mown streaks, soft cloud shadows
  float gl = fbm(p * 3.2 + 4.), gm = fbm(p * 9. + 11.);
  vec3 col = mix(vec3(.09, .26, .1), vec3(.3, .5, .17), gl);
  col = mix(col, vec3(.2, .42, .16), smoothstep(.45, .75, gm) * .5);
  col *= .9 + .2 * fbm(vec2(p.x * 38., p.y * 9.));
  vec2 cg = p / .05; vec2 cid = floor(cg); vec2 ch = hash22(cid + 71.);
  if (ch.x > .55) {
    vec2 cq = (fract(cg) - .2 - .6 * ch.yx) / .32;
    for (int i = 0; i < 3; i++) {
      float aa = float(i) * 2.0944 + ch.y * 6.;
      float m = smoothstep(1., .85, length(cq - vec2(cos(aa), sin(aa)) * .45) / .62);
      vec3 cc = mix(vec3(.1, .34, .13), vec3(.32, .58, .24), .5 + .5 * sin(aa + cq.y));
      col = mix(col, cc, m * .85);
    }
  }
  float k = uBig;
  float bloomK = 0.;
  if (k > 0.) {
    if (uBigKind > 4.5) { float r = length(p - vec2(uA * .5, .5)); bloomK = smoothstep(uBigAge * .9 + .1, uBigAge * .9 - .2, r) * k; }
    else if (uBigKind > 2.5) { float r = length(p - vec2(uA * .5, .5)); bloomK = smoothstep(.1, 0., abs(r - uBigAge * .55)) * k; }
  }
  float wind = uMove;
  float sh1, sh2;
  vec4 l1 = layer(p, .085, 1., .38, t, wind, s, bloomK, sh1);
  col *= 1. - sh1 * .45;
  col = mix(col, l1.rgb * .82, l1.w);
  vec4 l2 = layer(p + vec2(.03, .02), .13, 40., .42, t * 1.1, wind, s, bloomK, sh2);
  col *= 1. - sh2 * .45;
  col = mix(col, l2.rgb * 1.02, l2.w);
  // butterflies drift over the field
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float a1 = t * (.13 + .03 * fi) + fi * 2.3, a2 = t * (.1 + .02 * fi) + fi * 3.1;
    vec2 pos = vec2(uA * (.5 + .36 * sin(a1)), .5 + .3 * cos(a2));
    vec2 dir = vec2(cos(a1) * uA * .36 * (.13 + .03 * fi), -sin(a2) * .3 * (.1 + .02 * fi)) + vec2(1e-4);
    vec3 tint = i == 0 ? vec3(.98, .6, .15) : i == 1 ? vec3(.5, .62, .98) : vec3(.98, .95, .9);
    vec4 sh = butterfly(p, pos + vec2(.012, -.025), dir, .026, t, fi, vec3(0.));
    col *= 1. - sh.w * .3;
    vec4 b = butterfly(p, pos, dir, .026, t, fi, tint);
    col = mix(col, b.rgb, b.w);
  }
  // light: sun from the upper left, cloud shadows sliding over the field
  col *= .86 + .26 * smoothstep(-.2, 1.1, 1. - length(vUv - vec2(.25, .85)));
  col *= .9 + .16 * smoothstep(.3, .7, fbm(p * 1.6 + vec2(t * .025, 2.)));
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
  // pollen in the air
  float pol = 0.;
  for (int i = 0; i < 14; i++) {
    float id = float(i);
    vec2 pos = vec2(fract(hash11(id * 1.7) + t * (.01 + .015 * hash11(id))) * uA, fract(hash11(id * 4.3) + sin(t * .2 + id) * .03));
    pol += smoothstep(.007, 0., length(p - pos)) * (.5 + .5 * sin(t * 2. + id));
  }
  col += vec3(1., .95, .5) * pol * .5;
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
      if (d.resting) sp.addRim(d.x, d.y, d.id, 0.075, 0, 0, 0, 1);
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
      .f("uBig", rt.level >= 3 && this.big.active ? this.big.k : 0).f("uBigAge", this.big.age).f("uBigKind", this.big.kind);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
  dispose() { this.st?.dispose(); this.up?.dispose(); this.dp?.dispose(); }
}
