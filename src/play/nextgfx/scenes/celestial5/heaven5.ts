import { DRAW_HEAD } from "../sim";
import { celScene } from "../celestial/base";
import { KIT2 } from "../celestial2/glsl2";
import { COLUMNS } from "../celestial2/fx4";
import { UPDATE5, gather5, KIT5 } from "./kit5";

/**
 * 천국 4차 (CELESTIAL-INFERNAL-7, lab only): the heaven board redrawn from nothing, not a regrade of the product picture.
 * Composition: one centred, symmetric, one-point view. A great gold ring of light stands on a platform at the top of a long stair of marble and cloud that
 * climbs from the tray; two vast folded wings of marble feathers open from the ring's sides; haloes and rays fan out behind it; slender spires and low
 * cloud banks recede to both sides. The floor of the tray stays plain pale marble with a soft rose carpet running to the stair (dice stay readable).
 * Lv.1 a finished still. Lv.2 the rays turn, the haloes spin, the wings breathe, clouds drift, motes of light rise. Lv.3 the dice's waves bend the picture,
 * a landing flashes the ring, a die at rest warms the marble; dice affinity: heaven dice raise columns of light, hell dice scorch the marble and redden the ring.
 */
const draw = () => `${DRAW_HEAD}
uniform float uAff, uLv;
${KIT2}
${KIT5}
${COLUMNS}
const float FL = .36;
const vec2 PC = vec2(0., .69);
const float RR = .165;
vec4 fld;
float gain;
vec3 gold = vec3(1., .82, .38), goldD = vec3(.78, .5, .18), inkC = vec3(.2, .12, .36);
vec3 mL = vec3(1., .97, .98), mM = vec3(.86, .8, .96), mS = vec3(.62, .55, .84);

vec3 skyCol(vec2 q){
  float t = clamp((q.y - FL) / (1. - FL), 0., 1.);
  vec3 c = mix(vec3(1., .84, .62), vec3(.96, .62, .76), smoothstep(.0, .42, t));
  c = mix(c, vec3(.5, .4, .84), smoothstep(.32, .76, t));
  c = mix(c, vec3(.15, .13, .46), smoothstep(.66, 1., t));
  float r = length(q - PC);
  c += vec3(1., .86, .56) * exp(-r * 3.) * .6;
  float a = atan(q.y - PC.y, q.x - PC.x);
  float ray = smoothstep(.2, .95, sin(a * 13. + uT * .06) * .5 + .5) * smoothstep(.55, .95, sin(a * 5. - uT * .04) * .5 + .5 + .4);
  c += vec3(1., .9, .66) * ray * exp(-r * 1.7) * .2;
  // the faint stars of the upper sky
  c += vec3(1., .95, .9) * sparkAt(q * 26., .93) * smoothstep(.62, .9, t) * (.5 + .5 * sin(uT * 1.3 + q.x * 40.));
  return c;
}

vec3 halos(vec3 col, vec2 q){
  float r = length(q - PC), a = atan(q.y - PC.y, q.x - PC.x);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float rk = .245 + .075 * fk;
    float ln = cov2(abs(r - rk), .0016);
    float dash = smoothstep(.1, .3, sin(a * (30. + 10. * fk) + uT * (.07 + .03 * fk) * (mod(fk, 2.) < .5 ? 1. : -1.)));
    col = mix(col, gold, ln * dash * (.75 - .15 * fk));
    col = mix(col, vec3(1., .96, .85), cov2(abs(r - rk - .012), .0007) * .45);
  }
  return col;
}

// distant spires fading into the haze, repeating out to both sides of the stair
vec3 spires(vec3 col, vec2 q){
  float ax = abs(q.x);
  if (ax < .46) return col;
  float cw = .17;
  float id = floor((ax - .46) / cw);
  float cx = .46 + (id + .5) * cw;
  float h1 = hash11(id * 3.17 + 2.), h2 = hash11(id * 7.31 + 5.);
  float top = .5 + .09 + .17 * h1 * exp(-id * .12) + .03 * h2;
  float w = .018 + .012 * h2;
  vec2 p = vec2(ax - cx, q.y);
  float body = sdBox(p - vec2(0., (FL + .1 + top - .07) * .5), vec2(w, (top - .07 - FL - .1) * .5));
  float cap = triN(p - vec2(0., top - .07), w * 1.2, .07);
  float d = min(body, cap);
  float haze = clamp(.35 + id * .06, 0., .8);
  vec3 fillc = mix(mix(mM, mS, step(0., p.x) * .8 + .1), vec3(.9, .7, .8), haze);
  vec3 f = solid(col, d, fillc, mix(inkC, vec3(.7, .5, .8), haze), .003);
  // bands and a little arched window
  f = mix(f, mix(gold, vec3(.9, .7, .8), haze), cov2(abs(p.y - (top - .14)), .0022) * step(abs(p.x), w) * .8);
  f = mix(f, inkC, cov(sdBox(p - vec2(0., FL + .17 + .05 * h1), vec2(w * .22, .018))) * step(.3, h1) * .7);
  // gold tip
  f = mix(f, mix(gold, vec3(1., .85, .7), haze), cov(cap) * step(top - .03, q.y) * .95);
  // a slow ring of light around some spires
  float ringA = step(.7, h2) * cov2(abs(length(p - vec2(0., top + .03 + .01 * sin(uT * .8 + id))) - .026), .0016);
  f = mix(f, gold, ringA * .8);
  return f;
}

vec3 wings(vec3 col, vec2 q){
  vec2 p = vec2(abs(q.x), q.y) - PC;
  float side = q.x < 0. ? -1. : 1.;
  for (int layer = 0; layer < 2; layer++) {
    float ls = layer == 0 ? 1. : .52;
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      float t = fi / 8.;
      float th = .95 - t * 1.5 - float(layer) * .05;                 // where on the ring it grows from (up-outward to down-outward)
      vec2 root = RR * .9 * vec2(cos(th), sin(th));
      float ph = mix(.5, -.58, t) + .02 * sin(uT * .55 + fi * .6 + float(layer)) * (uLv > 1.5 ? 1. : 0.);
      vec2 dir = vec2(cos(ph), sin(ph));
      float len = (.2 + .2 * sin(t * 3.14159 * .92 + .2)) * ls;
      float wd = (.034 + .012 * sin(t * 3.14159)) * (layer == 0 ? 1. : 1.15);
      vec2 c = root + dir * len * .5;
      vec2 pe = p - c;
      vec2 loc = vec2(dot(pe, vec2(dir.y, -dir.x)), dot(pe, dir));
      float d = sdEll(loc, vec2(wd, len * .5));
      if (d < px * 3.) {
        float u = loc.y / (len * .5) * .5 + .5;                        // 0 root .. 1 tip
        float s = clamp(.82 - u * .35 + (loc.x / wd) * .28 * side * (layer == 0 ? 1. : .6) + (layer == 1 ? .1 : 0.), 0., 1.);
        vec3 fillc = ramp4(s, mS, mM, mL, vec3(1.));
        fillc = mix(fillc, gold, smoothstep(.93, 1., u) * .55);       // gilt tips
        float barb = smoothstep(.35, .65, sin((loc.y - abs(loc.x) * 1.5) * 330.) * .5 + .5);
        fillc *= .93 + .07 * barb * smoothstep(.1, .4, u);          // fine barbs slanting off the shaft
        fillc = mix(fillc, mM * .8, cov2(abs(loc.x), .0016) * .8);    // the shaft
        col = solid(col, d, fillc, inkC, .0036);
      }
    }
  }
  return col;
}

vec3 portal(vec3 col, vec2 q, float flare){
  vec2 d = q - PC;
  float r = length(d), a = atan(d.y, d.x);
  // the lit gate inside the ring: a white heart with fine turning rays
  float inner = r - RR;
  vec3 heart = mix(vec3(1., 1., .96), vec3(1., .84, .5), smoothstep(.0, RR, r));
  heart += vec3(1., .9, .7) * (smoothstep(.2, .9, sin(a * 18. + uT * .35) * .5 + .5) * .16 * smoothstep(.0, RR, r));
  // a standing star of four rays
  float star = exp(-pow(abs(d.x) * 38., 1.2)) * exp(-abs(d.y) * 3.) + exp(-pow(abs(d.y) * 38., 1.2)) * exp(-abs(d.x) * 3.);
  heart += vec3(1.) * star * .35;
  heart = mix(heart, vec3(1.), flare * .7);
  col = mix(col, heart, cov(inner + .004));
  // ring body: gold band with a pale core, an ink edge, and twelve studs
  float band = abs(r - RR) - .019;
  col = solid(col, band, mix(gold, vec3(1., .96, .74), smoothstep(.01, -.014, abs(r - RR))), inkC, .0032);
  col = mix(col, goldD, cov2(abs(r - RR - .01), .0012) * .6);
  float st = abs(fract(a / 6.2832 * 12. + .5) - .5) * 6.2832 / 12. * RR * 1.0;
  float stud = length(vec2(st, r - RR)) - .0085;
  float pulse = .5 + .5 * sin(uT * 1.6 + floor(a / 6.2832 * 12.) * .7);
  col = solid(col, stud, mix(vec3(1., .96, .8), vec3(1., 1., 1.), pulse * (uLv > 1.5 ? 1. : 0.)), goldD, .002);
  // a ring of small teeth inside the band, and a fine inner line
  float tooth = abs(fract(a / 6.2832 * 48.) - .5);
  col = mix(col, goldD, cov(abs(r - RR + .028) - .0018) * smoothstep(.22, .12, tooth) * .75);
  col = mix(col, vec3(1., .96, .8), cov2(abs(r - RR + .04), .0009) * .7);
  // outer glow
  col += vec3(1., .86, .55) * exp(-max(r - RR, 0.) * 14.) * .16 * (1. + flare);
  return col;
}

vec3 clouds(vec3 col, vec2 q, vec2 shift){
  float lt;
  vec3 cl = vec3(1., .94, .98), cm = vec3(.96, .74, .86), cs = vec3(.7, .56, .86);
  // a far row, bright where it faces the gate
  float d = puffRow(q + shift * .5, .465, .05, 3., .22, .012, lt);
  col = solid(col, d, ramp3(lt * (.9 + .1 * (1. - abs(q.x))), cs, cm, cl), cs * .75, .0026);
  d = puffRow(q + shift, .395, .075, 8., .3, .02, lt);
  col = solid(col, d, ramp3(lt, cs, cm, cl), cs * .7, .003);
  return col;
}

vec3 stairs(vec3 col, vec2 q, float bless){
  float yb = FL - .02, yt = .52;
  float t = (q.y - yb) / (yt - yb);
  float w = mix(.62, .245, clamp(t, 0., 1.));
  // the parapets: two tapered banks of marble with a post at every third step
  for (int s = 0; s < 2; s++) {
    float sg = s == 0 ? -1. : 1.;
    vec2 A = vec2(sg * .665, yb + .02), B = vec2(sg * .27, yt + .01);
    vec2 pa = q - A, ba = B - A;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
    float rad = mix(.036, .018, h);
    float dd = length(pa - ba * h) - rad;
    float u = clamp(((pa - ba * h).x * -sg) / rad, -1., 1.);
    vec3 f = ramp4(clamp(.55 + u * .25 * sg * 0. + (-.35 * u), 0., 1.) + .1, mS, mM, mL, vec3(1.));
    col = solid(col, dd, f, inkC, .0032);
    // finials: gold spheres on the posts
    for (int k = 0; k < 4; k++) {
      float hk = float(k) / 3.;
      vec2 pk = A + ba * hk;
      float rr = mix(.036, .018, hk);
      float sp = length(q - pk - vec2(0., rr * 1.15)) - rr * .62;
      col = solid(col, sp, mix(gold, vec3(1., .96, .74), smoothstep(.2, -.6, (q - pk).x * sg * -1.)), goldD, .0022);
    }
  }
  if (t > 0. && t < 1.) {
    float inside = smoothstep(px, -px, abs(q.x) - w);
    float n = 11.;
    float s = t * n, f = fract(s);
    vec3 tread = mix(vec3(1., .96, .98), vec3(1., .92, .84), smoothstep(.0, .6, abs(q.x) / w));
    vec3 riser = mix(vec3(.74, .66, .9), vec3(.62, .55, .84), t);
    vec3 c = mix(riser, tread, smoothstep(.3, .34, f));
    c = mix(c, gold, smoothstep(.04, .0, abs(f - .32)) * .85);
    // the rose carpet down the middle with a gold border
    float cw = w * .2;
    float cp = abs(q.x);
    vec3 carpet = mix(vec3(.9, .42, .56), vec3(1., .66, .7), smoothstep(.3, .34, f));
    c = mix(c, carpet, smoothstep(cw + px, cw - px, cp) * (1. - smoothstep(.3, .34, f) * 0.));
    c = mix(c, gold, cov2(abs(cp - cw), .0016) * .9);
    c *= .88 + .12 * (1. - cp / w);
    // a die at rest (or a landing) lights the steps
    c += vec3(1., .86, .5) * bless * .18;
    col = mix(col, c, inside);
    col = mix(col, inkC, smoothstep(px * 1.5, 0., abs(abs(q.x) - w)) * .8 * step(0.01, t));
  }
  // the platform under the ring
  float plat = sdBox(q - vec2(0., yt + .012), vec2(.3, .014));
  float slab = sdBox(q - vec2(0., yt - .006), vec2(.27, .012));
  col = solid(col, slab, mS, inkC, .003);
  col = solid(col, plat, mix(mL, mM, smoothstep(.0, .3, abs(q.x))), inkC, .003);
  col = mix(col, gold, cov2(abs(q.y - (yt + .026)), .0014) * step(abs(q.x), .28));
  return col;
}

vec3 floorCol(vec2 q, float bless){
  float dl = FL - q.y;
  float z = 1. / (.66 - q.y);
  vec2 tp = vec2(q.x * z * 1.3, z * 2.4);
  float vn = fbm3(tp * 1.7);
  vec3 c = mix(vec3(.96, .91, .98), vec3(.86, .8, .95), smoothstep(.3, .75, vn));
  // tile joints: pale, thin, fading with distance
  vec2 e = abs(fract(tp) - .5);
  float joint = smoothstep(.485, .5, max(e.x, e.y * .9));
  c = mix(c, vec3(.74, .67, .9), joint * .55);
  // gold inlay every fourth tile and a rose carpet that runs to the stair
  float big = smoothstep(.03, .0, abs(fract(tp.x * .25 + .5) - .5) * 4. - 2. * 0.);
  c = mix(c, gold, smoothstep(.012, .0, abs(fract(tp.x * .25 + .5) - .5) * (4. / z) * .5) * .5);
  float cw = .12 + dl * .55;
  float cp = abs(q.x);
  vec3 carpet = mix(vec3(.9, .55, .66), vec3(.96, .66, .74), smoothstep(.0, cw, cp));
  c = mix(c, carpet, smoothstep(px * 2., -px * 2., cp - cw));
  c = mix(c, gold, cov2(abs(cp - cw), .0018) * .85);
  // the glow from the ring pools on the stone, rocking with the dice's waves
  float g = exp(-pow(q.x / .55, 2.)) * smoothstep(.0, .2, FL - q.y + .12);
  c += vec3(1., .86, .56) * g * .1;
  c = mix(c, vec3(1., .9, .6), bless * .35);
  c *= 1. - smoothstep(.15, .0, q.y) * .12;
  return c;
}

vec3 motes(vec3 col, vec2 q){
  if (uLv < 1.5) return col;
  vec2 p = vec2(q.x * 12., q.y * 9. - uT * .22);
  float s = sparkAt(p, .86);
  float tw = .5 + .5 * sin(uT * 2.2 + p.x * 3.7);
  return col + vec3(1., .93, .7) * s * tw * .6 * smoothstep(FL - .02, FL + .08, q.y);
}

void main(){
  px = max(fwidth(vUv.y) * 1.1, 1e-4);
  vec2 q = vec2((vUv.x - .5) * uA, vUv.y);
  fld = texture(uS, vUv);
  gain = uAff < .5 ? 1. : uAff < 1.5 ? 1.4 : 1.15;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r);
  vec2 qd = q + grad * .08 * gain;
  float bl = fld.b;
  float flare = clamp(fld.a * .9, 0., 1.);
  float bk = uBig > 0. ? uBigKind : 0.;
  float bigR = uBig > 0. ? uBig : 0.;
  flare = max(flare, bigR * exp(-uBigAge * 1.1) * .8);
  // narrow trays (a phone held upright) draw the whole picture smaller about the stair's foot instead of cropping it
  float kz = min(1., uA / 1.6);
  vec2 qw = vec2(qd.x / kz, FL + (qd.y - FL) / kz);
  float pxS = px;
  px = pxS / kz;
  vec3 col;
  if (q.y >= FL - .02) {
    col = skyCol(qw);
    col = halos(col, qw);
    col = spires(col, qw);
    col = wings(col, qw);
    col = portal(col, qw, flare);
    col = clouds(col, qw, vec2(grad.x * .2, 0.));
    col = stairs(col, qw, bl);
    px = pxS;
    if (q.y < FL) col = floorCol(q, bl);
  } else {
    px = pxS;
    col = floorCol(q, bl);
  }
  // the moment: a ring of light runs outward from the gate
  px = pxS;
  if (uBig > 0.) {
    float r = length(qw - PC);
    col += vec3(1., .9, .62) * exp(-pow((r - uBigAge * .75) / .045, 2.)) * uBig * .45;
  }
  // Lv.3: the dice on the weather
  col += mix(gold, vec3(1.), .4) * fld.a * .07 * gain;
  if (uAff > 0.5 && uAff < 1.5) {              // heaven dice: columns of light rise from what lies on the floor
    float cs = columnOf(q, false);
    col += vec3(1., .9, .62) * cs * .42 * smoothstep(.0, .2, q.y);
  }
  if (uAff > 1.5) {                           // hell dice: the marble smoulders and the ring reddens
    float cr = vedge(q * 7. + 3., .85);
    float line = smoothstep(.02, .004, cr);
    float heat = clamp(bl * 1.3 + abs(fld.r) * 3. + fld.a * .6, 0., 1.);
    col = mix(col, vec3(.1, .02, .02), line * heat * .8 * step(q.y, FL));
    col += vec3(1., .35, .1) * line * heat * step(q.y, FL);
    float rr = length(q - PC);
    col = mix(col, col * vec3(1., .6, .6) + vec3(.28, .02, .0), exp(-rr * 3.) * .5 * heat);
  }
  col = motes(col, q);
  vec2 vq = vUv - .5;
  col *= 1. - smoothstep(.5, 1.05, length(vq * vec2(1.05, 1.15))) * .16;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

export const heaven5Scene = (id: string) => celScene(id, UPDATE5, draw(), gather5);
