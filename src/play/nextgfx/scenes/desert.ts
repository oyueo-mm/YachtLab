import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog } from "../gl";
import type { NextScene, Rt } from "../core";
import { SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";
import { BigPulse } from "./big";

/**
 * 사막 (ENGINE-NEXT-3). Dunes seen from above in low, warm light: long ridged dunes, wind ripples across them, sand streaming off the crests.
 *  - Lv.1 a still dune field. Lv.2 the wind blows: ripples drift, sand streaks stream along the crests, heat shimmers over the floor.
 *  - Lv.3 a sand simulation (height change + disturbance): a landing digs a crater with a raised rim and throws a puff, a rolling die ploughs a furrow,
 *    a resting die leaves a footprint; the sand slumps and the wind-ripples grow back over the scars within a few seconds.
 *  - Big moments (the desert's own weather): straight/small = a gust front of blown sand crosses; full house/bonus = a dust devil spins up and walks across;
 *    yacht/win = a sandstorm wall sweeps the whole board and, behind it, the dunes glow gold (mirage shimmer).
 */
const UPDATE_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
void main(){
  vec4 c = texture(uS, vUv);
  float h = c.r, sc = c.g, puff = c.b;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  float avg = (l + r + d + u) * .25;
  float slope = abs(l - r) + abs(d - u);
  h += (avg - h) * (.14 + min(.5, slope * 6.));   // slumping
  h *= .9935;
  sc = max(0., sc - .0016);                         // the wind smooths scuffing away
  puff = max(0., puff - .018);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float q2 = dot(q, q), rr = sqrt(q2);
    h += sa.w * (exp(-q2 * 2.4) - .55 * exp(-pow(rr - 1.5, 2.) * 3.));
    sc = max(sc, sb.x * exp(-q2 * 1.1));
    puff = max(puff, sb.z * exp(-q2 * 1.4));
    if (sb.y > 0.) h = min(h, -sb.y * smoothstep(1.15, .55, rr));
  }
  o = vec4(clamp(h, -.2, .2), clamp(sc, 0., 1.), clamp(puff, 0., 1.), 1.);
}`;

const DRAW_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec2 vUv; out vec4 o;
uniform sampler2D uS;
uniform vec2 uTexel; uniform float uA, uT, uMove, uBig, uBigAge, uBigKind;
const vec2 WIND = vec2(.94, .34);
float dunes(vec2 f){
  // long ridged dunes, stretched along the wind
  vec2 w = vec2(dot(f, WIND), dot(f, vec2(-WIND.y, WIND.x)));
  float a = 1. - abs(2. * fbm3(vec2(w.x * .0035, w.y * .0085) + 3.) - 1.);
  float b = 1. - abs(2. * fbm3(vec2(w.x * .0075, w.y * .0175) + 9.) - 1.);
  return a * a * .6 + b * b * .22;
}
float ripples(vec2 f, float t){
  vec2 w = vec2(dot(f, WIND), dot(f, vec2(-WIND.y, WIND.x)));
  float wob = (fbm3(f * .01) - .5) * 9.;
  return sin((w.x + wob + sin(w.y * .012) * 6.) * .5 - t * 1.1) * .5 + .5;
}
float ground(vec2 f, vec4 s, float t, float gAA){
  return dunes(f) * .075 + (ripples(f, t) - .5) * .0042 * gAA * (1. - smoothstep(.05, .5, s.g)) + s.r * .5;
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec2 f = p * 560.;
  vec4 s = texture(uS, vUv);
  // the shimmer: a small wobble of the lookup on the far rows (Lv.2)
  vec2 sh = vec2(sin(f.y * .09 + uT * 1.7), cos(f.x * .07 + uT * 1.3)) * 1.1 * uMove * (.4 + .6 * vUv.y);
  vec2 fs = f + sh;
  float gAA = 1. - smoothstep(.35, .85, fwidth(dot(fs, WIND) * .5));
  float e = 1.6;
  vec2 ex = vec2(e, 0.), ey = vec2(0., e);
  float h0 = ground(fs, s, uT, gAA);
  float hx = ground(fs + ex, texture(uS, vUv + vec2(e / 560. / uA, 0.)), uT, gAA), hy = ground(fs + ey, texture(uS, vUv + vec2(0., e / 560.)), uT, gAA);
  vec2 grad = vec2(hx - h0, hy - h0) / e;
  vec3 n = normalize(vec3(-grad * 70., 1.));
  vec3 L = normalize(vec3(-.58, .46, .52));
  float diff = clamp(dot(n, L) / L.z, 0., 1.6);
  // sand: warm, with larger patches and grain
  float blotch = fbm(fs * .006) - .5;
  float grain = hash21(floor(fs * 1.7)) - .5, fine = hash21(floor(fs * 3.4) + 5.) - .5;
  vec3 lit = vec3(.93, .72, .42), shade = vec3(.46, .27, .15);
  vec3 col = mix(shade, lit, clamp(diff * .62 + .1, 0., 1.)) * (1. + blotch * .16 + grain * .08 + fine * .05);
  // crest highlights and a soft glow on the sun side
  col += vec3(1., .86, .58) * pow(clamp(diff - .85, 0., 1.), 2.) * .55;
  col *= 1. - s.g * .05 + (hash21(floor(fs * 2.1) + 2.) - .5) * s.g * .16;
  // sandstone rocks with a cast shadow toward the lower right, and tufts of dry grass; they sit still, the sand and the wind move around them
  {
    vec2 g = p / .34; vec2 gid = floor(g);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 cid = gid + vec2(float(i), float(j));
      float hk = hash21(cid + 12.);
      if (hk < .5) continue;
      vec2 cen = (cid + .25 + .5 * hash22(cid + 3.)) * .34;
      vec2 d = p - cen;
      if (hk < .74) {
        float sz = .045 + .06 * hash21(cid + 4.);
        vec2 q = d / sz;
        float rr = length(q * vec2(1., 1.25)) * (1. + .22 * (fbm3(q * 2.6 + cid) - .5));
        vec2 sq = (d - vec2(.5, -.35) * sz * 1.5) / sz;
        float sh = smoothstep(1.2, .5, length(sq * vec2(.8, 1.35))) * .45;
        col *= 1. - sh * smoothstep(1.05, .9, rr) * 0. - sh * (1. - smoothstep(.95, 1.1, rr));
        float m = smoothstep(1., .92, rr);
        vec3 rc = mix(vec3(.5, .3, .2), vec3(.78, .55, .36), clamp(-q.x * .4 + q.y * .5 + .5, 0., 1.)) * (.82 + .3 * fbm3(q * 4. + cid));
        rc *= .8 + .25 * smoothstep(.0, .12, sin(q.y * 7. + fbm3(q * 2.) * 4.) * .5 + .5);   // strata
        col = mix(col, rc, m);
      } else {
        // a tuft: thin blades fanning from one point, pale gold
        vec2 q = d / .075;
        float tf = 0.;
        for (int b = 0; b < 7; b++) {
          float fb = float(b);
          float ang = 1.57 + (fb - 3.) * .32 + (hash21(cid + fb) - .5) * .25;
          vec2 dir = vec2(cos(ang), sin(ang));
          float along = dot(q, dir);
          float side = abs(q.x * dir.y - q.y * dir.x) + along * along * .05 * sign(dir.x + 1e-3);
          tf = max(tf, smoothstep(.07, .0, side) * step(0., along) * smoothstep(1.6, 1.1, along));
        }
        col = mix(col, vec3(.78, .66, .36) * (.8 + .3 * hash21(cid + 9.)), tf * .9);
      }
    }
  }
  // sand streaming off the crests: thin streaks along the wind (Lv.2)
  vec2 sp = vec2(dot(f, WIND), dot(f, vec2(-WIND.y, WIND.x)));
  float streak = 0.;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float speed = 60. + fi * 45.;
    vec2 q = vec2(sp.x - uT * speed, sp.y * (.5 + fi * .17));
    vec2 cell = floor(q * vec2(.0045, .045));
    float hh = hash21(cell + fi * 17.);
    float len = fract(q.x * .0045 + hh);
    float on = step(.8, hh) * smoothstep(0., .25, len) * smoothstep(1., .45, len);
    float lane = 1. - abs(fract(q.y * .045) * 2. - 1.);
    streak += on * smoothstep(.8, 1., lane) * (.3 + .7 * clamp(dunes(f) * 1.7, 0., 1.));
  }
  col += vec3(1., .88, .62) * streak * .16 * uMove;
  // fine floating dust and the heat haze at the far edge
  col = mix(col, vec3(1., .86, .6), smoothstep(.55, 1., vUv.y) * .07 * (1. + .5 * sin(uT * .6)) * uMove);
  // a landing's puff
  col = mix(col, vec3(1., .88, .62), smoothstep(.1, .8, s.b) * .55);
  // big moments
  if (uBig > 0.) {
    float k = uBig;
    if (uBigKind < 2.5) {                 // gust front
      float front = uBigAge * (uA + .6) * .6 - .2;
      float dx = p.x - front;
      float band = smoothstep(.22, 0., abs(dx));
      float gust = fbm(vec2(f.y * .02 - uT * 6., f.x * .01)) ;
      col = mix(col, vec3(1., .85, .56), band * (.35 + .5 * gust) * k);
      col += vec3(1., .88, .6) * smoothstep(.0, -.5, dx) * smoothstep(-.5, .0, dx + .5) * streak * .6 * k;
    } else if (uBigKind < 4.5) {          // dust devil
      vec2 c0 = vec2(uA * (.12 + .76 * clamp(uBigAge / 3., 0., 1.)), .45 + .08 * sin(uBigAge * 2.3));
      vec2 q = p - c0;
      float r = length(q * vec2(1., 1.5));
      float ang = atan(q.y, q.x) - uBigAge * 9. + r * 14.;
      float arms = .5 + .5 * sin(ang * 3.);
      float core = smoothstep(.2, .02, r);
      float body = smoothstep(.26, .05, r) * (.35 + .65 * arms);
      col = mix(col, vec3(.95, .78, .5), (body * .7 + core * .25) * k);
      col *= 1. - core * .25 * k;
    } else {                              // sandstorm wall + golden afterglow
      float front = uBigAge * (uA + .8) * .46 - .3;
      float dx = p.x - front;
      float wall = smoothstep(.34, 0., dx) * smoothstep(-.9, 0., dx);
      float turb = fbm(vec2(f.y * .012 - uT * 3., f.x * .008 - uT * 2.));
      col = mix(col, vec3(.93, .7, .42) * (.8 + turb * .5), wall * (.45 + .4 * turb) * k);
      col += vec3(.45, .28, .08) * smoothstep(.0, -.6, dx) * k * (.5 + .5 * sin(sh.x * 3. + uT * 3.)) * .6;
    }
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .34;
  o = vec4(max(col, 0.), 1.);
}`;

export class DesertScene implements NextScene {
  readonly id = "board.desert";
  private st!: Pingpong;
  private up!: Prog;
  private dp!: Prog;
  private splats = new Splats();
  private big = new BigPulse();
  private rolls = 0;
  private resting = new Set<number>();

  init(rt: Rt) {
    this.up = new Prog(rt.gl, FULLSCREEN_VS, UPDATE_FS, "desert.update");
    this.dp = new Prog(rt.gl, FULLSCREEN_VS, DRAW_FS, "desert.draw");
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
      const land = im.kind === "land";
      sp.add(im.x, im.y, 0.055 + 0.04 * im.s, -(land ? 0.05 : 0.035) * im.s, land ? 0.95 : 0.7, 0, land ? 0.9 : 0.5);
    }
    for (const d of input.dice.values()) {
      if (d.resting) {
        if (!this.resting.has(d.id)) this.resting.add(d.id);
        sp.addRim(d.x, d.y, d.id, 0.085, 0, 0.35, 0.012);
      } else if (d.speed > 0.25) sp.add(d.x, d.y, 0.05, -Math.min(0.012, d.speed * 0.0022), Math.min(0.8, d.speed * 0.2), 0, Math.min(0.5, d.speed * 0.06));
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
    this.dp.use().tex("uS", 0, this.st.read.tex).v2("uTexel", 1 / this.st.w, 1 / this.st.h).f("uA", rt.A).f("uT", rt.t).f("uMove", 1)
      .f("uBig", rt.level >= 3 && this.big.active ? this.big.k : 0).f("uBigAge", this.big.age).f("uBigKind", this.big.kind);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
  dispose() { this.st?.dispose(); this.up?.dispose(); this.dp?.dispose(); }
}
