import { DRAW_HEAD, UPDATE_HEAD } from "../sim";
import type { Splats } from "../../kit";
import type { Rt } from "../../core";
import { celScene } from "../celestial/base";
import { glslConst, glslVec3 } from "../celestial/layout";
import { FL2, HEAVEN2, HEAVEN2_HERO, HEAVEN2_ISLES, HZ2 } from "./layout2";
import { KIT2 } from "./glsl2";
import { HEAVEN_FX } from "./fx4";

/**
 * 천국 2차 (CELESTIAL-INFERNAL-2, admin-lab prototype): the first pass kept for comparison, this one painted as one illustration.
 *  - One light (the sun) lights every solid in tone bands with an ink outline; marble has fluted columns, a triglyph frieze, dentils and a relief pediment,
 *    islands have layered strata, overhangs, hanging roots, bushes and a waterfall with spray, clouds are cumulus towers with shaded bellies.
 *  - The terrace floor is one continuous space with the world: perspective marble tiles, the balustrade's cast shadows, and a soft mirror of the temple and sky.
 *  - Direction A: noon, a columned temple. Direction B: dusk, a domed rotunda in a hanging garden, long shadows.
 *  - Lv.1 a finished still. Lv.2 clouds drift, the waterfall runs, doves circle, feathers fall, light dust glitters. Lv.3 a landing sends a ring through the cloud
 *    sea and rocks the mirror of the floor, parts the clouds, loosens feathers; a die at rest is blessed. Moments: small straight = a flock of doves with ribbons of light,
 *    straight = a stair of light to the sun, bonus = the six capitals light one after the other, full house = the door opens and light spills down the stairs,
 *    yacht = the cloud sea parts under a halo, win = the same with a rainbow.
 * Field (RGBA16F): r wave height, g wave velocity, b blessing, a burst. Dice affinity (lab): heaven dice raise the answer; hell dice scorch the marble (see AFF).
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
  bless = max(0., bless - .003);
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

const isles = glslConst("ISL", HEAVEN2_ISLES.map((i) => [i.x, i.y, i.s, i.seed]));
const isleF = glslConst("ISF", HEAVEN2_ISLES.map((i) => [i.tree, i.garden, i.fall, 0]));
const pal = (k: keyof (typeof HEAVEN2.pal)[0]) => `mix(${glslVec3(HEAVEN2.pal[0][k])}, ${glslVec3(HEAVEN2.pal[1][k])}, V)`;

/** `grade`: GLSL of the lab-only light / material / depth candidates (celestial4): `uVar` then picks the candidate (0 = the product look) instead of the A/B design. The product (grade = null) is the same shader as before. */
const drawSrc = (grade: string | null) => `${DRAW_HEAD}
uniform float uAff, uLv;
${KIT2}
${isles}
${isleF}
const float FL = ${FL2.toFixed(3)};
const float HZ = ${HZ2.toFixed(3)};
float V, HW, Lx;
vec2 sunP;
vec3 cTop, cMid, cLow, cCS, cCM, cCL, cGold, cMS, cMM, cML, cMG, cInk, cDeep, cRS, cRM, cRL, cGS, cGM, cGL;
vec4 fld;
vec3 tintR; float gain;

vec3 goldRamp(float t){ return ramp3(t, cGold * .55, cGold * .95, mix(cGold, vec3(1.), .55)); }

// ── sky: banded gradient, a sun with two tone rings, a few soft long beams (never a bloom) ──
vec3 skyAt(vec2 q){
  float y = q.y;
  vec3 c = mix(cLow, cMid, smoothstep(HZ - .02, HZ + .3, y));
  c = mix(c, cTop, smoothstep(HZ + .22, 1.05, y));
  vec2 d = q - sunP; float r = length(d);
  c = mix(c, mix(c, cLow, .7), exp(-r * 1.8) * .5);
  float ang = atan(d.y, d.x);
  float beam = pow(smoothstep(.55, .9, vnoise(vec2(ang * 5., 3.)) * .6 + vnoise(vec2(ang * 13. + uT * .03, 8.)) * .4), 1.4);
  c = mix(c, mix(c, vec3(1., .97, .85), .8), beam * exp(-r * 1.4) * .22);
  c = mix(c, mix(cGold, vec3(1.), .5), cov2(r - .085, 0.) * .5);
  c = mix(c, vec3(1., .985, .93), cov(r - .052));
  return c;
}

// ── a cumulus row: puffs drawn one over the other (lowest first), each a lit ball with a shaded belly and a crease where it tucks under the next ──
vec3 cumulus(vec3 col, vec2 q, float yr, float sr, float seed, float haze, float drift, float lift, float part){
  float w = sr * 3.1;
  float x = q.x + drift * uT + seed * 10.;
  float cj = floor(x / w);
  vec3 hz = mix(cMid, cCM, .55);
  float la = texture(uS, vec2((q.x + uA * .5) / uA, q.y)).a;
  float shrink = 1. - clamp(la * 1.1 * lift + part * smoothstep(1.2, .0, abs(q.x) / HW) * .95, 0., .95);
  for (int j = -1; j <= 1; j++) {
    float id = cj + float(j);
    float h = hash11(id * 1.7 + seed);
    if (h < .42) continue;
    float cx = (id + .2 + .6 * hash11(id * 5.1 + seed)) * w - drift * uT - seed * 10.;
    float sc = sr * (.75 + 1. * hash11(id * 3.3 + seed));
    if (abs(q.x - cx) > sc * 2.4 || q.y > yr + sc * 1.9 || q.y < yr - sc * .6) continue;
    for (int k = 0; k < 8; k++) {                  // low lobes first, the towers over them
      float fk = float(k);
      float hk = hash11(id * 9. + fk * 3.7 + seed);
      vec2 off; float rr;
      if (k < 3) { off = vec2((fk - 1.) * .7 + (hk - .5) * .2, .08 * hk); rr = .46 + .14 * hk; }
      else if (k < 6) { off = vec2((fk - 4.) * .55 + (hk - .5) * .3, .42 + .14 * hk); rr = .5 + .16 * hk; }
      else { off = vec2((fk - 6.5) * .5 + (hk - .5) * .2, .84 + .22 * hk); rr = .36 + .14 * hk; }
      vec2 c = vec2(cx, yr) + off * sc;
      float r = rr * sc * shrink;
      vec2 d = q - c;
      float dd = length(d) - r;
      if (dd > px * 2.) continue;
      float cut = smoothstep(yr - sc * .3, yr - sc * .3 + px * 2., q.y);   // a flat base
      float a = cov(dd) * cut;
      if (a < .003) continue;
      vec2 n = d / max(length(d), 1e-4);
      vec2 L = normalize(sunP - c);
      float lit = .5 + .5 * dot(n, L);
      lit = smoothstep(.2, .85, lit) * mix(.55, 1., smoothstep(c.y - r, c.y + r * .6, q.y));
      lit = max(lit, 1. - length(d) / r * 1.05 + .15 * hk);
      vec3 cc = ramp3(clamp(lit, 0., 1.), cCS, cCM, cCL);
      cc = mix(cc, cCS * .82, smoothstep(-px * 3., 0., dd) * (1. - smoothstep(.1, .5, lit)) * .6);      // a crease on the shaded edge
      cc = mix(cc, cCL * 1.03, smoothstep(-px * 3., 0., dd) * smoothstep(.55, .85, lit) * .5);
      cc = mix(cc, hz, haze);
      col = mix(col, cc, a * (1. - haze * .25));
    }
  }
  return col;
}

// ── a floating island: strata rock with an overhang and hanging roots, a grass cap with bushes, a tree, a garden, a waterfall ──
vec3 bush(vec3 col, vec2 p, vec2 c, float r, vec2 toSun){
  vec2 d = p - c;
  float s = length(d / vec2(1.25, 1.)) - r;
  float a = cov(s);
  if (a < .003) return col;
  vec3 f = ramp3(clamp(.52 + .5 * dot(normalize(d + 1e-4), toSun) - .2 * smoothstep(0., -r, d.y), 0., 1.) , cGS, cGM, cGL);
  f = mix(f, cGL * 1.05, step(.93, hash21(floor(d * 30.))) * .8);
  return mix(col, mix(f, cInk * .8, smoothstep(-px * 3.5, 0., s)), a);
}
vec3 island(vec3 col, vec2 q, int i, float hazeIn){
  vec4 I = ISL[i], F = ISF[i];
  float sz = I.z, sd = I.w;
  vec2 c = vec2(I.x * HW, I.y); c.y += .006 * sin(uT * .5 + sd * 3.) * uMove;
  vec2 p = (q - c) / sz;
  if (abs(p.x) > 1.9 || p.y > 2.4 || p.y < -2.4) return col;
  vec2 toSun = normalize(sunP - c);
  float t1 = vnoise(vec2(p.y * 2.6 + sd * 7., sd)), t2 = vnoise(vec2(p.y * 9. + sd * 3., 4. + sd)), t3 = vnoise(vec2(p.y * 25. + sd, 9.));
  float hw = pow(clamp(1. + p.y / 1.35, 0., 1.), .42) * (.88 + .26 * t1) + (t2 - .5) * .3 + (t3 - .5) * .08;
  float tipY = -1.3 - (t1 - .5) * .45;
  float rock = max(abs(p.x) - hw, tipY - p.y);
  float capTop = .16 * sqrt(max(0., 1. - p.x * p.x / 1.15)) * (.9 + .25 * vnoise(vec2(p.x * 4., sd)));
  float cap = max(p.y - capTop, abs(p.x) - 1.07);
  float d = (p.y > 0. ? cap : rock) * sz;
  float a = cov(d);
  float haze = clamp(1. - sz * 5., 0., .55) * hazeIn;
  vec3 sc = vec3(0.);
  float fallW = F.z > .5 ? 1. : 0.;
  if (a > .003) {
    // layered strata: a band index warped by noise, each band its own tone, thin dark seams
    float sv = p.y * 9. + t1 * 3.2 + p.x * .4;
    float bi = floor(sv), bf = fract(sv);
    float bt = hash11(bi * 3.1 + sd);
    vec2 vc = vcell(vec2(p.x * 3.4, p.y * 3.) + sd * 5., .85);          // faceted blocks of the cliff
    float u = clamp(p.x / max(hw, .3), -1., 1.);
    float light = clamp(.5 + .6 * (u * toSun.x * 1.6 + .1) + (vc.y - .5) * .5 + (bt - .5) * .2, 0., 1.);
    light *= .6 + .4 * smoothstep(tipY, -.2, p.y);
    vec3 rc = ramp4(light, cRS * .8, cRS, cRM, cRL);
    rc = mix(rc, cRS * .55, smoothstep(.07, .0, vc.x) * .7);            // dark cracks between blocks
    rc = mix(rc, cRL, smoothstep(.06, .0, abs(vc.x - .16)) * .0);
    rc = mix(rc, cRS * .7, smoothstep(.07, .0, bf) * .4);
    rc += cCM * .14 * smoothstep(-.4, tipY, p.y) * (.4 + .6 * t1);
    // the grass cap with a scalloped lower edge and drips of green down the rock
    float lip = -.16 - .05 * sin(p.x * 17. + sd) - .05 * vnoise(vec2(p.x * 9., sd + 3.));
    float gr = smoothstep(lip + px / sz, lip - px / sz, -p.y) ;
    float drip = step(.58, hash11(floor(p.x * 8. + sd * 4.))) * smoothstep(lip - .2, lip, p.y) * step(abs(p.x), .96);
    float ga = max(step(lip, p.y), drip * .9);
    float gl = clamp(.55 + .4 * dot(vec2(p.x * .5, .8), toSun) + (vnoise(vec2(p.x * 7., p.y * 9. + sd)) - .5) * .55 + (vnoise(vec2(p.x * 26., p.y * 14.)) - .5) * .12, 0., 1.);
    vec3 gc = ramp3(gl, cGS, cGM, cGL);
    gc = mix(gc, cGL, smoothstep(.7, .76, vnoise(vec2(p.x * 16., p.y * 70.) + sd)) * .6);
    gc = mix(gc, cGS, smoothstep(lip + .05, lip, p.y) * .5 * step(lip, p.y));       // the shaded underside of the turf
    sc = mix(rc, gc, ga);
    sc = mix(sc, cInk * .85, smoothstep(-px * 3.2, 0., d) * .9);
    // the overhang shadow under the turf
    sc *= 1. - .22 * smoothstep(lip, lip - .22, p.y) * (1. - ga);
  }
  // hanging roots below the tip
  vec3 outc = col;
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float rx = (hash11(sd * 3. + fk * 7.) - .5) * 1.1 * hw;
    float rl = .55 + .6 * hash11(sd + fk * 2.);
    float by = tipY + .25 * (1. - abs(rx) / hw);
    vec2 rp = p - vec2(rx + sin(p.y * 5. + fk + uT * .6 * uMove) * .035, by);
    if (rp.y < 0. && rp.y > -rl) {
      float wd = .028 * (1. + rp.y / rl);
      float rd = (abs(rp.x) - wd) * sz;
      outc = mix(outc, mix(cInk * .9, cRS, .5), cov(rd) * .9);
    }
  }
  col = outc;
  if (a > .003) {
    // vegetation on the cap
    if (F.x < 8.) {
      vec2 tp = p - vec2(F.x, .08);
      float tr = max(abs(tp.x) - (.04 - tp.y * .012), max(-tp.y + .04, tp.y - .5));
      float ta = cov(tr * sz);
      col = solid(col, tr * sz, ramp3(clamp(.5 + tp.x * 4. * toSun.x, 0., 1.), cRS * .8, mix(cRS, cInk, .3) , cRM), cInk, .0022);
      for (int k = 0; k < 5; k++) {
        float fk = float(k);
        vec2 lc = vec2((fk - 2.) * .17 + (hash11(fk + sd) - .5) * .05, .56 + .1 * sin(fk * 1.7) + (k == 2 ? .13 : 0.));
        col = bush(col, tp, lc, .2 + .06 * hash11(fk * 3. + sd), toSun);
      }
    }
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float bx = (hash11(sd * 5. + fk * 3.3) - .5) * 1.5;
      if (abs(bx - F.x) < .35) continue;
      col = bush(col, p, vec2(bx, .06), .1 + .04 * hash11(fk + sd), toSun);
    }
    if (F.y > .5 && F.y < 1.5) {          // a round pavilion: four slim columns and a gold dome
      vec2 gp = p - vec2(.0, .17);
      for (int k = 0; k < 4; k++) {
        float cx = -.27 + .18 * float(k);
        float cd = sdBox(gp - vec2(cx, .2), vec2(.028, .2)) * sz;
        col = solid(col, cd, ramp3(clamp(.55 + (gp.x - cx) * 6. * toSun.x + .2, 0., 1.), cMS, cMM, cML), cInk, .002);
      }
      float dome = max(length(gp - vec2(0., .4) ) - .38, -(gp.y - .4)) * sz;
      col = solid(col, dome, ramp3(clamp(.5 + .5 * dot(normalize(gp - vec2(0., .4) + 1e-4), toSun), 0., 1.), cGold * .55, cGold * .9, mix(cGold, vec3(1.), .5)), cInk, .0022);
      col = solid(col, (sdBox(gp - vec2(0., .38), vec2(.36, .018))) * sz, cML, cInk, .0018);
      col = solid(col, (length(gp - vec2(0., .82)) - .03) * sz, mix(cGold, vec3(1.), .5), cInk, .0016);
    }
    if (F.y > 1.5) {                      // a hedge row and a small arch
      for (int k = 0; k < 6; k++) {
        float fk = float(k);
        col = bush(col, p, vec2(-.78 + fk * .13, .09), .09, toSun);
      }
      vec2 ap = p - vec2(.4, .0);
      float arch = max(abs(length(vec2(ap.x, ap.y - .3)) - .26) - .045, -ap.y);
      col = solid(col, arch * sz, ramp3(clamp(.55 + ap.x * 1.5 * toSun.x, 0., 1.), cMS, cMM, cML), cInk, .0018);
      col = bush(col, ap, vec2(.0, .3 + .26), .05, toSun);
    }
  }
  vec3 res = col;
  if (a > .003) res = mix(col, mix(sc, mix(cLow, cMid, .5), haze), a);
  return res;
}

// ── the waterfall: leaves the left lip of the big island in strands with bright edges and falls into spray in the cloud sea ──
vec3 waterfall(vec3 col, vec2 q, vec2 top, float w, float bottom){
  w *= 1.7;
  if (q.y > top.y || q.y < bottom - .07) return col;
  float fall = top.y - q.y;
  float ww = w * (1. + fall * .7);
  float dx = q.x - top.x - sin(q.y * 12. + 1.) * .003;
  float inside = smoothstep(ww, ww * .6, abs(dx));
  float strk = vnoise(vec2(dx / ww * 6., q.y * 7. + uT * 3. * uMove));
  strk = strk * .6 + .4 * vnoise(vec2(dx / ww * 17., q.y * 21. + uT * 5. * uMove));
  float fade = smoothstep(bottom - .07, bottom + .03, q.y);
  vec3 wc = mix(vec3(.5, .76, .96), vec3(1.), smoothstep(.4, .8, strk));
  wc = mix(wc, cMM, .15);
  col = mix(col, cInk * 1.2, smoothstep(ww * 1.12, ww, abs(dx)) * .0);
  col = mix(col, wc, inside * fade * .92);
  float m = fbm3(vec2(q.x * 14. - uT * .1 * uMove, q.y * 10.)) * exp(-pow((q.x - top.x) / (.08 + fall * .05), 2.)) * exp(-pow((q.y - bottom) / .05, 2.));
  col = mix(col, vec3(1.), clamp(m * 2.4, 0., .7));
  return col;
}


// ── marble ──
float Sg;   // uv.y per local unit of the hero building
vec3 mfill(float t){ return ramp4(t, cMS, cMM, cML, cMG); }

// a fluted column with entasis, a cylinder lit from the sun side, the cornice's shadow on its head, a moulded base and a capital
vec3 column(vec3 col, vec2 p, float xc, float y0, float y1, float w, float glow){
  float t = (p.y - y0) / (y1 - y0);
  float ww = w * (1. - .14 * t + .035 * sin(PI * clamp(t, 0., 1.)));
  float dx = p.x - xc;
  float dsh = max(abs(dx) - ww, max(y0 - p.y, p.y - y1));
  float dbase = min(sdBox(p - vec2(xc, y0 + .026), vec2(w * 1.34, .026)), sdBox(p - vec2(xc, y0 + .07), vec2(w * 1.16, .02)));
  float dcap = min(sdBox(p - vec2(xc, y1 + .01), vec2(w * 1.18, .026)), sdBox(p - vec2(xc, y1 + .062), vec2(w * 1.7, .03)));
  float d = min(dsh, min(dbase, dcap)) * Sg;
  if (d > .01) return col;
  vec3 cc;
  if (dsh <= min(dbase, dcap)) {
    float u = clamp(dx / ww, -1., 1.);
    float lt = cyl(u, Lx);
    float fu = fract(u * 3.5 + .5);
    lt -= smoothstep(.1, .0, min(fu, 1. - fu)) * .12 * (.4 + .6 * smoothstep(.2, .7, lt));
    lt *= mix(.6, 1., smoothstep(1., .82, t));
    lt *= mix(.8, 1., smoothstep(0., .08, t));
    cc = mfill(lt);
  } else {
    cc = mfill(clamp(.66 + .26 * Lx * clamp(dx / (w * 1.7), -1., 1.), 0., 1.));
  }
  cc += cGold * glow * (.3 + .5 * smoothstep(.7, 1., t)) ;
  return solid(col, d, cc, cInk, .0028);
}

// the stepped platform (draws the lowest step last: nearest to the eye)
vec3 steps(vec3 col, vec2 p, float w0){
  for (int k = 3; k >= 0; k--) {
    float fk = float(k);
    float wk = w0 - .13 * fk;
    float d = sdBox(p - vec2(0., .035 + .07 * fk), vec2(wk, .035)) * Sg;
    if (d > .01) continue;
    float tread = smoothstep(.0, .018, (.07 + .07 * fk) - p.y);          // the top strip of the step catches the sun
    vec3 rc = mfill(.4 + .1 * Lx * clamp(p.x / wk, -1., 1.) + .1 * fk * .3);
    vec3 tc = mfill(.92);
    col = solid(col, d, mix(tc, rc, tread), cInk, .0026);
  }
  return col;
}

// the door of light of the cella: an arch of gold stone around a warm depth
vec3 doorway(vec3 col, vec2 p, float open){
  vec2 dp = p - vec2(0., .28);
  float hw = .2 + open * .1;
  float arch = min(sdBox(dp - vec2(0., .3), vec2(hw, .3)), length(dp - vec2(0., .6)) - hw);
  float d = arch * Sg;
  if (d > .02) return col;
  float fr = sdBox(dp - vec2(0., .3), vec2(hw + .05, .35)) ;
  float frame = min(fr, length(dp - vec2(0., .6)) - hw - .05) * Sg;
  col = solid(col, frame, goldRamp(.55 + .2 * Lx * dp.x * 4.), cInk, .0022);
  vec3 glow = mix(vec3(1., .8, .42), vec3(1., .96, .8), smoothstep(.0, .6, 1. - length(dp - vec2(0., .22)) * 1.3));
  glow = mix(cDeep, glow, .55 + .45 * open);
  return mix(col, glow, cov(d) );
}

vec3 temple(vec3 col, vec2 q, vec3 H, float open, float capAge, float bigk){
  vec2 p = (q - H.xy) / H.z; Sg = H.z;
  if (abs(p.x) > 3.7 || p.y < -.02 || p.y > 3.0) return col;
  // side wings: an arcade of three arches each side, half in the haze
  for (int s = 0; s < 2; s++) {
    float sg = s == 0 ? -1. : 1.;
    float ax = abs(p.x) * 1. ;
    if (p.x * sg < 0.) continue;
    float wb = sdBox(vec2(ax - 2.74, p.y - .78), vec2(.78, .5));
    float wc = sdBox(vec2(ax - 2.74, p.y - 1.32), vec2(.88, .06));
    float pil = smoothstep(.03, .0, abs(mod(ax - 2.05, .46) - .0) ) ;
    float d = min(wb, wc) * Sg;
    if (d > .01) continue;
    float ax2 = mod(ax - 2.05, .46) - .23;
    float hole = min(sdBox(vec2(ax2, p.y - .55), vec2(.14, .22)), length(vec2(ax2, p.y - .77)) - .14);
    hole = ax < 2.05 || ax > 3.43 ? 1. : hole;
    vec3 wcol = mfill(clamp(.52 + .12 * Lx * (sg * .6) + .1 * smoothstep(.3, 1.3, p.y), 0., 1.));
    wcol = mix(wcol, cMS * .92, smoothstep(.05, .0, abs(fract(p.y * 5.) - .5) - .47) * .5);   // masonry courses
    wcol = mix(wcol, mix(cLow, cMS, .6), .22);
    if (wc * Sg < wb * Sg) wcol = mfill(.78);
    vec3 inner = mix(cDeep * .75, cDeep * 1.2, smoothstep(.3, .9, p.y));
    float pilx = abs(mod(ax - 2.05 + .23, .46) - .23);
    wcol = mix(wcol, mfill(.7 + .2 * Lx * sg), smoothstep(.045, .03, pilx) * step(.3, p.y) * step(p.y, 1.26) * step(2., ax) * step(ax, 3.5));
    wcol = mix(wcol, goldRamp(.55), smoothstep(.012, .004, abs(p.y - 1.2)) * step(2., ax) * step(ax, 3.5) * .9);
    wcol = mix(wcol, inner, cov(hole * Sg));
    wcol = mix(wcol, cInk, smoothstep(.004, .0, abs(hole * Sg)) * .7);
    col = solid(col, d, wcol, cInk, .0028);
    float rf = sdTri(vec2(ax - 2.74, p.y - 1.38), .86, .22) * Sg;
    if (rf < .01) col = solid(col, rf, ramp3(clamp(.55 + .2 * Lx * sg * clamp((ax - 2.74) / .8, -1., 1.) * -sg + .1, 0., 1.), cMS, mix(cMM, cGold, .25), cML), cInk, .0026);
  }
  // two gold braziers at the foot of the stair, their flames alive at Lv.2
  for (int s = 0; s < 2; s++) {
    float sg = s == 0 ? -1. : 1.;
    vec2 bp = p - vec2(sg * 2.0, .3);
    float stand = max(abs(bp.x) - (.05 + .035 * smoothstep(.0, .3, bp.y)), max(-bp.y, bp.y - .28));
    float bowl = max(length(bp - vec2(0., .36)) - .13, -(bp.y - .36));
    float bd = min(stand, bowl) * Sg;
    if (bd < .02) {
      vec2 fp = bp - vec2(0., .46 + .015 * sin(uT * 9. + sg) * uMove);
      float flame = length(fp / vec2(.065 + .012 * sin(uT * 7. + sg * 2.) * uMove, .13)) - 1.;
      col = solid(col, bd, goldRamp(clamp(.5 + .3 * Lx * bp.x * 6., 0., 1.)), cInk, .0024);
      col = mix(col, mix(vec3(1., .55, .2), vec3(1., .95, .7), smoothstep(.3, -.8, flame)), cov(flame * .1) * .95);
    }
  }
  col = steps(col, p, 2.2);
  // the cella wall behind the columns
  float wd = sdBox(p - vec2(0., .95), vec2(1.4, .67)) * Sg;
  if (wd < .01) {
    vec3 wc = mix(cDeep, cMS, .62);
    wc = mix(wc, cDeep * .85, smoothstep(.3, 1.6, p.y) * .3);
    for (int k = 0; k < 6; k++) wc *= 1. - .35 * smoothstep(.16, .0, (p.x - (-1.25 + .5 * float(k))) * -sign(Lx) - .12) * step((p.x - (-1.25 + .5 * float(k))) * -sign(Lx), .3) * step(0., (p.x - (-1.25 + .5 * float(k))) * -sign(Lx));
    wc = mix(wc, cMS, smoothstep(.01, .0, abs(fract(p.y * 4.) - .5) - .48) * .15);
    col = solid(col, wd, wc, cInk, .0026);
  }
  col = doorway(col, p, open);
  for (int k = 0; k < 6; k++) {
    float g = bigk > 0. ? smoothstep(float(k) * .28, float(k) * .28 + .25, capAge) * smoothstep(3.6, 2.6, capAge) * bigk : 0.;
    col = column(col, p, -1.25 + .5 * float(k), .26, 1.5, .105, g);
  }
  // architrave, a triglyph frieze with gold rosettes, a dentil cornice that shades what is under it
  float da = sdBox(p - vec2(0., 1.66), vec2(1.62, .09)) * Sg;
  if (da < .01) col = solid(col, da, mix(mfill(.58 + .08 * Lx), cMS, smoothstep(1.6, 1.57, p.y) * .6), cInk, .0028);
  float df = sdBox(p - vec2(0., 1.86), vec2(1.62, .11)) * Sg;
  if (df < .01) {
    vec3 fc = mfill(.72);
    float fi = fract((p.x + 1.25) / .25 + .5) - .5;
    float tg = step(abs(fi), .26);
    float grv = step(min(min(abs(fi + .16), abs(fi)), abs(fi - .16)), .045);
    fc = mix(fc, mfill(.5 + .1 * Lx), tg);
    fc = mix(fc, cMS * .75, tg * grv);
    float ros = length(vec2((.5 - abs(fi)) * .25, p.y - 1.86)) - .05;
    fc = mix(fc, goldRamp(.6), step(ros, 0.) * (1. - tg));
    fc = mix(fc, cMS * .7, smoothstep(1.94, 1.97, p.y) * .55);
    col = solid(col, df, fc, cInk, .0028);
  }
  float dc = sdBox(p - vec2(0., 2.03), vec2(1.72, .06)) * Sg;
  if (dc < .01) {
    vec3 cc = mfill(.82 + .06 * Lx);
    float dent = step(.5, fract(p.x * 11.)) * step(p.y, 1.99);
    cc = mix(cc, cMS * .85, dent * .8);
    col = solid(col, dc, cc, cInk, .0028);
  }
  // the pediment: a raking cornice, a deep tympanum with a gold sun in relief, laurel leaves, palmettes on top
  float dp = sdTri(vec2(p.x, p.y - 2.09), 1.68, .5) * Sg;
  if (dp < .01) {
    vec3 pc = mfill(.62 + .14 * Lx * clamp(p.x / 1.5, -1., 1.));
    float din = sdTri(vec2(p.x, p.y - 2.16), 1.5, .38);
    vec3 tc = mix(cDeep, cMS, .35);
    vec2 sp = p - vec2(0., 2.24);
    float r = length(sp), a = atan(sp.y, sp.x);
    float ray = step(.5, fract(a * 12. / (2. * PI))) * step(r, .24) * step(.13, r) * step(0., sp.y + .05);
    tc = mix(tc, goldRamp(.45), ray);
    tc = mix(tc, goldRamp(.55 + .25 * clamp(dot(normalize(sp + 1e-4), vec2(Lx, .5)), -1., 1.)), step(r, .115));
    tc = mix(tc, cInk * 1.4, smoothstep(.01, .0, abs(r - .115)) * .8);
    for (int k = 0; k < 5; k++) {
      float fk = float(k);
      for (int s = 0; s < 2; s++) {
        float sg = s == 0 ? -1. : 1.;
        vec2 lp = p - vec2(sg * (.42 + .22 * fk), 2.13 + .026 * fk);
        float le = length((rot(sg * (.45 - .05 * fk)) * lp) / vec2(.1, .028)) - 1.;
        tc = mix(tc, goldRamp(.5 + .3 * sg * Lx), step(le, 0.) * step(din, 0.));
      }
    }
    pc = mix(pc, tc, smoothstep(.0, -px / Sg, din));
    col = solid(col, dp, pc, cInk, .003);
    col = solid(col, (length(p - vec2(0., 2.63)) - .045) * Sg, goldRamp(.7), cInk, .0018);
    for (int s = 0; s < 2; s++) { float sg = s == 0 ? -1. : 1.; col = solid(col, (length(p - vec2(sg * 1.64, 2.12)) - .035) * Sg, goldRamp(.62), cInk, .0018); }
  }
  return col;
}

// direction B: a domed rotunda with gold ribs among hanging gardens
vec3 tholos(vec3 col, vec2 q, vec3 H, float open, float capAge, float bigk){
  vec2 p = (q - H.xy) / H.z; Sg = H.z;
  if (abs(p.x) > 2.6 || p.y < -.02 || p.y > 3.5) return col;
  col = steps(col, p, 1.9);
  float wd = sdBox(p - vec2(0., .88), vec2(1.18, .62)) * Sg;
  if (wd < .01) col = solid(col, wd, mix(cDeep, cMS, .25) * (.9 + .15 * smoothstep(.3, 1.5, p.y)), cInk, .0026);
  col = doorway(col, p, open);
  for (int k = 0; k < 7; k++) {
    float g = bigk > 0. ? smoothstep(float(k) * .24, float(k) * .24 + .22, capAge) * smoothstep(3.6, 2.6, capAge) * bigk : 0.;
    col = column(col, p, -1.2 + .4 * float(k), .26, 1.5, .092, g);
  }
  float da = sdBox(p - vec2(0., 1.66), vec2(1.46, .09)) * Sg;
  if (da < .01) col = solid(col, da, mfill(.62 + .08 * Lx), cInk, .0028);
  float df = sdBox(p - vec2(0., 1.86), vec2(1.46, .1)) * Sg;
  if (df < .01) {
    float fi = fract(p.x / .2 + .5) - .5;
    vec3 fc = mix(mfill(.7), goldRamp(.55), smoothstep(.12, .1, abs(fi)) * step(.0, .5 - abs(fi)) * step(abs(length(vec2(fi * .2, p.y - 1.86)) - .045), .02));
    col = solid(col, df, fc, cInk, .0028);
  }
  float dcor = sdBox(p - vec2(0., 2.0), vec2(1.56, .055)) * Sg;
  if (dcor < .01) col = solid(col, dcor, mfill(.84 + .06 * Lx), cInk, .0028);
  vec2 dp = p - vec2(0., 2.05);
  float dome = max(sdEll(dp, vec2(1.16, .82)), -dp.y) * Sg;
  if (dome < .01) {
    vec2 n = normalize(vec2(dp.x / 1.16, dp.y / .82) + 1e-4);
    float lt = clamp(.5 + .55 * dot(n, vec2(Lx, .45)), 0., 1.);
    vec3 dc = mfill(lt);
    float rib = smoothstep(.07, .0, abs(fract(dp.x / 1.34 * 3.5 + .5) - .5) * 2. - .78 * 0.) * 0.;
    float ribU = abs(fract(dp.x / 1.16 * 3.) - .5);
    dc = mix(dc, goldRamp(lt + .1), smoothstep(.06, .03, ribU) * step(.12, dp.y));
    dc = mix(dc, goldRamp(.5 + .3 * lt), smoothstep(.14, .1, dp.y) * step(0., dp.y));
    col = solid(col, dome, dc, cInk, .003);
    col = solid(col, sdBox(p - vec2(0., 2.95), vec2(.09, .1)) * Sg, mfill(.8), cInk, .002);
    col = solid(col, (length(p - vec2(0., 3.14)) - .055) * Sg, goldRamp(.75), cInk, .002);
    col = solid(col, sdSeg(p, vec2(0., 3.18), vec2(0., 3.36)) * Sg - .002, goldRamp(.6), cInk, .0012);
  }
  return col;
}

// the balustrade: vase balusters with piers every eighth post, a rail and a base rail; open where the stair comes down
vec3 balustrade(vec3 col, vec2 q, float gapx, float gapw){
  float by = q.y - FL;
  if (by < -.004 || by > .1) return col;
  if (abs(q.x - gapx) < gapw) return col;
  float pitch = .027;
  float x = mod(q.x + pitch * .5, pitch) - pitch * .5;
  float ty = clamp(by / .06, 0., 1.);
  float r = .0062 * (.45 + .6 * sin(PI * ty) + .22 * sin(PI * ty * 3. + .6));
  float dpost = max(abs(x) - r, max(-by, by - .06));
  float drail = sdBox(vec2(q.x, by - .069), vec2(9., .0075));
  float dbase = sdBox(vec2(q.x, by - .0035), vec2(9., .0045));
  float xp = mod(q.x + pitch * 4., pitch * 8.) - pitch * 4.;
  float dpier = min(sdBox(vec2(xp, by - .046), vec2(.0105, .05)), sdBox(vec2(xp, by - .098), vec2(.0145, .0055)));
  float d = min(min(dpost, drail), min(dbase, dpier));
  if (d > .006) return col;
  float lt = .72;
  if (d == dpost) lt = cyl(clamp(x / (r + .0015), -1., 1.), Lx) * (.7 + .3 * smoothstep(0., .02, by));
  else if (d == dpier) lt = clamp(.62 + .24 * Lx * clamp(xp / .0105, -1., 1.), 0., 1.);
  return solid(col, d, mfill(lt), cInk, .0018);
}
float balShadow(vec2 q, float gapx, float gapw){
  // the posts' shadows fall toward the viewer, away from the sun
  float dl = (FL - q.y);
  if (dl < 0. || dl > .12) return 0.;
  float m = mix(.9, .5, V);
  vec2 qs = vec2(q.x - sign(Lx) * dl * mix(.45, .9, V) * -1., FL + dl / m);
  if (abs(qs.x - gapx) < gapw) return 0.;
  float pitch = .027;
  float x = mod(qs.x + pitch * .5, pitch) - pitch * .5;
  float ty = clamp((qs.y - FL) / .06, 0., 1.);
  float r = .0062 * (.45 + .6 * sin(PI * ty) + .22 * sin(PI * ty * 3. + .6));
  float xp = mod(qs.x + pitch * 4., pitch * 8.) - pitch * 4.;
  float inPost = step(abs(x), r) * step(qs.y - FL, .06);
  float inPier = step(abs(xp), .0105) * step(qs.y - FL, .1);
  float rail = step(abs(qs.y - FL - .069), .0075);
  return max(max(inPost, inPier), rail) * smoothstep(.12, .0, dl) * .5;
}

// ── the terrace floor: perspective marble tiles with gold inlay, veins, a medallion; one space with the world ──
const float HY = .9;
vec3 floorCol(vec2 q){
  float z = 1. / (HY - q.y);
  vec2 tp = vec2(q.x * z * 1.3, z * 2.6);
  vec2 id = floor(tp), f = fract(tp);
  float tone = hash21(id);
  float far = smoothstep(0., FL, q.y);
  float t = .22 + .2 * tone + .14 * far;
  vec3 c = mfill(t);
  vec2 vp = tp * vec2(.9, .6) + id * 3.7;
  float vein = abs(fbm(vp * 1.6 + vec2(0., tone * 9.)) - .5);
  c = mix(c, cMS * .85, smoothstep(.03, .0, vein) * .5);
  c *= .97 + .05 * vnoise(tp * 7.);
  float e = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y));
  c = mix(c, goldRamp(.45 + .3 * far), smoothstep(.045, .02, e) * .7);
  c = mix(c, cInk * 1.1, smoothstep(.04, .0, e - .0) * .35);
  vec2 cc = f - .5; float dia = abs(cc.x) + abs(cc.y);
  c = mix(c, goldRamp(.55), smoothstep(.1, .07, dia) * step(.5, hash21(id + 5.)) * .8);
  float zc = 1. / (HY - .15);
  vec2 mc = tp - vec2(0., zc * 2.6);
  float rr = length(mc);
  c = mix(c, goldRamp(.5), (smoothstep(.1, .05, abs(rr - 2.6)) + smoothstep(.07, .03, abs(rr - 1.9)) * .7) * .5);
  return c;
}

// ── doves (outlined, shaded), feathers, motes ──
float dove(vec2 p, float flap){
  float body = sdEll(p, vec2(.5, .25));
  float head = length(p - vec2(.5, .13)) - .17;
  float tail = sdBox(p - vec2(-.62, -.02), vec2(.2, .1)) * .6;
  float w1 = sdEll(rot(-.15 - flap * .9) * (p - vec2(-.05, .16)) - vec2(0., .38), vec2(.17, .46));
  float w2 = sdEll(rot(.15 + flap * .5) * (p - vec2(0., .1)) + vec2(0., .22), vec2(.15, .38));
  return min(min(body, head), min(tail, min(w1, w2 * .9)));
}
vec3 oneDove(vec3 col, vec2 q, vec2 dp, float dirx, float sz, float ph){
  vec2 pp = (q - dp) / sz;
  if (abs(pp.x) > 1.7 || abs(pp.y) > 1.7) return col;
  pp.x *= dirx < 0. ? -1. : 1.;
  float flap = sin(uT * 9.5 + ph * 3.) * (uMove > 0. ? 1. : .6) + .4;
  float d = dove(pp, flap) * sz;
  vec3 dc = ramp3(clamp(.62 + pp.y * .55 - .1 * smoothstep(.0, .6, pp.x), 0., 1.), cMS, mix(cMM, vec3(1.), .5), vec3(1.));
  dc = mix(dc, vec3(.2, .13, .13), smoothstep(.06, .03, length(pp - vec2(.56, .16))));
  dc = mix(dc, vec3(1., .66, .3), smoothstep(.06, .03, length(pp - vec2(.7, .1))));
  return solid(col, d, dc, cInk * .9, .0013);
}
vec3 doves(vec3 col, vec2 q, float release){
  for (int i = 0; i < 6; i++) {
    float fi = float(i), ph = fi * 1.9;
    float sp = .2 + .05 * fi, ang = uT * sp + ph;
    vec2 cen = vec2((-.3 + (i < 4 ? 0. : .5)) * HW, HZ + .15 + .06 * mod(fi, 3.));
    vec2 dp = cen + vec2(cos(ang) * (.26 + .03 * fi), sin(ang * 1.3) * .09);
    float vx = -sin(ang) * (.26 + .03 * fi);
    dp.y += release * (.08 + .05 * fi);
    dp.x += release * .12 * (fi - 3.);
    float alarm = texture(uS, clamp((dp + vec2(uA * .5, 0.)) / vec2(uA, 1.), 0., 1.)).a;
    dp.y += smoothstep(.1, .6, alarm) * .09 * gain;
    col = oneDove(col, q, dp, vx, .021 + .002 * mod(fi, 3.), ph);
  }
  return col;
}
float feather(vec2 p){
  float lens = length(p / vec2(1., .26)) - 1.;
  float spine = sdSeg(p, vec2(-1.1, 0.), vec2(1.15, 0.)) - .03;
  return min(lens, spine);
}
vec3 feathers(vec3 col, vec2 q){
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    float spd = .016 + .006 * hash11(fi);
    float yy = 1.08 - fract(uT * spd + hash11(fi * 3.1)) * 1.2;
    float xx = (hash11(fi * 7.7) - .5) * uA * 1.1 + sin(uT * .5 + fi * 2.1) * .06;
    vec2 pp = rot(sin(uT * .7 + fi) * .9 + fi) * (q - vec2(xx, yy)) / .026;
    if (abs(pp.x) > 1.4 || abs(pp.y) > 1.4) continue;
    float d = feather(pp) * .026;
    vec3 fc = uAff > 1.5 ? mix(vec3(.12, .06, .06), vec3(1., .4, .1), smoothstep(.6, -.2, pp.x)) : mix(vec3(1.), cMM, .3) * (.9 + .1 * sin(fi));
    col = solid(col, d, fc, cInk * .8, .0009 * 1.2);
  }
  vec2 cs = vec2(.075);
  vec2 cid = floor(vec2(q.x + uA * .5, q.y) / cs);
  vec2 cuv = (cid + .5) * cs;
  float v = texture(uS, vec2(cuv.x / uA, cuv.y)).a;
  float hh = hash21(cid + 4.);
  if (v > .12 && hh > .45) {
    vec2 j = (hash22(cid + 9.) - .5) * cs * .5;
    vec2 c = vec2(cuv.x - uA * .5, cuv.y) + j + vec2(sin(uT * 2. + hh * 9.) * .012, (1. - v) * -.07 + .02);
    vec2 pp = rot(hh * 6. + (1. - v) * 3.) * (q - c) / .03;
    if (abs(pp.x) < 1.4 && abs(pp.y) < 1.4) col = solid(col, feather(pp) * .03, uAff > 1.5 ? vec3(1., .45, .12) : vec3(1., .99, .95), cInk * .8, .001);
  }
  return col;
}
vec3 motes(vec3 col, vec2 q){
  vec2 cs = vec2(.05);
  vec2 cid = floor(vec2(q.x + uA * .5, q.y) / cs);
  float h = hash21(cid);
  if (h < .93 || q.y < FL) return col;
  vec2 c = (cid + .2 + .6 * hash22(cid + 3.)) * cs - vec2(uA * .5, 0.);
  c.y += sin(uT * .6 + h * 20.) * .008; c.x += cos(uT * .5 + h * 11.) * .006;
  float tw = .5 + .5 * sin(uT * 2.2 + h * 40.);
  return col + mix(cGold, vec3(1.), .4) * smoothstep(.0035, .0, length(q - c)) * tw * .6;
}

float spillAt(vec2 q, vec3 H){
  float door = H.y + .28 * H.z;
  float w = .2 * H.z + max(door - q.y, 0.) * .9;
  return smoothstep(w, w * .45, abs(q.x - H.x)) * smoothstep(door + .02, door - .2, q.y) * smoothstep(-.02, .2, q.y);
}

float gPart, gOpen, gCapAge, gCapK;
vec3 HERO;
vec3 seaBase(float y){ return mix(cCS, cCM, smoothstep(FL, HZ, y)); }

vec3 world(vec2 q, vec2 qd, bool lite){
  vec3 col = skyAt(q);
  if (!lite) {
    col = cumulus(col, qd, HZ + .085, .045, 7.7, .5, .002, 0., 0.);
    col = island(col, q, 0, 1.);
    col = island(col, q, 1, 1.);
    col = cumulus(col, qd, HZ + .045, .05, 2.1, .38, .005, 0., 0.);
    col = island(col, q, 2, 1.);
    col = island(col, q, 3, 1.);
    col = cumulus(col, qd, HZ + .02, .045, 4.9, .3, .007, 0., 0.);
    col = island(col, q, 4, .8);
    vec4 fI = ISL[4];
    col = waterfall(col, q, vec2(fI.x * HW - fI.z * .98, fI.y - fI.z * .1), .011, HZ - .03);
  }
  col = mix(col, seaBase(q.y), smoothstep(HZ + .004, HZ - .004, q.y));
  col = cumulus(col, qd, HZ - .012, .032, 11.3, .55, .004, 1., gPart);
  col = cumulus(col, qd, HZ - .042, .042, 3.7, .36, .008, 1., gPart);
  col = cumulus(col, qd, HZ - .078, .054, 8.1, .18, .012, 1., gPart);
  if (V < .5) col = temple(col, q, HERO, gOpen, gCapAge, gCapK); else col = tholos(col, q, HERO, gOpen, gCapAge, gCapK);
  float side = smoothstep(2.5 * HERO.z, 2.9 * HERO.z, abs(q.x - HERO.x));
  vec3 wisp = cumulus(col, qd, FL + .012, .07, 13.4, .05, .017, 1., gPart);
  col = mix(col, wisp, side);
  col += mix(vec3(1., .9, .62), vec3(1.), .3) * spillAt(q, HERO) * gOpen * .4 * step(HZ * 0., q.y);
  col = balustrade(col, q, HERO.x, 2.3 * HERO.z + .02);
  return col;
}

vec3 bigFx(vec3 col, vec2 q, float k, float age, float kind){
  vec2 d = q - sunP; float r = length(d);
  if (kind < 1.5) {                       // small straight: a flock of doves trailing ribbons of light
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float x = (age / 2.2 - .12 - fi * .045) * (uA + .8) - uA * .5 - .4;
      float y = .6 + .035 * fi + .02 * sin(age * 3. + fi * 1.3);
      float rib = exp(-pow((q.y - y - sin((q.x - x) * 30. - age * 6.) * .007) / .0026, 2.)) * step(q.x, x) * smoothstep(.55, .0, x - q.x);
      col = mix(col, goldRamp(.85), rib * k * .75);
      col = oneDove(col, q, vec2(x, y), 1., .022, fi);
    }
  } else if (kind < 2.5) {                // straight: a stair of light up to the sun
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      float on = smoothstep(fi * .2, fi * .2 + .22, age);
      vec2 a0 = mix(vec2(HERO.x + .55, FL + .08), sunP - vec2(.06, .05), fi / 8.);
      float s = sdBox(q - a0, vec2(.07, .009)) ;
      col = mix(col, goldRamp(.78), cov(s) * on * k * .8);
      col = mix(col, cInk, smoothstep(.003, .0, abs(s)) * on * k * .35);
      col += cGold * exp(-length(q - a0) * 20.) * on * k * .12;
    }
  } else if (kind > 5.5 || (kind > 4.5)) {  // yacht and win: the sea of clouds parts under a halo and a few slow rings
    float open = smoothstep(0., 1.2, age) * k;
    float rays = pow(smoothstep(.45, .85, vnoise(vec2(atan(d.y, d.x) * 9. + age * .3, 1.)) * .55 + vnoise(vec2(atan(d.y, d.x) * 24. - age * .2, 4.)) * .45), 1.5);
    col = mix(col, mix(col, vec3(1., .96, .8), .7), rays * exp(-r * .9) * .35 * open);
    float ringR = fract(age * .3) * 1.5;
    col = mix(col, goldRamp(.85), smoothstep(.012, .0, abs(r - ringR)) * smoothstep(1.5, .3, ringR) * k * .8);
    col = mix(col, goldRamp(.85), smoothstep(.01, .0, abs(r - (.17 + .02 * sin(age * 2.)))) * open * .8);
    if (kind > 5.5) {                     // win: a rainbow arch over the terrace
      float rr = length(vec2((q.x - HERO.x * .3) * .6, q.y - .1));
      float band = (rr - .78) / .1;
      if (band > 0. && band < 1. && q.y > FL) {
        vec3 rb = .55 + .45 * cos(6.2832 * (band * .75 + vec3(0., .33, .67)));
        col = mix(col, rb, .38 * smoothstep(0., .4, age) * k * smoothstep(0., .12, band) * smoothstep(1., .88, band));
      }
    }
  }
  return col;
}

${HEAVEN_FX}
${grade ?? ""}
void main(){
  px = max(fwidth(vUv.y) * 1.1, 1e-4);
  V = ${grade ? "0." : "step(.5, uVar)"};
  HW = max(uA * .5, .8);
  sunP = mix(vec2(${HEAVEN2.sun[0].join(",")}), vec2(${HEAVEN2.sun[1].join(",")}), V) * vec2(HW, 1.);
  cTop = ${pal("top")}; cMid = ${pal("mid")}; cLow = ${pal("low")}; cCS = ${pal("cloudS")}; cCM = ${pal("cloudM")}; cCL = ${pal("cloudL")};
  cGold = ${pal("gold")}; cMS = ${pal("marS")}; cMM = ${pal("marM")}; cML = ${pal("marL")}; cMG = ${pal("marG")}; cInk = ${pal("ink")}; cDeep = ${pal("deep")};
  cRS = ${pal("rockS")}; cRM = ${pal("rockM")}; cRL = ${pal("rockL")}; cGS = ${pal("grassS")}; cGM = ${pal("grassM")}; cGL = ${pal("grassL")};
  HERO = vec3(${HEAVEN2_HERO[0]} * HW, ${HEAVEN2_HERO[1]}, ${HEAVEN2_HERO[2]});
  Lx = clamp(normalize(sunP - vec2(HERO.x, .5)).x * 1.8, -1., 1.);
  vec2 q = vec2((vUv.x - .5) * uA, vUv.y);
  fld = texture(uS, vUv);
  gain = uAff < .5 ? 1. : uAff < 1.5 ? 1.4 : 1.15;
  tintR = uAff > 1.5 ? vec3(1., .3, .12) : cGold;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r);
  vec2 qd = q + grad * .1 * gain;
  float bk = uBig > 0. ? uBigKind : 0.;
  gPart = bk > 4.5 ? smoothstep(0., 1.4, uBigAge) * uBig : 0.;
  gOpen = abs(bk - 4.) < .5 ? smoothstep(0., .5, uBigAge) * uBig : 0.;
  gCapAge = abs(bk - 3.) < .5 ? uBigAge : 0.;
  gCapK = abs(bk - 3.) < .5 ? uBig : 0.;
  float wv = fld.r, bl = fld.b;
  float heat = clamp(bl * 1.3 + abs(wv) * 3. + fld.a * .6, 0., 1.);

  vec3 col;
  if (q.y >= FL) {
    col = world(q, qd, false);
  } else {
    // the terrace: tiles, a soft mirror of the balustrade, sky and clouds that the dice's waves rock, the balustrade's cast shadows
    float dl = FL - q.y;
    col = floorCol(q);
    vec2 qr = vec2(q.x + grad.x * .5 * gain + sin(q.y * 80. + uT * .4 * uMove) * .0015, FL + dl * .85 + grad.y * .3 * gain);
    vec3 rc = world(qr, qr, true);
    col = mix(col, rc, .06 + .3 * smoothstep(.2, .0, dl));
    float sh = balShadow(q, HERO.x, 2.3 * HERO.z + .02);
    col = mix(col, cMS * .75, sh);
    col = mix(col, mix(col, vec3(1., .9, .62), .65), spillAt(q, HERO) * gOpen * .55);
    col = mix(col, mix(col, cMG, .75), smoothstep(.02, .08, abs(wv)) * .35 * gain);
  }
  if (q.y >= FL - .001) {
    col = doves(col, q, gOpen);
    col = feathers(col, q);
    col = motes(col, q);
  }
  // Lv.3: the dice on the weather (kept subtle: light, not a glow that buries the picture)
  col += tintR * fld.a * .08 * gain;
  col = mix(col, col + mix(tintR, vec3(1., .98, .9), .4) * .5, smoothstep(.45, .9, bl) * .28 * gain);
  if (uAff > 1.5) {                       // hell dice on heaven: ember veins run through the marble and the clouds go to ash where the dice act
    float cr = vedge(q * 7. + 3., .85);
    float line = smoothstep(.02, .004, cr);
    col = mix(col, vec3(.1, .02, .02), line * heat * .8 * step(q.y, FL));
    col += vec3(1., .35, .1) * line * heat * 1.0 * step(q.y, FL);
    col = mix(col, vec3(dot(col, vec3(.33))) * vec3(.9, .72, .74), heat * .45 * step(FL, q.y));
  }
  col = bigFx(col, q, uBig, uBigAge, uBig > 0. ? uBigKind : 0.);
  col = heavenFx(col, q, grad);
${grade ? "  col = heavenGrade(col, q, grad);\n" : ""}  vec2 vq = vUv - .5;
  col *= 1. - smoothstep(.5, 1.05, length(vq * vec2(1.05, 1.15))) * .16;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

const gather = (rt: Rt, sp: Splats) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.05 + 0.03 * im.s, (im.kind === "land" ? 0.5 : 0.28) * im.s, 0.55 + 0.4 * im.s, 0);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.075, 0, 0, 0.8);
};
export const heaven2Scene = () => celScene("board.heaven.v2", UPDATE, drawSrc(null), gather);
/** The lab-only grading candidates on the product picture (CELESTIAL-INFERNAL-6). */
export const heaven2GradeScene = (id: string, gradeGlsl: string) => celScene(id, UPDATE, drawSrc(gradeGlsl), gather);
