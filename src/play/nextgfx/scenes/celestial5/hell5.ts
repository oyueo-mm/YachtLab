import { DRAW_HEAD } from "../sim";
import { celScene } from "../celestial/base";
import { KIT2 } from "../celestial2/glsl2";
import { COLUMNS } from "../celestial2/fx4";
import { UPDATE5, gather5, KIT5 } from "./kit5";

/**
 * 지옥 4차 (CELESTIAL-INFERNAL-7, lab only): the hell board redrawn from nothing, not a regrade of the product picture.
 * Composition: one centred, symmetric view. A colossal horned skull is carved into a black cliff in front of a blood moon; its eyes burn, its open mouth bares
 * fangs and pours a river of lava toward the tray; bone ribs arch up from both banks, smoke and embers climb the sky. The tray floor stays dark basalt with
 * a dim red glow where the river reaches it and faint cracks (dice stay readable).
 * Lv.1 a finished still. Lv.2 the lava flows, the eyes flicker, embers rise, smoke drifts. Lv.3 the dice's waves bend the river, a landing flares the eyes and
 * the lava surges, a die at rest heats the cracks; dice affinity: hell dice flare the eyes and the river, heaven dice send columns of pale light through the smoke.
 */
const draw = () => `${DRAW_HEAD}
uniform float uAff, uLv;
${KIT2}
${KIT5}
${COLUMNS}
const float FL = .36;
const vec2 SK = vec2(0., .69);
vec4 fld;
float gain, flare, eyeK;
vec3 inkC = vec3(.03, .01, .05);
vec3 bS = vec3(.09, .05, .13), bM = vec3(.22, .12, .26), bL = vec3(.5, .24, .26), bG = vec3(.92, .5, .38);

vec3 lavaRamp(float t){
  t = clamp(t, 0., 1.);
  vec3 c = mix(vec3(.3, .03, .04), vec3(.92, .22, .05), smoothstep(.0, .45, t));
  c = mix(c, vec3(1., .66, .16), smoothstep(.4, .75, t));
  return mix(c, vec3(1., .94, .66), smoothstep(.78, 1., t));
}

vec3 skyCol(vec2 q){
  float t = clamp((q.y - FL) / (1. - FL), 0., 1.);
  vec3 c = mix(vec3(.62, .13, .1), vec3(.3, .06, .16), smoothstep(.0, .4, t));
  c = mix(c, vec3(.1, .03, .14), smoothstep(.3, .85, t));
  // the blood moon behind the skull, with a rough face and a hot rim
  vec2 d = q - SK - vec2(0., .06);
  float r = length(d);
  float moon = smoothstep(.255 + px, .255 - px, r);
  float face = fbm3(d * 9. + 2.);
  vec3 mc = mix(vec3(.7, .08, .08), vec3(1., .34, .14), smoothstep(.3, .75, face) * .7 + smoothstep(.255, .1, r) * .3);
  mc *= .8 + .35 * smoothstep(.12, .25, r);
  c = mix(c, mc, moon);
  c += vec3(1., .3, .12) * exp(-max(r - .25, 0.) * 7.) * .28;
  // smoke columns: slow, dark, lit from below
  float sm = fbm3(vec2(q.x * 3.2 + sin(q.y * 4. + uT * .15) * .15, q.y * 2.4 - uT * .035));
  c = mix(c, vec3(.08, .03, .09), smoothstep(.5, .8, sm) * .55 * smoothstep(.0, .5, t));
  return c;
}

// the far ridge and the cliff that holds the skull
float ridge(float x){
  float ax = abs(x);
  float h = mix(.7, .43, smoothstep(.12, 1.3, ax));
  h += .035 * (vnoise(vec2(ax * 5., 1.)) - .5) + .02 * sin(ax * 23.);
  float spike = pow(max(0., 1. - abs(fract(ax * 3.3 + .15) - .5) * 5.2), 1.4);
  return h + spike * .06 * smoothstep(.3, .9, ax);
}

vec3 mountains(vec3 col, vec2 q){
  // a far range, hazed red
  float far = .5 + .06 * vnoise(vec2(q.x * 3. + 4., 3.)) + .03 * sin(q.x * 11.);
  col = mix(col, vec3(.2, .05, .1), smoothstep(px, -px, q.y - far) * .9);
  // the cliff: dark basalt with a rim of red light along its upper edge
  float h = ridge(q.x);
  float d = q.y - h;
  vec3 rock = mix(bS, bM, smoothstep(.0, .2, .5 - q.y + .1) * .0 + vnoise(q * vec2(9., 14.)) * .5);
  rock += vec3(.5, .12, .08) * exp(-(h - q.y) * 11.) * .35;
  // vertical strata give it weight
  rock *= .85 + .3 * vnoise(vec2(q.x * 22., q.y * 3.));
  col = mix(col, inkC, cov(d - .0));
  col = mix(col, rock, cov(d + .004));
  return col;
}

// the skull: one symmetric solid with a lit side, sockets, nose, brow cracks, fangs, and two great horns (drawn in its own scaled space; SC grows it)
const float SC = 1.2;
vec3 skull(vec3 col, vec2 q){
  vec2 p = (vec2(abs(q.x), q.y) - SK) / SC;
  float sd = q.x < 0. ? -1. : 1.;
  // horns first (behind): an arc around H that thins to a point; the root is at the left of H, the tip bends up and in
  vec2 H = vec2(.36, .0);
  vec2 hp = p - H;
  float hr = length(hp);
  float ha = atan(hp.y, hp.x);
  float tip = .36 * 3.14159, rootA = 3.14159;
  float k = clamp((rootA - ha) / (rootA - tip), 0., 1.);
  float thick = mix(.056, .004, pow(k, .8));
  float hd = abs(hr - .24) - thick;
  hd = ha < tip ? 1. : hd;
  float ridgeL = smoothstep(.35, .65, sin(ha * 46.) * .5 + .5);
  float hlit = clamp(.55 - (hp.x / max(hr, .001)) * .5 + (hp.y / max(hr, .001)) * .35 + (ridgeL - .5) * .18, 0., 1.);
  col = solid(col, hd * SC, ramp4(hlit, bS, bM, mix(bM, bL, .6), bL), inkC, .0044);
  // cranium + cheek block, fused
  float cr = sdEll(p - vec2(0., .035), vec2(.175, .15));
  float ck = sdBox(p - vec2(0., -.112), vec2(.12, .098)) - .012;
  float sk = smin(cr, ck, .06);
  float lit = clamp(.58 + (p.y + .1) * .9 - p.x * 1.3, 0., 1.);
  vec3 bone = ramp4(clamp(lit * (.88 + .24 * vnoise(p * 22.)), 0., 1.), bS, bM, bL, bG);
  bone += vec3(.5, .1, .06) * exp(-(p.y + .18) * 9.) * .35 * step(p.y, 0.);
  col = solid(col, sk * SC, bone, inkC, .005);
  float inside = step(sk, 0.);
  // old cracks across the bone and a chipped cheek
  float c1 = abs(p.x - .1 + .016 * sin(p.y * 61.) + p.y * .35);
  col = mix(col, inkC, cov2(c1, .0012 / SC) * step(-.02, p.y) * step(p.y, .12) * inside * .75);
  float c2 = abs(p.x - .13 + .012 * sin(p.y * 53.) - p.y * .25);
  col = mix(col, inkC, cov2(c2, .001 / SC) * step(-.11, p.y) * step(p.y, -.04) * inside * .75);
  // a seam up the crown and the brow ridge
  col = mix(col, inkC, cov2(abs(p.x - .02 * sin(p.y * 34.)), .0014 / SC) * step(.07, p.y) * step(p.y, .17) * inside * .8);
  col = mix(col, inkC, cov(sdSeg(p, vec2(.03, .056), vec2(.118, .1)) * SC - .006) * inside * .9);
  // eye sockets: tilted, with a fire that flares (Lv.2 flicker, Lv.3 landings, devil dice)
  vec2 ep = rot(.3) * (p - vec2(.074, .012));
  float es = sdEll(ep, vec2(.056, .038));
  col = solid(col, es * SC, inkC * 1.4, inkC, .0036);
  float fire = .66 + .2 * sin(uT * 3.1 + q.x * 3.) * (uLv > 1.5 ? 1. : 0.) + .5 * eyeK;
  vec3 eyeC = lavaRamp(.5 + .25 * fire + .2 * eyeK);
  col = mix(col, eyeC, cov(es * SC + .008) * clamp(fire, 0., 1.3));
  col = mix(col, lavaRamp(.95), cov(length(ep) * SC - .006) * clamp(fire, 0., 1.));
  col += vec3(1., .4, .12) * exp(-max(es * SC, 0.) * 20.) * .3 * fire;
  // nose: a small upside-down triangle
  col = solid(col, triN(vec2(p.x, -(p.y + .046)), .026, .04) * SC, inkC * 1.5, inkC, .003);
  // the mouth: wide, dark, glowing deep inside
  float mouth = sdBox(p - vec2(0., -.166), vec2(.1, .04));
  vec3 glow = lavaRamp(.5 + .32 * smoothstep(-.24, -.13, p.y) + .15 * eyeK);
  col = mix(col, inkC, cov(mouth * SC - .003));
  col = mix(col, glow, cov(mouth * SC + .003));
  // fangs: upper ones hang from the lip, lower ones rise from the jaw
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float fx = abs(p.x) - (.0 + fi * .047) * 1.;
    float hgt = .034 + .018 * (1. - abs(fi) / 4.);
    float up = triN(vec2(abs(p.x) - fi * .047, -(p.y + .126)), .0175, hgt) * SC;
    float dn = triN(vec2(abs(p.x) - fi * .047 - .0235, p.y + .206), .015, hgt * .8) * SC;
    dn = fi > 1.5 ? 1. : dn;
    vec3 fang = ramp3(clamp(.7 - (abs(p.x) - fi * .047) * 10., 0., 1.), bM, bL, bG);
    col = solid(col, up, fang, inkC, .0028);
    col = solid(col, dn, fang * .92, inkC, .0028);
  }
  return col;
}

// chains hanging from the horn tips down to the ribs
vec3 chains(vec3 col, vec2 q){
  vec2 p = vec2(abs(q.x), q.y);
  vec2 A = vec2(.55, .955), B = vec2(.98, .5);
  float d = 9.;
  vec2 prev = A;
  for (int i = 1; i <= 10; i++) {
    float t = float(i) / 10.;
    vec2 pt = mix(A, B, t) + vec2(-.1 * sin(t * 3.14159), -.12 * sin(t * 3.14159 * .5));
    d = min(d, sdSeg(p, prev, pt));
    prev = pt;
  }
  float link = smoothstep(.3, .7, sin((p.x + p.y) * 210.) * .5 + .5);
  col = mix(col, inkC, cov(d - .0052));
  col = mix(col, mix(bM, bL, link), cov(d - .0034));
  return col;
}

// bone ribs arching over both banks
vec3 ribs(vec3 col, vec2 q){
  float ax = abs(q.x);
  float sd = q.x < 0. ? -1. : 1.;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float cx = .56 + .26 * fi;
    float R = .17 + .035 * fi;
    vec2 cc = vec2(cx + R * .0, FL + .008 + .02 * fi);
    vec2 d = vec2(ax, q.y) - cc;
    float a = atan(d.y, d.x);
    float r = length(d);
    // the rib rises from the ground at the outer side and bends over toward the river
    float arc = clamp(a / 2.35, 0., 1.);
    float inside = (a > 0. && a < 2.35) ? 1. : 0.;
    float thick = mix(.03, .004, pow(arc, .8)) * (1. - .08 * fi);
    float dd = abs(r - R) - thick;
    dd = inside > .5 ? dd : 1.;
    vec3 bf = ramp4(clamp(.55 - (d.x / max(r, .001)) * .35 + .2 * (1. - arc), 0., 1.) + (hash11(fi * 3.1) - .5) * .06, bS, bM, bL, bG);
    col = solid(col, dd, bf, inkC, .0036);
  }
  return col;
}

vec3 lavaRiver(vec3 col, vec2 q, vec2 grad){
  // the river runs from the mouth down to the tray's edge, widening toward the viewer
  float yTop = .45;
  float t = clamp((yTop - q.y) / (yTop - FL + .02), 0., 1.);
  float w = mix(.075, .34, pow(t, .82));
  float ax = abs(q.x + grad.x * .3);
  if (q.y > yTop + .004 || q.y < FL - .03) return col;
  float edge = ax - w;
  // flow: noise advected downward (toward the viewer) with perspective stretch
  float z = 1. / (.62 - q.y);
  vec2 fp = vec2(q.x * z * 1.1, z * 1.5 + uT * .32 * (uLv > 1.5 ? 1. : 0.));
  float n = fbm(fp * 1.3 + grad * 4.);
  float crust = smoothstep(.46, .62, fbm3(fp * 2.4 + 7.));
  float heat = clamp(.6 + .5 * (n - .5) * 1.6 + .25 * eyeK + .3 * flare - crust * .45 + fld.r * 1.2, 0., 1.);
  vec3 lava = lavaRamp(heat);
  // banks: black crust with a glowing lip
  col = mix(col, inkC, cov(edge - .0));
  col = mix(col, lava, cov(edge + .006));
  col = mix(col, vec3(1., .72, .24), cov2(abs(edge + .01), .004) * .5);
  // glow bleeding onto the cliff beside it
  col += vec3(1., .28, .08) * exp(-max(edge, 0.) * 14.) * .22 * smoothstep(yTop, yTop - .06, q.y);
  return col;
}

vec3 floorCol(vec2 q, float bless){
  float dl = FL - q.y;
  float z = 1. / (.66 - q.y);
  vec2 tp = vec2(q.x * z * 1.2, z * 2.4);
  float vn = fbm3(tp * 1.4);
  vec3 c = mix(vec3(.09, .06, .14), vec3(.15, .1, .21), smoothstep(.3, .8, vn));
  // plate joints
  vec2 e = abs(fract(tp) - .5);
  float joint = smoothstep(.482, .5, max(e.x, e.y));
  c = mix(c, vec3(.03, .02, .06), joint * .8);
  // cracks glow where the river's heat is and where a die rests
  float cr = vedge(tp * 1.1 + 3., .85);
  float line = smoothstep(.03, .006, cr);
  float near = exp(-pow(q.x / .5, 2.)) * smoothstep(.55, .0, dl);
  float heatC = clamp(.03 + near * .7 + bless * 1.2 + abs(fld.r) * 2. + flare * .6, 0., 1.);
  c += lavaRamp(.45 + heatC * .4) * line * heatC * .6;
  // red light pooling from the river's end
  c += vec3(.55, .1, .04) * exp(-pow(q.x / .42, 2.)) * smoothstep(.2, .0, dl) * .35;
  c *= 1. - smoothstep(.15, .0, q.y) * .15;
  return c;
}

vec3 embers(vec3 col, vec2 q){
  if (uLv < 1.5) return col;
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    vec2 p = vec2(q.x * (10. + 5. * fk) + sin(q.y * 6. + uT * .5 + fk * 3.) * .5, q.y * (7. + 3. * fk) - uT * (.32 + .12 * fk));
    float s = sparkAt(p + fk * 17., .88 - .04 * fk);
    float tw = .5 + .5 * sin(uT * 3. + p.x * 2.1 + fk);
    col += vec3(1., .5 + .2 * tw, .14) * s * tw * .8 * smoothstep(FL - .02, FL + .1, q.y) * smoothstep(1., .6, q.y);
  }
  return col;
}

void main(){
  px = max(fwidth(vUv.y) * 1.1, 1e-4);
  vec2 q = vec2((vUv.x - .5) * uA, vUv.y);
  fld = texture(uS, vUv);
  gain = uAff < .5 ? 1. : uAff < 1.5 ? .85 : 1.45;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r);
  vec2 qd = q + grad * .08 * gain;
  float bl = fld.b;
  flare = clamp(fld.a * .9, 0., 1.);
  float bigR = uBig > 0. ? uBig : 0.;
  flare = max(flare, bigR * exp(-uBigAge * 1.1) * .9);
  eyeK = clamp(flare * gain + (uAff > 1.5 ? .35 : 0.) * (uLv > 1.5 ? 1. : 0.), 0., 1.);
  // narrow trays (a phone held upright) draw the whole picture smaller about the stair's foot instead of cropping it
  float kz = min(1., uA / 1.6);
  vec2 qw = vec2(qd.x / kz, FL + (qd.y - FL) / kz);
  float pxS = px;
  px = pxS / kz;
  vec3 col;
  if (q.y >= FL - .02) {
    col = skyCol(qw);
    col = mountains(col, qw);
    col = lavaRiver(col, qw, grad);
    col = skull(col, qw);
    col = chains(col, qw);
    col = ribs(col, qw);
    px = pxS;
    if (q.y < FL) col = floorCol(q, bl);
  } else {
    px = pxS;
    col = floorCol(q, bl);
  }
  px = pxS;
  if (uBig > 0.) {
    float r = length(qw - SK);
    col += vec3(1., .42, .12) * exp(-pow((r - uBigAge * .7) / .05, 2.)) * uBig * .5;
  }
  col += vec3(1., .3, .1) * fld.a * .06 * gain;
  if (uAff > 0.5 && uAff < 1.5) {             // heaven dice: pale columns of light through the smoke
    float cs = columnOf(q, false);
    col += vec3(.95, .9, .75) * cs * .42 * smoothstep(.0, .2, q.y);
  }
  if (uAff > 1.5) {                           // hell dice: the river runs hotter, columns of fire
    float cs = columnOf(q, true);
    col += vec3(1., .42, .1) * cs * .5 * smoothstep(.0, .2, q.y);
  }
  col = embers(col, q);
  vec2 vq = vUv - .5;
  col *= 1. - smoothstep(.5, 1.05, length(vq * vec2(1.05, 1.15))) * .2;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

export const hell5Scene = (id: string) => celScene(id, UPDATE5, draw(), gather5);
