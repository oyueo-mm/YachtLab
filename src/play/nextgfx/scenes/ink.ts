import { FULLSCREEN_VS, GLSL_COMMON, Pingpong, Prog, solidTexture, textureFromCanvas } from "../gl";
import type { NextScene, Rt } from "../core";
import { momentVariant, onMomentVariant } from "../variants";
import { GLSL_COVER, SPLAT_UNIFORMS, Splats, gridSize, runPass } from "../kit";

/**
 * 수묵 산수 (INK-LANDSCAPE-2). One painted world, three levels of life (the pictures are baked in src/play/board-art/ink2.ts):
 *  Lv.1  the still world: hanji, far range, the tall massif with its waterfall, the pine, the stream, two cranes at rest in the air.
 *  Lv.2  the same world moves: the waterfall runs, mist drifts in the valleys only (it is masked, never over the sky), the stream flows,
 *        the pine's boughs sway, three cranes fly on their own paths (flap, glide, turn).
 *  Lv.3  + the dice act on it: ink and water spread in the wet paper, the mist parts around a moving die, cranes keep away from a landing,
 *        a big moment makes the waterfall surge and the cranes rise; two more cranes cross.
 * The ink field is a small simulation (ink + wetness + the flow that carries them); everything else is a function of the clock and the masks.
 */
const UPDATE_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 c0 = texture(uS, vUv);
  vec4 c = texture(uS, vUv - c0.ba * (1. / 60.) / vec2(uA, 1.));
  float ink = c.r, wet = c.g; vec2 vel = c.ba;
  vec4 L = texture(uS, vUv - vec2(uTexel.x, 0.)), R = texture(uS, vUv + vec2(uTexel.x, 0.));
  vec4 D = texture(uS, vUv - vec2(0., uTexel.y)), U = texture(uS, vUv + vec2(0., uTexel.y));
  // fibres: the paper lets ink through more easily along some strands, so the edge of a spreading drop feathers
  float fx = .35 + 1.3 * fbm3(p * vec2(95., 20.)), fy = .35 + 1.3 * fbm3(p * vec2(20., 95.));
  float wetAvg = (wet * 2. + L.g + R.g + D.g + U.g) / 6.;
  float mob = smoothstep(.04, .6, wetAvg);
  ink += mob * .12 * (fx * (L.r + R.r - 2. * ink) + fy * (D.r + U.r - 2. * ink)); // fx, fy <= 1.65: stays under the explicit-diffusion limit
  wet += .26 * ((L.g + R.g + D.g + U.g) * .25 - wet);
  wet = max(0., wet - .0042 - .0055 * wet);
  ink *= .9993;
  vel *= .93;
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = p - sa.xy; float R0 = sa.z, r2 = dot(q, q) / (R0 * R0);
    float e1 = exp(-r2 * 2.0), e2 = exp(-r2 * .9);
    ink += sa.w * e1;
    wet += sb.x * e2;
    vel += normalize(q + 1e-4) * sb.y * e2;
  }
  o = vec4(clamp(ink, 0., 4.), clamp(wet, 0., 1.5), clamp(vel, vec2(-3.), vec2(3.)));
}`;

const NCR = 6;
const ART_ASPECT = "2.0";
const DRAW_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${GLSL_COVER}
in vec2 vUv; out vec4 o;
uniform sampler2D uArt, uMask, uCr, uS;
uniform vec2 uTexel; uniform float uA, uT, uMove, uArtReady, uMaskReady, uCraneReady, uSurge, uLv;
uniform int uCn;
uniform vec4 uCa[${NCR}];
uniform vec4 uCb[${NCR}];
const float CELL_ASP = 128. / 96.;
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  float t = uT * uMove;
  vec4 s = texture(uS, vUv);
  vec2 push = s.ba * .018;                       // what the dice move: the mist and the water lean away from them
  vec2 auv = coverUV(vUv, uA, ${ART_ASPECT});
  // the pine's boughs sway (the left cliff, up from the trunk): a few thousandths of the picture, enough to read as breath
  float pw = smoothstep(.22, .3, auv.x) * (1. - smoothstep(.43, .5, auv.x)) * smoothstep(.2, .4, auv.y) * (1. - smoothstep(.6, .7, auv.y));
  vec2 buv = auv + vec2(sin(t * .8 + auv.y * 9.) * .0016 + sin(t * 1.9 + auv.x * 14.) * .0007, sin(t * 1.1 + auv.x * 10.) * .0005) * pw * uMove;
  vec3 paper = vec3(.953, .933, .875) * (.96 + .04 * fbm(p * 18.));
  vec3 col = mix(paper, texture(uArt, buv).rgb, uArtReady);
  vec3 m = texture(uMask, auv).rgb * uMaskReady;
  // the waterfall: bright streaks sliding down the bare paper ribbon, surging after a big moment
  float R = clamp(m.r * (1. + uSurge * .5), 0., 1.);
  float s1 = fbm3(vec2(auv.x * 250., auv.y * 11. + t * 1.7)), s2 = vnoise(vec2(auv.x * 640., auv.y * 30. + t * 3.6));
  float br = clamp(.5 + (s1 - .5) * 1.9 + (s2 - .5) * .8, 0., 1.);
  col = mix(col, mix(vec3(.74, .79, .84), vec3(.995, .995, .975), br), R * .8);
  // the stream: grey flow lines drifting down and left, bent by a passing die
  float B = m.b;
  vec2 fq = vec2(auv.x * 75. + t * .55, auv.y * 270. + t * 1.1) + push * 60.;
  float fl = smoothstep(.6, .82, vnoise(fq * vec2(1., 1.) + fbm3(fq * .4) * 3.));
  col = mix(col, vec3(.52, .6, .67), B * fl * .42);
  col = mix(col, vec3(1.), B * smoothstep(.86, .97, vnoise(fq * 1.7 + 9.)) * .35);
  // mist: only where the picture has a valley (mask G); it drifts, and parts around a die
  float G = m.g * (1. + uSurge * .3);
  vec2 mp = vec2(p.x * 1.5 - t * .014, p.y * 6.5) - push * 5.;
  float c1 = fbm(mp + vec2(fbm3(p * 2.4 + t * .01) * 1.2, 3.)), c2 = fbm3(vec2(p.x * 3.1 + t * .022, p.y * 12. + 5.) - push * 8.);
  float cloud = smoothstep(.38, .74, c1) * (.55 + .45 * smoothstep(.3, .7, c2));
  col = mix(col, vec3(.965, .95, .9), clamp(G * cloud * .72, 0., .88));
  // ink: dark where the ink field is, darker along the wet edge, never a circle
  float inkL = texture(uS, vUv - vec2(uTexel.x, 0.)).r, inkR = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float inkD = texture(uS, vUv - vec2(0., uTexel.y)).r, inkU = texture(uS, vUv + vec2(0., uTexel.y)).r;
  float fibre = hash21(floor(vUv * vec2(uA, 1.) * 360.)) * .55 + fbm3(p * 70.) * .6;
  float edge = clamp(length(vec2(inkR - inkL, inkU - inkD)) * 3.2, 0., 1.) * (1. - clamp(s.g * 1.2, 0., 1.));
  float dens = (s.r + edge * .22) * (.62 + .75 * fibre);
  col *= exp(-dens * vec3(3.4, 3.6, 4.0));
  col *= 1. - clamp(s.g, 0., 1.) * .05;           // wet paper is a little darker
  // cranes
  if (uCraneReady > .5) {
    for (int i = 0; i < ${NCR}; i++) {
      if (i >= uCn) break;
      vec4 a = uCa[i], b = uCb[i];
      vec2 q = p - a.xy;
      float fc = abs(b.y) < .22 ? (b.y < 0. ? -.22 : .22) : b.y;     // turning round: the bird narrows, then widens facing the other way
      q.x /= fc;
      float cs = cos(b.z), sn = sin(b.z);
      q = vec2(cs * q.x + sn * q.y, -sn * q.x + cs * q.y);
      float uu = q.x / (a.z * CELL_ASP) + .5, vv = q.y / a.z + .5;
      if (uu > 0. && uu < 1. && vv > 0. && vv < 1.) {
        float f0 = floor(b.x), f1 = mod(f0 + 1., 8.), mx = fract(b.x);
        f0 = mod(f0, 8.);
        vec4 s0 = texture(uCr, vec2((mod(f0, 4.) + uu) / 4., 1. - floor(f0 / 4.) / 2. - (1. - vv) / 2.));
        vec4 s1c = texture(uCr, vec2((mod(f1, 4.) + uu) / 4., 1. - floor(f1 / 4.) / 2. - (1. - vv) / 2.));
        vec4 sp = mix(s0, s1c, mx);
        // far cranes sink into the picture: tint toward the paper with distance (small size)
        vec3 cc = mix(sp.rgb, paper * .92, clamp((.2 - a.z) * 3.2, 0., .5));
        col = mix(col, cc, sp.a * a.w);
      }
    }
  }
  col *= 1. - smoothstep(.45, 1.05, length((vUv - .5) * vec2(1.1, 1.))) * .12;
  o = vec4(col, 1.);
}`;

type Crane = { x: number; y: number; h: number; sp: number; size: number; frame: number; glide: number; gt: number; face: number; rate: number; flee: number; vy: number; seed: number; band: number };

/** A tiny deterministic generator (no Math.random in the board layer): the cranes' choices repeat the same way every time the board is mounted. */
const lcg = (seed: number) => { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
const wrapD = (d: number) => ((((d + 4) % 8) + 8) % 8) - 4;

export class InkScene implements NextScene {
  readonly id = "board.ink_landscape.v2";
  private ink!: Pingpong;
  private up!: Prog;
  private dp!: Prog;
  /** Pictures per look: [0] the current one, [1] the first draft (lab-only, loaded when the lab asks for it). */
  private sets: { art: WebGLTexture; mask: WebGLTexture; cr: WebGLTexture; ready: { art: number; mask: number; crane: number }; asked: boolean }[] = [];
  private unsub: (() => void) | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private splats = new Splats();
  private disposed = false;
  private cranes: Crane[] = [];
  private rnd = lcg(20261213);
  private surge = 0;
  private ca = new Float32Array(NCR * 4);
  private cb = new Float32Array(NCR * 4);
  private A = 1;

  init(rt: Rt) {
    const gl = rt.gl;
    this.up = new Prog(gl, FULLSCREEN_VS, UPDATE_FS, "ink.update");
    this.dp = new Prog(gl, FULLSCREEN_VS, DRAW_FS, "ink.draw2");
    this.canvas = rt.canvas;
    for (let k = 0; k < 2; k++) this.sets.push({ art: solidTexture(gl, 238, 232, 216), mask: solidTexture(gl, 0, 0, 0), cr: solidTexture(gl, 0, 0, 0), ready: { art: 0, mask: 0, crane: 0 }, asked: false });
    this.ask(rt, 0);
    this.unsub = onMomentVariant((id) => { if (id === this.id) { this.ask(rt, momentVariant(id)); rt.invalidate(); } });
    this.spawn(rt.A);
  }
  /** Starts loading the pictures of a look (once). */
  private ask(rt: Rt, k: number) {
    const set = this.sets[k] ?? this.sets[0];
    if (set.asked) return;
    set.asked = true;
    const gl = rt.gl, keys = k === 1 ? ["ink2a", "ink2am", "ink2ac"] : ["ink2", "ink2m", "ink2c"];
    const load = (key: string, apply: (c: HTMLCanvasElement) => void) => void rt.art(key).then((c) => {
      if (!c || this.disposed) return;
      apply(c);
      // the lab and the tests wait for this instead of guessing how long the pictures take to bake
      if (k === 0 && set.ready.art && set.ready.mask && set.ready.crane) rt.canvas.dataset.artReady = "1";
      rt.invalidate();
    });
    load(keys[0], (c) => { gl.deleteTexture(set.art); set.art = textureFromCanvas(gl, c); set.ready.art = 1; });
    load(keys[1], (c) => { gl.deleteTexture(set.mask); set.mask = textureFromCanvas(gl, c, { mip: false }); set.ready.mask = 1; });
    load(keys[2], (c) => { gl.deleteTexture(set.cr); set.cr = textureFromCanvas(gl, c); set.ready.crane = 1; });
  }
  resize(rt: Rt) {
    this.ink?.dispose();
    const { w, h } = gridSize(rt);
    this.ink = new Pingpong(rt.gl, Math.round(w * 1.15), Math.round(h * 1.15));
    if (Math.abs(rt.A - this.A) > 0.2) this.spawn(rt.A);
    this.A = rt.A;
  }

  /** The flock: [near, far, far, near, far, far]; Lv.1 shows the first two at rest, Lv.2 three, Lv.3 five. */
  private spawn(A: number) {
    this.A = A;
    const r = this.rnd;
    const spec: [number, number, number, number, number, number][] = [
      [0.62, 0.77, 0.27, 1, 1.5, 0.06], [0.2, 0.88, 0.16, 1, 2.4, 0.045], [0.84, 0.69, 0.14, -1, 3.1, 0.04],
      [0.2, 0.7, 0.22, 1, 0.8, 0.055], [0.74, 0.88, 0.15, -1, 4, 0.042], [0.5, 0.82, 0.18, 1, 5, 0.05],
    ];
    this.cranes = spec.map(([fx, y, size, dir, frame, sp], i) => ({
      x: fx * A, y, h: dir > 0 ? 0.05 : Math.PI - 0.05, sp, size, frame, glide: i < 2 ? 1 : 0, gt: 2 + r() * 4, face: dir, rate: 1.8 + r() * 0.5, flee: 0, vy: 0, seed: i * 7.3 + 1, band: y,
    }));
  }

  private gather(rt: Rt) {
    const sp = this.splats, ims = rt.input.takeImpacts();
    for (const im of ims) {
      const land = im.kind === "land";
      sp.add(im.x, im.y, 0.05 + 0.03 * im.s, (land ? 0.5 : 0.28) * im.s, land ? 1.3 : 0.7, land ? 1.4 : 0.6);
      // a drop never lands as one disc: two smaller, paler ones beside it break the outline
      if (land) { const a = im.x * 12.9 + im.y * 78.2; for (let k = 0; k < 2; k++) sp.add(im.x + Math.cos(a + k * 2.4) * 0.05 * im.s, im.y + Math.sin(a + k * 2.4) * 0.04 * im.s, 0.025 + 0.015 * im.s, 0.3 * im.s, 0.8, 0.8); }
      // cranes keep away from a landing: the heading turns away, the wings beat harder for a moment
      if (land || im.s > 0.6) for (const c of this.cranes) {
        const dx = c.x - im.x, dy = c.y - im.y, d = Math.hypot(dx, dy);
        if (d < 0.5) { const away = Math.atan2(dy + 0.15, dx); c.h = away; c.flee = Math.max(c.flee, (1 - d / 0.5) * Math.min(1, im.s + 0.3)); c.glide = 0; c.gt = 2; }
      }
    }
    for (const d of rt.input.dice.values()) if (!d.resting && d.speed > 0.35) sp.add(d.x, d.y, 0.034, Math.min(0.05, d.speed * 0.006), Math.min(0.5, d.speed * 0.08), 0);
    if (rt.input.takeBigs().length) {
      this.surge = 1;
      for (const c of this.cranes) { c.flee = Math.max(c.flee, 0.8); c.glide = 0; c.gt = 3; c.h = c.h * 0.5 + (c.x > this.A / 2 ? 0.35 : Math.PI - 0.35) * 0.5 + 0.2; }
    }
  }

  private fly(rt: Rt, dt: number) {
    const A = rt.A, r = this.rnd, n = rt.level >= 3 ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const c = this.cranes[i];
      c.gt -= dt;
      if (c.gt <= 0) { c.glide = c.glide ? 0 : 1; c.gt = c.glide ? 2.5 + r() * 2.5 : 5 + r() * 5; }
      if (c.flee > 0.01) c.glide = 0;
      c.flee *= Math.exp(-dt * 0.55);
      // the heading wanders slowly and is pulled back toward the band of sky it lives in; it bends but never snaps
      const wander = Math.sin(c.seed + rt.t * 0.13) * 0.5 + Math.sin(rt.t * 0.37 + c.seed * 2.1) * 0.25;
      const dirRight = Math.cos(c.h) >= 0;
      const target = (dirRight ? 0 : Math.PI) + wander * 0.5 + Math.max(-0.5, Math.min(0.5, (c.band - c.y) * 3)) * (dirRight ? 1 : -1);
      let dh = target - c.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      c.h += dh * dt * (c.flee > 0.2 ? 0.4 : 0.9);
      const v = c.sp * (1 + c.flee * 1.5) * (c.glide ? 0.9 : 1);
      c.x += Math.cos(c.h) * v * dt; c.vy = Math.sin(c.h) * v; c.y += c.vy * dt + Math.sin(rt.t * 0.8 + c.seed) * 0.003 * dt * 10 * (c.glide ? 0.2 : 1);
      if (c.y > 0.95) c.h = Math.max(c.h, 0) * 0.9 - 0.2; if (c.y < 0.1) c.h = Math.abs(c.h) < 1.6 ? 0.25 : Math.PI - 0.25;
      if (c.x < -0.3 || c.x > A + 0.3) {
        const left = r() < 0.5;
        c.x = left ? -0.25 : A + 0.25; c.h = left ? 0.05 : Math.PI - 0.05; c.band = 0.62 + r() * 0.28; c.y = c.band; c.flee = 0;
      }
      // wings: beat while flying, settle into a bowed glide pose when soaring; the frame is continuous so the shader can blend neighbours
      if (c.glide) c.frame = (c.frame + wrapD(2 - c.frame) * Math.min(1, dt * 2.2) + 8) % 8;
      else c.frame = (c.frame + dt * 8 * (c.rate * (1 + c.flee * 0.9) * (c.size < 0.14 ? 1.25 : 1)) + 8) % 8;
      const want = Math.cos(c.h) >= 0 ? 1 : -1;
      c.face += (want - c.face) * Math.min(1, dt * 3.2);
    }
  }

  update(rt: Rt, dt: number, n: number) {
    if (rt.level < 2) return;
    if (rt.level >= 3) this.gather(rt);
    this.fly(rt, Math.min(dt, 0.05));
    this.surge *= Math.exp(-Math.min(dt, 0.05) * 0.5);
    for (let i = 0; i < n; i++) {
      this.up.use().tex("uS", 0, this.ink.read.tex).v2("uTexel", 1 / this.ink.w, 1 / this.ink.h).f("uA", rt.A);
      if (i === 0) this.splats.upload(this.up); else this.up.i("uN", 0);
      runPass(rt, this.ink.write, this.up);
      this.ink.swap();
    }
    if (n > 0) this.splats.clear();
  }

  draw(rt: Rt) {
    const gl = rt.gl;
    const look = momentVariant(this.id) === 1 ? 1 : 0, set = this.sets[look];
    const moving = rt.level >= 2;
    const count = rt.level >= 3 ? 5 : rt.level >= 2 ? 3 : 2;
    for (let i = 0; i < NCR; i++) {
      const c = this.cranes[i];
      this.ca[i * 4] = c.x; this.ca[i * 4 + 1] = c.y; this.ca[i * 4 + 2] = c.size; this.ca[i * 4 + 3] = 1;
      this.cb[i * 4] = c.frame; this.cb[i * 4 + 1] = moving ? c.face : (c.h < 1.6 ? 1 : -1); this.cb[i * 4 + 2] = moving ? Math.max(-0.5, Math.min(0.5, c.vy / (c.sp * 2.2))) * (c.face < 0 ? -1 : 1) : 0.05;
      this.cb[i * 4 + 3] = 0;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, rt.w, rt.h);
    gl.disable(gl.BLEND);
    this.dp.use().tex("uArt", 0, set.art).tex("uS", 1, this.ink.read.tex).tex("uMask", 2, set.mask).tex("uCr", 3, set.cr)
      .v2("uTexel", 1 / this.ink.w, 1 / this.ink.h).f("uA", rt.A).f("uT", rt.t).f("uMove", moving ? 1 : 0).f("uLv", rt.level)
      .f("uArtReady", set.ready.art).f("uMaskReady", set.ready.mask).f("uCraneReady", set.ready.crane).f("uSurge", this.surge).i("uCn", count)
      .v4a("uCa", this.ca).v4a("uCb", this.cb);
    gl.bindVertexArray(rt.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
  dispose() {
    this.disposed = true;
    this.unsub?.();
    delete this.canvas?.dataset.artReady;
    this.ink?.dispose(); this.up?.dispose(); this.dp?.dispose();
  }
}
