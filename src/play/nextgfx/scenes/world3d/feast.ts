import { GLSL_COMMON, Prog } from "../../gl";
import type { Rt } from "../../core";
import type { Big } from "../../input";
import type { Rgb } from "./build";
import { ARC } from "./grounds";

/**
 * D-1735: what answers the dice and the hands on a 3D place without moving its ground. A landing throws up a little of what lies there; each hand has a
 * figure of its own, made of the place's own matter (petals, leaves, bubbles, snow, sand, gold, sparks), and a light that crosses the place once.
 * Every piece follows a closed curve from its birth, so nothing is simulated and nothing is stored: a burst is one instanced draw.
 */
/** 1 petal, 2 leaf, 3 bubble, 4 snow crystal, 5 sugar strand, 6 metal flake or coin, 7 spark of light */
export type Matter = { shape: 1 | 2 | 3 | 4 | 5 | 6 | 7; cols: [Rgb, Rgb, Rgb]; /** the light of a hand */ light: Rgb; size?: number; /** a hand calls lightning down */ bolts?: true };
const WARM: Rgb = [1, 0.86, 0.58], GOLD: [Rgb, Rgb, Rgb] = [[1, 0.74, 0.28], [1, 0.86, 0.5], [0.86, 0.52, 0.14]];
const foil = (a: Rgb, light: Rgb = WARM): Matter => ({ shape: 6, cols: [GOLD[0], GOLD[1], a], light, size: 0.8 });
const MATTER: Record<string, Matter> = {
  meadow: { shape: 1, cols: [[0.98, 0.97, 0.92], [0.99, 0.84, 0.22], [0.72, 0.84, 0.98]], light: WARM },
  flower_field: { shape: 1, cols: [[0.96, 0.4, 0.62], [0.72, 0.52, 0.94], [0.98, 0.95, 0.9]], light: WARM },
  sakura: { shape: 1, cols: [[1, 0.6, 0.74], [1, 0.72, 0.82], [0.98, 0.46, 0.64]], light: [1, 0.76, 0.8], size: 1.05 },
  forest: { shape: 2, cols: [[1, 0.8, 0.26], [1, 0.56, 0.16], [0.93, 0.95, 0.5]], light: [1, 0.96, 0.6], size: 1.35 },
  deep_sea: { shape: 3, cols: [[0.5, 0.95, 1], [0.62, 0.84, 1], [0.5, 1, 0.86]], light: [0.25, 0.9, 1], size: 1.1 },
  ocean: { shape: 3, cols: [[0.05, 0.5, 0.66], [0.1, 0.62, 0.72], [0.04, 0.4, 0.6]], light: [0.7, 1, 1], size: 1.4 },
  ice: { shape: 4, cols: [[0.4, 0.72, 1], [0.8, 0.94, 1], [0.22, 0.52, 0.92]], light: [0.6, 0.86, 1], size: 1.6 },
  christmas: { shape: 4, cols: [[1, 1, 1], [0.92, 0.96, 1], [1, 0.8, 0.36]], light: [1, 0.8, 0.5], size: 1.5 },
  desert: { shape: 1, cols: [[1, 0.36, 0.52], [1, 0.62, 0.2], [1, 0.9, 0.62]], light: [1, 0.8, 0.5] },
  zen_garden: { shape: 1, cols: [[0.9, 0.36, 0.22], [0.96, 0.6, 0.24], [0.8, 0.2, 0.16]], light: WARM, size: 0.9 },
  ink_landscape: { shape: 1, cols: [[0.8, 0.16, 0.16], [0.92, 0.42, 0.4], [0.98, 0.68, 0.66]], light: [1, 0.96, 0.86] },
  sea_chart: { shape: 6, cols: GOLD, light: WARM },
  gold_vault: { shape: 6, cols: GOLD, light: WARM, size: 1.4 },
  cafe: { shape: 5, cols: [[1, 0.62, 0.7], [0.98, 0.92, 0.8], [0.6, 0.84, 0.74]], light: WARM, size: 0.75 },
  storm: { shape: 7, cols: [[0.4, 0.66, 1], [0.8, 0.92, 1], [0.6, 0.5, 1]], light: [0.6, 0.76, 1], size: 1.3, bolts: true },
  volcano: { shape: 7, cols: [[1, 0.42, 0.08], [1, 0.7, 0.25], [1, 0.22, 0.05]], light: [1, 0.55, 0.25], size: 1.2 },
  felt: foil([0.5, 0.86, 0.6]), felt_blue: foil([0.5, 0.72, 1]), felt_purple: foil([0.8, 0.6, 1]), felt_red: foil([1, 0.5, 0.46]), felt_sand: foil([1, 0.96, 0.86]), navy: { shape: 6, cols: [[0.86, 0.9, 1], [1, 0.84, 0.5], [0.66, 0.74, 0.92]], light: [0.8, 0.88, 1], size: 0.8 },
  wood_oak: { shape: 2, cols: [[0.86, 0.58, 0.2], [0.78, 0.36, 0.12], [0.6, 0.56, 0.18]], light: WARM }, wood_walnut: { shape: 2, cols: [[0.72, 0.34, 0.12], [0.86, 0.56, 0.2], [0.5, 0.2, 0.1]], light: WARM },
  leather_brown: foil([0.9, 0.62, 0.36]), leather_black: { shape: 6, cols: [[0.86, 0.9, 0.96], [0.7, 0.76, 0.86], [1, 1, 1]], light: [0.82, 0.9, 1], size: 0.8 },
  marble: foil([1, 0.97, 0.9]), silver_plate: { shape: 6, cols: [[0.86, 0.9, 0.96], [1, 1, 1], [0.68, 0.76, 0.88]], light: [0.84, 0.92, 1], size: 0.8 },
  neon: { shape: 7, cols: [[0.1, 0.9, 1], [1, 0.2, 0.7], [0.6, 0.5, 1]], light: [0.5, 0.7, 1] },
};
/** How much of the light a place can take before its bright parts burn out (1 where the ground is dark). */
const TAKES: Record<string, number> = { sakura: 0.42, volcano: 0.6, gold_table: 0.35, storm: 0.36, ice: 0.4, christmas: 0.5, desert: 0.45, zen_garden: 0.42, ink_landscape: 0.15, cafe: 0.4, ocean: 0.28, marble: 0.35, silver_plate: 0.5, felt_sand: 0.5, meadow: 0.6, flower_field: 0.6, sea_chart: 0.28, wood_oak: 0.6 };
/** By board id, with or without the lab's ".r3"; the lab's held boards share plain gold. */
export const matterOf = (id: string): Matter => MATTER[id.replace(/^board\./, "").replace(/\.r3$/, "")] ?? foil([1, 0.95, 0.85]);

/** Lightning that a hand calls down on the storm's floor: up to seven strokes, one after another, each with its own way across. Added over the picture. */
const BOLT_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${ARC}
in vec2 vUv; out vec4 o; uniform float uA, uAge, uSeed; uniform int uFig;
void main(){
  vec2 p = vUv * vec2(uA, 1.), C = vec2(uA * .5, .5); vec3 c = vec3(0.); int n = uFig == 1 ? 4 : uFig == 2 ? 6 : uFig == 5 ? 7 : 5;                // at most three strokes a second: nothing here may flicker
  for (int k = 0; k < n; k++) {
    float i = float(k), h = hash11(i * 3.7 + uSeed), at_ = uFig == 5 ? i * .34 : uFig == 4 ? (k < 3 ? .05 * i : .42 + .05 * i) : i * .34, u = uAge - at_; if (u < 0. || u > .95) continue;
    vec2 a, b; float s = i * 5.3 + uSeed;
    if (uFig <= 2) { float m = uFig == 1 ? 4. : 3., x = mod(i, m) / m, y = uFig == 1 ? 0. : i < 3. ? .14 : -.14; a = vec2(uA * x, .24 + .56 * x + y); b = vec2(uA * (x + 1. / m), .24 + .56 * (x + 1. / m) + y); }
    else if (uFig == 3) { float x = uA * (.14 + .18 * i); a = vec2(x, -.05); b = vec2(x + (h - .5) * .3, .72 + .2 * h); }
    else if (uFig == 4) { vec2 t = k < 3 ? vec2(uA * .28, .5) + .16 * vec2(cos(i * 2.094 + 1.57), sin(i * 2.094 + 1.57)) : vec2(uA * .74 + (i - 3.5) * .3, .5); a = t + vec2((h - .5) * .5, .85); b = t; }
    else { float g = 6.28318 * (i * .382 + uSeed * .1); a = C + vec2(cos(g) * uA * .56, sin(g) * .62); b = C + vec2(cos(g), sin(g)) * .10; }
    float grow = smoothstep(0., .07, u), z = grow * (exp(-u * 4.2) + .16 * step(.22, u) * exp(-(u - .22) * 6.)); vec2 e = p - b;
    c += z * (vec3(.62, .76, 1.) * arc(p, a, b, s) + vec3(.05, .10, .32) * exp(-dot(e, e) * 34.));
  }
  o = vec4(c, 0.);
}`;

type Burst = { x: number; y: number; t: number; fig: number; n: number; pow: number; seed: number; life: number };
/** Figures: 0 a landing, 1 small straight, 2 straight, 3 upper bonus, 4 full house, 5 yacht or win. `n` pieces on the best tier. */
export const FIGURE: Record<Big, { fig: number; n: number; life: number }> = {
  small: { fig: 1, n: 70, life: 2.4 }, straight: { fig: 2, n: 130, life: 3 }, bonus: { fig: 3, n: 110, life: 3.2 }, full: { fig: 4, n: 125, life: 3 }, yacht: { fig: 5, n: 280, life: 5.2 }, win: { fig: 5, n: 280, life: 5.2 },
};
const LANDING = { n: 12, life: 1.3 }, MOST = 6;

const VS = `#version 300 es
precision highp float;
${GLSL_COMMON}
uniform float uA, uAge, uSeed, uPow, uN, uPx, uSize, uShade, uHalf, uLife; uniform vec2 uAt, uRes; uniform int uFig;
uniform vec3 uC0, uC1, uC2; out vec2 vQ; out vec3 vC; out vec3 vK; out float vH;
void main(){
  float id = float(gl_InstanceID), a = hash11(id * 1.31 + uSeed), b = hash11(id * 2.17 + uSeed + 3.), c = hash11(id * 3.73 + uSeed + 7.), d = hash11(id * 5.11 + uSeed + 11.);
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1., p, go = vec2(0., 1.); float z = 0., t = uAge, born = 0., live = uLife;
  if (uFig == 0) {                                       // a ring of pieces hops away from the die and lies still
    float g = 6.2832 * a, R = (.05 + .13 * b) * uPow; go = vec2(cos(g), sin(g)); live *= .7 + .3 * c;
    p = uAt + go * (uHalf * .9 + R * (1. - exp(-4.5 * t))); z = max(0., (.34 + .3 * d) * uPow * t - 1.05 * t * t);
  } else if (uFig <= 2) {                                // a run: one after another across the tray, rising to the far corner
    float w = uFig == 1 ? .15 : .30, T = uFig == 1 ? 1.35 : 1.5; born = a * (uFig == 1 ? .7 : 1.1); t -= born; float u = t / T; u = u * (1.25 - .25 * u); float x = mix(-.12, uA + .12, u);
    float mid = mix(.24, .80, x / uA); go = normalize(vec2(uA, .56)); p = vec2(x, mid + (b - .5) * 2. * w * (.6 + .4 * sin(x * 4. + c * 6.)) + .03 * sin(t * 7. + d * 6.)); z = .05 + .05 * c; live = T + .1;
  } else if (uFig == 3) {                                // up from the near edge on both sides
    born = b * .9; t -= born; float side = step(.5, a) * 2. - 1., up = 1. - exp(-1.7 * t); p = vec2(uA * .5 + side * uA * (.20 + .30 * c), -.08 + (.45 + .6 * d) * up) + vec2(.04 * sin(t * 3. + a * 20.), 0.); z = .08 * up; live = 2.2;
  } else if (uFig == 4) {                                // three and two: five blooms in two groups, one after another
    int k = gl_InstanceID % 5; vec2 m = k < 3 ? vec2(uA * .28, .52) + .17 * vec2(cos(float(k) * 2.094 + 1.57), sin(float(k) * 2.094 + 1.57)) : vec2(uA * .74 + (float(k) - 3.5) * .30, .52); born = float(k) * .16; t -= born;
    float g = 6.2832 * a, R = .05 + .20 * sqrt(b); go = vec2(cos(g), sin(g)); p = m + go * R * (1. - exp(-3.6 * t)); z = max(0., (.42 + .35 * d) * t - .85 * t * t); live = 2.2;
  } else if (gl_InstanceID % 3 == 0) {                   // the great one: a wide bloom from the middle …
    float g = 6.2832 * a, R = (.15 + .75 * sqrt(b)); go = vec2(cos(g), sin(g)); p = vec2(uA * .5, .5) + go * vec2(max(1., uA * .62), .75) * R * (1. - exp(-2.4 * t)); z = max(0., (.7 + .4 * d) * t - .72 * t * t); live = 3.4;
  } else {                                               // … and then it rains down over the whole place and stays a while
    born = .35 + 2.1 * a; t -= born; float T = 1.1 + .5 * c, h = max(0., 1. - t / T); p = vec2(b * 1.04 - .02, d * 1.04 - .02) * vec2(uA, 1.) + vec2(.06 * sin(t * 3. + a * 30.), .02 * cos(t * 2.3 + c * 9.)) * h; z = .75 * h; live = uLife - born;
  }
  float in_ = step(0., t) * smoothstep(0., .10, t), out_ = 1. - smoothstep(live * .72, live, t), air = smoothstep(.0, .05, z);
#if SHAPE == 3
  z += .10 * t; p += vec2(.018 * sin(t * 5. + a * 30.), 0.);                       // bubbles go on rising
#endif
  float s = uSize * (.65 + .7 * c) * (1. + .55 * z), turn = a * 40. + (uFig == 0 ? 5. : 2.6) * (b - .5) * (t - .25 * (1. - air) * t), flip = cos(c * 30. + (3. + 4. * d) * t * air), tilt = .30 + .70 * abs(mix(.92, flip, air));
#if SHAPE == 3 || SHAPE == 7
  tilt = 1.; turn = 0.;
#endif
  vQ = q; vec2 e = q * vec2(1., tilt); e = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * e;
  vC = b < .45 ? uC0 : b < .8 ? uC1 : uC2; vK = vec3(in_ * out_, flip, air); vH = d;
  vec2 g = p + vec2(0., z * .55); if (uShade > .5) { g = p + vec2(.35, -.45) * z * .5 + vec2(.004, -.005); vK.x *= .30 / (1. + 5. * z); s *= 1. + z; }
  gl_Position = vec4(g.x / uA * 2. - 1. + e.x * s * 2. / uA, g.y * 2. - 1. + e.y * s * 2., 0., 1.); if (vK.x < .004) gl_Position = vec4(9.);
}`;
const FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec2 vQ; in vec3 vC; in vec3 vK; in float vH; out vec4 o; uniform float uShade;
void main(){
  vec2 q = vQ; float r = length(q), a = 0., px = fwidth(q.x) * 1.2; vec3 c = vC * vC, add = vec3(0.); float face = abs(vK.y), lit = mix(.82, .50 + .55 * face, vK.z);
#if SHAPE == 1
  float v = q.y * .5 + .5, w = .60 * pow(max(0., sin(3.1416 * pow(clamp(v, 0., 1.), .72))), .62) * (1. - .30 * smoothstep(.86, 1., v) * smoothstep(.22, 0., abs(q.x)));   // narrow at the foot, notched at the tip
  a = smoothstep(px, -px, abs(q.x) - w) * step(abs(v - .5), .5); float rib = exp(-q.x * q.x * 60.) * .16, side = q.x / max(w, .05);
  c *= 1.35 * mix(.66, 1.10, smoothstep(0., .55, v)) * (1. - rib) * (lit + .16 * side) * (.92 + .10 * sin(side * 9.)); c += .10 * smoothstep(.5, 1., v);
#elif SHAPE == 2
  float v = q.y * .5 + .5, w = .42 * sin(3.1416 * pow(clamp(v, 0., 1.), .8)) * (1. + .10 * sin(v * 44.)); a = smoothstep(px, -px, abs(q.x) - w) * step(abs(v - .5), .5);
  float mid_ = smoothstep(.05, .0, abs(q.x)), veins = smoothstep(.10, .0, abs(fract(v * 7. - abs(q.x) * 1.8) - .5) - .02) * .35; c *= 1.3 * (lit + .14 * sign(q.x)) * (1. - .30 * mid_ - .25 * veins);
#elif SHAPE == 3
  float rim = smoothstep(.60, .92, r) * smoothstep(1., .94, r); a = (rim * .55 + .05 * smoothstep(1., .9, r)); vec2 h = q - vec2(-.38, .42), l = q - vec2(.36, -.44); add = vec3(1.) * (exp(-dot(h, h) * 34.) * .95 + exp(-dot(l, l) * 26.) * .28);
#elif SHAPE == 4
  float g = atan(q.x, q.y), k = 1.0472; g = abs(mod(g + k * .5, k) - k * .5); vec2 u = r * vec2(cos(g), sin(g)); float w = .075; a = smoothstep(w, w * .4, u.y) * step(u.x, .96);
  for (int i = 0; i < 2; i++) { vec2 b = u - vec2(.34 + .27 * float(i), 0.); b = mat2(.5, -.866, .866, .5) * b; a = max(a, smoothstep(w * .8, w * .3, abs(b.y)) * step(0., b.x) * step(b.x, .32 - .10 * float(i))); } a = max(a, smoothstep(.17, .10, r)); c = mix(c, vec3(1.), .12) * (.8 + .4 * face); a *= .92;
#elif SHAPE == 6
  float coin = step(.45, vH); a = coin > .5 ? smoothstep(.86 + px, .86 - px, r) : smoothstep(px, -px, max(abs(q.x) * 1.5, abs(q.y)) - .84); float ridge = smoothstep(.62, .70, r) * coin, shine = pow(max(0., .5 + .5 * sin(vK.y * 3.1 + q.x * 1.3 - q.y * .9 + vH * 6.)), 5.);
  float edge = coin > .5 ? smoothstep(.70, .86, r) : smoothstep(.60, .84, max(abs(q.x) * 1.5, abs(q.y))), slope_ = clamp(.5 + dot(q, vec2(-.42, .55)) * (coin > .5 ? 1. - 1.6 * smoothstep(.56, .70, r) : 1.), 0., 1.), mark_ = coin * smoothstep(.34, .28, r) * .22;   // struck face, raised rim, thin dark edge
  c = c * (.22 + .60 * face * (.45 + .9 * slope_) + .30 * ridge + mark_) * (1. - .45 * edge * step(.82, max(r * coin, edge))) + vec3(1., .94, .80) * mix(c, vec3(1.), .4) * shine * .9;
#elif SHAPE == 7
  a = 0.; add = vC * (exp(-r * r * 5.) * .55 + exp(-r * r * 60.) * 1.3) * smoothstep(1., .7, r);
#elif SHAPE == 5
  vec2 d = abs(q) - vec2(.80, .42); float s_ = length(max(d, 0.)) + min(max(d.x, d.y), 0.) - .14; a = smoothstep(px, -px, s_); c *= .75 + .45 * clamp(.5 + q.y * .9, 0., 1.); c += .28 * smoothstep(.22, .0, abs(q.y - .22)) * smoothstep(.75, .55, abs(q.x));
#endif
  if (uShade > .5) { a *= vK.x; o = vec4(0., 0., 0., a); return; }
  o = vec4(sqrt(clamp(c, 0., 1.)) * a * vK.x + add * vK.x, a * vK.x);
}`;
/** The light of a hand, laid over the finished picture as (1 + light) × what is there: dark ground stays dark, and the picture itself holds still. */
const GLOW_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o; uniform float uA, uAge, uLife; uniform int uFig; uniform vec3 uLight;
float soft(float x, float w){ return exp(-x * x / (w * w)); }
void main(){
  vec2 p = vUv * vec2(uA, 1.); float t = uAge, k = smoothstep(0., .18, t) * (1. - smoothstep(uLife * .55, uLife, t)), l = 0.;
  if (uFig <= 2) { float x = (p.x + p.y * .35), T = uFig == 1 ? 1.35 : 1.5; l = soft(x - mix(-.3, uA + .8, t / T), uFig == 1 ? .24 : .40) * (uFig == 1 ? .55 : .95); }
  else if (uFig == 3) l = .75 * smoothstep(1.2 * min(1., t * 1.1) + .05, .0, vUv.y) + .25;
  else if (uFig == 4) { float b = smoothstep(.3, .75, t); l = .85 * soft(length((p - vec2(uA * .28, .52)) * vec2(1., 1.1)), .42) + .85 * b * soft(length((p - vec2(uA * .74, .52)) * vec2(1., 1.1)), .36); }
  else { float d = length((p - vec2(uA * .5, .5)) * vec2(1., 1.15)); l = 1.15 * soft(d - t * 1.5, .30) * exp(-t * .5) + .70 * smoothstep(t * 1.6, t * 1.6 - .5, d) * (.85 + .15 * sin(t * 2.2)); }
  o = vec4(uLight * l * k, 1.);
}`;

export class Feast {
  private live: Burst[] = []; private bits: Prog; private glow: Prog; private bolt: Prog | null = null; private seed = 1; private m: Matter; private takes: number;
  constructor(rt: Rt, vs: string, id: string) {
    this.m = matterOf(id); this.takes = TAKES[id.replace(/^board\.|\.r3$/g, "")] ?? 1;
    const as = (s: string) => s.replace("precision highp float;", `precision highp float;\n#define SHAPE ${this.m.shape}`);
    this.bits = new Prog(rt.gl, as(VS), as(FS), "world.feast"); this.glow = new Prog(rt.gl, vs, GLOW_FS, "world.glow");
    if (this.m.bolts) this.bolt = new Prog(rt.gl, vs, BOLT_FS, "world.bolt");
  }
  land(x: number, y: number, s: number) {
    if (s < 0.3) return;
    this.push({ x, y, t: 0, fig: 0, n: LANDING.n, pow: 0.55 + 0.6 * Math.min(1, s), seed: (this.seed = (this.seed * 7.13 + 3.7) % 97), life: LANDING.life });
  }
  /** The heaviest of the hands that came at once; a lighter one never cuts one that is playing. */
  hands(bigs: readonly Big[]) {
    const f = bigs.map((b) => FIGURE[b]).sort((a, b) => b.fig - a.fig)[0], now = this.live.find((b) => b.fig > 0);
    if (!f || (now && now.fig > f.fig && now.t < now.life * 0.5)) return;
    this.live = this.live.filter((b) => b.fig === 0);
    this.push({ x: 0, y: 0, t: 0, pow: 1, seed: (this.seed = (this.seed * 5.31 + 1.9) % 97), ...f });
  }
  private push(b: Burst) { this.live.push(b); if (this.live.length > MOST) this.live.splice(this.live.findIndex((x) => x.fig === 0), 1); }
  step(dt: number) { for (const b of this.live) b.t += dt; this.live = this.live.filter((b) => b.t < b.life); }
  clear() { this.live = []; }
  get playing() { return this.live.length; }
  /** Under the creatures: the light. */
  shine(rt: Rt, draw: () => void) {
    const b = this.live.find((x) => x.fig > 0), gl = rt.gl; if (!b) return;
    gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ONE);
    this.glow.use().f("uA", rt.A).f("uAge", b.t).f("uLife", b.life).i("uFig", b.fig).v3("uLight", ...(this.m.light.map((v) => v * this.takes) as Rgb)); draw();
    if (this.bolt && b.t < 3.1) { gl.blendFunc(gl.ONE, gl.ONE); this.bolt.use().f("uA", rt.A).f("uAge", b.t).f("uSeed", b.seed).i("uFig", b.fig); draw(); }
    gl.disable(gl.BLEND);
  }
  draw(rt: Rt, half: number) {
    if (!this.live.length) return;
    const gl = rt.gl, m = this.m, solid = m.shape !== 3 && m.shape !== 7;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(rt.vao);
    this.bits.use().f("uA", rt.A).f("uHalf", half).f("uSize", 0.029 * (m.size ?? 1)).v3("uC0", ...m.cols[0]).v3("uC1", ...m.cols[1]).v3("uC2", ...m.cols[2]);
    for (const shade of solid ? [1, 0] : [0]) for (const b of this.live) {
      if (shade && !b.fig && rt.q.detail < 3) continue;       // a small throw goes without its shadow on a modest device
      this.bits.f("uShade", shade).f("uAge", b.t).f("uSeed", b.seed).f("uPow", b.pow).f("uLife", b.life).v2("uAt", b.x, b.y).i("uFig", b.fig);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.max(6, Math.round(b.n * Math.max(0.45, rt.q.particles) * (b.fig ? Math.min(1.25, 0.6 + rt.A * 0.25) : 1))));
    }
    gl.bindVertexArray(null); gl.disable(gl.BLEND);
  }
  dispose() { this.bits.dispose(); this.glow.dispose(); this.bolt?.dispose(); this.live = []; }
}
