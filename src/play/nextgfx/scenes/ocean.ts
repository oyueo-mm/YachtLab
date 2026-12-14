import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog } from "../gl";
import type { NextScene, Rt } from "../core";
import { SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";
import { BigPulse } from "./big";
import { CreatureLayer } from "../creatures/layer";
import { CREATURE_SETS } from "../creatures/sets";

/**
 * 바다 (ENGINE-NEXT-3). Shallow turquoise water over a sandy bed seen from above, as in the existing board's "light patterns under shallow water".
 *  - Lv.1 a still: sand ripples under clear water, caustic light, a deeper blue toward the far edge. Lv.2 swell and wind ripples move the surface; the caustic
 *    net slides over the bed and the bed itself is refracted by the surface.
 *  - Lv.3 a wave-equation height field takes the dice: a landing drops into the water (rings, a flash of spray foam), a rolling die leaves a wake, and the rings
 *    bend the caustics where they converge.
 *  - Big moments: straight/small = a long swell rolls across with a foam line on its crest; full house/bonus = a whirlpool turns over the middle;
 *    yacht/win = a wave front rushes out from the middle, the water briefly clears to the sand and lights with a golden glitter.
 */
const UPDATE_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
void main(){
  vec4 c = texture(uS, vUv);
  float h = c.r, v = c.g, foam = c.b;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  v += (l + r + d + u - 4. * h) * .46;
  float edge = min(min(vUv.x, 1. - vUv.x), min(vUv.y, 1. - vUv.y));
  v *= .9962 * mix(.93, 1., smoothstep(0., .06, edge));
  h = (h + v) * .9992;
  foam = max(0., foam - .006);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float k = exp(-dot(q, q) * 1.6);
    h += sa.w * k;
    v += sb.x * k;
    foam = max(foam, sb.y * k);
  }
  o = vec4(clamp(h, -1.5, 1.5), clamp(v, -.6, .6), clamp(foam, 0., 1.), 1.);
}`;

const DRAW_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel;
uniform float uA, uT, uMove, uBig, uBigAge, uBigKind;
// swell + wind ripples of the calm surface (analytic, cheap): returns height
float swell(vec2 p, float t){
  float a = sin(p.x * 9. + t * .9 + sin(p.y * 3.1 + t * .3) * 1.4) * .5 + sin(p.y * 12. - t * .7 + sin(p.x * 4. + t * .2)) * .35;
  float b = fbm3(p * 7. + vec2(t * .08, -t * .05)) - .5;
  return a * .018 + b * .03;
}
float bedSand(vec2 f){
  // sand ripples on the bed
  float r = sin((f.x * .9 + f.y * .45) * .16 + fbm3(f * .01) * 7.) * .5 + .5;
  return r * .5 + fbm(f * .02) * .5;
}
// caustic light net on the bed: bright where the lens-like cells of the moving surface meet (cellular, so it is irregular, not a lattice)
float caustic(vec2 p, float t){
  vec2 q = p * 5.2; vec2 n = floor(q), f = fract(q);
  float d1 = 8., d2 = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)); vec2 h = hash22(n + g);
    h = .5 + .45 * sin(6.2831 * h + t * (.35 + .4 * hash22(n + g + 4.)));
    float d = length(g + h - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return pow(1. - smoothstep(.0, .3, d2 - d1), 3.);
}
// things lying on the sea bed: starfish, scallop shells, sand dollars and coral clumps. rgb + alpha, with a soft shadow in w of sh
vec4 bedObjects(vec2 p, out float sh){
  vec2 g = p / .3; vec2 id = floor(g);
  vec3 acc = vec3(0.); float al = 0.; sh = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 cid = id + vec2(float(i), float(j));
    if (hash21(cid + 31.) < .5) continue;
    vec2 cen = (cid + .25 + .5 * hash22(cid + 2.)) * .3;
    float kind = floor(hash21(cid + 6.) * 4.);
    float sz = .05 + .035 * hash21(cid + 8.);
    float ang = hash21(cid + 3.) * 6.2832;
    vec2 d = p - cen; vec2 q = vec2(cos(ang) * d.x + sin(ang) * d.y, -sin(ang) * d.x + cos(ang) * d.y) / sz;
    float r = length(q), a = atan(q.y, q.x);
    sh = max(sh, smoothstep(1.4, .3, length(q - vec2(.25, -.3))) * .35);
    vec3 c = vec3(0.); float m = 0.;
    if (kind < .5) {          // starfish
      float arm = .38 + .62 * pow(abs(cos(a * 2.5)), 1.6);
      m = smoothstep(1., .9, r / arm);
      c = mix(vec3(.92, .45, .28), vec3(.98, .72, .5), smoothstep(.0, 1., r)) * (.85 + .3 * hash21(floor(q * 8.)));
    } else if (kind < 1.5) {  // scallop: a fan with ridges
      m = smoothstep(1., .9, r) * step(0., q.y + .15) * smoothstep(.0, .12, q.y + .15);
      float ridge = .5 + .5 * cos(a * 10.);
      c = mix(vec3(.96, .86, .74), vec3(.8, .6, .5), ridge * .6) * (.8 + .25 * r);
      m = max(m, smoothstep(.35, .25, length(q - vec2(0., -.3))) * smoothstep(.35, .25, abs(q.x)));
    } else if (kind < 2.5) {  // sand dollar
      m = smoothstep(1., .92, r * .9);
      float petal = smoothstep(.1, .0, abs(r - (.35 + .12 * cos(a * 5.))) - .03);
      c = mix(vec3(.88, .82, .7), vec3(.7, .62, .5), petal) * (.9 + .12 * r);
    } else {                  // coral clump: a few rounded branches
      for (int k = 0; k < 5; k++) {
        float fk = float(k);
        vec2 bp = vec2(cos(fk * 1.26 + 1.), sin(fk * 1.26 + 1.)) * (.35 + .25 * hash11(fk + cid.x));
        float bm = smoothstep(.34, .2, length(q - bp) * (1. + .3 * sin(fk)));
        c = mix(c, mix(vec3(.82, .25, .42), vec3(.98, .6, .6), bm * smoothstep(.0, .3, length(q - bp))), bm);
        m = max(m, bm);
      }
    }
    if (m > .02) { acc = mix(acc, c, m); al = max(al, m); }
  }
  return vec4(acc, al);
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  float h = swell(p, t) * uMove + s.r * .06;
  // slope of the surface -> refraction of the bed
  vec2 e = vec2(.004, 0.);
  float hx = swell(p + e.xy, t) * uMove + texture(uS, vUv + vec2(.004 / uA, 0.)).r * .06;
  float hy = swell(p + e.yx, t) * uMove + texture(uS, vUv + vec2(0., .004)).r * .06;
  vec2 grad = vec2(hx - h, hy - h) / .004;
  // eruption / wake bends: the water clears during the yacht moment (less depth)
  float clear = (uBig > 0. && uBigKind > 4.5) ? uBig : 0.;
  vec2 bedP = p + grad * (.0293 * (1. - clear * .5));
  vec2 f = bedP * 560.;
  float depth = mix(.12, .75, smoothstep(.0, 1., vUv.y)) * (1. - clear * .6);   // deeper toward the far (top) edge
  // the bed
  float sand = bedSand(f);
  vec3 bed = mix(vec3(.62, .55, .38), vec3(.86, .78, .55), sand);
  bed *= .85 + .15 * hash21(floor(f * .8));
  // a few pebbles and shell flecks
  float pe = hash21(floor(f * .05)); bed = mix(bed, vec3(.9, .85, .75), smoothstep(.985, 1., pe) * .6);
  float bsh; vec4 bo = bedObjects(bedP, bsh);
  bed *= 1. - bsh;
  bed = mix(bed, bo.rgb, bo.w);
  // water colour: absorbs red first, turquoise to deep blue with depth
  vec3 water = mix(vec3(.12, .62, .66), vec3(.03, .22, .42), depth);
  float absorb = exp(-depth * 1.15);
  vec3 col = mix(water, bed * vec3(.8, .97, 1.), absorb * .85);
  // caustics: bright net on the bed, bent by the surface
  float cs = caustic(bedP, t) * .8 + caustic(bedP * 1.9 + 3., t * 1.3) * .45;
  col += vec3(.65, 1., .95) * cs * (.1 + .2 * absorb) * (.55 + .45 * uMove);
  // specular glints on the surface
  vec3 nrm = normalize(vec3(-grad * .9, 1.));
  vec3 L = normalize(vec3(-.4, .55, .75));
  col += vec3(1.) * pow(max(dot(reflect(-L, nrm), vec3(0., 0., 1.)), 0.), 40.) * .7;
  // foam from landings and breaking rings
  float ring = smoothstep(.04, .22, abs(s.g) * 4.) * .35;
  float foam = clamp(s.b + ring * smoothstep(.2, .6, s.b + .15), 0., 1.);
  float fb = fbm(f * .06 + t * .1);
  col = mix(col, vec3(.95, 1., 1.), smoothstep(.2, .65, foam * (.5 + fb)) * .9);
  // big moments
  float k = uBig;
  if (k > 0.) {
    if (uBigKind < 2.5) {                 // swell with a foam crest
      float front = uBigAge * (uA + .6) * .6 - .2;
      float dx = p.x - front;
      float crest = smoothstep(.1, .0, abs(dx));
      float body = smoothstep(.0, -.5, dx) * smoothstep(-.6, -.2, dx);
      col += vec3(.1, .22, .2) * body * k;
      col = mix(col, vec3(.96, 1., 1.), crest * (.4 + .6 * fb) * k);
    } else if (uBigKind < 4.5) {          // whirlpool
      vec2 q = p - vec2(uA * .5, .5);
      float r = length(q);
      float ang = atan(q.y, q.x) + uBigAge * 3. - r * 12.;
      float arm = pow(.5 + .5 * sin(ang * 3.), 3.);
      float m = smoothstep(.42, .05, r) * k;
      col = mix(col, vec3(.85, 1., 1.), arm * m * .55);
      col *= 1. - smoothstep(.12, .0, r) * .35 * k;
    } else {                              // wave front rushing out, golden glitter
      float r = length((p - vec2(uA * .5, .5)) * vec2(1., 1.1));
      float wave = uBigAge * .85;
      float rg = smoothstep(.09, 0., abs(r - wave));
      col = mix(col, vec3(.97, 1., 1.), rg * k * .8);
      float gl = smoothstep(.985, 1., hash21(floor(f * .4) + floor(uBigAge * 14.))) * k;
      col += vec3(1., .85, .45) * gl * 1.1;
      col += vec3(.2, .16, .04) * k * .5;
    }
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .28;
  o = vec4(max(col, 0.), 1.);
}`;

export class OceanScene implements NextScene {
  readonly id = "board.ocean";
  private st!: Pingpong;
  private up!: Prog;
  private dp!: Prog;
  private splats = new Splats();
  private big = new BigPulse();
  private cr = new CreatureLayer(CREATURE_SETS.ocean);

  init(rt: Rt) {
    this.up = new Prog(rt.gl, FULLSCREEN_VS, UPDATE_FS, "ocean.update");
    this.dp = new Prog(rt.gl, FULLSCREEN_VS, DRAW_FS, "ocean.draw");
    this.cr.init(rt);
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
      sp.add(im.x, im.y, 0.05 + 0.035 * im.s, (land ? -0.5 : -0.25) * im.s, land ? -0.1 : 0, land ? 1 : 0.35);
    }
    for (const d of input.dice.values()) {
      if (!d.resting && d.speed > 0.3) sp.add(d.x, d.y, 0.04, 0, Math.min(0.1, d.speed * 0.012), Math.min(0.35, d.speed * 0.05));
    }
  }

  private warm = false;
  update(rt: Rt, dt: number, n: number) {
    this.cr.update(rt, dt);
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
    this.cr.draw(rt);
  }
  dispose() { this.cr.dispose(); this.st?.dispose(); this.up?.dispose(); this.dp?.dispose(); }
}
