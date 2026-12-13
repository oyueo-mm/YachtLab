import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog } from "../gl";
import type { NextScene, Rt } from "../core";
import { SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";
import { BigPulse } from "./big";
import { ICE_CRACK_MIN, iceCrackFront, iceCrackPlan, iceCrackPower } from "../../ice-crack";

/**
 * 얼음 (ENGINE-NEXT-3). A frozen lake seen from above: thick blue ice with two depths of fractures, frost that creeps in from the rim and recedes, cold mist.
 *  - Lv.1 a still life of the ice (no motion). Lv.2 the frost front breathes, mist drifts, a slow light slides over the surface and glints.
 *  - Lv.3 a simulation holds what the dice did to the ice: a hard hit opens a star of cracks that runs out in jerks over 0.5-0.9 s (BOARD-TUNING-2: drawn live
 *    in the draw pass from the crack list, then written into the simulation when it is complete) and heals over ~20 s, a landing grows a frost bloom, a rolling
 *    die scuffs the surface white, a resting die melts a clear patch under itself.
 *  - Big moments (the ice's own light, not a recoloured common effect): straight/small = a frost front sweeps across; full house/bonus = the fracture network
 *    lights up from inside, pulse by pulse; yacht/win = the ice rings: a shock front runs out from the middle, every crack glows and the surface glitters.
 */
const CRACK_GLSL = `
const float TAU = 6.28318530718;
// A star of cracks around the origin (q = offset / radius). p = how far the front has run (0..1; 1 = finished, what the simulation keeps),
// nr = main cracks, pw = hit power 0..1 (a harder hit also grows a second side crack on every main crack). Returns (crack, hot tip).
vec2 crackStar(vec2 q, float seed, float nr, float pw, float p){
  float crack = 0., tip = 0.;
  for (int k = 0; k < 8; k++) {
    float fk = float(k);
    if (fk >= nr) break;
    float a = (fk + hash11(fk * 3.7 + seed * 19.)) / nr * TAU;
    vec2 dir = vec2(cos(a), sin(a));
    float along = dot(q, dir);
    float perp = (q.x * dir.y - q.y * dir.x) + sin(along * 5.3 + fk * 2.) * .14 + sin(along * 13. + fk) * .04;
    float reach = .85 + .5 * hash11(fk + seed * 7.);
    float front = p * reach * 1.45;
    float core = exp(-perp * perp * 150.) * step(0., along);
    float ray = core * smoothstep(reach * 1.5, reach * .4, along) * smoothstep(front, front - .1, along);
    crack = max(crack, ray);
    if (p < .999) tip = max(tip, core * exp(-(along - front + .05) * (along - front + .05) * 260.) * step(.02, front));
    // side cracks: they start where the front has passed their root, then run on their own
    for (int j = 0; j < 2; j++) {
      float fj = float(j);
      if (j == 1 && pw < .3) break;
      float rf = j == 0 ? .4 : .7;
      float side = (mod(fk + fj, 2.) < .5 ? .7 : -.7) + (hash11(fk * 5.1 + fj * 2.3 + seed * 11.) - .5) * .35;
      vec2 r0 = dir * reach * rf;
      vec2 d2 = vec2(cos(a + side), sin(a + side));
      vec2 w = q - r0;
      float al2 = dot(w, d2), pe2 = w.x * d2.y - w.y * d2.x;
      float len = .5 * (.7 + .3 * hash11(fk + fj * 4. + seed * 3.));
      float tw = clamp((p * 1.45 - rf) / .4, 0., 1.);
      float tcore = exp(-pe2 * pe2 * 90.) * step(0., al2);
      crack = max(crack, tcore * smoothstep(len * tw, len * tw - .1, al2) * smoothstep(.55, .1, al2) * .7);
      if (p < .999 && tw > 0.) tip = max(tip, tcore * exp(-(al2 - len * tw + .04) * (al2 - len * tw + .04) * 300.) * .8);
    }
  }
  return vec2(crack, tip);
}
`;

const UPDATE_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${SPLAT_UNIFORMS}
${CRACK_GLSL}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
void main(){
  vec4 c = texture(uS, vUv);
  float crack = max(0., c.r - .00055);                    // fractures heal slowly (~20 s)
  float bloom = c.g;
  // frost blooms spread a little and fade
  float bl = texture(uS, vUv - vec2(uTexel.x, 0.)).g, br = texture(uS, vUv + vec2(uTexel.x, 0.)).g;
  float bd = texture(uS, vUv - vec2(0., uTexel.y)).g, bu = texture(uS, vUv + vec2(0., uTexel.y)).g;
  bloom = max(0., mix(bloom, (bl + br + bd + bu) * .25, .08) - .0009);
  float scuff = max(0., c.b - .004);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float r2 = dot(q, q);
    if (sb.x < .5) {            // a hit: the finished crack (it was drawn growing by the draw pass first)
      crack = max(crack, crackStar(q, sb.y, sb.z, sb.w, 1.).x * sa.w);
    } else if (sb.x < 1.5) {    // a landing: frost blooms
      bloom = max(bloom, sa.w * exp(-r2 * 1.1));
    } else if (sb.x < 2.5) {    // a rolling die: scuff
      scuff = max(scuff, sa.w * exp(-r2 * 1.6));
    } else {                    // a die at rest: the ice under it thins
      scuff = max(scuff, 0.);
      bloom = max(bloom - sa.w * exp(-r2 * 1.3) * .04, 0.);
    }
  }
  o = vec4(clamp(crack, 0., 1.), clamp(bloom, 0., 1.), clamp(scuff, 0., 1.), 1.);
}`;

const DRAW_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${CRACK_GLSL}
#define MAXC 6
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform float uA, uT, uMove, uLvl, uBig, uBigAge, uBigKind;
uniform vec4 uCrA[MAXC]; uniform vec4 uCrB[MAXC]; uniform int uNC;
// F1 / F2 distance to the nearest two cell points: edge = F2 - F1 is a fracture network
vec3 voro(vec2 x){
  vec2 n = floor(x), f = fract(x); float d1 = 8., d2 = 8.; float id = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)); vec2 h = hash22(n + g);
    float d = length(g + h - f);
    if (d < d1) { d2 = d1; d1 = d; id = hash21(n + g); } else if (d < d2) d2 = d;
  }
  return vec3(d1, d2, id);
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec2 f = p * 560.;
  vec4 s = texture(uS, vUv);
  // slow light sliding over the surface (Lv.2+): moves the glints and the deep fractures' parallax
  float drift = uMove * uT;
  vec2 par = vec2(sin(drift * .05), cos(drift * .043)) * 5.;
  // body of the ice: deep blue, thicker (darker) in clouds
  float cloud = fbm(f * .006 + 3.), cloud2 = fbm(f * .02 + 11.);
  vec3 deep = vec3(.075, .235, .34), shallow = vec3(.36, .58, .66);
  vec3 col = mix(deep, shallow, smoothstep(.25, .8, cloud * .75 + cloud2 * .35));
  col += vec3(.12, .2, .22) * smoothstep(.55, .95, cloud2) * .5;
  // trapped bubbles and flecks
  float fl = hash21(floor(f * .55)); col += vec3(.5, .7, .8) * smoothstep(.992, 1., fl) * .3;
  // deep fractures (shifted by the light = parallax) and a finer shallow set
  vec3 v1 = voro((f + par) * .0105), v2 = voro(f * .031 + 7.);
  float e1 = v1.y - v1.x, e2 = v2.y - v2.x;
  float deepF = smoothstep(.07, .0, e1), shalF = smoothstep(.035, .0, e2);
  float network = max(deepF * .55, shalF * .32);
  col = mix(col, vec3(.85, .96, 1.), network * (.45 + .25 * v1.z));
  col *= 1. - smoothstep(.0, .3, e1) * .0 - deepF * .1;
  // frost creeping in from the rim: the front breathes between two widths (Lv.2)
  vec2 q = (vUv - .5) * vec2(uA, 1.);
  float rim = length(q / vec2(uA * .5, .5));
  float breathe = .5 + .5 * sin(uT * .32 * uMove + fbm(f * .004) * 4.);
  float frostEdge = smoothstep(.8 + .1 * breathe, 1.12, rim + (fbm(f * .012) - .5) * .45);
  float needles = smoothstep(.5, .95, 1. - abs(2. * fbm3(f * vec2(.016, .03) + 2.) - 1.));
  col = mix(col, vec3(.88, .97, 1.), clamp(frostEdge * (.55 + .45 * needles), 0., 1.) * .8);
  // surface light: a soft sheen band and glints that sweep over the ice
  vec2 gp = f * .02 + vec2(drift * .02, 0.);
  float n0 = fbm3(gp), nx = fbm3(gp + vec2(.05, 0.)), ny = fbm3(gp + vec2(0., .05));
  vec3 nrm = normalize(vec3(-(nx - n0) * 1.8, -(ny - n0) * 1.8, 1.));
  vec3 L = normalize(vec3(-.4 + .15 * sin(drift * .05), .55, .75));
  float spec = pow(max(dot(reflect(-L, nrm), vec3(0., 0., 1.)), 0.), 22.);
  col += vec3(.75, .93, 1.) * spec * (.35 + .5 * uMove);
  float sheen = smoothstep(.25, 1., 1. - abs(fract(dot(p, vec2(.7, .45)) * .8 - drift * .012) - .5) * 2.);
  col += vec3(.1, .17, .2) * sheen * .35;
  // cold mist
  float mist = fbm(f * .0045 + vec2(drift * .004, -drift * .002));
  col = mix(col, vec3(.8, .93, 1.), smoothstep(.5, .85, mist) * .22 * uMove);
  // what the dice did (Lv.3)
  // cracks still opening: drawn here from the crack list, a hot tip running at the front; where one meets an older crack it flares
  vec2 an = vec2(0.);
  for (int i = 0; i < MAXC; i++) {
    if (i >= uNC) break;
    vec4 ca = uCrA[i], cb = uCrB[i];
    vec2 qc = (p - ca.xy) / ca.z;
    if (dot(qc, qc) > 5.) continue;
    an = max(an, crackStar(qc, cb.x, cb.z, cb.w, cb.y) * ca.w);
  }
  float c = max(s.r, an.x);
  float cl = smoothstep(.34, .55, c + (fbm(f * .09) - .5) * .32);
  col *= 1. - smoothstep(.08, .4, c) * .2;
  col = mix(col, vec3(.92, 1., 1.), cl * .9);
  float bl = smoothstep(.1, .55, s.g);
  float fern = smoothstep(.6, .9, 1. - abs(2. * fbm3(f * vec2(.07, .045) + 4.) - 1.)) * .8 + smoothstep(.6, .9, 1. - abs(2. * fbm3(f * vec2(-.04, .075) + 9.) - 1.)) * .5;
  col = mix(col, vec3(.86, .97, 1.) * (.8 + .4 * fern), bl * (.35 + .55 * fern));
  col += vec3(.75, .95, 1.) * (an.y * .85 + an.x * smoothstep(.3, .75, s.r) * .6);
  col += vec3(.7, .88, .95) * smoothstep(.0, .6, s.b) * (.06 + .1 * hash21(floor(f * 1.4))) ;
  // big moments
  if (uBig > 0.) {
    float k = uBig;
    if (uBigKind < 2.5) {                       // small / straight: a frost front sweeps across
      float front = uBigAge * (uA + .3) * .62 - .15;
      float dx = (p.x - front);
      float band = smoothstep(.16, 0., abs(dx + .03));
      col = mix(col, vec3(.9, 1., 1.), band * .55 * k + smoothstep(0., -.35, dx) * .1 * k * needles);
      col += vec3(.5, .8, .95) * band * .25;
    } else if (uBigKind < 4.5) {                // bonus / full house: the fractures light up from inside
      float pulse = .5 + .5 * sin(uBigAge * 9.);
      col += vec3(.25, .65, 1.) * network * k * (.6 + .6 * pulse) * 1.4;
    } else {                                    // yacht / win: the ice rings
      float r = length((p - vec2(uA * .5, .5)) * vec2(1., 1.1));
      float wave = uBigAge * .9;
      float ring = smoothstep(.1, 0., abs(r - wave));
      col += vec3(.45, .8, 1.) * ring * k * .9;
      col += vec3(.3, .75, 1.) * (deepF * .9 + shalF * .5) * k * smoothstep(wave + .08, wave - .2, r) * 1.2;
      float gl = smoothstep(.992, 1., hash21(floor(f * .35) + floor(uBigAge * 12.))) * k;
      col += vec3(1.) * gl * .8;
    }
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .3;
  o = vec4(max(col, 0.), 1.);
}`;

type Opening = { x: number; y: number; r: number; w: number; seed: number; pw: number; rays: number; steps: number; dur: number; age: number };

export class IceScene implements NextScene {
  readonly id = "board.ice";
  private st!: Pingpong;
  private up!: Prog;
  private dp!: Prog;
  private splats = new Splats();
  private big = new BigPulse();
  private rolls = 0;
  private resting = new Set<number>();
  /** Cracks still opening (BOARD-TUNING-2): drawn live by the draw pass, written into the simulation when complete. */
  private opening: Opening[] = [];
  private crA = new Float32Array(6 * 4);
  private crB = new Float32Array(6 * 4);

  private bake(c: Opening) {
    this.splats.add(c.x, c.y, c.r, c.w, 0, c.seed, c.rays, c.pw);
  }

  init(rt: Rt) {
    this.up = new Prog(rt.gl, FULLSCREEN_VS, UPDATE_FS, "ice.update");
    this.dp = new Prog(rt.gl, FULLSCREEN_VS, DRAW_FS, "ice.draw");
  }
  resize(rt: Rt) {
    this.warm = false;
    this.st?.dispose();
    const { w, h } = gridSize(rt);
    this.st = new Pingpong(rt.gl, Math.round(w * 1.3), Math.round(h * 1.3));
  }

  private gather(rt: Rt) {
    const sp = this.splats, input = rt.input;
    for (const im of input.takeImpacts()) {
      const seed = ((im.x * 91.7 + im.y * 37.3) % 1 + 1) % 1;
      // only a real hit cracks the ice; every landing blooms frost
      if (im.kind === "impact" && im.s > ICE_CRACK_MIN) {
        const plan = iceCrackPlan(im.s);
        // at most 6 open at once: the oldest is finished at once (it joins the simulation as it is)
        if (this.opening.length >= 6) this.bake(this.opening.shift()!);
        this.opening.push({ x: im.x, y: im.y, r: 0.15 + 0.09 * im.s, w: Math.min(1, 0.75 + im.s * 0.4), seed, pw: iceCrackPower(im.s), rays: plan.rays, steps: plan.steps, dur: plan.dur, age: 0 });
      }
      if (im.kind === "land") sp.add(im.x, im.y, 0.07 + 0.03 * im.s, 0.95, 1);
    }
    for (const d of input.dice.values()) {
      if (d.resting) sp.addRim(d.x, d.y, d.id, 0.06, 1, 3);
      else if (d.speed > 0.3) sp.add(d.x, d.y, 0.04, Math.min(0.9, d.speed * 0.12), 2);
    }
    if (this.rolls !== input.rolls) { this.rolls = input.rolls; this.resting.clear(); }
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
    else { rt.input.clear(); this.opening.length = 0; }
    for (let i = this.opening.length - 1; i >= 0; i--) {
      const c = this.opening[i];
      c.age += dt;
      if (c.age >= c.dur && n > 0) { this.bake(c); this.opening.splice(i, 1); }
    }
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
    this.opening.forEach((c, i) => {
      this.crA.set([c.x, c.y, c.r, c.w], i * 4);
      this.crB.set([c.seed, iceCrackFront(c.age / c.dur, c.steps), c.rays, c.pw], i * 4);
    });
    this.dp.use().v4a("uCrA", this.crA).v4a("uCrB", this.crB).i("uNC", this.opening.length).tex("uS", 0, this.st.read.tex).f("uA", rt.A).f("uT", rt.t).f("uMove", 1).f("uLvl", rt.level)
      .f("uBig", rt.level >= 3 && this.big.active ? this.big.k : 0).f("uBigAge", this.big.age).f("uBigKind", this.big.kind);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
  dispose() { this.st?.dispose(); this.up?.dispose(); this.dp?.dispose(); }
}
