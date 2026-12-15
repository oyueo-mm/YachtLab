import { DRAW_HEAD, UPDATE_HEAD } from "../sim";
import { celScene } from "../celestial/base";
import { glslVec3 } from "../celestial/layout";
import { FL3, HEAVEN3, HZ3 } from "./layout3";

/**
 * 천국 3차 개선안 (CELESTIAL-INFERNAL-4, admin-lab comparison; the product board "천국" is unchanged).
 *
 * One space instead of a stack of pictures: a polished marble terrace in true perspective runs out to a low parapet, beyond it a sea of volumetric clouds that
 * thins into haze toward the horizon, and out of that sea rise a golden-domed rotunda and two colonnades, each one more washed out by the same atmosphere the farther it stands.
 * The sun is the only light: it lights the cloud tops through their own density (the lit side is where the density falls toward the sun), the columns and the dome by
 * their normals, and it draws one glossy path across the marble. No outlines and no primitive icons: edges are shaded, not drawn.
 *  - Direction A "정오": noon, high sun, blue sky. B "황혼": low sun, rose and gold. C "구름 틈 빛": overcast with shafts of light falling through the clouds.
 *  - Lv.1 a finished still. Lv.2 the clouds drift and breathe, light shafts shimmer, birds cross, light dust glitters. Lv.3 a landing sends a pulse through the cloud sea
 *    and rocks the mirror of the floor, a resting die is blessed with a pool of warm light. Moments: small straight = a flock crosses, straight = a column of light
 *    descends to the terrace, bonus = a gold ring spreads over the marble, full house = the rotunda's doors open on a golden light, yacht / win = the clouds part under a halo (win: rainbow).
 * Dice affinity (lab): angel dice (same collection) raise the answer and run gold along the marble's inlay; devil dice (cross) scorch the marble where they rest so the veins glow
 * like embers and the clouds above turn ash-grey with a red under-light.
 * Field (RGBA16F): r wave height, g wave velocity, b blessing, a burst. Mobile budget: the cloud rows cost 5 + 3 octaves each; there is one lite world evaluation for the floor's mirror.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  float h = c.r, v = c.g, bless = c.b, burst = c.a;
  v += (l + r + d + u - 4. * h) * .4;
  v *= .985;
  h = (h + v) * .9985;
  bless = max(0., bless - .0025);
  burst = max(0., burst - .008);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float dd = dot(q, q);
    h += sa.w * exp(-dd * 2.2);
    burst = max(burst, sb.x * exp(-dd * .35));
    bless = max(bless, sb.y * exp(-dd * .8));
  }
  o = vec4(clamp(h, -1., 1.), clamp(v, -1., 1.), clamp(bless, 0., 1.), clamp(burst, 0., 1.2));
}`;

const pick = (k: keyof (typeof HEAVEN3.pal)[0]) => `pick3(${HEAVEN3.pal.map((p) => glslVec3(p[k])).join(", ")})`;

const DRAW = `${DRAW_HEAD}
uniform float uAff;
const float PI = 3.14159265;
const float FL = ${FL3.toFixed(3)};
const float HZ = ${HZ3.toFixed(3)};
const float HY = .95;
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, vec2(0.))) + min(max(d.x, d.y), 0.); }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * h); }
float sdEll(vec2 p, vec2 r){ return (length(p / r) - 1.) * min(r.x, r.y); }
float px;
float cov(float d){ return smoothstep(px, -px, d); }
int VI;
vec3 pick3(vec3 a, vec3 b, vec3 c){ return VI == 0 ? a : VI == 1 ? b : c; }
float pick3f(float a, float b, float c){ return VI == 0 ? a : VI == 1 ? b : c; }
float HW, gain, rayK;
vec2 sunP;
vec3 cTop, cMid, cLow, cCS, cCM, cCL, cGold, cMS, cMM, cML, cHaze, cDeep, cSun;
vec4 fld;
float gHaze, gScale;                  // the atmosphere of the thing being drawn: how far it stands, its size in uv units
float gHeat, gVein, gInlay;                   // devil-dice scorch and the marble's vein mask (set by the floor)
float cyl(float u, float lx){ float z = sqrt(max(1. - u * u, 0.)); return clamp(.5 + .5 * (u * lx + z * .62), 0., 1.); }
vec3 mar(float t){ return mix(mix(cMS, cMM, smoothstep(.1, .5, t)), cML, smoothstep(.5, .95, t)); }
vec3 goldAt(float t){ return mix(cGold * .62, mix(cGold, vec3(1.), .55), clamp(t, 0., 1.)); }
// lay a colour on the picture through its distance field d (in the thing's own units), washed by the thing's haze
vec3 put(vec3 col, vec3 c, float d){ return mix(col, mix(c, cHaze, gHaze), cov(d * gScale)); }

// ── sky ──
vec3 skyAt(vec2 q, bool lite){
  float y = q.y;
  vec3 c = mix(cLow, cMid, smoothstep(HZ - .05, HZ + .3, y));
  c = mix(c, cTop, smoothstep(HZ + .2, 1.05, y));
  vec2 d = q - sunP; float r = length(d);
  c += cSun * (exp(-r * 2.6) * .2 + exp(-r * 8.) * .28);
  c = mix(c, cSun, smoothstep(.062, .05, r) * (VI == 2 ? 0. : 1.));
  if (!lite) {                                 // a veil of high cirrus, drifting and lit from the sun's side
    float n = fbm3(vec2(q.x * 1.5 + uT * .005 + 3., q.y * 7.5));
    float ci = smoothstep(.5, .82, n) * smoothstep(HZ + .05, HZ + .38, y) * (VI == 2 ? .95 : .5);
    c = mix(c, mix(cCM, cCL, smoothstep(1.1, .1, r)), ci * .6);
  }
  return c;
}
// light shafts: soft, long, slowly moving; stronger near the sun
float raysAt(vec2 q){
  vec2 d = q - sunP; float a = atan(d.y, d.x), r = length(d);
  float s = vnoise(vec2(a * 6., 1.)) * .55 + vnoise(vec2(a * 16. + uT * .04, 5.)) * .45;
  return pow(smoothstep(.35, .92, s), 1.6) * exp(-r * 1.05);
}

// ── a bank of cloud: flat base, billowy top; lit through its own density toward the sun ──
vec3 bank(vec3 col, vec2 q, float yb, float H, float sc, float seed, float haze, float dr, float part){
  float h = (q.y - yb) / H;
  if (h < -.02 || h > 1.15) return col;
  vec2 p = vec2(q.x / sc + dr * uT + seed * 7.3, h * 1.15 + seed * 3.1);
  float n = fbm(p);
  float prof = n * 1.5 - h * (.95 + .55 * part) - .2;
  float a = smoothstep(0., .14, prof) * smoothstep(-.02, .035, h);
  if (a < .004) return col;
  vec2 ls = normalize(sunP - vec2(q.x, yb + H * .5));
  float nl = fbm3(p + vec2(ls.x, ls.y * .8) * .22);
  float lit = clamp(.58 + (n - nl) * 5. + (h - .35) * .5, 0., 1.);
  vec3 cc = mix(cCS, cCM, smoothstep(.15, .55, lit));
  cc = mix(cc, cCL, smoothstep(.55, .95, lit));
  cc += mix(cGold, vec3(1.), .5) * (1. - smoothstep(0., .22, prof)) * smoothstep(.4, .9, lit) * .17;
  cc = mix(cc, vec3(dot(cc, vec3(.33))) * vec3(.82, .72, .72) + vec3(.16, .05, .02) * (1. - h), gHeat * .75);   // devil dice: the cloud goes ash-grey with a red under-light
  cc = mix(cc, cHaze, haze);
  return mix(col, cc, a * (1. - haze * .2));
}

// ── architecture: shaded, never outlined ──
vec3 colonnade(vec3 col, vec2 q, float x0, float x1, float base, float h, float pitch, float haze){
  if (q.x < x0 - pitch || q.x > x1 + pitch || q.y < base - .004 || q.y > base + h * 1.25) return col;
  gHaze = haze; gScale = 1.;
  float xm = .5 * (x0 + x1), hw = .5 * (x1 - x0);
  float u = (q.x - x0) / pitch;
  float fx = (fract(u) - .5) * pitch;
  float cw = pitch * .15;
  float Lh = clamp((sunP.x - q.x) * 1.4, -1., 1.);
  float inX = step(x0 - cw, q.x) * step(q.x, x1 + cw);
  float yy = q.y - base;
  // the back wall of the portico, in shade, with a warm glow where the light reaches in
  float dWall = max(sdBox(vec2(q.x - xm, yy - h * .5), vec2(hw + cw, h * .5)), 1. - inX);
  vec3 wc = mix(cMS * .66, mix(cMM, cGold, .25) * .82, smoothstep(.0, h, yy) * .6);
  col = put(col, wc, dWall);
  // the columns
  float dCol = max(abs(fx) - cw, max(-yy, yy - h));
  float ux = clamp(fx / cw, -1., 1.);
  float lc = cyl(ux, Lh) * (.78 + .22 * smoothstep(0., h * .6, yy)) * (.96 + .04 * cos(ux * 9.));
  col = put(col, mar(lc), max(dCol, 1. - inX));
  // entablature, a gold line under it, the steps
  float dB = sdBox(vec2(q.x - xm, yy - h * 1.07), vec2(hw + cw * 1.6, h * .07));
  col = put(col, mix(mar(.78), goldAt(.55), smoothstep(.012 * h, .0, abs(yy - h * 1.005))), dB);
  float dS = sdBox(vec2(q.x - xm, yy + h * .015), vec2(hw + cw * 2.4, h * .035));
  col = put(col, mar(.55), dS);
  return col;
}

vec3 rotunda(vec3 col, vec2 q, vec3 Hh, float haze, float open){
  vec2 p = (q - Hh.xy) / Hh.z;
  if (abs(p.x) > 2.3 || p.y < -.1 || p.y > 3.2) return col;
  gHaze = haze; gScale = Hh.z;
  float Lh = clamp((sunP.x - q.x) * 1.4, -1., 1.);
  // steps
  col = put(col, mar(.5 + .12 * smoothstep(0., .12, p.y)), min(sdBox(p - vec2(0., .06), vec2(2.1, .06)), sdBox(p - vec2(0., .18), vec2(1.85, .06))));
  // the room behind the columns: dark, with the light inside it rising when the doors open
  float inner = smoothstep(1.35, .05, p.y) * (.18 + .82 * open);
  vec3 room = mix(vec3(.16, .12, .2), cGold * 1.05, inner);
  col = put(col, room, sdBox(p - vec2(0., .74), vec2(1.45, .56)));
  // seven fluted columns
  float cx = clamp(floor(p.x / .46 + .5), -3., 3.) * .46;
  float fx = p.x - cx;
  float cu = clamp(fx / .075, -1., 1.);
  float lc = cyl(cu, Lh) * (.8 + .2 * smoothstep(.2, 1., p.y)) * (.95 + .05 * cos(cu * 8.));
  col = put(col, mar(lc), max(max(abs(fx) - .075, .2 - p.y), p.y - 1.27));
  // entablature with a gold frieze, a drum, the dome with gold ribs, a lantern and a spire
  col = put(col, mix(mar(.8), goldAt(.5), smoothstep(.02, .0, abs(p.y - 1.33)) * .9), sdBox(p - vec2(0., 1.33), vec2(1.62, .08)));
  col = put(col, mar(.62 + .25 * Lh * smoothstep(-1.2, 1.2, p.x)), sdBox(p - vec2(0., 1.5), vec2(1.2, .1)));
  vec2 dp = p - vec2(0., 1.58);
  float dDome = max(sdEll(dp, vec2(1.18, .98)), -dp.y);
  vec2 nrm = normalize(vec2(dp.x / 1.39, max(dp.y, 0.) / .96) + 1e-4);
  float dl = clamp(.5 + .55 * dot(nrm, normalize(vec2(Lh, .9))), 0., 1.);
  vec3 dc = mar(dl);
  float rib = smoothstep(.05, .0, abs(fract(atan(dp.x, dp.y) * 7. / PI * .5 + .5) - .5) - .0) ;
  dc = mix(dc, goldAt(.35 + .6 * dl), rib * .85 * smoothstep(.0, .3, dp.y));
  dc = mix(dc, goldAt(.6 + .4 * dl), smoothstep(.62, .75, length(dp / vec2(1.18, .98))) * .35);
  col = put(col, dc, dDome);
  col = put(col, goldAt(.5 + .4 * Lh), min(sdBox(p - vec2(0., 2.62), vec2(.09, .13)), sdSeg(p, vec2(0., 2.75), vec2(0., 3.1)) - .02));
  if (open > 0.) col += cGold * open * .22 * exp(-length((p - vec2(0., .5)) * vec2(.9, .7)));
  return col;
}

// ── birds ──
vec3 bird(vec3 col, vec2 q, vec2 c, float sz, float ph){
  vec2 p = (q - c) / sz;
  if (abs(p.x) > 1.4 || abs(p.y) > 1.2) return col;
  float f = sin(uT * 7. + ph) * .55;
  float d = min(sdSeg(p, vec2(-1., f), vec2(0., 0.)), sdSeg(p, vec2(0., 0.), vec2(1., f))) - .12;
  return mix(col, mix(mar(.45), cHaze, .15), smoothstep(px / sz * 1.5, -px / sz, d) * .85);
}
vec3 birds(vec3 col, vec2 q, float spread){
  for (int i = 0; i < 6; i++) {
    float fi = float(i), ph = fi * 2.1, ang = uT * (.07 + .012 * fi) + ph;
    vec2 c = vec2((-.25 + .5 * step(3.5, fi)) * HW + cos(ang) * (.3 + .03 * fi), HZ + .17 + .05 * mod(fi, 3.) + sin(ang * 1.3) * .05 + spread * .06 * fi);
    col = bird(col, q, c, .0105 + .0015 * mod(fi, 3.), ph);
  }
  return col;
}
vec3 motes(vec3 col, vec2 q){
  vec2 cs = vec2(.055);
  vec2 cid = floor(vec2(q.x + uA * .5, q.y) / cs);
  float h = hash21(cid);
  if (h < .9) return col;
  vec2 c = (cid + .2 + .6 * hash22(cid + 3.)) * cs - vec2(uA * .5, 0.);
  c.y += sin(uT * .6 + h * 20.) * .01 + fract(uT * .02 + h * 7.) * .03; c.x += cos(uT * .5 + h * 11.) * .008;
  float tw = .5 + .5 * sin(uT * 2.2 + h * 40.);
  return col + mix(cGold, vec3(1.), .4) * smoothstep(.0035, .0, length(q - c)) * tw * .55;
}

// ── a floating isle: a noisy rock body that tapers to a root, a grass cap, light from the side of the sun, lost in the haze with distance ──
vec3 isle(vec3 col, vec2 q, vec3 I, float haze, float fall){
  vec2 p = (q - I.xy) / I.z;
  p.y += .05 * sin(uT * .45 + I.x * 9.) * uMove;
  if (abs(p.x) > 1.5 || p.y > .5 || p.y < -1.7) return col;
  gHaze = haze; gScale = I.z;
  float sd = I.x * 13.;
  float w = pow(clamp(1. + p.y / 1.45, 0., 1.), .5) * (.9 + .28 * vnoise(vec2(p.y * 2.4 + sd, sd))) + (vnoise(vec2(p.y * 11. + sd, 3.)) - .5) * .22;
  float dRock = max(abs(p.x) - w, max(p.y - .0, -1.5 - p.y));
  float Lh = clamp((sunP.x - I.x) * 1.2, -1., 1.);
  float u = clamp(p.x / max(w, .05), -1., 1.);
  float strata = vnoise(vec2(p.y * 7. + sd, 1.));
  float lt = clamp(.5 + .42 * u * Lh + .12 * (strata - .5) * 2. + .15 * smoothstep(-1., 0., p.y), 0., 1.);
  vec3 rock = mix(mix(vec3(.3, .24, .3), vec3(.62, .5, .5), smoothstep(.15, .55, lt)), vec3(.94, .82, .68), smoothstep(.62, .95, lt));
  rock *= .88 + .12 * vnoise(p * 14.);
  col = put(col, rock, dRock);
  // the cap: a shallow grass lens with a lit lip
  float dCap = sdEll(p - vec2(0., .02), vec2(w * 1.04 + .02, .16));
  float gl = clamp(.5 + .3 * u * Lh + .25 * (.5 - (p.y - .02) / .3), 0., 1.);
  vec3 grass = mix(vec3(.2, .46, .24), vec3(.66, .84, .38), gl);
  grass *= .92 + .1 * vnoise(p * vec2(26., 40.));
  col = put(col, grass, max(dCap, -p.y - .035 * (.5 + u * u)));
  if (fall > 0.) {                               // a waterfall that leaves the lip and thins into mist
    float fx = -w * .78;
    float fy = (-p.y) / 1.7;
    float wd = max(abs(p.x - fx) - .07 * (1. - fy * .5), max(p.y - 0., -1.7 - p.y));
    float flow = .72 + .28 * vnoise(vec2(p.x * 40., p.y * 3. + uT * 1.4));
    col = put(col, mix(vec3(.74, .86, .96), vec3(1.), flow) , wd + .005 + fy * .02);
    col = mix(col, cHaze, exp(-pow((p.x - fx) / (.2 + .3 * fy), 2.)) * smoothstep(-1.3, -1.7, p.y) * .5);
  }
  return col;
}

vec3 seaBase(float y){ return mix(cDeep, cHaze, smoothstep(FL - .02, HZ, y)); }

// ── the world above the parapet ──
vec3 world(vec2 q, vec2 qd, bool lite, float part, float open){
  vec3 col = skyAt(q, lite);
  col += cSun * raysAt(q) * rayK * (lite ? .5 : 1.) * (.85 + .15 * sin(uT * .5));
  col = mix(col, seaBase(q.y), smoothstep(HZ + .004, HZ - .004, q.y));
  if (!lite) {
    col = isle(col, q, vec3(.78 * HW, .83, .055), .5, 0.);
    col = isle(col, q, vec3(-.08 * HW, .9, .036), .62, 0.);
    col = isle(col, q, vec3(-.98 * HW, .76, .085), .36, 0.);
    col = isle(col, q, vec3(.34 * HW, .74, .06), .42, 1.);
    col = colonnade(col, q, -1.55 * HW, -.64 * HW, HZ - .002, .07, .031, .58);
    col = colonnade(col, q, .5 * HW, 1.5 * HW, HZ - .002, .085, .04, .5);
  }
  col = bank(col, qd, HZ - .004, .075, .2, 2.1, .6, .0035, part);
  col = rotunda(col, q, vec3(-.3 * HW, HZ - .016, .105), .3, open);
  col = bank(col, qd, HZ - .04, .1, .3, 6.4, .42, .006, part);
  col = bank(col, qd, HZ - .085, .12, .44, 3.7, .26, .01, part);
  if (!lite) col = bank(col, qd, FL - .01, .17, .66, 8.1, .1, .014, part);
  return col;
}

// ── the terrace: polished marble in perspective, warped veins, gold inlay, the sun's path, the world mirrored faintly ──
vec3 floorCol(vec2 q, vec2 grad, float part, float open){
  float z = 1. / (HY - q.y);
  vec2 tp = vec2(q.x * z * 1.25, z * 2.4);
  float aa = max(fwidth(tp.x), fwidth(tp.y)) * 1.1;
  vec2 id = floor(tp), f = fract(tp);
  float tone = hash21(id);
  float dl = FL - q.y;
  float w1 = fbm3(tp * .33);
  float vn = fbm(tp * .5 + w1 * 2.4);
  float vein = smoothstep(.035 + aa * .2, .0, abs(vn - .5));
  float vein2 = smoothstep(.016 + aa * .1, .0, abs(fbm3(tp * .95 + w1 * 3.1 + 7.) - .5));
  gVein = max(vein, vein2 * .7);
  float lt = .34 + .24 * tone - .08 * smoothstep(.0, .35, dl) + .05 * vnoise(tp * 6.);
  vec3 c = mar(clamp(lt, 0., 1.));
  c = mix(c, cMS * .86, vein * .42 + vein2 * .12);
  float e = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y));
  c *= 1. - smoothstep(.02 + aa, .0, e) * .12;
  float inlay = smoothstep(.011 + aa, .004, abs(e - .075)) * step(.5, fract((id.x + id.y) * .5));
  inlay = max(inlay, smoothstep(.008 + aa, .002, abs(e - .04)) * .5 * step(.5, hash21(id + 4.)));
  vec3 gc = goldAt(.5 + .3 * smoothstep(.0, .3, dl));
  gInlay = inlay;
  c = mix(c, gc, inlay * .78);
  // the sun's path: a wide glossy streak below the sun, broken up by the stone's own roughness
  float path = exp(-pow((q.x - sunP.x * .92) / (.16 + .7 * dl), 2.)) * smoothstep(.0, .2, dl + .04);
  c += cSun * path * (.07 + .12 * vnoise(tp * 7. + uT * .1)) * (VI == 2 ? .5 : 1.);
  // the mirror: the world, faintly, stronger toward the horizon, shaken by the pulses
  vec2 qr = vec2(q.x + grad.x * .5 * gain + sin(q.y * 70. + uT * .4) * .0012, FL + dl * .9 + grad.y * .3 * gain);
  vec3 rc = world(qr, qr, true, part, open);
  float fres = .05 + .3 * pow(smoothstep(.3, .0, dl), 1.6);
  c = mix(c, rc, fres);
  c *= mix(.8, .96, smoothstep(0., FL, q.y));
  // a soft shadow under the parapet, the balusters' stripes across it
  float sh = smoothstep(.07, .0, dl) * (.4 + .6 * step(.5, fract(q.x / .03)) * .0 + .0) * .4;
  c = mix(c, cMS * .72, sh);
  return c;
}

vec3 parapet(vec3 col, vec2 q){
  float yy = q.y - FL;
  if (yy < -.004 || yy > .085) return col;
  gHaze = .0; gScale = 1.;
  float pitch = .03;
  float x = mod(q.x + pitch * .5, pitch) - pitch * .5;
  float ty = clamp(yy / .056, 0., 1.);
  float r = .0062 * (.4 + .65 * sin(PI * ty) + .22 * sin(PI * ty * 3. + .6));
  float ux = clamp(x / max(r, 1e-4), -1., 1.);
  float Lh = clamp((sunP.x - q.x) * .8, -1., 1.);
  float dpost = max(abs(x) - r, max(-yy + .006, yy - .06));
  float xp = mod(q.x + pitch * 4., pitch * 8.) - pitch * 4.;
  float dpier = min(sdBox(vec2(xp, yy - .046), vec2(.0105, .05)), sdBox(vec2(xp, yy - .098), vec2(.0145, .0055)));
  float dbase = sdBox(vec2(q.x, yy - .0035), vec2(9., .0045));
  float drail = sdBox(vec2(q.x, yy - .069), vec2(9., .0075));
  // the sun is behind: the front faces are in cool shade with a bright rim where the stone turns toward the light
  col = put(col, mar(.34 + .34 * cyl(ux, Lh)), dpost);
  col = put(col, mar(.42 + .16 * clamp(xp / .0105, -1., 1.) * Lh), dpier);
  col = put(col, mar(.5), dbase);
  col = put(col, mix(mar(.78), goldAt(.62), smoothstep(.0035, .0015, abs(yy - .0745))), drail);
  return col;
}

vec3 bigFx(vec3 col, vec2 q, float k, float age, float kind, vec3 Hh){
  vec2 d = q - sunP; float r = length(d);
  if (kind < 1.5) {
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float x = (age / 2.2 - .12 - fi * .05) * (uA + .8) - uA * .5 - .4;
      float y = .6 + .035 * fi + .02 * sin(age * 3. + fi * 1.3);
      col = bird(col, q, vec2(x, y), .02, fi * 2.);
      col += cGold * exp(-pow((q.y - y) / .004, 2.)) * step(q.x, x) * smoothstep(.5, .0, x - q.x) * k * .35;
    }
  } else if (kind < 2.5) {                // straight: a column of light descends from the sun to the terrace and widens as it lands
    float on = smoothstep(0., .7, age) * k;
    float t = clamp((sunP.y - q.y) / sunP.y, 0., 1.);
    float cx = mix(sunP.x, Hh.x + .3, t);
    float w = .012 + .09 * t * t;
    col += mix(cGold, vec3(1.), .5) * exp(-pow((q.x - cx) / w, 2.)) * on * .5 * smoothstep(0., .1, sunP.y - q.y) * (.8 + .2 * vnoise(vec2(q.y * 30. - age * 3., 2.)));
  } else if (kind < 3.5) {                // bonus: a gold ring spreads over the marble in its own perspective
    float zq = 1. / (HY - min(q.y, FL));
    float rr = length(vec2(q.x * zq * 1.25, zq * 2.4 - 1. / (HY - .16) * 2.4));
    float ringR = age * 3.4;
    col += mix(cGold, vec3(1.), .4) * exp(-pow((rr - ringR) / .3, 2.)) * step(q.y, FL) * smoothstep(1.8, .2, age) * k * .55;
  } else if (kind > 4.5) {                // yacht and win: the clouds part under a halo; slow rings; a rainbow for the win
    float open = smoothstep(0., 1.2, age) * k;
    col += cSun * raysAt(q) * .35 * open;
    col += mix(cGold, vec3(1.), .5) * smoothstep(.014, .0, abs(r - (.17 + .02 * sin(age * 2.)))) * open * .7;
    float ringR = fract(age * .3) * 1.5;
    col += cGold * smoothstep(.012, .0, abs(r - ringR)) * smoothstep(1.5, .3, ringR) * k * .6;
    if (kind > 5.5) {
      float rr = length(vec2((q.x - Hh.x * .3) * .6, q.y - .1));
      float band = (rr - .78) / .1;
      if (band > 0. && band < 1. && q.y > FL) col = mix(col, .55 + .45 * cos(6.2832 * (band * .75 + vec3(0., .33, .67))), .3 * smoothstep(0., .4, age) * k * smoothstep(0., .12, band) * smoothstep(1., .88, band));
    }
  }
  return col;
}

void main(){
  px = max(fwidth(vUv.y) * 1.1, 1e-4);
  VI = int(uVar + .5);
  HW = max(uA * .5, .8);
  sunP = vec2(pick3f(${HEAVEN3.sun[0][0]}, ${HEAVEN3.sun[1][0]}, ${HEAVEN3.sun[2][0]}), pick3f(${HEAVEN3.sun[0][1]}, ${HEAVEN3.sun[1][1]}, ${HEAVEN3.sun[2][1]})) * vec2(HW, 1.);
  rayK = pick3f(${HEAVEN3.rays.join(", ")});
  cTop = ${pick("top")}; cMid = ${pick("mid")}; cLow = ${pick("low")}; cCS = ${pick("cloudS")}; cCM = ${pick("cloudM")}; cCL = ${pick("cloudL")};
  cGold = ${pick("gold")}; cMS = ${pick("marS")}; cMM = ${pick("marM")}; cML = ${pick("marL")}; cHaze = ${pick("haze")}; cDeep = ${pick("deep")}; cSun = ${pick("sun")};
  vec2 q = vec2((vUv.x - .5) * uA, vUv.y);
  fld = texture(uS, vUv);
  gain = uAff < .5 ? 1. : uAff < 1.5 ? 1.4 : 1.15;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r);
  vec2 qd = q + grad * .1 * gain;
  float bk = uBig > 0. ? uBigKind : 0.;
  float part = bk > 4.5 ? smoothstep(0., 1.4, uBigAge) * uBig : 0.;
  float open = abs(bk - 4.) < .5 ? smoothstep(0., .5, uBigAge) * uBig : 0.;
  float wv = fld.r, bl = fld.b;
  gHeat = uAff > 1.5 ? clamp(bl * 1.3 + abs(wv) * 3. + fld.a * .6, 0., 1.) : 0.;
  gVein = 0.; gInlay = 0.; gHaze = 0.; gScale = 1.;

  vec3 col;
  if (q.y >= FL) {
    col = world(q, qd, false, part, open);
    col = birds(col, q, open);
    col = parapet(col, q);
    col = motes(col, q);
  } else {
    col = floorCol(q, grad, part, open);
    float z = 1. / (HY - q.y);
    // Lv.3: a pool of warm light where a die rests; angel dice run the gold of the inlay hot, devil dice scorch the stone and wake the veins
    vec3 warm = mix(cGold, vec3(1., .96, .85), .45);
    col += warm * smoothstep(.05, .9, bl) * (uAff > 1.5 ? .1 : .3) * gain;
    col += cGold * fld.a * .1 * gain;
    if (uAff > .5 && uAff < 1.5) col += mix(cGold, vec3(1.), .5) * smoothstep(.08, .8, bl) * (.55 * gInlay + .14 * gVein);
    if (uAff > 1.5) {
      col = mix(col, col * vec3(.4, .3, .32), gHeat * .75);
      col += vec3(1., .36, .1) * gVein * smoothstep(.1, .9, gHeat) * 1.6 + vec3(1., .65, .3) * pow(gVein, 3.) * smoothstep(.2, 1., gHeat) * .9;
    }
    col = mix(col, mix(col, vec3(1., .94, .78), .6), smoothstep(.02, .08, abs(wv)) * .22 * gain);
    col = bigFx(col, q, uBig, uBigAge, bk, vec3(-.3 * HW, HZ, .105));
  }
  if (q.y >= FL) {
    col += cGold * fld.a * .07 * gain;
    col = bigFx(col, q, uBig, uBigAge, bk, vec3(-.3 * HW, HZ, .105));
  }
  vec2 vq = vUv - .5;
  col *= 1. - smoothstep(.5, 1.05, length(vq * vec2(1.05, 1.15))) * .15;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

export const heaven3Scene = () =>
  celScene("board.heaven.r3", UPDATE, DRAW, (rt, sp) => {
    for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.07 + 0.04 * im.s, (im.kind === "land" ? 0.5 : 0.28) * im.s, 0.55 + 0.4 * im.s, 0);
    for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.11, 0, 0, 0.8);
  });
