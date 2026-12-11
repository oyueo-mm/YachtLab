import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog, TfBuffers, solidTexture, textureFromCanvas } from "../gl";
import type { NextScene, Rt } from "../core";
import { GLSL_COVER, SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";

/**
 * 벚꽃길 (ENGINE-NEXT-2B). The painted flagstone lane of the existing board, with the air above it simulated on the GPU.
 *  - A wind field (RGBA16F velocity) is advected by itself, relaxes toward a drifting ambient wind with travelling gusts, and takes what the dice give it:
 *    a landing sends a gust outward with a vortex around it, a rolling die drags the air along.
 *  - Petals are a transform-feedback system with real states. In the air a petal tumbles (its flat face catches the wind and falls slowly, edge-on it
 *    drops), turns with the vorticity of the wind under it, and casts a shadow on the lane that sharpens as it comes down. On the lane it lies still
 *    until the wind under it is strong enough to lift it again. Petals are born at the canopy edge and leave by fading; none appears or vanishes in view.
 */
const WIND_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform float uA, uT, uMove, uDt, uGx, uGs;
uniform vec2 uTexel;
vec2 ambient(vec2 p, float t){
  float g = smoothstep(.5, .86, fbm3(vec2(p.x * .55 - t * .1, p.y * .7 + t * .021)));
  vec2 base = vec2(.05 + .2 * g, -.012 + .05 * sin(t * .3 + p.x * 2.1));
  base += curl(p * 1.4 + vec2(t * .05, 0.)) * .02;
  return base * uMove;
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec2 v = texture(uS, vUv - texture(uS, vUv).rg * uDt / vec2(uA, 1.)).rg;
  vec2 l = texture(uS, vUv - vec2(uTexel.x, 0.)).rg, r = texture(uS, vUv + vec2(uTexel.x, 0.)).rg;
  vec2 d = texture(uS, vUv - vec2(0., uTexel.y)).rg, u = texture(uS, vUv + vec2(0., uTexel.y)).rg;
  v = mix(v, (l + r + d + u) * .25, .10) * .9925;
  v += (ambient(p, uT) - v) * .016;
  // a gust of a big moment sweeps across the lane
  float gust = exp(-pow((p.x - uGx) / .22, 2.)) * uGs;
  v += vec2(.5, .02) * gust * .06;
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = p - sa.xy; float R = sa.z;
    float e1 = exp(-dot(q, q) / (R * R) * 1.5), e2 = exp(-dot(q, q) / (R * R) * 1.1);
    v += normalize(q + 1e-4) * sa.w * e1;                  // outward gust
    v += vec2(-q.y, q.x) / R * sb.x * e2;                   // vortex
    v += sb.yz * e2;                                         // the air a moving die drags along
  }
  o = vec4(clamp(v, vec2(-1.2), vec2(1.2)), 0., 1.);
}`;

const STEP_VS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec4 aA; in vec4 aB; in vec4 aC;
uniform float uDt, uT, uA, uMove; uniform sampler2D uW; uniform vec2 uTexel;
out vec4 vA; out vec4 vB; out vec4 vC;
void main(){
  float id = float(gl_VertexID);
  float r1 = hash11(id * 1.31 + 2.), r2 = hash11(id * 7.73 + 5.), r3 = hash11(id * 3.17 + 11.), r4 = hash11(id * 5.91 + 17.);
  vec2 uv = aA.xy; float z = aA.z, ph = aA.w;
  vec2 vel = aB.xy; float vz = aB.z, th = aB.w;
  float age = aC.x, life = 34. + r4 * 46.;
  vec2 w = textureLod(uW, uv, 0.).rg;
  float wsp = length(w);
  float vort = (textureLod(uW, uv + vec2(uTexel.x, 0.), 0.).g - textureLod(uW, uv - vec2(uTexel.x, 0.), 0.).g) / uTexel.x / uA
             - (textureLod(uW, uv + vec2(0., uTexel.y), 0.).r - textureLod(uW, uv - vec2(0., uTexel.y), 0.).r) / uTexel.y;
  age += uDt * uMove;
  if (z > .003) {
    float flatness = abs(cos(ph));
    float fall = mix(.085, .03, flatness) * (.7 + .6 * r2);
    vz += (-fall - vz) * min(1., uDt * 2.4);
    vec2 target = w * (.5 + .55 * flatness) + vec2(cos(ph * .9 + r1 * 6.3), sin(ph * .7 + r3 * 6.3)) * .022 * flatness;
    vel += (target - vel) * min(1., uDt * (1.1 + 1.7 * flatness));
    ph += uDt * (1.3 + 2.4 * r2 + 8. * wsp + abs(vort) * .06) * (r1 < .5 ? 1. : -1.);
    th += uDt * (vort * .22 + (r3 - .5) * .9);
    z += vz * uDt;
    if (z <= .003) { z = 0.; vel = vec2(0.); vz = 0.; th += r1 * 6.; ph = r2 * 6.; }
  } else {
    z = 0.;
    float thr = .17 + .13 * r2;
    if (wsp > thr) { vz = .05 + .12 * (wsp - thr) + .02 * r1; z = .004; vel = w * .45; ph = r3 * 6.28; }
    else if (wsp > thr * .62) { vel = w * .16; }
    else vel *= exp(-uDt * 8.);
  }
  uv += vel * uDt / vec2(uA, 1.);
  if (age > life) {
    // born at the canopy edge, upwind: nothing pops, the fade-in covers it
    uv = vec2(fract(hash11(id * 9.1 + age) * 1.5 - .25), .88 + r1 * .25);
    z = .55 + r2 * .5; vel = vec2(.02, -.01); vz = -.04; age = 0.; ph = r3 * 6.28; th = r1 * 6.28;
  }
  if (uv.x < -.08 || uv.x > 1.08 || uv.y < -.08 || uv.y > 1.3) { uv = vec2(fract(uv.x + 1.), clamp(uv.y, .05, .95)); if (uv.y > .95) uv.y = .06; }
  vA = vec4(uv, z, ph); vB = vec4(vel, vz, th); vC = vec4(age, life, r4, 0.);
}`;

const PETAL_VS = `#version 300 es
precision highp float;
in vec4 aA; in vec4 aB; in vec4 aC;
uniform vec2 uRes; uniform float uA, uPx, uShadow;
out vec2 vQ; out float vShade; out float vAlpha; out float vHue; out float vSide;
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  float id = float(gl_InstanceID);
  float r1 = h11(id * 1.31 + 2.), r2 = h11(id * 7.73 + 5.);
  float z = aA.z, ph = aA.w, th = aB.w, age = aC.x, life = aC.y;
  float alpha = smoothstep(0., 1.4, age) * (1. - smoothstep(life - 3.5, life, age));
  float size = (.0092 + .0062 * r1) * (1. + z * .55);
  float sx = cos(ph);
  vec2 loc = vec2(q.x * sx, q.y);
  float c = cos(th), s = sin(th);
  vec2 rot = vec2(loc.x * c - loc.y * s, loc.x * s + loc.y * c);
  vec2 center = vec2(aA.x * uA, aA.y);
  if (uShadow > .5) {
    // the shadow lies on the lane under the petal: bigger and fainter the higher it is
    float k = 1. + z * 1.1;
    center += vec2(.012, -.016) * (z * 4. + .3);
    vec2 off = rot * size * k * 1.15;
    gl_Position = vec4(((center + off) / vec2(uA, 1.)) * 2. - 1., 0., 1.);
    vAlpha = alpha * (z > .004 ? .3 / k : .07);
    vQ = q; vShade = 0.; vHue = 0.; vSide = 0.;
    return;
  }
  center.y += z * .3;
  vec2 off = rot * size;
  gl_Position = vec4(((center + off) / vec2(uA, 1.)) * 2. - 1., 0., 1.);
  vQ = q;
  vShade = .7 + .3 * abs(sx) + (z < .004 ? -.06 : 0.);
  vAlpha = alpha;
  vHue = r2;
  vSide = sx < 0. ? 1. : 0.;
}`;
const PETAL_FS = `#version 300 es
precision highp float;
in vec2 vQ; in float vShade; in float vAlpha; in float vHue; in float vSide;
uniform float uShadow;
out vec4 o;
void main(){
  if (uShadow > .5) {
    float r = length(vQ * vec2(1., 1.25)); float a = smoothstep(1., .35, r) * vAlpha;
    o = vec4(vec3(.05, .01, .05) * a, a); return;
  }
  vec2 q = vQ;
  // a petal: wider toward the tip, a small notch at the tip, narrow at the base
  float y = q.y * .5 + .5;
  float halfW = mix(.34, .95, smoothstep(0., .8, y)) * (1. - smoothstep(.78, 1., y) * .55);
  float notch = (1. - smoothstep(0., .13, abs(q.x))) * smoothstep(.72, .96, y) * .22;
  float d = abs(q.x) / halfW + step(1., y) * 9.;
  float top = .96 - notch;
  float edge = max(d - 1., (y - top) * 7.);
  float base = (.04 - y) * 8.;
  float sdf = max(max(edge, base), 0.);
  float a = (1. - smoothstep(0., .18, sdf)) * vAlpha;
  if (a < .004) discard;
  vec3 inner = vec3(1., .93, .95), tip = mix(vec3(.99, .66, .76), vec3(.96, .52, .66), vHue);
  vec3 col = mix(inner, tip, smoothstep(.1, .95, y));
  col = mix(col, col * .9 + vec3(.06), vSide);
  col *= vShade;
  col *= 1. - .18 * (1. - smoothstep(0., .12, abs(q.x))) * smoothstep(.1, .6, y); // the centre vein
  col += vec3(.1, .05, .06) * (1. - smoothstep(0., .5, abs(q.x))) * .3;
  o = vec4(col * a, a);
}`;

const DRAW_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${GLSL_COVER}
in vec2 vUv; out vec4 o;
uniform sampler2D uArt, uW;
uniform float uA, uT, uMove, uArtReady;
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec3 base = texture(uArt, coverUV(vUv, uA, 1.6)).rgb;
  base = mix(vec3(.12, .075, .095) + .05 * fbm(p * 8.), base, uArtReady);
  // dappled light through the blossoms, drifting with the air that moves them
  vec2 w = texture(uW, vUv).rg;
  float dap = fbm3(p * 3.1 + vec2(uT * .02, uT * .01) + w * .15);
  float lite = smoothstep(.42, .72, dap);
  vec3 col = base * (.82 + .34 * mix(.3, 1., lite * uMove + (1. - uMove) * .5));
  col += vec3(.16, .06, .08) * lite * .35 * uMove;
  // cherry branches reaching in from the top corners, in bloom: they sway with the same air that carries the petals
  {
    float sway = uT * .5;
    for (int b = 0; b < 2; b++) {
      float fb = float(b);
      vec2 q = b == 0 ? p : vec2(uA - p.x, p.y);
      float len = uA * (.5 - .08 * fb);
      float u = q.x / len;
      float yb = (.9 - .06 * fb) - .2 * u + .035 * sin(q.x * 7. + fb * 2. + sway * .6 + w.x * .5) - .04 * u * u;
      float th = (.016 * (1. - u) + .003) * step(0., u) * step(u, 1.);
      float d = abs(q.y - yb);
      float wood = smoothstep(th, th * .6, d) * step(0., u) * step(u, 1.);
      // two twigs forking off
      for (int k = 0; k < 2; k++) {
        float fk = float(k);
        float ux = .25 + .3 * fk + .05 * fb;
        float tw = (q.x - ux * len);
        float ty = (.9 - .06 * fb) - .2 * ux - .04 * ux * ux - (fk == 0. ? -.07 : .08) * tw / len * 4. * (fk == 0. ? 1. : -1.) * .5 + .02 * sin(tw * 12. + sway);
        wood = max(wood, smoothstep(.006, .002, abs(q.y - ty)) * step(0., tw) * step(tw, .16));
      }
      col = mix(col, vec3(.1, .055, .05) * (.8 + .5 * fbm3(p * 60.)), wood * .94);
      // blossoms along the branch and its twigs: five rounded petals, deeper pink in the middle, a few buds
      vec2 g = p / .034; vec2 id = floor(g);
      float near = smoothstep(.13, .0, d) * step(0., u) * step(u, 1.02);
      near = max(near, smoothstep(.13, .0, abs(q.y - yb - .06 * sin(q.x * 9.))) * .0);
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 cid = id + vec2(float(i), float(j));
        vec2 cc = (cid + .5 + (hash22(cid + 5. * fb) - .5) * .7) * .034;
        vec2 cq = b == 0 ? cc : vec2(uA - cc.x, cc.y);
        float cu = cq.x / len;
        float cyb = (.9 - .06 * fb) - .2 * cu + .035 * sin(cq.x * 7. + fb * 2. + sway * .6) - .04 * cu * cu;
        float dens = smoothstep(.12, .0, abs(cq.y - cyb)) * step(0., cu) * step(cu, 1.);
        if (hash21(cid + 9. + fb) > dens * .95) continue;
        vec2 off = (cc - p) + vec2(sin(sway + cid.x), cos(sway * .8 + cid.y)) * .003 * uMove;
        vec2 fq = -off / (.012 + .008 * hash21(cid + 2.));
        float r = length(fq), a = atan(fq.y, fq.x) + hash21(cid) * 6.28;
        float pet = smoothstep(1., .85, r / (.55 + .45 * pow(abs(cos(a * 2.5)), .8)));
        vec3 pc = mix(vec3(1., .88, .92), vec3(.98, .6, .72), smoothstep(.9, .1, r) * .8 + .2 * hash21(cid + 4.));
        pc = mix(pc, vec3(.8, .2, .35), smoothstep(.22, .0, r));
        col = mix(col, pc, pet * .96);
      }
    }
  }
  vec2 vq = (vUv - .5) * vec2(1.15, 1.);
  col *= 1. - smoothstep(.4, .98, length(vq)) * .4;
  o = vec4(col, 1.);
}`;

type G = { wind: Pingpong; wp: Prog; dp: Prog; sp: Prog; pp: Prog; art: WebGLTexture; ready: number; petals: TfBuffers; count: number; gust: number; gustX: number };

export class SakuraScene implements NextScene {
  readonly id = "board.sakura";
  private g!: G;
  private splats = new Splats();
  private disposed = false;

  init(rt: Rt) {
    const gl = rt.gl;
    const pass = `#version 300 es\nprecision highp float;\nout vec4 o;\nvoid main(){ o = vec4(0.); }`;
    this.g = {
      wind: undefined as never, petals: undefined as never, count: 0, gust: 0, gustX: -1, ready: 0,
      wp: new Prog(gl, FULLSCREEN_VS, WIND_FS, "sakura.wind"),
      dp: new Prog(gl, FULLSCREEN_VS, DRAW_FS, "sakura.draw"),
      sp: new Prog(gl, STEP_VS, pass, "sakura.step", ["vA", "vB", "vC"]),
      pp: new Prog(gl, PETAL_VS, PETAL_FS, "sakura.petal"),
      art: solidTexture(gl, 30, 18, 24),
    };
    void rt.art("sakura").then((c) => {
      if (!c || this.disposed) return;
      gl.deleteTexture(this.g.art);
      this.g.art = textureFromCanvas(gl, c);
      this.g.ready = 1;
      rt.invalidate();
    });
  }

  resize(rt: Rt) {
    const gl = rt.gl, g = this.g, { w, h } = gridSize(rt);
    g.wind?.dispose();
    g.wind = new Pingpong(gl, Math.max(24, Math.round(w * 0.75)), Math.max(24, Math.round(h * 0.75)));
    const count = Math.max(120, Math.round(560 * rt.q.particles));
    if (g.count !== count) {
      g.petals?.dispose();
      const init = new Float32Array(count * 12);
      let s = 987654;
      const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < count; i++) {
        const air = r() < .3, o = i * 12;
        const life = 34 + r() * 46;
        init.set([r(), r() * .95, air ? .08 + r() * .7 : 0, r() * 6.28, 0, 0, 0, r() * 6.28, r() * life * .9, life, r(), 0], o);
        if (air) init[o + 6] = -.04;
      }
      g.petals = new TfBuffers(gl, count, 12, init);
      g.count = count;
    }
  }

  private gather(rt: Rt) {
    const sp = this.splats, input = rt.input;
    for (const im of input.takeImpacts()) sp.add(im.x, im.y, 0.11 + 0.07 * im.s, (im.kind === "land" ? 0.5 : 0.34) * im.s, (im.kind === "land" ? 0.55 : 0.4) * im.s);
    for (const d of input.dice.values()) if (!d.resting && d.speed > 0.15) sp.add(d.x, d.y, 0.12, 0, 0, Math.max(-0.45, Math.min(0.45, d.vx * 0.035)), Math.max(-0.45, Math.min(0.45, d.vy * 0.035)));
    for (const b of input.takeBigs()) { if (b === "straight" || b === "yacht" || b === "win" || b === "full") { this.g.gust = 1; this.g.gustX = -0.2; } }
  }

  update(rt: Rt, dt: number, n: number) {
    if (rt.level < 2) return;
    const gl = rt.gl, g = this.g;
    if (rt.level >= 3) this.gather(rt);
    if (g.gust > 0) { g.gustX += dt * (rt.A + 0.6) / 1.7; if (g.gustX > rt.A + 0.3) g.gust = 0; }
    for (let i = 0; i < n; i++) {
      g.wp.use().tex("uS", 0, g.wind.read.tex).v2("uTexel", 1 / g.wind.w, 1 / g.wind.h).f("uA", rt.A).f("uT", rt.t).f("uMove", 1).f("uDt", 1 / 60).f("uGx", g.gustX).f("uGs", g.gust);
      if (i === 0) this.splats.upload(g.wp); else g.wp.i("uN", 0);
      runPass(rt, g.wind.write, g.wp);
      g.wind.swap();
    }
    if (n > 0) this.splats.clear();
    // petals
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    g.sp.use().f("uDt", dt).f("uT", rt.t).f("uA", rt.A).f("uMove", 1).v2("uTexel", 1 / g.wind.w, 1 / g.wind.h).tex("uW", 0, g.wind.read.tex);
    g.petals.step((read) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, read);
      for (const [name, off] of [["aA", 0], ["aB", 16], ["aC", 32]] as const) {
        const loc = gl.getAttribLocation(g.sp.p, name);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 48, off);
        gl.vertexAttribDivisor(loc, 0);
      }
    });
    for (const name of ["aA", "aB", "aC"]) gl.disableVertexAttribArray(gl.getAttribLocation(g.sp.p, name));
  }

  draw(rt: Rt) {
    const gl = rt.gl, g = this.g;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, rt.w, rt.h);
    gl.disable(gl.BLEND);
    g.dp.use().tex("uArt", 0, g.art).tex("uW", 1, g.wind.read.tex).f("uA", rt.A).f("uT", rt.t).f("uMove", 1).f("uArtReady", g.ready);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const shadow of [1, 0]) {
      const p = g.pp;
      p.use().v2("uRes", rt.w, rt.h).f("uA", rt.A).f("uShadow", shadow);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.petals.read);
      const locs: number[] = [];
      for (const [name, off] of [["aA", 0], ["aB", 16], ["aC", 32]] as const) {
        const loc = gl.getAttribLocation(p.p, name);
        locs.push(loc);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 48, off);
        gl.vertexAttribDivisor(loc, 1);
      }
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, g.count);
      for (const l of locs) { gl.vertexAttribDivisor(l, 0); gl.disableVertexAttribArray(l); }
    }
    gl.disable(gl.BLEND);
  }

  dispose() {
    this.disposed = true;
    const g = this.g;
    if (!g) return;
    g.wind?.dispose();
    g.petals?.dispose();
    for (const p of [g.wp, g.dp, g.sp, g.pp]) p?.dispose();
  }
}
