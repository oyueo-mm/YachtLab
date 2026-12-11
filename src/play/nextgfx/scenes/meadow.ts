import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog } from "../gl";
import type { NextScene, Rt } from "../core";
import { MAX_SPLATS, SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";

/**
 * 초원 (ENGINE-NEXT-2B). A field of single blades, each one a curved ribbon bent in the vertex shader (GPU instancing):
 *  - Wind: gust fronts travel across the field (noise carried by the wind), so waves of bent blades show their paler undersides as they pass; every
 *    blade also sways on its own phase.
 *  - A lean field (RGBA16F: lean vector + its velocity) is a damped spring per cell, coupled to its neighbours. A die lying in the grass holds it leaning
 *    away from the die; a landing whips the blades outward; a rolling die brushes them along. When the dice are picked up the lean springs back,
 *    overshoots a little and settles, and the neighbours carry the motion outward as a wave — grass does not snap.
 */
const UPDATE_FS = `#version 300 es
precision highp float;
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
void main(){
  vec4 c = texture(uS, vUv);
  vec2 x = c.rg, v = c.ba;
  vec2 l = texture(uS, vUv - vec2(uTexel.x, 0.)).rg, r = texture(uS, vUv + vec2(uTexel.x, 0.)).rg;
  vec2 d = texture(uS, vUv - vec2(0., uTexel.y)).rg, u = texture(uS, vUv + vec2(0., uTexel.y)).rg;
  vec2 avg = (l + r + d + u) * .25;
  vec2 p = vUv * vec2(uA, 1.);
  vec2 target = vec2(0.);
  vec2 kick = vec2(0.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = p - sa.xy; float R = sa.z, rr = length(q) / R;
    vec2 dir = q / (length(q) + 1e-4);
    if (sb.x < .5) target += dir * sa.w * smoothstep(1.35, .15, rr);       // a die lies here: blades lean away from it
    else if (sb.x < 1.5) kick += dir * sa.w * exp(-rr * rr * 1.6);          // a landing: blades whip outward
    else kick += sb.yz * exp(-rr * rr * 1.2);                               // a rolling die brushes them along
  }
  const float dt = 1. / 60.;
  vec2 acc = -150. * (x - target) - 4.6 * v + 55. * (avg - x);
  v += (acc + kick * 60.) * dt;
  x += v * dt;
  o = vec4(clamp(x, vec2(-1.3), vec2(1.3)), clamp(v, vec2(-30.), vec2(30.)));
}`;

const GROUND_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec2 vUv; out vec4 o;
uniform float uA, uT, uMove;
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  float n = fbm(p * 7.);
  vec3 col = mix(vec3(.035, .075, .03), vec3(.1, .17, .055), n);
  float dap = fbm3(p * 2.2 + vec2(uT * .02, 0.));
  col *= .8 + .5 * smoothstep(.4, .75, dap) * mix(.6, 1., uMove);
  o = vec4(col, 1.);
}`;

// what stands in the grass and above it: wildflowers, two small trees seen from above at the far corners, and bees on their rounds (premultiplied alpha)
const DECOR_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec2 vUv; out vec4 o;
uniform float uA, uT;
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec3 col = vec3(0.); float a = 0.;
  // shadows of the two trees on the grass (drawn first, under everything else of this pass)
  float shade = 0.;
  for (int k = 0; k < 2; k++) {
    vec2 c = k == 0 ? vec2(uA * .06, .9) : vec2(uA * .95, .1);
    float r = .12;
    shade = max(shade, smoothstep(r * 1.15, r * .5, length((p - c - vec2(.04, -.045)) * vec2(1., 1.1))));
  }
  col = vec3(0.); a = shade * .38;
  // wildflowers, in loose groups
  vec2 g = p / .11; vec2 id = floor(g);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 cid = id + vec2(float(i), float(j));
    float grp = smoothstep(.35, .7, fbm3(cid * .5 + 3.));
    if (hash21(cid + 4.) > .15 + grp * .55) continue;
    vec2 cc = (cid + .5 + (hash22(cid + 2.) - .5) * .8) * .11;
    vec2 q = (p - cc - vec2(sin(uT * 1.1 + cid.x * 3.), cos(uT * .9 + cid.y * 2.)) * .0025) / (.011 + .008 * hash21(cid + 6.));
    float kind = floor(hash21(cid + 8.) * 3.);
    float r = length(q), an = atan(q.y, q.x) + hash21(cid) * 6.28;
    float pet = smoothstep(1., .8, r / (.6 + .4 * pow(abs(cos(an * (kind < 1.5 ? 2.5 : 3.))), .7)));
    vec3 pc = kind < .5 ? vec3(.97, .97, 1.) : kind < 1.5 ? vec3(1., .85, .2) : vec3(.62, .45, .92);
    pc *= .75 + .3 * smoothstep(.0, 1., r);
    pc = mix(pc, kind < .5 ? vec3(.98, .8, .15) : vec3(.9, .55, .1), smoothstep(.3, .15, r));
    col = mix(col, pc, pet); a = max(a, pet);
  }
  // two little trees from above: a lumpy crown with lit and shaded leaf clusters
  for (int k = 0; k < 2; k++) {
    vec2 c = k == 0 ? vec2(uA * .06, .9) : vec2(uA * .95, .1);
    vec2 q = (p - c) / .12;
    float lump = 1. + .16 * sin(atan(q.y, q.x) * 7. + float(k) * 2.) + .08 * (fbm3(q * 5.) - .5);
    float crown = smoothstep(1., .92, length(q) / lump);
    float lite = smoothstep(-.6, .7, dot(normalize(q + 1e-4), vec2(-.6, .7)) * length(q) + .3 * (fbm3(q * 9.) - .5));
    vec3 cc = mix(vec3(.04, .15, .05), vec3(.22, .5, .17), lite) * (.85 + .3 * hash21(floor(q * 14.)));
    col = mix(col, cc, crown); a = max(a, crown);
  }
  // bees: a body with two stripes and a blur of wings, buzzing along a figure-eight
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float ph = uT * (.35 + .1 * fk) + fk * 2.5;
    vec2 c = vec2(uA * (.3 + .4 * fk) + .12 * sin(ph), .32 + .26 * fk + .07 * sin(ph * 2.));
    vec2 d = p - c;
    vec2 q = d / .012;
    float body = smoothstep(1., .7, length(q * vec2(.8, 1.5)));
    vec3 bc = mix(vec3(1., .78, .1), vec3(.08, .06, .03), step(.5, fract(q.x * 1.2 + .5)));
    float wing = smoothstep(1., .5, length((q - vec2(.2, .9 * (.6 + .4 * sin(uT * 60. + fk)))) * vec2(.9, 1.6))) * .55;
    col = mix(col, vec3(.95, .97, 1.), wing); a = max(a, wing);
    col = mix(col, bc, body); a = max(a, body);
  }
  o = vec4(col * a, a);
}`;

const BLADE_VS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec4 aP;
uniform float uA, uT, uMove, uGx, uGs; uniform sampler2D uG; uniform vec2 uPx;
out float vT; out float vSeed; out float vLean; out float vFace; out float vSide;
const int SEG = 5;
void main(){
  int seg = gl_VertexID >> 1;
  float side = float(gl_VertexID & 1) * 2. - 1.;
  float t = float(seg) / float(SEG);
  vec2 uv = aP.xy; float H = aP.z, seed = aP.w;
  float r1 = hash11(seed * 91.7 + 1.), r2 = hash11(seed * 13.3 + 4.), r3 = hash11(seed * 5.9 + 9.);
  vec2 b = vec2(uv.x * uA, uv.y);
  float tt = uT * uMove;
  float gust = smoothstep(.42, .8, fbm3(vec2(b.x * .75 - tt * .34, b.y * 1.05 + tt * .09)));
  vec2 wind = vec2(.16 + .52 * gust, .05 * sin(tt * .7 + b.x * 3.)) * mix(.55, 1., uMove);
  vec2 sway = vec2(sin(tt * 1.7 + seed * 6.28 + b.x * 5.), cos(tt * 1.3 + seed * 5.) * .4) * .07 * uMove;
  vec2 pressed = textureLod(uG, uv, 0.).rg;
  float bigGust = exp(-pow((b.x - uGx) / .2, 2.)) * uGs;
  vec2 lean = wind * (.55 + .45 * r1) + sway * (.6 + r2) + pressed + vec2(.7, .1) * bigGust * .5;
  float lm = length(lean);
  lean *= min(1., 1.12 / max(lm, 1e-3));
  float lm2 = length(lean);
  float bend = t * t * (.7 + .3 * t);
  float yaw = r3 * 3.14159 + .6 * sin(seed * 40.);
  float w = uPx.x * (1. - pow(t, 1.5) * .92) * (.7 + .6 * r2);
  vec2 axis = vec2(cos(yaw), sin(yaw) * .45);
  float up = sqrt(max(0., 1. - lm2 * lm2 * bend * .85));
  vec2 tipOff = lean * H * bend;
  vec2 pos = b + vec2(tipOff.x, tipOff.y * .62) + vec2(0., H * t * up) + axis * side * w;
  gl_Position = vec4((pos / vec2(uA, 1.)) * 2. - 1., (b.y * .98 + (1. - t) * .01) * 2. - 1., 1.);
  vT = t; vSeed = seed; vLean = lm2 * bend; vFace = .6 + .4 * cos(yaw - 2.2); vSide = side;
}`;
const BLADE_FS = `#version 300 es
precision highp float;
in float vT; in float vSeed; in float vLean; in float vFace; in float vSide;
out vec4 o;
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
void main(){
  float r = h11(vSeed * 41.3), r2 = h11(vSeed * 3.7 + 2.);
  vec3 baseC = vec3(.045, .15, .05), midC = mix(vec3(.15, .36, .08), vec3(.22, .44, .11), r), tipC = mix(vec3(.55, .74, .24), vec3(.72, .8, .34), r2);
  if (r > .93) { midC = vec3(.46, .42, .15); tipC = vec3(.78, .7, .3); }   // a few dry blades
  vec3 col = mix(baseC, midC, smoothstep(0., .45, vT));
  col = mix(col, tipC, smoothstep(.4, 1., vT));
  col *= .62 + .55 * vFace;                                  // blades face the sun differently
  col = mix(col, col * 1.28 + vec3(.06, .08, .02), clamp(vLean * 1.5, 0., 1.) * .55); // bent over: the pale underside
  col *= .52 + .48 * smoothstep(0., .5, vT);                  // shade at the roots
  col += vec3(.08, .09, .02) * (1. - abs(vSide)) * .5;        // midrib
  o = vec4(col, 1.);
}`;

type G = { grass: Pingpong; up: Prog; gp: Prog; bp: Prog; xp: Prog; blades: WebGLBuffer | null; count: number; gust: number; gustX: number };
const SEGS = 5;

export class MeadowScene implements NextScene {
  readonly id = "board.meadow";
  private g!: G;
  private kicks = new Splats();
  private holds = new Splats();
  private all = new Splats();

  init(rt: Rt) {
    const gl = rt.gl;
    this.g = {
      grass: undefined as never, blades: null, count: 0, gust: 0, gustX: -1,
      up: new Prog(gl, FULLSCREEN_VS, UPDATE_FS, "meadow.update"),
      gp: new Prog(gl, FULLSCREEN_VS, GROUND_FS, "meadow.ground"),
      bp: new Prog(gl, BLADE_VS, BLADE_FS, "meadow.blade"),
      xp: new Prog(gl, FULLSCREEN_VS, DECOR_FS, "meadow.decor"),
    };
  }

  resize(rt: Rt) {
    const gl = rt.gl, g = this.g, { w, h } = gridSize(rt);
    g.grass?.dispose();
    g.grass = new Pingpong(gl, w, h);
    const count = Math.round(8200 * rt.q.blades * Math.max(0.45, Math.min(1.7, rt.A / 1.6)));
    if (g.blades) gl.deleteBuffer(g.blades);
    const data = new Float32Array(count * 4);
    let s = 24681;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    // jittered rows: even cover without bald patches
    const cols = Math.max(8, Math.round(Math.sqrt(count * rt.A))), rows = Math.ceil(count / cols);
    for (let i = 0; i < count; i++) {
      const cx = i % cols, cy = Math.floor(i / cols);
      data[i * 4] = Math.min(1, (cx + r()) / cols);
      data[i * 4 + 1] = Math.min(0.98, (cy + r()) / rows);
      data[i * 4 + 2] = 0.05 + 0.034 * r();
      data[i * 4 + 3] = r() * 100;
    }
    g.blades = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, g.blades);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    g.count = count;
  }

  private gather(rt: Rt) {
    const input = rt.input;
    for (const im of input.takeImpacts()) this.kicks.add(im.x, im.y, 0.12 + 0.06 * im.s, (im.kind === "land" ? 1.6 : 1.0) * im.s, 1);
    for (const d of input.dice.values()) {
      this.holds.add(d.x, d.y, 0.13, 0.95, 0);
      if (!d.resting && d.speed > 0.12) this.kicks.add(d.x, d.y, 0.1, 0, 2, Math.max(-1.2, Math.min(1.2, d.vx * 0.2)), Math.max(-1.2, Math.min(1.2, d.vy * 0.2)));
    }
    for (const b of input.takeBigs()) if (b === "straight" || b === "yacht" || b === "win" || b === "full") { this.g.gust = 1; this.g.gustX = -0.2; }
  }

  update(rt: Rt, dt: number, n: number) {
    if (rt.level < 2) return;
    const g = this.g;
    if (g.gust > 0) { g.gustX += dt * (rt.A + 0.5) / 1.8; if (g.gustX > rt.A + 0.3) g.gust = 0; }
    if (rt.level >= 3) { this.holds.clear(); this.gather(rt); }
    else if (this.holds.n) this.holds.clear();
    for (let i = 0; i < n; i++) {
      g.up.use().tex("uS", 0, g.grass.read.tex).v2("uTexel", 1 / g.grass.w, 1 / g.grass.h).f("uA", rt.A);
      // holds act on every step, kicks only on the first
      this.all.clear();
      for (let k = 0; k < this.holds.n && this.all.n < MAX_SPLATS; k++) this.all.add(this.holds.a[k * 4], this.holds.a[k * 4 + 1], this.holds.a[k * 4 + 2], this.holds.a[k * 4 + 3], 0);
      if (i === 0) for (let k = 0; k < this.kicks.n && this.all.n < MAX_SPLATS; k++) this.all.add(this.kicks.a[k * 4], this.kicks.a[k * 4 + 1], this.kicks.a[k * 4 + 2], this.kicks.a[k * 4 + 3], this.kicks.b[k * 4], this.kicks.b[k * 4 + 1], this.kicks.b[k * 4 + 2]);
      this.all.upload(g.up);
      runPass(rt, g.grass.write, g.up);
      g.grass.swap();
    }
    if (n > 0) this.kicks.clear();
  }

  draw(rt: Rt) {
    const gl = rt.gl, g = this.g;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, rt.w, rt.h);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    g.gp.use().f("uA", rt.A).f("uT", rt.t).f("uMove", 1);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    g.bp.use().f("uA", rt.A).f("uT", rt.t).f("uMove", 1).f("uGx", g.gustX).f("uGs", g.gust).v2("uPx", 0.0034, 0).tex("uG", 0, g.grass.read.tex);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.blades);
    const loc = gl.getAttribLocation(g.bp.p, "aP");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(loc, 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (SEGS + 1), g.count);
    gl.vertexAttribDivisor(loc, 0);
    gl.disableVertexAttribArray(loc);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    g.xp.use().f("uA", rt.A).f("uT", rt.t);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }

  dispose() {
    const g = this.g;
    if (!g) return;
    g.grass?.dispose();
    for (const p of [g.up, g.gp, g.bp, g.xp]) p?.dispose();
  }
}
