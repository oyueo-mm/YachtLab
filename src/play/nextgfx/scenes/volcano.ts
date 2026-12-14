import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog } from "../gl";
import type { NextScene, Rt } from "../core";
import { SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";
import { BigPulse } from "./big";

/**
 * 화산 (ENGINE-NEXT-3). Black obsidian broken into plates, lava in the cracks and a lava river along the bottom edge, as in the existing board.
 *  - Lv.1 a still of the plates, the glowing cracks and the river. Lv.2 the lava flows (temperature drifts along the cracks, crust forms and breaks),
 *    the air shimmers, embers rise from the cracks.
 *  - Lv.3 a heat field and a crater field: every hit warms the cracks around it (they widen and brighten, then cool), a hard landing breaks the crust open
 *    into a molten pool with crust rafts that cool over ~25 s, a rolling die drags heat behind it.
 *  - Big moments: straight/small = a surge of heat runs through the cracks; full house/bonus = geysers burst from the pools; yacht/win = an eruption:
 *    the river flares, a white-hot front runs out through the whole network, the plates shake and a fountain of embers rises from the river.
 */
const UPDATE_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
void main(){
  vec4 c = texture(uS, vUv);
  float hl = texture(uS, vUv - vec2(uTexel.x, 0.)).r, hr = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float hd = texture(uS, vUv - vec2(0., uTexel.y)).r, hu = texture(uS, vUv + vec2(0., uTexel.y)).r;
  float heat = mix(c.r, (hl + hr + hd + hu) * .25, .12);      // heat spreads
  heat = max(0., heat - .0035);                                // and cools (~5 s)
  float pool = max(0., c.g - .00065);                         // a molten pool crusts over (~25 s)
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float q2 = dot(q, q);
    heat = max(heat, sa.w * exp(-q2 * .9));
    pool = max(pool, sb.x * smoothstep(1.35, .55, sqrt(q2) + (hash21(floor(q * 3.) + sb.y) - .5) * .3));
  }
  o = vec4(clamp(heat, 0., 1.), clamp(pool, 0., 1.), 0., 1.);
}`;

const DRAW_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec2 vUv; out vec4 o;
uniform sampler2D uS;
uniform float uA, uT, uMove, uMoveT, uBig, uBigAge, uBigKind;
vec3 voro(vec2 x){
  vec2 n = floor(x), f = fract(x); float d1 = 8., d2 = 8.; float id = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)); vec2 h = hash22(n + g);
    h = .5 + .42 * sin(6.2831 * h + (uMoveT) * (.25 + .35 * hash22(n + g + 3.)));
    float d = length(g + h - f);
    if (d < d1) { d2 = d1; d1 = d; id = hash21(n + g); } else if (d < d2) d2 = d;
  }
  return vec3(d1, d2, id);
}
vec3 lavaRamp(float t){
  // crust -> deep red -> orange -> yellow -> white-hot
  vec3 c = mix(vec3(.05, .012, .008), vec3(.55, .08, .02), smoothstep(.0, .3, t));
  c = mix(c, vec3(1., .36, .06), smoothstep(.25, .6, t));
  c = mix(c, vec3(1., .78, .3), smoothstep(.55, .85, t));
  return mix(c, vec3(1., .96, .8), smoothstep(.85, 1.1, t));
}
// one rising ember: position (xy), brightness
float ember(vec2 p, float id, float t, float strength){
  float sp = .06 + .09 * hash11(id * 1.7), ph = fract(t * sp + hash11(id * 3.1));
  vec2 pos = vec2(hash11(id * 5.3) * uA + sin(t * .7 + id) * .03 * ph, ph * 1.08 - .04);
  float d = length(p - pos);
  float r = .0035 + .0035 * hash11(id * 9.1);
  return smoothstep(r * 2.2, 0., d) * (1. - ph) * smoothstep(0., .06, ph) * (.6 + .4 * sin(t * 9. + id * 4.)) * strength;
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float heat = s.r, pool = s.g;
  float shake = uBig > 0. && uBigKind > 4.5 ? uBig * (.6 + .4 * sin(uBigAge * 40.)) : 0.;
  // heat shimmer: the lookup wobbles (Lv.2); more over hot ground and during the eruption
  vec2 wob = vec2(sin(p.y * 70. + uT * 2.1), cos(p.x * 60. + uT * 1.7)) * .00104 * uMove * (1. + heat * 2.) + vec2(sin(uBigAge * 55. + p.y * 30.), cos(uBigAge * 47. + p.x * 30.)) * .00143 * shake;
  vec2 f = (p + wob) * 560.;
  // plates and cracks
  // large plates with ragged, warped edges; the cracks pinch and swell, and a few fine hairline cracks run only in some places
  vec2 warp = vec2(fbm3(f * .012 + 2.), fbm3(f * .012 + 9.)) - .5;
  vec3 v = voro(f * .0036 + warp * .35);
  vec3 v2 = voro(f * .008 + 17. + warp * .25);
  float e = v.y - v.x, e2 = v2.y - v2.x;
  float pinch = (.5 + 1.5 * fbm3(f * .012 + 3.)) * smoothstep(.3, .55, fbm3(f * .008 + 41.) + .25 * (1. - vUv.y));
  float widen = (.045 + .06 * heat + .012 * (fbm3(f * .02) - .5) + .03 * pool) * pinch;
  float crack = smoothstep(widen, widen * .3, e);
  float crack2 = smoothstep(widen * .5, widen * .12, e2) * .6 * smoothstep(.62, .78, fbm3(f * .02 + 21.)) * .5;
  float bevel = smoothstep(widen + .09, widen, min(e, e2 * 1.3)) * (1. - max(crack, crack2));
  float coolMix = crack2 * (1. - crack);
  // temperature of the lava in the cracks: drifts with time, hotter near the bottom river and where the dice warmed it
  float flow = fbm(f * vec2(.02, .028) + vec2(uT * .22 * uMove, -uT * .11 * uMove));
  float crust = smoothstep(.52, .72, fbm(f * .035 + vec2(-uT * .05 * uMove, 3.)) + .12 * (1. - vUv.y));
  float temp = .34 + .5 * flow + .25 * (1. - vUv.y) + .32 * heat - .4 * crust * (1. - heat);
  // surges (Lv.2+, big moments)
  float k = uBig;
  if (k > 0.) {
    if (uBigKind < 2.5) {                                       // heat surge running through the cracks
      float front = uBigAge * (uA + .5) * .7 - .1;
      temp += smoothstep(.2, 0., abs(p.x - front)) * k * .9;
    } else if (uBigKind > 4.5) {                                // eruption: a white-hot front from the middle out
      float r = length((p - vec2(uA * .5, .35)) * vec2(1., 1.2));
      temp += smoothstep(.16, 0., abs(r - uBigAge * .75)) * k * 1.1 + k * .35;
    }
  }
  // plate surface: obsidian with a faint sheen that changes per plate, and the glow of the lava spilling over it
  float tilt = hash21(vec2(v.z * 91., 3.));
  float sheen = pow(max(0., 1. - abs(fract(dot(f, vec2(.008, .013)) + tilt * 4.) * 2. - 1.)), 4.) + .6 * pow(max(0., 1. - abs(fract(dot(f, vec2(-.004, .009)) + tilt * 7.) * 2. - 1.)), 10.);
  vec3 plate = mix(vec3(.025, .02, .024), vec3(.085, .07, .08), fbm(f * .03 + v.z * 20.));
  plate += vec3(.2, .17, .2) * sheen * (.3 + .8 * tilt) * smoothstep(.1, .4, e) * (.6 + .6 * fbm3(f * .05 + v.z * 9.));
  plate += vec3(.5, .22, .08) * pow(max(0., 1. - e * 2.4), 3.) * (.04 + .12 * (1. - vUv.y));   // lava light mirrored in the glassy rim of every plate
  plate += vec3(.02) * (hash21(floor(f * 1.5)) - .5);
  float glowK = exp(-min(e, e2 * 1.4) * 6.) * (.4 + heat * 1.2 + .35 * (1. - vUv.y));
  vec3 col = plate + vec3(.9, .25, .05) * glowK * .55;
  col += vec3(1., .5, .15) * bevel * (.5 + temp * .6) * .55;
  // lava in the crack
  vec3 lava = lavaRamp(temp + (fbm3(f * .06) - .5) * .25);
  col = mix(col, lava, crack);
  col = mix(col, lavaRamp(temp - .18 + heat * .3), coolMix);
  // molten pool: crust rafts (the plates themselves, drifting) floating in lava
  if (pool > .01) {
    float pm = smoothstep(.2, .55, pool + (fbm3(f * .05 + 5.) - .5) * .3);
    float raft = smoothstep(.05, .2, e) * smoothstep(.95, .6, pool) ;
    vec3 pl = lavaRamp(.42 + .3 * pool + .28 * flow);
    col = mix(col, mix(pl, plate * .8, raft * .85), pm);
  }
  // the lava river along the bottom edge: a flowing strip with drifting crust
  float riverY = .075 + (fbm3(vec2(p.x * 5., 2.)) - .5) * .05;
  float rv = smoothstep(riverY + .018, riverY - .018, p.y);
  if (rv > 0.) {
    vec2 rf = vec2(f.x - uT * 14. * uMove, f.y);
    float rflow = fbm(rf * vec2(.012, .035));
    vec3 rvc = lavaRamp(.5 + .6 * rflow + .35 * k);
    float rcrust = smoothstep(.55, .75, fbm(rf * vec2(.02, .05) + 8.) - (p.y / riverY) * .1);
    rvc = mix(rvc, plate * .7 + vec3(.25, .04, 0.) * (1. - rcrust), rcrust * .8);
    col = mix(col, rvc, rv);
    col += vec3(1., .4, .1) * smoothstep(riverY + .16, riverY, p.y) * .1 * (1. + k * 1.5);
  }
  // heat glow over everything near the river, and embers
  col += vec3(.5, .12, .02) * smoothstep(.45, 0., p.y) * .22 * (1. + k);
  float em = 0.;
  if (uMove > 0.) {
    for (int i = 0; i < 20; i++) em += ember(p, float(i), uT, 1.);
  }
  if (uBig > 0. && uBigKind > 3.5) {
    // fountain: ballistic embers leaving the river (yacht / win) or the pools (full house / bonus)
    for (int i = 0; i < 28; i++) {
      float id = float(i) + 100.;
      float ang = (hash11(id) - .5) * 1.7, spd = .35 + .6 * hash11(id * 2.3);
      vec2 org = uBigKind > 4.5 ? vec2(hash11(id * 4.1) * uA, .07) : vec2(uA * (.2 + .6 * hash11(id * 6.7 + floor(id / 10.))), .45);
      vec2 pos = org + vec2(sin(ang), cos(ang)) * spd * uBigAge * .9 - vec2(0., 1.15 * uBigAge * uBigAge * .5);
      em += smoothstep(.009, 0., length(p - pos)) * k * 1.3;
    }
  }
  col += vec3(1., .55, .18) * em * 1.2 * mix(.7, 1.2, hash21(floor(f * .3)));
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .38;
  o = vec4(max(col, 0.), 1.);
}`;

export class VolcanoScene implements NextScene {
  readonly id = "board.volcano";
  private st!: Pingpong;
  private up!: Prog;
  private dp!: Prog;
  private splats = new Splats();
  private big = new BigPulse();
  private rolls = 0;

  init(rt: Rt) {
    this.up = new Prog(rt.gl, FULLSCREEN_VS, UPDATE_FS, "volcano.update");
    // the plates drift a little with time (Lv.2): `uMoveT` is the scene clock, zero at Lv.1
    this.dp = new Prog(rt.gl, FULLSCREEN_VS, DRAW_FS, "volcano.draw");
  }
  resize(rt: Rt) {
    this.warm = false;
    this.st?.dispose();
    const { w, h } = gridSize(rt);
    this.st = new Pingpong(rt.gl, w, h);
  }

  private gather(rt: Rt) {
    const sp = this.splats, input = rt.input;
    for (const im of input.takeImpacts()) {
      const seed = ((im.x * 91.7 + im.y * 37.3) % 1 + 1) % 1 * 40;
      if (im.kind === "land" || im.s > 0.5) sp.add(im.x, im.y, 0.06 + 0.035 * im.s, 0.7 + 0.3 * im.s, im.s > 0.62 ? 1 : 0, seed);
      else sp.add(im.x, im.y, 0.06 + 0.03 * im.s, 0.5 + 0.4 * im.s);
    }
    for (const d of input.dice.values()) {
      if (d.resting) sp.addRim(d.x, d.y, d.id, 0.07, 0.35);
      else if (d.speed > 0.25) sp.add(d.x, d.y, 0.05, Math.min(0.75, d.speed * 0.1));
    }
    if (this.rolls !== input.rolls) this.rolls = input.rolls;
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
    this.dp.use().tex("uS", 0, this.st.read.tex).f("uA", rt.A).f("uT", rt.t).f("uMove", 1).f("uMoveT", rt.t)
      .f("uBig", rt.level >= 3 && this.big.active ? this.big.k : 0).f("uBigAge", this.big.age).f("uBigKind", this.big.kind);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
  dispose() { this.st?.dispose(); this.up?.dispose(); this.dp?.dispose(); }
}
