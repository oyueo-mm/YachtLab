import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog, TfBuffers, solidTexture, textureFromCanvas } from "../gl";
import type { NextScene, Rt } from "../core";
import { GLSL_COVER, SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";

/**
 * 심해 (ENGINE-NEXT-2B). The painted seabed of the existing board is the floor; everything that lives in the water is computed on the GPU.
 *  - A wave-equation height field (RGBA16F: height, velocity, bioluminescence) is the water surface. Dice drop into it, roll through it, and the surface
 *    refracts the floor (with a little dispersion), focuses light into caustics where the ripples converge, and wakes the plankton.
 *  - Marine snow is a transform-feedback particle system: each mote rides a curl-noise current, is pushed by the surface gradient, glows where the water
 *    moves, and has a depth that sets its size, speed and focus (parallax).
 */
const UPDATE_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
void main(){
  vec4 c = texture(uS, vUv);
  float h = c.r, v = c.g, g = c.b;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  v += (l + r + d + u - 4. * h) * .47;
  float edge = min(min(vUv.x, 1. - vUv.x), min(vUv.y, 1. - vUv.y));
  v *= .9968 * mix(.93, 1., smoothstep(0., .06, edge));
  h = (h + v) * .9994;
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float k = exp(-dot(q, q) * 1.6);
    h += sa.w * k;
    v += sb.x * k;
    g = max(g, sb.y * k);
  }
  g = max(g * .972, min(1.6, abs(v) * 5.5));
  o = vec4(clamp(h, -1.5, 1.5), clamp(v, -.6, .6), g, 1.);
}`;

const STEP_VS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec4 aS;
uniform float uDt, uT, uA; uniform sampler2D uW; uniform vec2 uTexel;
out vec4 vS;
void main(){
  vec2 uv = aS.xy; float z = aS.z, seed = aS.w;
  vec2 p = vec2(uv.x * uA, uv.y);
  vec2 cur = curl(p * 1.15 + vec2(uT * .018, -uT * .012)) * .010 + curl(p * 3.1 - vec2(uT * .03, 0.)) * .0035 + vec2(.0075, -.0025);
  cur *= mix(1.55, .45, z);
  float hl = textureLod(uW, uv - vec2(uTexel.x, 0.), 0.).r, hr = textureLod(uW, uv + vec2(uTexel.x, 0.), 0.).r;
  float hd = textureLod(uW, uv - vec2(0., uTexel.y), 0.).r, hu = textureLod(uW, uv + vec2(0., uTexel.y), 0.).r;
  vec2 push = vec2(hr - hl, hu - hd) * 2.3 * mix(1., .35, z);
  uv += (cur + push) * uDt / vec2(uA, 1.);
  uv += vec2(sin(uT * .6 + seed * 31.), cos(uT * .5 + seed * 17.)) * .0004 * uDt * 60.;
  vS = vec4(fract(uv), z, seed);
}`;

const MOTE_VS = `#version 300 es
precision highp float;
in vec4 aS;
uniform vec2 uRes; uniform float uT, uPx; uniform sampler2D uW;
out vec2 vQ; out float vA; out float vG;
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  float z = aS.z, seed = aS.w;
  vec4 w = textureLod(uW, aS.xy, 0.);
  float glow = clamp(w.b * 1.1, 0., 1.4);
  float sz = mix(6.5, 1.5, z) * (.7 + .7 * h11(seed * 91.)) * uPx;
  sz *= 1. + glow * .6;
  vec2 pos = aS.xy * 2. - 1.;
  gl_Position = vec4(pos + q * sz * 2. / uRes, 0., 1.);
  vQ = q;
  float tw = .65 + .35 * sin(uT * (.5 + h11(seed * 7.) * 1.4) + seed * 40.);
  vA = mix(.5, .95, z) * tw * mix(.55, 1., smoothstep(0., 1., z));
  vG = glow;
}`;
const MOTE_FS = `#version 300 es
precision highp float;
in vec2 vQ; in float vA; in float vG; out vec4 o;
void main(){
  float r = length(vQ); if (r > 1.) discard;
  float a = (1. - r); a *= a;
  vec3 col = mix(vec3(.50, .86, .92), vec3(.72, 1., .96), clamp(vG, 0., 1.));
  col += vec3(.1, .25, .2) * vG;
  o = vec4(col * a * vA * (.55 + .6 * vG), 1.);
}`;

const DRAW_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${GLSL_COVER}
in vec2 vUv; out vec4 o;
uniform sampler2D uArt, uS;
uniform vec2 uTexel; uniform float uA, uT, uMove, uArtReady, uLvl; uniform int uIter;
const float TAU = 6.28318530718;
float caustic(vec2 p, float t){
  vec2 ip = p; float c = 1.; const float inten = .005; float tt = t * .5 + 23.;
  for (int n = 0; n < 4; n++) {
    if (n >= uIter) break;
    float t2 = tt * (1. - 3.5 / float(n + 1));
    ip = p + vec2(cos(t2 - ip.x) + sin(t2 + ip.y), sin(t2 - ip.y) + cos(t2 + ip.x));
    c += 1. / length(vec2(p.x / (sin(ip.x + t2) / inten), p.y / (cos(ip.y + t2) / inten)));
  }
  c /= float(uIter); c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.);
}
vec2 rot2(vec2 v, float a){ float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
// a jellyfish: a pulsing bell, a lit rim, ruffled tentacles. returns additive glow in rgb and the dark body in w
vec4 jelly(vec2 p, vec2 c, float sz, float t, float id, vec3 tint){
  float pulse = .5 + .5 * sin(t * 1.4 + id * 3.);
  vec2 q = (p - c) / sz;
  q.y /= 1. + .12 * pulse; q.x *= 1. - .08 * pulse;
  float bell = smoothstep(1., .85, length(q * vec2(1., 1.25))) * step(-.1, q.y);
  float rim = smoothstep(.12, .0, abs(length(q * vec2(1., 1.25)) - .95)) * step(-.1, q.y);
  float ten = 0.;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float x0 = (fi - 2.5) * .26;
    float x = x0 + .12 * sin(q.y * 5. + t * 1.6 + fi * 1.7 + id);
    ten += smoothstep(.05, .0, abs(q.x - x)) * smoothstep(.0, -.2, q.y) * smoothstep(-2.8, -1.2, q.y) * (.5 + .5 * sin(q.y * 14. + fi));
  }
  vec3 glow = tint * (bell * (.18 + .1 * pulse) + rim * .55 + ten * .22);
  return vec4(glow, bell * .25);
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float hl = texture(uS, vUv - vec2(uTexel.x, 0.)).r, hr = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float hd = texture(uS, vUv - vec2(0., uTexel.y)).r, hu = texture(uS, vUv + vec2(0., uTexel.y)).r;
  vec2 grad = vec2(hr - hl, hu - hd);
  float lap = hl + hr + hd + hu - 4. * s.r;
  float t = uT;
  vec2 wob = (curl(p * 2.1 + vec2(t * .05, t * .031)) * .0042 + curl(p * 5.3 - vec2(t * .08, -t * .04)) * .0013) * uMove;
  vec2 refr = grad * .26 + wob;
  vec2 a = coverUV(vUv, uA, 1.6);
  vec3 base = vec3(texture(uArt, a + refr * 1.00).r, texture(uArt, a + refr * 1.10).g, texture(uArt, a + refr * 1.22).b);
  base = mix(vec3(.03, .12, .17) + .05 * fbm(p * 3.), base, uArtReady);
  // depth: absorb red first, lift the middle of the water a little
  base *= vec3(.82, .97, 1.04);
  // caustics: the drifting light net + focus from the ripples themselves
  vec2 cp = mod(p * TAU * 1.7, TAU) - 250.;
  float net = caustic(cp + refr * 120., t) * .55;
  float focus = clamp(-lap * 26., 0., 1.4) + clamp(length(grad) * 2.4, 0., .8) * .35;
  float shade = clamp(lap * 18., 0., .5);
  vec3 col = base * (1. - shade * .5);
  col += vec3(.34, .85, .80) * (net * (.55 + .45 * uMove) + focus * .32);
  // light shafts from above, slanted and slowly breathing
  float sh = 0.;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float b = sin((p.x * 1.15 + p.y * .5) * (2.6 + fi * 1.55) + fi * 2.1 + t * .055 * (1. + fi * .3) * uMove + wob.x * 40.);
    b = pow(max(b, 0.), 5.) * (.6 + .4 * fbm(vec2(p.x * 1.4 - p.y * .7 + fi * 3., t * .03 * uMove + fi)));
    sh += b * (.5 + .13 * fi);
  }
  col += vec3(.2, .55, .55) * sh * .1 * smoothstep(.1, 1., vUv.y);
  // bioluminescence where the water moves
  col += vec3(.1, .4, .38) * s.b * .34;
  // life: jellyfish drifting up and across, a school of small fish, coral fans along the floor; and at Lv.3 a great shape that passes far behind
  {
    float tt = uT;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      vec2 c = vec2(uA * (i == 0 ? .07 : i == 1 ? .93 : .2) + .02 * sin(tt * .13 + fi * 2.), (i == 2 ? .86 : .4 + .1 * fi) + .03 * sin(tt * .17 + fi));
      vec3 tint = i == 1 ? vec3(.95, .45, .85) : vec3(.35, .85, 1.);
      vec4 j = jelly(p, c, .1 + .015 * fi, tt, fi, tint);
      col = col * (1. - j.w) + j.rgb;
    }
    float fish = 0.;
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      float dir = 1.;
      vec2 base = vec2(fract(.15 + fi * .07 + tt * .012) * (uA + .2) - .1, (i < 5 ? .9 : .2) + .03 * sin(fi * 2.1) + .02 * sin(tt * .5 + fi));
      vec2 q = (p - base) * vec2(1., 1.6) / .022;
      float body = smoothstep(1., .7, length(q * vec2(.7, 1.)));
      float tail = smoothstep(.5, .0, abs(q.y)) * step(1., q.x) * step(q.x, 2.2) * smoothstep(.0, 1., q.x - 1.) ;
      fish += max(body, tail * .7);
    }
    col = mix(col, vec3(.02, .09, .12), fish * .7);
    // coral fans and rocks silhouetted on the floor, with glowing tips
    float floorY = .07 + .035 * fbm3(vec2(p.x * 6., 4.));
    float rock = smoothstep(floorY + .01, floorY - .004, p.y);
    col = mix(col, vec3(.015, .05, .07), rock * .92);
    for (int i = 0; i < 7; i++) {
      float fi = float(i);
      vec2 c = vec2((fi + .4 + .5 * hash11(fi * 3.1)) / 7. * uA, floorY + .005);
      vec2 q = (p - c) / (.08 + .05 * hash11(fi));
      float ang = atan(q.x, q.y);
      float fan = smoothstep(1.05, .9, length(q * vec2(.8, 1.))) * step(0., q.y) * (.55 + .45 * pow(abs(sin(ang * 7. + fi)), 2.));
      col = mix(col, vec3(.04, .1, .13), fan * .95);
      col += vec3(.2, .8, .7) * fan * smoothstep(.7, 1., length(q * vec2(.8, 1.))) * .35;
    }
    if (uLvl > 2.5) {
      float u = fract(tt * .006);
      vec2 c = vec2(mix(-.4, uA + .4, u), .9 + .02 * sin(tt * .2));
      vec2 q = (p - c) / vec2(.32, .075);
      float whale = smoothstep(1., .8, length(q * vec2(1., 1.2))) * smoothstep(-1.4, -.2, q.x) + smoothstep(.3, .0, abs(q.y - .25 * sin(q.x * 2. + tt))) * step(1., q.x) * step(q.x, 1.9) * .8;
      col = mix(col, vec3(.01, .05, .08), clamp(whale, 0., 1.) * .55);
      col += vec3(.15, .5, .55) * smoothstep(.04, .0, length((q - vec2(-.5, -.1)) * vec2(1., 3.))) * .5;
    }
  }
  // vignette
  vec2 vq = (vUv - .5) * vec2(1.15, 1.);
  col *= 1. - smoothstep(.35, .95, length(vq)) * .55;
  o = vec4(max(col, 0.), 1.);
}`;

type Gpu = {
  water: Pingpong; update: Prog; draw: Prog; step: Prog; mote: Prog; motes: TfBuffers; art: WebGLTexture; artReady: number; count: number;
};

export class DeepScene implements NextScene {
  readonly id = "board.deep_sea";
  private g!: Gpu;
  private splats = new Splats();
  private disposed = false;

  init(rt: Rt) {
    const gl = rt.gl;
    this.g = {
      water: undefined as never,
      update: new Prog(gl, FULLSCREEN_VS, UPDATE_FS, "deep.update"),
      draw: new Prog(gl, FULLSCREEN_VS, DRAW_FS, "deep.draw"),
      step: new Prog(gl, STEP_VS, `#version 300 es\nprecision highp float;\nout vec4 o;\nvoid main(){ o = vec4(0.); }`, "deep.step", ["vS"]),
      mote: new Prog(gl, MOTE_VS, MOTE_FS, "deep.mote"),
      motes: undefined as never,
      art: solidTexture(gl, 8, 30, 42),
      artReady: 0,
      count: 0,
    };
    void rt.art("deep").then((c) => {
      if (!c || this.disposed) return;
      gl.deleteTexture(this.g.art);
      this.g.art = textureFromCanvas(gl, c);
      this.g.artReady = 1;
      rt.invalidate();
    });
  }

  resize(rt: Rt) {
    const gl = rt.gl, { w, h } = gridSize(rt);
    this.g.water?.dispose();
    this.g.water = new Pingpong(gl, w, h);
    const count = Math.max(200, Math.round(2400 * rt.q.particles));
    if (!this.g.motes || this.g.count !== count) {
      this.g.motes?.dispose();
      const init = new Float32Array(count * 4);
      let s = 12345;
      const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < count; i++) { init[i * 4] = r(); init[i * 4 + 1] = r(); init[i * 4 + 2] = Math.pow(r(), 0.8); init[i * 4 + 3] = r(); }
      this.g.motes = new TfBuffers(gl, count, 4, init);
      this.g.count = count;
    }
  }

  private simulate(rt: Rt, dt: number, n: number) {
    const gl = rt.gl, g = this.g;
    if (g.water.read.w !== gridSize(rt).w) return;
    const sp = this.splats;
    // stir: impacts drop into the water, moving dice leave a wake
    if (rt.level >= 3) {
      for (const im of rt.input.takeImpacts()) {
        const k = im.kind === "land" ? 1 : 0.7;
        sp.add(im.x, im.y, 0.06 + 0.05 * im.s, -0.55 * im.s * k, 0, 0.9 * im.s);
      }
      for (const d of rt.input.dice.values()) if (!d.resting && d.speed > 0.12) sp.add(d.x, d.y, 0.085, 0, Math.min(0.07, d.speed * 0.012), Math.min(0.8, d.speed * 0.25));
    }
    for (let i = 0; i < n; i++) {
      g.update.use().tex("uS", 0, g.water.read.tex).v2("uTexel", 1 / g.water.w, 1 / g.water.h).f("uA", rt.A);
      if (i === 0) sp.upload(g.update); else g.update.i("uN", 0);
      runPass(rt, g.water.write, g.update);
      g.water.swap();
    }
    if (n > 0) sp.clear();
    // marine snow
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    g.step.use().f("uDt", dt).f("uT", rt.t).f("uA", rt.A).v2("uTexel", 1 / g.water.w, 1 / g.water.h).tex("uW", 0, g.water.read.tex);
    g.motes.step((read) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, read);
      const loc = gl.getAttribLocation(g.step.p, "aS");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 16, 0);
      gl.vertexAttribDivisor(loc, 0);
    });
    gl.disableVertexAttribArray(gl.getAttribLocation(g.step.p, "aS"));
  }

  update(rt: Rt, dt: number, n: number) {
    if (rt.level >= 2) this.simulate(rt, dt, n);
  }

  draw(rt: Rt) {
    const gl = rt.gl, g = this.g;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, rt.w, rt.h);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    g.draw.use().tex("uArt", 0, g.art).tex("uS", 1, g.water.read.tex).v2("uTexel", 1 / g.water.w, 1 / g.water.h)
      .f("uA", rt.A).f("uT", rt.t).f("uMove", 1).f("uLvl", rt.level).f("uArtReady", g.artReady).i("uIter", rt.q.detail);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // plankton, additive
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    g.mote.use().v2("uRes", rt.w, rt.h).f("uT", rt.t).f("uPx", Math.max(1, rt.w / Math.max(1, rt.canvas.clientWidth || rt.w))).tex("uW", 0, g.water.read.tex);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.motes.read);
    const loc = gl.getAttribLocation(g.mote.p, "aS");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(loc, 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, g.count);
    gl.vertexAttribDivisor(loc, 0);
    gl.disableVertexAttribArray(loc);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  dispose() {
    this.disposed = true;
    const g = this.g;
    if (!g) return;
    g.water?.dispose();
    g.motes?.dispose();
    for (const p of [g.update, g.draw, g.step, g.mote]) p?.dispose();
  }
}
