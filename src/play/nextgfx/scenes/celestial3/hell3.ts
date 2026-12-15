import { DRAW_HEAD, UPDATE_HEAD } from "../sim";
import { celScene } from "../celestial/base";
import { glslVec3 } from "../celestial/layout";
import { HELL3, HZ3 } from "./layout3";

/**
 * 지옥 3차 개선안 (CELESTIAL-INFERNAL-4, admin-lab comparison; the product board "지옥" is unchanged).
 *
 * One continuous volcanic landscape instead of a fortress on a cliff: the board is the near part of a basalt plain that runs in true perspective to the horizon.
 * The plain is made of plates of dark rock with bevelled, rough surfaces; the cracks between them are molten (a crust floats on the lava and the rock next to it is warmed
 * by it), and bigger pools open out toward the horizon. Beyond the plain three mountain ranges and a volcano stand in the same red air (the farther, the more washed with
 * smoke), the volcano breathes a column of smoke that is lit from below, ash clouds cover the sky, heat shimmers over the horizon. Lava is the light of the scene: it warms the
 * plates, the ranges and the smoke from underneath; nothing is outlined.
 *  - Direction A "용암 협곡": balanced. B "분화구": more lava, a hotter sky. C "잿빛 연기": little lava, heavy smoke and ash.
 *  - Lv.1 a finished still. Lv.2 the lava crawls and pulses, the smoke climbs, the air shimmers, embers rise. Lv.3 a landing heats the cracks around it (the heat spreads through
 *    the lava like warmth, not like a ring), shakes the ground's mirror of the heat haze and throws embers; a resting die is branded with a glow. Moments: small straight = an ember
 *    comet, straight = the volcano erupts, bonus = rings of heat run over the plain, full house = the ground opens in a line of light, yacht / win = a shockwave and a corona
 *    (win: gold).
 * Dice affinity (lab): devil dice (same collection) make the lava surge and throw more embers; angel dice (cross) cool the lava around them to gold, brighten the cracks and send up motes of light.
 * Field (RGBA16F): r heat, g wave height, b brand under a resting die, a wave velocity.
 * Mobile budget: the plain costs one cell lookup (9 hashes) and 4 low-octave noises; each range one 3-octave noise; the sky one 5-octave noise.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  vec4 l = texture(uS, vUv - vec2(uTexel.x, 0.)), r = texture(uS, vUv + vec2(uTexel.x, 0.));
  vec4 d = texture(uS, vUv - vec2(0., uTexel.y)), u = texture(uS, vUv + vec2(0., uTexel.y));
  float heat = c.r, h = c.g, br = c.b, v = c.a;
  v += (l.g + r.g + d.g + u.g - 4. * h) * .4;
  v *= .985;
  h = (h + v) * .9985;
  heat += ((l.r + r.r + d.r + u.r) * .25 - heat) * .2;
  heat *= .9962;
  br = max(0., br - .002);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float dd = dot(q, q);
    h += sa.w * exp(-dd * 2.2);
    heat = max(heat, sb.x * exp(-dd * .7));
    br = max(br, sb.y * exp(-dd * .9));
  }
  o = vec4(clamp(heat, 0., 1.2), clamp(h, -1., 1.), clamp(br, 0., 1.), clamp(v, -1., 1.));
}`;

const pick = (k: keyof (typeof HELL3.pal)[0]) => `pick3(${HELL3.pal.map((p) => glslVec3(p[k])).join(", ")})`;

const DRAW = `${DRAW_HEAD}
uniform float uAff;
const float PI = 3.14159265;
const float HZ = ${HZ3.toFixed(3)};
const float HY = .535;
float px;
int VI;
vec3 pick3(vec3 a, vec3 b, vec3 c){ return VI == 0 ? a : VI == 1 ? b : c; }
float pick3f(float a, float b, float c){ return VI == 0 ? a : VI == 1 ? b : c; }
float HW, lavaAmt, smokeAmt, glowAmt, gain;
vec3 cTop, cMid, cLow, cGlow, cRS, cRM, cRL, cLava, cCore, cSmoke, cAsh, cGold;
vec4 fld;
float gHeat, gSanct;                  // the heat at this pixel, and how much of it an angel die has turned to gold
float cov(float d){ return smoothstep(px, -px, d); }

// the distance to the second-nearest site minus the nearest: 0 on a cell edge; .y is the cell's own random number
vec2 vcell(vec2 p, float jit){
  vec2 n = floor(p), f = fract(p);
  float d1 = 8., d2 = 8.; vec2 id = vec2(0.);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + .5 + (hash22(n + g) - .5) * jit - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = n + g; } else if (d < d2) d2 = d;
  }
  return vec2(sqrt(d2) - sqrt(d1), hash21(id));
}
// molten rock by temperature t (0 crust, 1 the hottest core)
vec3 molten(float t){
  vec3 c = mix(vec3(.2, .02, .02), cLava, smoothstep(.0, .55, t));
  c = mix(c, cCore, smoothstep(.55, 1.05, t));
  return mix(c, mix(cGold, vec3(1., .96, .8), smoothstep(.6, 1.1, t)), gSanct);
}
vec3 smokeCol(float lit){ return mix(cSmoke * .7, mix(cSmoke, cLava, .55), lit); }

// ── the sky: the red of the horizon under a bruised dark, with ash clouds lit from below by the lava ──
vec3 skyAt(vec2 q, bool lite){
  float y = q.y;
  vec3 c = mix(cLow, cMid, smoothstep(HZ - .04, HZ + .3, y));
  c = mix(c, cTop, smoothstep(HZ + .22, 1.05, y));
  c += cGlow * exp(-(y - HZ) * 7.) * .35 * glowAmt;
  if (!lite) {
    vec2 p = vec2(q.x * 1.7 + uT * .01 * (1. + smokeAmt), y * 4.4);
    float n = fbm(p + fbm3(p * .6 + 3.) * .9);
    float a = smoothstep(.42, .72, n) * smoothstep(HZ - .03, HZ + .12, y) * (.55 + .35 * smokeAmt);
    float lit = smoothstep(HZ + .55, HZ, y) * (.35 + .65 * fbm3(p * 2.3 + 8.));
    c = mix(c, smokeCol(lit * glowAmt), a);
  }
  return c;
}

// ── a mountain range: a ridged skyline, a glow where the lava below warms the slope, thin lava streaks, washed with smoke by its distance ──
vec3 range(vec3 col, vec2 q, float base, float amp, float f, float seed, float depth, float streak){
  float x = q.x + seed * 3.1;
  float r = fbm3(vec2(x * f, seed));
  float ridge = 1. - abs(2. * fbm3(vec2(x * f * 1.7 + 4., seed + 2.)) - 1.);
  float h = base + amp * (.3 * r + .7 * pow(ridge, 1.3));
  if (q.y > h + px * 2.) return col;
  float t = clamp((h - q.y) / amp, 0., 1.);
  vec3 c = mix(cRM, cRS, smoothstep(.0, .7, t));
  c *= .75 + .5 * vnoise(vec2(x * f * 7., q.y * 40.));
  c += mix(cGlow, cLava, .4) * pow(1. - t, 3.) * .3 * glowAmt;                                  // the crest catches the glow from the other side of the range
  c += cGlow * smoothstep(.12, .0, q.y - HZ + .03) * .35 * glowAmt;              // the foot is lit by the lava plain in front of it
  float st = smoothstep(.62, .9, fbm3(vec2(x * f * 4. + 9., q.y * 14. + seed)));
  c = mix(c, molten(.55 + .4 * vnoise(vec2(x * f * 5., uT * .3))), st * streak * smoothstep(.0, .5, t) * lavaAmt * (1. - depth) * .9);
  c = mix(c, mix(cLow, cSmoke, .55) * .85, depth);
  return mix(col, c, cov(q.y - h));
}

// ── the volcano: a concave cone, a glowing mouth, a column of smoke climbing from it and bending in the wind ──
vec3 volcano(vec3 col, vec2 q, float cx, float hgt, float wd, float depth, float eruption){
  float dx = abs(q.x - cx) / wd;
  float top = HZ + hgt * pow(max(1. - dx, 0.), 1.55) * (1. + .05 * vnoise(vec2(q.x * 30., 1.)));
  float mouth = HZ + hgt;
  // the plume above the mouth
  float pyy = q.y - mouth;
  if (pyy > -.01 && pyy < .75) {
    float sway = sin(pyy * 3. + uT * .12) * .03 * pyy + pyy * pyy * .18;
    float wp = (.03 + .16 * pyy + .06 * eruption) * (1. + .3 * smokeAmt);
    float n = fbm3(vec2((q.x - cx - sway) / wp * .9, pyy * 3.4 - uT * (.16 + .3 * eruption)));
    float a = smoothstep(.3, .6, n) * smoothstep(wp * 1.7, wp * .2, abs(q.x - cx - sway)) * smoothstep(-.01, .02, pyy) * smoothstep(.75, .3, pyy) * (.75 + .3 * smokeAmt);
    vec3 pc = smokeCol(exp(-pyy * 7.) * (1. + eruption * 1.5) * glowAmt + .1 * n);
    pc = mix(pc, mix(cLow, cSmoke, .5), depth * .6);
    col = mix(col, pc, a);
  }
  col += mix(cGlow, cLava, .5) * exp(-length((q - vec2(cx, mouth)) * vec2(1., 1.6)) * 9.) * (.32 + .5 * eruption) * glowAmt * (1. - depth * .3);   // the mouth lights the smoke and the air around it
  if (q.y > top + px * 2.) return col;
  float t = clamp((top - q.y) / hgt, 0., 1.);
  vec3 c = mix(cRM, cRS, smoothstep(.0, .6, t)) * (.7 + .5 * vnoise(vec2(q.x * 36., q.y * 60.)));
  float side = clamp((q.x - cx) / wd, -1., 1.);
  c += cLava * .16 * (1. - t) * glowAmt;
  float rv = smoothstep(.66, .92, fbm3(vec2((q.x - cx) * 40., q.y * 10.) + 5.)) * smoothstep(.1, .5, t) * (1. - smoothstep(.65, 1., abs(side)));
  c = mix(c, molten(.6 + .4 * vnoise(vec2(q.x * 30., uT * .4 + q.y * 20.)) + eruption * .4), rv * (.55 + .6 * lavaAmt + eruption));
  c += molten(.95) * smoothstep(.03, .0, mouth - q.y) * smoothstep(.12, .0, dx) * (.9 + eruption);
  c = mix(c, mix(cLow, cSmoke, .55) * .85, depth);
  return mix(col, c, cov(q.y - top));
}

// ── the plain: plates of dark rock with molten seams; one perspective from the dice to the horizon ──
vec3 ground(vec2 q, out float seam){
  float z = 1. / (HY - q.y);
  vec2 P = vec2(q.x * z * 1.1, z * 2.2);
  float aa = max(fwidth(P.x), fwidth(P.y)) * 1.2;
  float fog = 1. - exp(-(z - 1.9) * .08);
  vec2 vc = vcell(P, .85);
  float gap = vc.x, rnd = vc.y;
  float rough = fbm3(P * 4.5 + rnd * 9.);
  float bevel = smoothstep(.0, .26, gap);
  vec3 plate = mix(cRS, cRM, bevel * .65 + rough * .55);
  plate = mix(plate, cRL, smoothstep(.55, .92, rough + (rnd - .5) * .35) * .3 * bevel);
  plate *= .85 + .3 * vnoise(P * 11.);
  // the seams: patchy so that some plates sit alone; molten where the pattern says, with a floating crust that cracks open
  float pat = smoothstep(.3, .52, fbm3(P * .32 + 11.) + lavaAmt * .17 - .1);
  float hot = gHeat * gain;
  float w = (.05 + .05 * lavaAmt + hot * .07);
  float s = smoothstep(w + aa, w * .35, gap) * clamp(pat + hot * .6, 0., 1.) * (1. - fog * .45);
  // pools open out toward the horizon
  float pool = smoothstep(.58, .68, fbm3(P * .11 + vec2(3., 7.)) + .05 * lavaAmt * z * .2 + (lavaAmt - 1.) * .06) * smoothstep(3.5, 9., z);
  s = max(s, pool);
  float crust = smoothstep(.42, .64, fbm3(P * 2.3 + vec2(0., uT * .12) + rnd * 4.));
  float temp = (1. - crust * .72) * (.62 + .38 * vnoise(P * 3. + uT * .5)) + hot * .5;
  vec3 lv = molten(clamp(temp * (1. + .22 * sin(uT * .8 + rnd * 6.)), 0., 1.2));
  // the plates next to a seam are lit by it
  float warm = exp(-gap * 6.) * pat * lavaAmt;
  plate += cLava * warm * .5 * (.5 + .5 * rough) + cLava * pool * .1;
  plate += mix(cGlow, cLow, .4) * smoothstep(.0, .5, q.y) * .06 * glowAmt;
  seam = s;
  vec3 c = mix(plate, lv, s);
  // distance: the smoke of the air takes the plain, the lava stays bright through it
  vec3 air = mix(cLow, cSmoke, .45) * (.75 + .5 * glowAmt * .4);
  c = mix(c, air, fog * (1. - s * .4));
  return c;
}

vec3 embers(vec3 col, vec2 q){
  vec2 cs = vec2(.06);
  vec2 cid = floor(vec2(q.x + uA * .5, q.y) / cs);
  float hh = hash21(cid);
  vec4 lf = texture(uS, vec2((cid.x + .5) * cs.x / uA, clamp((cid.y + .5) * cs.y, 0., 1.)));
  float lim = .93 - .1 * lavaAmt * .5 - lf.r * .3 - (uAff > 1.5 ? .04 : 0.);
  if (hh < lim) return col;
  vec2 c = (cid + .2 + .6 * hash22(cid + 3.)) * cs - vec2(uA * .5, 0.);
  float rise = fract(uT * (.03 + .02 * hh) + hh * 9.);
  c.y += rise * .06 - .02; c.x += sin(uT * 1.1 + hh * 30.) * .012 + rise * .02;
  float tw = .55 + .45 * sin(uT * 5. + hh * 60.);
  float nearLava = smoothstep(.6, .0, q.y - .1);
  vec3 ec = mix(molten(.9), cGold, gSanct);
  return col + ec * smoothstep(.0045, .0, length(q - c)) * tw * (1. - rise) * (.4 + .6 * nearLava);
}

vec3 bigFx(vec3 col, vec2 q, float k, float age, float kind, float vcx){
  float zq = 1. / (HY - min(q.y, HZ - .001));
  vec2 gp = vec2(q.x * zq * 1.1, zq * 2.2);
  if (kind < 1.5) {                       // a comet of embers crossing the sky
    float x = (age / 2. - .1) * (uA + .8) - uA * .5 - .4;
    float y = .72 - .05 * sin(age * 1.5);
    float dd = length(q - vec2(x, y));
    col += molten(1.) * exp(-dd * 160.) * k + molten(.7) * exp(-pow((q.y - y - (x - q.x) * .02) / .006, 2.)) * step(q.x, x) * smoothstep(.5, .0, x - q.x) * k * .8;
  } else if (kind < 2.5) {                // straight: the volcano erupts (see the eruption term of the volcano) with streaks of lava thrown up
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float t = age * .9 - fi * .08;
      if (t < 0. || t > 1.4) continue;
      float a = (fi - 2.5) * .22;
      vec2 pp = vec2(vcx + sin(a) * t * .26, HZ + .14 + cos(a) * t * .5 - t * t * .42);
      col += molten(.9) * exp(-length(q - pp) * 170.) * k * smoothstep(1.4, .5, t);
    }
  } else if (kind < 3.5) {                // bonus: rings of heat run over the plain
    for (int i = 0; i < 3; i++) {
      float t = age * 1.6 - float(i) * .45;
      float rr = length(vec2(gp.x, gp.y - 5.));
      col += molten(.8) * exp(-pow((rr - t * 3.4) / .22, 2.)) * step(q.y, HZ) * smoothstep(1.9, .0, t) * step(0., t) * k * .5;
    }
  } else if (kind < 4.5) {                // full house: the ground opens in a line of light across the plain
    float openL = smoothstep(0., .6, age) * k;
    float lx = gp.y - (6. + sin(gp.x * 1.3) * .9);
    col += mix(molten(1.), vec3(1., .9, .7), .5) * exp(-pow(lx / (.14 + .14 * openL), 2.)) * step(q.y, HZ) * openL * .85;
    col += molten(.9) * exp(-pow((q.x - vcx * .3) / .08, 2.)) * smoothstep(HZ, .95, q.y) * openL * .35 * step(HZ, q.y);
  } else {                                // yacht and win: a shockwave over the plain and a corona over the volcano
    float rr = length(vec2(gp.x, gp.y - 6.));
    vec3 ring = kind > 5.5 ? mix(cGold, vec3(1.), .4) : molten(1.);
    col += ring * exp(-pow((rr - age * 5.) / .35, 2.)) * step(q.y, HZ) * smoothstep(1.8, .1, age) * k * .75;
    col += ring * exp(-length(q - vec2(vcx, HZ + .12)) * 4.) * smoothstep(0., .5, age) * smoothstep(2.4, .6, age) * k * .35;
  }
  return col;
}

void main(){
  px = max(fwidth(vUv.y) * 1.1, 1e-4);
  VI = int(uVar + .5);
  HW = max(uA * .5, .8);
  lavaAmt = pick3f(${HELL3.lava.map((v) => v.toFixed(2)).join(", ")});
  smokeAmt = pick3f(${HELL3.smoke.map((v) => v.toFixed(2)).join(", ")});
  glowAmt = pick3f(${HELL3.glow.map((v) => v.toFixed(2)).join(", ")});
  cTop = ${pick("top")}; cMid = ${pick("mid")}; cLow = ${pick("low")}; cGlow = ${pick("glow")}; cRS = ${pick("rockS")}; cRM = ${pick("rockM")}; cRL = ${pick("rockL")};
  cLava = ${pick("lava")}; cCore = ${pick("core")}; cSmoke = ${pick("smoke")}; cAsh = ${pick("ash")}; cGold = ${pick("gold")};
  vec2 q = vec2((vUv.x - .5) * uA, vUv.y);
  fld = texture(uS, vUv);
  gain = uAff > 1.5 ? 1.5 : 1.;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).g - texture(uS, vUv - vec2(uTexel.x, 0.)).g, texture(uS, vUv + vec2(0., uTexel.y)).g - texture(uS, vUv - vec2(0., uTexel.y)).g);
  float bk = uBig > 0. ? uBigKind : 0.;
  float eruption = abs(bk - 2.) < .5 ? smoothstep(0., .8, uBigAge) * smoothstep(3.2, 1.2, uBigAge) * uBig : 0.;
  gHeat = clamp(fld.r + fld.b * .5, 0., 1.2);
  gSanct = uAff > .5 && uAff < 1.5 ? smoothstep(.12, .6, gHeat) : 0.;
  float vcx = .42 * HW;
  vec3 col;
  if (q.y >= HZ - .004) {
    // the heat haze: the air above the plain wobbles, strongest at the horizon and where the dice have heated it
    float shimmer = exp(-(q.y - HZ) * 14.) * (.0012 + .0016 * gHeat);
    vec2 qd = q + vec2(sin(q.y * 150. + uT * 2.5) * shimmer, 0.) + grad * .08;
    col = skyAt(qd, false);
    col = range(col, qd, HZ + .02, .17, 1.7, 2.3, .78, 0.);
    col = volcano(col, qd, vcx, .25, .36 * HW, .5, eruption);
    col = range(col, qd, HZ + .004, .1, 2.6, 6.1, .52, 1.);
    col = range(col, qd, HZ - .01, .065, 3.6, 9.7, .3, 1.);
    // the glow of the plain at the horizon, a ribbon of lava far away
    col += mix(cGlow, cLava, .4) * exp(-pow((q.y - HZ + .006) / .012, 2.)) * (.22 + .2 * lavaAmt) * (.8 + .2 * vnoise(vec2(q.x * 9. + uT * .1, 2.)));
  } else {
    float seam;
    col = ground(q + grad * .0, seam);
    // Lv.3: a die at rest is branded with a glow; the lava around a landing surges
    col += mix(molten(.8), cGold, gSanct) * smoothstep(.05, .9, fld.b) * .22 * (.4 + .6 * seam);
    col += molten(.9) * seam * fld.r * .5 * gain * (1. - gSanct * .4);
    // angel dice: a soft ring of light around them
    col += (uAff > .5 && uAff < 1.5 ? 1. : 0.) * mix(cGold, vec3(1.), .5) * smoothstep(.1, 1., fld.b) * .16;
  }
  // heat shimmer of the plain shows as a gentle brightening at the horizon band
  col = embers(col, q);
  col = bigFx(col, q, uBig, uBigAge, bk, vcx);
  vec2 vq = vUv - .5;
  col *= 1. - smoothstep(.5, 1.05, length(vq * vec2(1.05, 1.15))) * .24;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

export const hell3Scene = () =>
  celScene("board.hell.r3", UPDATE, DRAW, (rt, sp) => {
    // a landing heats the lava around it (the warmth then spreads through the field) and rocks the air; a die at rest keeps a steady heat and a brand
    for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.09 + 0.04 * im.s, (im.kind === "land" ? 0.35 : 0.18) * im.s, Math.min(1, 0.55 + 0.35 * im.s), 0);
    for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.075, 0, 0.32, 0.8);
  });
