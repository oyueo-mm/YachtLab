import { FORCE } from "./force";
import type { Theme } from "./shader";

/**
 * What the two courts do at Lv.3 (D-1695). The stone never moves: a landing leaves light where the die came down, and every big hand has a scene of its own, played by
 * the light of the gate or the fire of the ring. Everything multiplies the stone that is already there, so its grain and its gold show, and the flames alone are added.
 *
 * In heaven the day steps back for as long as a hand plays, or light on pale stone would not be seen.
 * uBigA: which hand (scenes/big.ts, 0 = none), its age in seconds, how much of it is left (1 to 0). `moment` gives what is added to the light on the stone (below 0: taken away) and adds the flames to `fire`.
 */
const TOOLS = /* glsl */ `
float force(float kind){ return kind < 1.5 ? FORCE[0] : kind < 2.5 ? FORCE[1] : kind < 3.5 ? FORCE[2] : kind < 4.5 ? FORCE[3] : kind < 5.5 ? FORCE[4] : FORCE[5]; }
float turn(vec2 u){ return fract(atan(u.x, u.y) / 6.28318 + .5); }   // way round from the far side of the gate, 0..1
float sweep(float at, float head, float tail){ float d = head - at; return smoothstep(0., .02, d) * mix(1., exp(-max(d, 0.) * 5.), tail); }   // lit once the head has passed
float flames(vec2 u, float h, float len, float seed){ if (h < -.2 || h > len) return 0.;   // tongues that lick outward from a rim; h: how far beyond it
  float n = vn(u * 6. + vec2(.7, .4) * (h * 2.2 - uT * 2.6) + seed) * .6 + vn(u * 15. + vec2(-.5, .8) * (h * 3.4 - uT * 4.2) + seed) * .4; return smoothstep(.36, 1.12, n + .46 - h / len * .82) * smoothstep(-.2, .02, h); }`;

const HEAVEN = /* glsl */ `
vec3 moment(vec2 G, float ground, inout vec3 fire){
  float kind = uBigA.x, age = uBigA.y, on = smoothstep(0., .22, age) * smoothstep(0., .40, uBigA.z) * force(kind); if (kind < .5 || on <= 0.) return vec3(0.);
  vec2 d = G - vec2(0., EZ); float r = length(d); vec2 u = d / max(r, .02); float at = turn(u), inside = smoothstep(RF + .1, RF - .3, length(G - vec2(0., CZ)));
  float rim = exp(-abs(r - ER) * 3.2), ray = pow(.5 + .5 * cos(atan(d.y, d.x) * 16.), 5.), seam = exp(-abs(G.x) * 3.2) * inside; vec3 gold = vec3(1.55, 1.02, .42), l = vec3(0.);
  if (kind < 1.5){   // small straight: four rays of the sun wake one after the other
    for (int i = 0; i < 4; i++){ float t = age - .20 * float(i), a = -.72 + .48 * float(i), w = acos(clamp(dot(u, vec2(sin(a), cos(a))), -1., 1.)); l += gold * exp(-w * w * 90.) * smoothstep(0., .16, t) * smoothstep(.2, 1., r) * 1.9; }
    l += gold * rim * .5;
  } else if (kind < 2.5){   // large straight: the light runs once round the whole gate and leaves it burning
    float head = age / 1.15, s = sweep(at, head, .55); l += gold * (rim * 2.6 + ray * .9 * inside) * s + gold * 2.6 * exp(-abs(at - head) * 26.) * inside * smoothstep(.3, 2., r);
    l += gold * (rim * 1.4 + ray * .6 * inside) * smoothstep(1.1, 1.4, age);
  } else if (kind < 3.5){   // bonus: gold rises along the seam and fills the sun
    float up = smoothstep(0., .9, age) * (ER + 1.2); l += gold * seam * 2.8 * smoothstep(up, up - .8, abs(d.y)) + gold * (.55 + 1.1 * ray) * inside * smoothstep(up * .9, up * .9 - 1.6, r) * smoothstep(.5, 1.1, age);
  } else if (kind < 4.5){   // full house: one leaf of the door, then the other
    float first = smoothstep(.0, .25, age) * smoothstep(.12, -.12, G.x), second = smoothstep(.65, .90, age) * smoothstep(-.12, .12, G.x); l += gold * (first + second) * inside * (.75 + 1.2 * ray + 1.3 * rim) + gold * seam * 2.4 * smoothstep(1., 1.3, age);
  } else {   // yacht, win: the gate opens; five great beams (a win: twelve) stand in it and turn slowly
    float open = smoothstep(.10, .75, age), n = kind < 5.5 ? 5. : 12., b = pow(.5 + .5 * cos(atan(d.y, d.x) * n + 1.5708 * (n < 6. ? 1. : 0.) + (age - .5) * .55), n < 6. ? 10. : 5.); float reach = smoothstep(open * 9., open * 9. - 2.5, r);
    l += gold * (b * 3.4 + .16) * reach + gold * (seam * 3. + rim * 1.6) * open; fire += vec3(1.30, .92, .46) * (b * .30 * reach + exp(-abs(G.x) * 7.) * inside * .9 * open + exp(-r * 1.1) * .22 * open);
  }
  float day = kind < 1.5 ? .50 : kind < 4.5 ? .38 : .26;   // what is left of the daylight
  return mix(vec3(1.), vec3(day * .92, day * .90, day * 1.25), on) - 1. + l * on * mix(.35, 1., ground); }`;

const HELL = /* glsl */ `
vec3 moment(vec2 G, float ground, inout vec3 fire){
  float kind = uBigA.x, age = uBigA.y, on = smoothstep(0., .22, age) * smoothstep(0., .40, uBigA.z) * force(kind); if (kind < .5 || on <= 0.) return vec3(0.);
  vec2 d = G - vec2(0., EZ); float r = length(d), h = r - ER, near = exp(-abs(h) * 1.5); vec2 u = d / max(r, .02); float at = turn(u); vec3 red = vec3(3.2, .62, .14) * FLARE, l = vec3(0.); float f = 0.;
  if (kind < 1.5){   // small straight: fire takes two thirds of the ring
    float s = sweep(at, min(age / .9, .67), .25) * smoothstep(0., .02, at); f = flames(u, h, .55, 3.) * s; l = red * near * s * .9;
  } else if (kind < 2.5){   // large straight: fire runs all the way round and the ring stands in flames
    float s = sweep(at, age / 1.0, .15); f = flames(u, h, .62 + .38 * smoothstep(.9, 1.3, age), 3.) * s; l = red * near * s * 1.3 + red * 1.6 * exp(-abs(at - age) * 24.) * near;
  } else if (kind < 3.5){   // bonus: the heat leaves the ring and stays in the joints of the whole floor
    float up = smoothstep(0., 1.1, age) * 7.; l = red * (.95 * smoothstep(up, up - 2.5, r) + near * .8); f = flames(u, h, .55, 5.) * .8;
  } else if (kind < 4.5){   // full house: the ring burns, then a second one round it
    float o = r - ER * 1.62, second = smoothstep(.45, .80, age); f = max(flames(u, h, .48, 3.), flames(u, o, .52, 11.) * second); l = red * (near + exp(-abs(o) * 1.6) * second) * 1.1;
  } else {   // yacht, win: five tongues (a win: a whole crown) burst from the ring and the ward stands in their light
    float open = smoothstep(.05, .55, age), n = pow(.5 + .5 * cos(atan(d.y, d.x) * 5. + 1.5708), 2.5), len = kind < 5.5 ? .5 + 2.3 * n : 1.6; f = flames(u, h, len * open + .05, 7.); f = max(f, flames(u, -h, .9 * open + .05, 9.) * .8);
    l = red * (near * 1.6 + .75 * exp(-r * .16)) * open; }
  fire += mix(vec3(1.7, .15, .012), vec3(3.0, 1.0, .13), smoothstep(.35, .95, f)) * smoothstep(0., .5, f) * on * (.35 + .65 * ground); return l * on * mix(.5, 1., ground); }`;

export const momentGlsl = (theme: Theme) => TOOLS.replace(/FORCE\[(\d)\]/g, (_, i) => FORCE[theme][+i].toFixed(2)) + (theme === "heaven" ? HEAVEN : HELL);

/**
 * What flies off: small sparks from a landing (heaven: gold dust, hell: embers) and the shower of a big hand (heaven: feathers and gold, hell: embers). One point each,
 * placed by its seed on a path up and outward; the board is drawn under the dice, so nothing covers a pip.
 * uFrom: where, in tray lengths of a die edge; uKind: 0 landing, 1 shower; uN: how far they get.
 */
export const FLY_VS = `#version 300 es
layout(location = 0) in vec4 seed;
uniform vec2 uFrom, uSize; uniform float uAge, uKind, uPow, uPx, uRing; out float vA; out float vK; flat out float vTurn; flat out float vFeather;
void main(){ float a = seed.x * 6.28318, life = uKind < .5 ? .45 + .45 * seed.y : 1.5 + 1.9 * seed.y, t = uAge - (uKind < .5 ? 0. : seed.z * .7), k = clamp(t / life, 0., 1.);
  vec2 way = vec2(cos(a), sin(a)); float go = 1. - pow(1. - k, 2.4);
  vec2 p = uFrom + way * (uRing + (uKind < .5 ? .45 + 1.1 * seed.w : .6 + 4.6 * seed.w) * go * uPow); p.y += (uKind < .5 ? .5 : .9) * k * k; p.x += uKind * .16 * sin(t * (2. + 2. * seed.y) + seed.w * 20.);
  vFeather = uKind > .5 && FEATHERS && fract(seed.w * 7.3) < .34 ? 1. : 0.; vTurn = seed.w * 6.28 + t * (1. + 2. * seed.y) * (seed.z < .5 ? -1. : 1.); vK = k;
  vA = t < 0. || k >= 1. ? 0. : smoothstep(0., .08, k) * (1. - smoothstep(.55, 1., k)); gl_Position = vec4(p.x / uSize.x * 2. - 1., 1. - p.y / uSize.y * 2., 0., 1.);
  gl_PointSize = uPx * (vFeather > .5 ? .46 + .20 * seed.y : uKind < .5 ? .045 + .05 * seed.z : .05 + .085 * seed.z * seed.z); }`;
export const FLY_FS = `#version 300 es
precision mediump float;
in float vA; in float vK; flat in float vTurn; flat in float vFeather; out vec4 o;
void main(){ vec2 q = (gl_PointCoord - .5) * 2.; float d = length(q);
  if (vFeather > .5){ float c = cos(vTurn), s = sin(vTurn); q = mat2(c, -s, s, c) * q; q.y += q.x * q.x * .22; float w = .33 * sqrt(max(0., 1. - q.x * q.x)) * (1. - .35 * q.x), e = smoothstep(w, w - .10, abs(q.y)) * step(abs(q.x), .96); if (e < .01) discard;
    vec3 f = mix(vec3(1., .97, .90), vec3(.93, .80, .62), smoothstep(-.1, .9, q.y / max(w, .02))) * (1. - .22 * smoothstep(.05, .0, abs(q.y))); float a = e * vA * .95; o = vec4(f * a, a); return; }
  float g = pow(max(1. - d, 0.), 1.4) * vA; o = vec4(mix(HOT, COOL, vK) * g, g * .25); }`;
const HOT: Record<Theme, string> = { heaven: "const vec3 HOT = vec3(1.7, 1.45, .95), COOL = vec3(1.3, .82, .25);", hell: "const vec3 HOT = vec3(1.9, 1.15, .45), COOL = vec3(1.5, .22, .03);" };
export const flyVs = (theme: Theme) => FLY_VS.replace("FEATHERS", theme === "heaven" ? "true" : "false");
export const flyFs = (theme: Theme) => FLY_FS.replace("precision mediump float;", `precision mediump float;\n${HOT[theme]}`);
