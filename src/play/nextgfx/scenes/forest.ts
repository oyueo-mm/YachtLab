import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog } from "../gl";
import type { NextScene, Rt } from "../core";
import { SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";
import { BigPulse } from "./big";
import { CreatureLayer } from "../creatures/layer";
import { CREATURE_SETS } from "../creatures/sets";

/**
 * 숲 (ENGINE-NEXT-3). A mossy forest floor under a leaf canopy: dappled sunlight, leaf litter, ferns, fireflies.
 *  - Lv.1 a still floor with the light pattern. Lv.2 the canopy sways (the light spots drift and shimmer), fireflies drift and pulse.
 *  - Lv.3 a field remembers the dice: a landing wakes a glow and a sprout (a small fern curl) that grows out of the moss, a hit startles the fireflies away from it
 *    (they come back), a die at rest keeps a pool of light under it.
 *  - Big moments: straight/small = a gust runs through the canopy and the light spots sweep across; full house/bonus = shafts of sunlight open in turn;
 *    yacht/win = the fireflies swarm to the middle and flare, a beam of light falls on the board.
 */
const UPDATE_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
void main(){
  vec4 c = texture(uS, vUv);
  float glow = max(0., c.r - .0022);          // a pool of light fades (~7 s)
  float sprout = max(0., c.g - .0007);        // sprouts last longer (~25 s)
  float scare = max(0., c.b - .008);          // fireflies return (~2 s)
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float q2 = dot(q, q);
    glow = max(glow, sa.w * exp(-q2 * 1.2));
    sprout = max(sprout, sb.x * smoothstep(1.2, .4, sqrt(q2)));
    scare = max(scare, sb.y * exp(-q2 * .35));
  }
  o = vec4(clamp(glow, 0., 1.), clamp(sprout, 0., 1.), clamp(scare, 0., 1.), 1.);
}`;

const DRAW_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec2 vUv; out vec4 o;
uniform sampler2D uS;
uniform float uA, uT, uMove, uBig, uBigAge, uBigKind;
// canopy gaps: where the sun reaches the floor
float canopy(vec2 f, float t){
  vec2 q = f * .0075 + vec2(sin(t * .13), cos(t * .1)) * .4 * 1.;
  float leaves = fbm(q + fbm3(q * 2. + t * .05) * .8);
  return smoothstep(.45, .7, leaves);
}
float firefly(vec2 p, float id, float t, vec2 scarePos, float scare){
  vec2 base = vec2(hash11(id * 1.3) * uA, hash11(id * 2.7));
  vec2 drift = vec2(sin(t * (.15 + hash11(id) * .2) + id), cos(t * (.12 + hash11(id + 7.) * .2) + id * 2.)) * .07;
  vec2 pos = base + drift;
  vec2 away = pos - scarePos;
  pos += normalize(away + 1e-4) * scare * .12 * exp(-dot(away, away) * 6.);
  float d = length(p - pos);
  float pulse = smoothstep(.2, 1., .5 + .5 * sin(t * (.9 + hash11(id + 3.)) + id * 5.));
  return (smoothstep(.014, 0., d) * .9 + exp(-d * d * 3500.) * .5) * pulse;
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec2 f = p * 560.;
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  // moss floor
  float m1 = fbm(f * .012), m2 = fbm(f * .05 + 4.), m3 = hash21(floor(f * 1.3));
  vec3 col = mix(vec3(.08, .17, .09), vec3(.22, .38, .16), m1 * .8 + m2 * .3);
  col *= .94 + .12 * m3;
  col = mix(col, vec3(.3, .46, .2), smoothstep(.62, .8, fbm3(f * .03 + 14.)) * .5);
  // soil patches and roots
  float soil = smoothstep(.62, .75, fbm(f * .02 + 9.));
  col = mix(col, vec3(.16, .1, .06), soil * .6);
  // fallen leaves with a midrib and a few lobes, sparse and of different sizes
  vec2 lc = floor(f * .022); float lh = hash21(lc);
  if (hash21(lc + 5.) > .78) {
    vec2 lf = (fract(f * .022) - .5 - (hash22(lc + 2.) - .5) * .5) * 2.4;
    float ang = lh * 6.28; vec2 lr = vec2(cos(ang) * lf.x + sin(ang) * lf.y, -sin(ang) * lf.x + cos(ang) * lf.y);
    float lobe = 1. + .18 * sin(lr.x * 9.);
    float lm = smoothstep(1., .85, length(lr * vec2(1., 2.1 * lobe)));
    vec3 lcol = mix(vec3(.5, .22, .06), vec3(.78, .52, .14), hash21(lc + 9.)) * (.7 + .3 * smoothstep(.1, .0, abs(lr.y)) * 0. + .25 * hash21(lc + 3.));
    lcol *= 1. - .35 * smoothstep(.05, .0, abs(lr.y));
    col = mix(col, lcol, lm * .92);
  }
  // roots: dark, gnarled lines that come in from the edge of the board and fade into the moss
  float rt1 = smoothstep(.016, .0, abs(p.y - (.12 + .1 * sin(p.x * 5. + 1.) + .05 * fbm3(p * 9.))) - .004) * smoothstep(.9, .0, p.x);
  float rt2 = smoothstep(.014, .0, abs(p.y - (.86 - .09 * sin(p.x * 4.3 + 2.) - .04 * fbm3(p * 8. + 3.))) - .003) * smoothstep(uA * .1, uA, p.x);
  col = mix(col, vec3(.13, .08, .05) * (.8 + .5 * fbm3(f * .05)), max(rt1, rt2) * .85);
  // ferns: curled fronds, a midrib with paired leaflets that shorten toward the tip
  vec2 fg = p / .34; vec2 fid = floor(fg);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 cid = fid + vec2(float(i), float(j));
    if (hash21(cid + 17.) < .62) continue;
    vec2 cen = (cid + .2 + .6 * hash22(cid + 4.)) * .34;
    float aa = hash21(cid + 6.) * 6.2832;
    vec2 d = p - cen; vec2 q = vec2(cos(aa) * d.x + sin(aa) * d.y, -sin(aa) * d.x + cos(aa) * d.y) / (.17 + .07 * hash21(cid + 8.));
    q.x += .25 * q.y * q.y * (hash21(cid + 1.) - .5) * 2.;       // the frond arches
    if (q.y < 0. || q.y > 1.) continue;
    float w = .5 * (1. - q.y) * (.45 + .55 * pow(abs(sin(q.y * 17.)), .5));
    float leaflet = smoothstep(.06, .0, abs(q.x) - w) * smoothstep(.0, .06, q.y);
    float rib = smoothstep(.02, .0, abs(q.x));
    vec3 fc = mix(vec3(.16, .42, .13), vec3(.46, .72, .24), q.y * .7 + .3 * hash21(cid + 2.));
    col = mix(col, mix(fc, vec3(.35, .5, .2), rib * .6), max(leaflet, rib) * .88);
  }
  // mushrooms in small groups: a stem and a speckled cap
  vec2 mg = p / .5; vec2 mid = floor(mg);
  if (hash21(mid + 33.) > .55) {
    vec2 mc = (mid + .25 + .5 * hash22(mid + 9.)) * .5;
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      vec2 mp = mc + vec2(fk * .028 - .03, fk * .01) * (1. + hash21(mid + fk));
      float sz = .014 + .008 * hash21(mid + fk + 4.);
      vec2 q = (p - mp) / sz;
      float stem = smoothstep(.5, .35, abs(q.x)) * smoothstep(-1.2, -.9, q.y) * smoothstep(.1, -.2, q.y);
      float cap = smoothstep(1., .85, length(q * vec2(.8, 1.25) - vec2(0., .2))) * step(-.1, q.y);
      vec3 capc = mix(vec3(.7, .12, .08), vec3(.55, .36, .18), step(.5, hash21(mid + 12.))) * (.8 + .3 * (q.y));
      float dots = step(.8, hash21(floor(q * 4.) + fk)) * smoothstep(.3, .15, length(fract(q * 4.) - .5));
      col = mix(col, vec3(.85, .8, .7) * .85, stem * .9 * (1. - cap));
      col = mix(col, mix(capc, vec3(.95, .92, .85), dots * .85), cap);
    }
  }
  // dappled sunlight
  float sun = canopy(f, t);
  float shimmer = .85 + .15 * sin(t * 1.3 + f.x * .03) * uMove;
  vec3 sunCol = vec3(1., .93, .62);
  col = col * mix(.42, 1.45, sun * shimmer);
  col += sunCol * sun * shimmer * .07 * smoothstep(.0, 1., fbm3(f * .03));
  // what the dice did: pools of light and sprouts
  float gl = s.r;
  col += vec3(1., .9, .55) * gl * .45 * smoothstep(0., .6, gl);
  float sp = smoothstep(.1, .6, s.g);
  float curl = smoothstep(.55, .85, 1. - abs(2. * fbm3(f * vec2(.09, .06) + 3.) - 1.));
  col = mix(col, mix(vec3(.2, .5, .14), vec3(.6, .85, .3), curl), sp * (.5 + .4 * curl));
  // big moments
  float k = uBig;
  if (k > 0.) {
    if (uBigKind < 2.5) {
      float front = uBigAge * (uA + .6) * .6 - .2;
      float dx = p.x - front;
      float band = smoothstep(.28, 0., abs(dx));
      col += vec3(1., .9, .55) * band * k * (.15 + .4 * canopy(f + vec2(0., uBigAge * 80.), t));
    } else if (uBigKind < 4.5) {
      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        float open = smoothstep(fi * .5, fi * .5 + .3, uBigAge) * k;
        vec2 q = p - vec2(uA * (.22 + .28 * fi), .5);
        float shaft = smoothstep(.2, .0, abs(q.x - q.y * .35)) * smoothstep(.9, .0, abs(q.y));
        col += vec3(1., .92, .6) * shaft * open * .35;
      }
    } else {
      float r = length((p - vec2(uA * .5, .5)) * vec2(1., 1.1));
      col += vec3(1., .95, .7) * exp(-r * r * 5.) * k * .65;
      col += vec3(1., .9, .55) * smoothstep(.08, 0., abs(r - uBigAge * .8)) * k * .5;
    }
  }
  // fireflies (Lv.2+): in a swarm toward the middle during the yacht moment
  float ff = 0.;
  if (uMove > 0.) {
    vec2 sc = vec2(uA * .5, .5);
    float scare = s.b;
    for (int i = 0; i < 18; i++) {
      float id = float(i);
      vec2 pp = p;
      ff += firefly(pp, id, t, sc, 0.) * (1. - scare * .0);
    }
    // startled ones: the field pushes them (approximated per pixel by the scare value around)
    ff *= 1. - clamp(s.b * 1.4, 0., 1.) * .7;
    if (uBig > 0. && uBigKind > 4.5) {
      for (int i = 0; i < 14; i++) {
        float id = float(i) + 50.;
        vec2 from = vec2(hash11(id) * uA, hash11(id * 3.1));
        vec2 pos = mix(from, vec2(uA * .5, .5) + vec2(cos(id * 2.1), sin(id * 2.1)) * .05, clamp(uBigAge * .9, 0., 1.));
        float d = length(p - pos);
        ff += (smoothstep(.016, 0., d) + exp(-d * d * 2500.) * .6) * k * 1.4;
      }
    }
  }
  col += vec3(.9, 1., .45) * ff * .85;
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.4, 1., length(vq)) * .4;
  o = vec4(max(col, 0.), 1.);
}`;

export class ForestScene implements NextScene {
  readonly id = "board.forest";
  private st!: Pingpong;
  private up!: Prog;
  private dp!: Prog;
  private splats = new Splats();
  private big = new BigPulse();
  private cr = new CreatureLayer(CREATURE_SETS.forest);

  init(rt: Rt) {
    this.up = new Prog(rt.gl, FULLSCREEN_VS, UPDATE_FS, "forest.update");
    this.dp = new Prog(rt.gl, FULLSCREEN_VS, DRAW_FS, "forest.draw");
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
      sp.add(im.x, im.y, 0.08 + 0.04 * im.s, land ? 1 : 0.6, land ? 1 : 0, im.kind === "impact" ? Math.min(1, im.s) : 0.4);
    }
    for (const d of input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.08, 0.5);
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
    this.dp.use().tex("uS", 0, this.st.read.tex).f("uA", rt.A).f("uT", rt.t).f("uMove", 1)
      .f("uBig", rt.level >= 3 && this.big.active ? this.big.k : 0).f("uBigAge", this.big.age).f("uBigKind", this.big.kind);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    this.cr.draw(rt);
  }
  dispose() { this.cr.dispose(); this.st?.dispose(); this.up?.dispose(); this.dp?.dispose(); }
}
