import { FULLSCREEN_VS, Prog, drawFullscreen, freeTarget, makeTarget, type Target } from "../gl";
import type { Rt } from "../core";
import { DRAW_HEAD, SIM_HEAD, SimScene } from "./sim";
import { UPDATE as FIELD_UPDATE } from "./chart-v1";

/**
 * 해도 (BOARD-ART-REBUILD-3 §1). An engraved sea chart of the age of sail, drawn by hand-written shaders (no pictures, no outside service).
 * The first draft stays in the lab as "해도 (1차 시안)" for comparison.
 *
 * Two layers. The still layer (paper, coasts, water lines, hachured hills, rhumb lines, soundings, compass rose, cartouche, border) is painted once into a
 * texture when the board is set up or resized; every frame only reads it back, so Lv.2 / Lv.3 cost the sailing ship, the route, the sea serpent, the waves
 * and the ink field, not the whole map.
 *  - Lv.1 one finished still chart: the whole planned route is inked, a ship lies on it.
 *  - Lv.2 the ship sails the real route (sails belly, pennants stream, the hull pitches), the route is inked behind it bit by bit, wave marks ink in and out,
 *    the needle trembles, the sea serpent breathes, the paper stays put.
 *  - Lv.3 a die is a drop of ink in the sea: rings spread over the paper (it refracts and swells where they pass), the ship heels and yaws with them,
 *    the compass needle swings, a die at rest leaves a drying ink spot.
 *  - Big moments: straight/small = a second route is inked across the chart; full house/bonus = the rose turns and glows; yacht/win = a treasure X inks in.
 */

const MAPLIB = `
const float TAU = 6.28318530718;
const float PI = 3.14159265359;
// layout: the chart is laid out in fractions of the tray width (x) and the tray height (y), land noise in a virtual frame of aspect VA
float vaOf(float a){ return clamp(a, 1.1, 3.4); }
vec2 toV(vec2 p, float a){ return vec2(p.x / a * vaOf(a), p.y); }
float blob(vec2 v, float va, float fx, float fy, float rx, float ry){ vec2 q = vec2((v.x / va - fx) / rx, (v.y - fy) / ry); return exp(-dot(q, q)); }
float landF(vec2 v, float a){
  float va = vaOf(a);
  v += (vec2(fbm(v * 2.3 + vec2(1.3, 4.1)), fbm(v * 2.3 + vec2(7.7, .6))) - .5) * .2;
  float F = 0.;
  F += 1.05 * blob(v, va, .03, .86, .17, .40);
  F += .95 * blob(v, va, .17, 1.02, .10, .22);
  F += .95 * blob(v, va, -.01, .46, .07, .26);
  F += .95 * blob(v, va, .98, 1.00, .11, .20);
  F += .90 * blob(v, va, .60, 1.08, .07, .20);
  F += .92 * blob(v, va, .70, .00, .09, .16);
  F += .95 * blob(v, va, .53, .06, .05, .10);
  F += .90 * blob(v, va, .43, .60, .026, .06);
  F += .88 * blob(v, va, .56, .47, .018, .045);
  F += .90 * blob(v, va, .86, .72, .02, .06);
  F += .85 * blob(v, va, .34, .30, .02, .05);
  F += (fbm(v * 2.6 + vec2(3.1, 1.7)) - .5) * .62 + (fbm3(v * 8.5 + vec2(7., 2.)) - .5) * .2;
  return F;
}
const float TL = .5;
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * h); }
mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`;

// ──────────────────────────────────────────────────────────────── still layer ────────────────────────────────────────────────────────────────
const BAKE = `${SIM_HEAD}
in vec2 vUv; out vec4 o;
uniform float uA;
${MAPLIB}
const vec3 INK = vec3(.19, .11, .06);
const vec3 RED = vec3(.56, .15, .10);
const vec3 GREEN = vec3(.20, .34, .27);
float pw;
float L(float d, float wpx){ return 1. - smoothstep((wpx - .75) * pw, (wpx + .75) * pw, d); }
float grain = 1.;
void ink(inout vec3 c, vec3 k, float a){ c = mix(c, k, clamp(a * mix(1., grain, step(dot(k, vec3(.33)), .45)), 0., 1.)); }
const int FONT[10] = int[10](0x7B6F, 0x2C97, 0x73E7, 0x73CF, 0x5BC9, 0x79CF, 0x79EF, 0x7249, 0x7BEF, 0x7BCF);
float digit(int d, vec2 g){ // g in glyph pixels (0..3, 0..5), row 0 at the top
  if (g.x < 0. || g.x >= 3. || g.y < 0. || g.y >= 5.) return 0.;
  int bit = 14 - (int(g.y) * 3 + int(g.x));
  return float((FONT[d] >> bit) & 1);
}
// a line of pseudo-cursive script: q.x along the line in letter widths (.6 each), q.y in x-heights
float script(vec2 q, float n, float seed, float S){
  if (q.x < 0. || q.x > n * .75 || abs(q.y) > 2.) return 0.;
  float x = q.x, cx = floor(x / .75), f = fract(x / .75);
  if (hash21(vec2(cx * 3.1, seed + 4.)) < .11) return 0.;
  float ph = seed + hash21(vec2(cx, seed)) * 6.;
  float yb = .36 * sin(x * 6.2 + ph) + .16 * sin(x * 11.3 + ph * 1.7) + .3;
  float d = abs(q.y - yb);
  float h = hash21(vec2(cx, seed + 9.));
  float xl = (f - .5) * .75;
  if (h > .74) d = min(d, abs(xl + .08 * sin(q.y * 6.)) + step(q.y, -.05) * 9. + step(1.55, q.y) * 9.);
  else if (h < .1) d = min(d, abs(xl) + step(q.y, -.95) * 9. + step(.3, q.y) * 9.);
  return L(d * S, .85);
}

void main(){
  pw = fwidth(vUv.y);
  float A = uA;
  vec2 p = vUv * vec2(A, 1.);
  vec2 v = toV(p, A);
  grain = .72 + .5 * vnoise(p * 900.) * (.6 + .4 * vnoise(p * 140.));
  vec3 c;
  // ── parchment ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  {
    float m1 = fbm(p * 2.1 + 1.7), m2 = fbm(p * 8.5);
    float fib = vnoise(vec2(p.x * 280., p.y * 16.)) * .55 + vnoise(vec2(p.x * 16., p.y * 280.)) * .45;
    c = mix(vec3(.80, .66, .43), vec3(.94, .84, .62), m1);
    c *= .94 + .08 * m2 + .06 * fib;
    float fx = fbm(p * 4. + 9.);
    vec2 g = floor(p * 64.), fc = fract(p * 64.) - .5;
    float spot = step(.94, hash21(g)) * smoothstep(.36, .0, length(fc - (hash22(g) - .5) * .4)) * smoothstep(.45, .66, fx);
    c = mix(c, vec3(.56, .36, .17), spot * .55);
    float st = fbm(p * vec2(1.1, 1.5) + vec2(4., 2.));
    float ring = smoothstep(.03, .0, abs(st - .57)) * .16 + smoothstep(.5, .66, st) * .05;
    c = mix(c, c * vec3(.80, .64, .44), ring);
    // folds: a cross of creases at the middle, thin and broken
    float cr = min(abs(p.x - A * .5 + (vnoise(vec2(p.y * 24., 1.)) - .5) * .006), abs(p.y - .5 + (vnoise(vec2(p.x * 24., 3.)) - .5) * .006));
    float crease = smoothstep(.0035, .0, cr) * (.4 + .6 * vnoise(vec2(p.x * 40. + p.y * 40., 5.)));
    c *= 1. - crease * .2;
    c += vec3(.05, .045, .03) * smoothstep(.0035, .0, cr - .0045) * (1. - crease);
    float e = min(min(p.x, A - p.x), min(p.y, 1. - p.y));
    float burn = smoothstep(.17, .0, e + (fbm(p * 7.) - .5) * .12);
    c = mix(c, vec3(.34, .19, .08), burn * .7);
  }
  vec3 paper = c;
  vec2 rc = vec2(min(A * .86, A - .27), .36);
  float RR = .19;
  vec2 cbox = vec2(min(.5, A * .3), .2);
  vec2 corg = vec2(.075, .075);
  bool blocked = length(p - rc) < RR * 1.35 || (p.x > corg.x - .02 && p.x < corg.x + cbox.x + .02 && p.y > corg.y - .02 && p.y < corg.y + cbox.y + .02) || min(min(p.x, A - p.x), min(p.y, 1. - p.y)) < .06;
  // ── the sea and the land ──────────────────────────────────────────────────────────────────────────────────────────────────────
  float F = landF(v, A);
  float fw = max(fwidth(F), 1e-4);
  float e = TL - F;                       // > 0 in the sea
  float land = smoothstep(-fw, fw, -e);
  float shallow = smoothstep(.30, .0, e) * step(0., e) * (.6 + .4 * fbm(v * 5.));
  ink(c, vec3(.74, .76, .66), (1. - land) * .26);
  ink(c, vec3(.50, .68, .62), shallow * .30);
  // land wash: ochre or sage by region, darker toward the coast
  float reg = smoothstep(.4, .62, fbm(v * 1.4 + 5.));
  vec3 wash = mix(vec3(.86, .66, .36), vec3(.64, .68, .42), reg);
  float inland = smoothstep(0., .16, -e);
  ink(c, wash, land * (.7 - .14 * inland));
  ink(c, vec3(.42, .26, .12), land * (1. - inland) * .26);
  // engraved hills, domes and woods: a staggered grid with big jitter, size and kind set by noise clusters, never two glyphs alike
  {
    float cs = .05;
    vec2 pp = p + vec2(mod(floor(p.y / cs), 2.) * cs * .5, 0.);
    vec2 g = floor(pp / cs), f = fract(pp / cs) - .5;
    float h = hash21(g);
    vec2 cc = (g + .5) * cs - vec2(mod(g.y, 2.) * cs * .5, 0.);
    float clus = fbm(toV(cc, A) * 4.5 + 8.);
    if (!blocked && h < .3 + 1.2 * clus) {
      float Fc = landF(toV(cc, A), A);
      if (Fc > TL + .08) {
        float mt = fbm(toV(cc, A) * 2.6 + 2.);
        float sc = .62 + .5 * hash21(g + 6.);
        vec2 l = (f - (hash22(g + 3.) - .5) * .55) * 2. / sc;
        float wob = (vnoise(l * 4. + g) - .5) * .12;
        if (mt > .56) {                                    // mountains: ridge outline, light strokes on the sun side, dense on the shade side
          float lo = -.5, ymax = .75 + .25 * hash21(g + 1.);
          float hw = (.78 + wob) * (ymax - l.y) / (ymax - lo);
          float inside = step(lo, l.y) * step(l.y, ymax) * step(abs(l.x), hw);
          float edge = abs(abs(l.x) - hw);
          float outline = L(edge * cs * .5 * sc, 1.0) * step(lo, l.y) * step(l.y, ymax + .05);
          float base = L(abs(l.y - lo) * cs * .5 * sc, .8) * step(abs(l.x), hw) * step(.35, hash21(g + 2.));
          float dense = step(.34, fract((l.y * 1.1 - l.x * .9) * 6.)) * step(0., l.x) * inside;
          float lite = step(.8, fract((l.y * 1.1 - l.x * .9) * 3.)) * step(l.x, 0.) * inside * step(.2, hash21(g + 4.));
          ink(c, paper, inside * .5);
          ink(c, INK, max(max(outline, base * .8), max(dense * .85, lite * .5)) * .9);
          // a lower neighbour peak
          vec2 l2 = (l - vec2(.62 + .2 * h, -.18)) / .6;
          float hw2 = (.78) * (.75 - l2.y) / 1.25;
          float in2 = step(-.5, l2.y) * step(l2.y, .75) * step(abs(l2.x), hw2) * step(.5, h);
          ink(c, paper, in2 * .5);
          ink(c, INK, (L(abs(abs(l2.x) - hw2) * cs * .5 * sc * .6, .9) * step(-.5, l2.y) * step(l2.y, .78) * step(.5, h) + step(.34, fract((l2.y - l2.x * .9) * 6.)) * step(0., l2.x) * in2 * .8) * .85);
        } else if (mt > .47) {                             // rounded hills: dome with strokes down the shaded flank
          vec2 d = vec2(l.x, (l.y + .15) * 1.5);
          float r = length(d), up = step(-.15, l.y);
          float dome = L(abs(r - .6) * cs * .5 * sc, .95) * up;
          float fl = step(.5, fract(l.y * 7. - l.x * 1.5)) * step(0., l.x) * step(r, .56) * up * step(.1, l.x);
          ink(c, INK, max(dome, fl * .7) * .85);
        } else {                                           // woods: little engraved trees, crown hatched on one side
          for (int k = 0; k < 5; k++) {
            vec2 tp = (hash22(g + float(k) * 7.3) - .5) * 1.5;
            float ts = .65 + .5 * hash21(g + float(k) * 3.1);
            vec2 d = (l - tp) / ts;
            float cir = L(abs(length(d * vec2(1., 1.15)) - .2) * cs * .5 * sc * ts, .85);
            float trunk = L(seg(d, vec2(0., -.2), vec2(0., -.38)) * cs * .5 * sc * ts, .8);
            float cr = step(length(d * vec2(1., 1.15)), .2) * step(.5, fract((d.x + d.y) * 14.)) * step(0., d.x);
            ink(c, paper, step(length(d * vec2(1., 1.15)), .2) * .6);
            ink(c, INK, max(max(cir, trunk), cr * .7) * .85);
          }
        }
      }
    }
  }
  // water lines: a few contours off every shore, thinning out (the engraver's "hatching" of the sea next to the land)
  {
    float dl = .033;
    float g = e / dl;
    float k = floor(g + .5);
    float onl = L(abs(g - k) * dl / fw * pw, 1.0) * step(.5, g) * step(k, 5.) * (1. - k / 6.5);
    // the lines break up now and then, like a hand-cut plate
    onl *= step(.2, vnoise(v * 24. + k * 5.));
    ink(c, INK * 1.1, onl * .6);
    // a dotted line of the deeper shelf
    float ds = e - .30;
    float dot2 = L(abs(ds) / fw * pw, .9) * step(.5, fract(dot(v, vec2(70., 31.)))) * step(0., e);
    ink(c, INK, dot2 * .42);
  }
  // rhumb lines from two hubs, in ink, red and green, over sea and land alike
  {
    vec2 hubs[2] = vec2[2](vec2(min(A * .86, A - .27), .36), vec2(A * .30, .62));
    for (int hbi = 0; hbi < 2; hbi++) {
      vec2 d = p - hubs[hbi];
      float ang = atan(d.y, d.x);
      float step16 = TAU / 16.;
      float idx = floor(ang / step16 + .5);
      float da = ang - idx * step16;
      float perp = length(d) * abs(sin(da));
      int kind = int(mod(idx + 16., 4.));
      vec3 col = kind == 0 ? INK : (kind == 2 ? RED : GREEN);
      float a = L(perp, .6) * (kind == 0 ? .42 : kind == 2 ? .36 : .3) * (1. - .45 * land) * smoothstep(.06, .3, length(d));
      ink(c, col, a);
    }
  }
  // the coast: a firm ink line with a little wobble in its weight
  {
    float wobble = .9 + .8 * vnoise(v * 40.);
    float dpx = abs(F - TL) / fw;
    ink(c, INK, (1. - smoothstep(.3 * wobble, 1.1 * wobble + .5, dpx)) * .92);
  }
  // soundings (depths in fathoms, a 3x5 bitmap numeral each), reef crosses, and a little script
  {
    float cs = .062;
    vec2 g = floor(p / cs);
    vec2 cc = (g + .5 + (hash22(g + 11.) - .5) * .4) * cs;
    float h = hash21(g + 5.);
    if (blocked) {
    } else if (h < .3) {
      float Fc = landF(toV(cc, A), A);
      float ec = TL - Fc;
      if (ec > .1) {
        int dep = int(clamp(floor(3. + ec * 52. + hash21(g) * 4.), 4., 98.));
        float gp = .0042;
        vec2 gq = (p - (cc - vec2(.0148, .0105))) / gp;     // 7 x 5 glyph pixels
        float on = 0.;
        vec2 gc = floor(gq);
        if (gq.x >= 0. && gq.x < 7. && gq.y >= 0. && gq.y < 5.) {
          vec2 gl = vec2(gc.x, 4. - gc.y);
          if (gc.x < 3.) on = digit(dep / 10, gl);
          else if (gc.x >= 4.) on = digit(dep - (dep / 10) * 10, vec2(gl.x - 4., gl.y));
        }
        vec2 inpix = fract(gq) - .5;
        on *= smoothstep(.62, .3, max(abs(inpix.x), abs(inpix.y)) + .0);
        ink(c, INK, on * .62 * (hash21(g + 2.) > .5 ? 1. : .8));
      }
    } else if (h < .38) {
      float Fc = landF(toV(cc, A), A);
      float ec = TL - Fc;
      if (ec > .03 && ec < .26) {
        vec2 d = (p - cc) / cs;
        float plus = min(L(min(abs(d.x), abs(d.y)) * cs, .8) * step(max(abs(d.x), abs(d.y)), .17), 1.);
        ink(c, INK, plus * .7);
      }
    }
    // names in script: along the NW land, over the mid-sea, near the south-east isles
    vec2 rt = rot2(-.07) * (p - vec2(A * .09, .66));
    ink(c, INK, script(vec2(rt.x, rt.y) / .024, 8., 3., .024) * .8 * land);
    vec2 r2 = rot2(.0) * (p - vec2(A * .30, .22));
    ink(c, INK, script(vec2(r2.x / .03, r2.y / .03), 9., 7., .03) * .62 * (1. - land));
    vec2 r3 = rot2(.05) * (p - vec2(A * .66, .86));
    ink(c, INK, script(vec2(r3.x / .017, r3.y / .017), 7., 11., .017) * .7 * land);
  }
  // ── compass rose ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
  float seaMask = smoothstep(.04, .2, e);
  {
    vec2 d = p - rc;
    float r = length(d);
    float ang = atan(d.y, d.x) - PI * .5;                      // 0 = north (up)
    if (r < RR * 1.3) {
      float rr = r / RR;
      ink(c, paper * 1.06, step(rr, .93) * .55);
      // the ring of degrees: a chequered band and fine lines
      float cell = floor(ang / (TAU / 72.) + 72.);
      float band = step(.93, rr) * step(rr, 1.0);
      float chk = mod(cell, 2.);
      ink(c, paper * 1.05, band * (1. - chk) * .9);
      ink(c, INK, band * chk * .8);
      ink(c, INK, max(L(abs(r - RR), 1.0), max(L(abs(r - RR * .93), .9), L(abs(r - RR * .86), .6))) * .85);
      // thirty-two fine points
      float sector = TAU / 32.;
      float m = floor(ang / sector + .5);
      float da = ang - m * sector;
      float mi = mod(m + 32., 32.);
      float lenK = mod(mi, 4.) == 2. ? .5 : .36;
      float rs = .07 + (lenK - .07) * max(0., 1. - abs(da) / (sector * .5));
      float inStar = step(rr, rs);
      ink(c, da < 0. ? INK * 1.3 : paper * 1.1, inStar * .92);
      ink(c, INK, L(abs(rs - rr) * RR * .8, .8) * step(rr, lenK + .02) * .75);
      // the eight main winds: broad points, dark / light halves, the half winds in red
      float s8 = TAU / 8.;
      float m8 = floor(ang / s8 + .5);
      float da8 = ang - m8 * s8;
      float k8 = mod(m8 + 8., 8.);
      float len8 = mod(k8, 2.) == 0. ? .9 : .66;
      float rs8 = .06 + (len8 - .06) * max(0., 1. - abs(da8) / (s8 * .34));
      float in8 = step(rr, rs8);
      vec3 f8 = mod(k8, 2.) == 0. ? (da8 < 0. ? INK * 1.35 : paper * 1.12) : (da8 < 0. ? RED : paper * 1.12);
      ink(c, f8, in8 * .96);
      ink(c, INK, L(abs(rs8 - rr) * RR * .82, 1.0) * step(rr, len8 + .02) * .95);
      ink(c, INK, L(abs(r - RR * .17), .9) * .9);
      ink(c, paper * 1.1, step(r, RR * .08) * .0);
    }
    // a pointed north mark just outside the ring: a kite in two halves
    vec2 fd = (p - (rc + vec2(0., RR * 1.2))) / (RR * .17);
    float kite = abs(fd.x) * 1.5 + abs(fd.y - .15) * (fd.y > .15 ? .8 : 1.5);
    float inK = step(kite, 1.);
    ink(c, fd.x < 0. ? INK : paper * 1.1, inK * .95);
    ink(c, INK, L(abs(kite - 1.) * RR * .17 * .6, 1.0) * step(kite, 1.2));
    ink(c, INK, smoothstep(.2, .15, length(fd - vec2(0., -.9))) * .9);
  }
  // the sea mask for the moving layer: no waves under the rose, the cartouche or the border
  float border = .046;
  float inB = smoothstep(border, border + .01, min(min(p.x, A - p.x), min(p.y, 1. - p.y)));
  // ── cartouche (lower left) with a scale bar ────────────────────────────────────────────────────────────────────────────────────
    vec2 cd = p - corg - cbox * .5;
  vec2 cq = abs(cd) - cbox * .5 + .018;
  float csd = length(max(cq, 0.)) + min(max(cq.x, cq.y), 0.) - .018;
  float cart = step(csd, 0.);
  {
    ink(c, vec3(.92, .83, .62), cart * .97);
    ink(c, INK, L(abs(csd), 1.2) * .9 + L(abs(csd + .011), .8) * .75);
    vec2 lt = (p - corg - vec2(cbox.x * .09, cbox.y * .68));
    ink(c, INK, script(lt / .026, floor(cbox.x * .78 / (.026 * .75)), 21., .026) * .9 * cart);
    vec2 lt2 = (p - corg - vec2(cbox.x * .11, cbox.y * .44));
    ink(c, INK * 1.1, script(lt2 / .0135, floor(cbox.x * .78 / (.0135 * .75)), 22., .0135) * .75 * cart);
    // scale bar: alternating segments with end ticks
    vec2 sb = (p - corg - vec2(cbox.x * .1, cbox.y * .2));
    float slen = cbox.x * .8;
    if (sb.x >= 0. && sb.x <= slen && abs(sb.y) < .012) {
      float segI = floor(sb.x / (slen / 8.));
      float inner = step(abs(sb.y - .0), .0045);
      ink(c, INK, inner * step(.5, mod(segI, 2.)) * .9);
      ink(c, INK, L(abs(abs(sb.y) - .0045), .8) * .85);
    }
    float tick = min(abs(sb.x), min(abs(sb.x - slen), abs(sb.x - slen * .5)));
    ink(c, INK, L(tick, .8) * step(abs(sb.y), .012) * step(0., sb.x) * step(sb.x, slen + .003) * .85);
  }
  // ── border: a graduated frame ────────────────────────────────────────────────────────────────────────────────────────────────
  {
    float m = min(min(p.x, A - p.x), min(p.y, 1. - p.y));
    float along = (min(p.x, A - p.x) < min(p.y, 1. - p.y)) ? p.y : p.x;
    float inner = border, outer = border * .55;
    float band = step(outer, m) * step(m, inner - .004);
    float chk = mod(floor(along / .0125), 2.);
    ink(c, INK, band * chk * .85);
    ink(c, paper * 1.04, band * (1. - chk) * .5);
    ink(c, INK, L(abs(m - inner), 1.7) * .95 + L(abs(m - outer), 1.0) * .9 + L(abs(m - (outer - .008)), .7) * .6);
    // the margin outside the frame is plain, slightly darker paper
    ink(c, paper * .9, step(m, outer - .01) * .35);
  }
  float seaFull = seaMask * inB * (1. - cart) * (1. - smoothstep(RR * 1.32, RR * 1.18, length(p - rc))) * (1. - smoothstep(.05, .0, abs(0.)));
  o = vec4(c, seaFull);
}`;


// ──────────────────────────────────────────────────────────────── moving layer ────────────────────────────────────────────────────────────────
const DRAW = `${DRAW_HEAD}
uniform sampler2D uBase;
uniform float uLv;
uniform vec4 uRoute[24];     // 47 points of the route (x, y of the tray), two to a vec4
uniform vec4 uShip;          // x, y, heading (rad), progress along the route; w of uShip2 below = fade
uniform vec4 uShip2;         // fade, route box min y, route box max y, 0
${MAPLIB}
const vec3 INK = vec3(.19, .11, .06);
const vec3 RED = vec3(.56, .15, .10);
float pw, spx;
float L(float d, float wpx){ return 1. - smoothstep((wpx - .75) * pw, (wpx + .75) * pw, d); }
float LS(float d, float wpx){ return 1. - smoothstep((wpx - .75) * spx, (wpx + .75) * spx, d); }
void lay(inout vec3 sc, inout float sa, vec3 f, float m){ sc = mix(sc, f, m); sa = max(sa, m); }
vec2 rpt(int i){ vec4 r = uRoute[i / 2]; return (i - (i / 2) * 2) == 0 ? r.xy : r.zw; }

// a square-rigged sail: mask (x) and shade (y), q in ship units
vec2 sailM(vec2 q, float mx, float y0, float y1, float w0, float w1, float bill, float ph, float t, out float edge){
  float k = (q.y - y0) / (y1 - y0);
  float hw = mix(w0, w1, clamp(k, 0., 1.)) * .5 * (1. - .06 * sin(clamp(k, 0., 1.) * PI));
  float xx = (q.x - mx) / hw;
  float yb = y0 + .06 * bill * (1. - xx * xx);
  float kb = (q.y - yb) / (y1 - yb);
  float d = min(min((1. - abs(xx)) * hw, kb * (y1 - yb)), (1. - kb) * (y1 - yb));
  edge = d;
  float m = smoothstep(-spx * .3, spx * 1.1, d);
  float fold = .5 + .5 * sin(xx * 8. + ph + t * 1.1);
  float shade = .86 + .1 * cos(xx * PI * .5) - .12 * (1. - clamp(kb, 0., 1.)) - .05 * fold * bill;
  return vec2(m, shade);
}
// the ship in its own units: hull about 2.2 long, mast tops near 1.8. bill = sail belly (0..1), t = clock
vec4 shipArt(vec2 q, float t, float bill, float wake){
  vec3 sc = vec3(0.); float sa = 0.;
  float dY = .02 + .30 * smoothstep(-.52, -.98, q.x) + .06 * smoothstep(.7, 1.12, q.x);
  float u = clamp(abs(q.x) / 1.12, 0., 1.);
  float bY = -.30 * pow(max(1. - pow(u, 2.4), 0.), .55);
  // wake and waterline foam first, so the hull overlaps it
  for (int i = 0; i < 3; i++) {
    float yl = -.07 - float(i) * .075;
    float dd = abs(q.y - yl - .022 * sin(q.x * 9. + float(i) * 2. - t * 3.));
    float xm = smoothstep(-3.4, -1.1, q.x) * step(q.x, -1.02) * wake + step(abs(q.x), 1.3) * (1. - wake * 0.) * step(-1.02, q.x) * .7;
    lay(sc, sa, INK * 1.15, LS(dd, .85) * xm * (.75 - float(i) * .18));
  }
  // hull
  float dH = max(max(q.y - dY, bY - q.y), abs(q.x) - 1.12);
  float hm = smoothstep(spx * .8, -spx * .4, dH);
  vec3 hull = vec3(.27, .16, .08);
  hull = mix(hull, vec3(.47, .29, .14), step(.38, abs(fract(q.y * 10.) - .5)) * .45);
  hull = mix(hull, vec3(.80, .64, .30), step(abs(q.y - .0), .03) * step(q.y, dY));
  float gx = fract((q.x + .4) / .2) - .5;
  hull = mix(hull, INK * .6, step(abs(gx), .2) * step(abs(q.y + .13), .04) * step(abs(q.x - .2), .62));
  hull = mix(hull, vec3(.95, .82, .45), smoothstep(.05, .03, length(q - vec2(-.84, .17))) + smoothstep(.05, .03, length(q - vec2(-.68, .17))));
  lay(sc, sa, hull, hm);
  lay(sc, sa, INK, LS(abs(dH), 1.15) * step(abs(q.x), 1.14));
  lay(sc, sa, INK, LS(seg(q, vec2(1.05, .06), vec2(1.78, .34)), 1.3));       // bowsprit
  // masts and rigging
  float mastTop[3] = float[3](1.08, 1.82, 1.42);
  float mastX[3] = float[3](-.62, 0., .62);
  for (int i = 0; i < 3; i++) lay(sc, sa, INK, LS(seg(q, vec2(mastX[i], .0), vec2(mastX[i], mastTop[i])), 1.5));
  lay(sc, sa, INK, LS(seg(q, vec2(0., 1.82), vec2(1.75, .34)), .8) * .7);
  lay(sc, sa, INK, LS(seg(q, vec2(0., 1.82), vec2(-1.1, .3)), .8) * .7);
  lay(sc, sa, INK, LS(seg(q, vec2(.62, 1.42), vec2(1.75, .34)), .8) * .55);
  // sails: main course / topsail / topgallant, fore course / topsail, mizzen
  float ed;
  vec2 sm;
  float Y0[6] = float[6](.30, .95, 1.43, .28, .85, .36);
  float Y1[6] = float[6](.90, 1.38, 1.72, .80, 1.18, .76);
  float W0[6] = float[6](1.0, .78, .48, .72, .54, .5);
  float W1[6] = float[6](.9, .6, .36, .64, .42, .44);
  float MX[6] = float[6](0., 0., 0., .62, .62, -.62);
  for (int i = 0; i < 6; i++) {
    sm = sailM(q, MX[i], Y0[i], Y1[i], W0[i], W1[i], bill, float(i) * 1.7, t, ed);
    vec3 cloth = vec3(.95, .89, .73) * sm.y;
    lay(sc, sa, cloth, sm.x);
    lay(sc, sa, INK, LS(abs(ed), 1.0) * step(0., ed + spx * 2.) * .9);
    float foldL = step(.9, .5 + .5 * sin((q.x - MX[i]) / (W0[i] * .5) * 9. + float(i) * 2.)) * .22 + step(.75, fract((q.y - Y0[i]) * 16.)) * step(0., q.x - MX[i]) * .12;
    lay(sc, sa, INK, foldL * sm.x);
    if (i == 0) {      // the red cross on the main course
      float xx = (q.x - MX[i]) / (W0[i] * .5), kk = (q.y - Y0[i]) / (Y1[i] - Y0[i]);
      float cross = max(step(abs(xx), .13) * step(abs(kk - .52), .3), step(abs(xx), .46) * step(abs(kk - .6), .07));
      lay(sc, sa, RED, cross * sm.x * .92);
    }
    float yard = LS(seg(q, vec2(MX[i] - W1[i] * .6, Y1[i]), vec2(MX[i] + W1[i] * .6, Y1[i])), 1.3);
    lay(sc, sa, INK, yard * .9);
  }
  // pennants streaming forward
  float fm0[3] = float[3](-.62, 0., .62);
  float fy[3] = float[3](1.12, 1.9, 1.46);
  float fl[3] = float[3](.5, .9, .62);
  for (int i = 0; i < 3; i++) {
    lay(sc, sa, INK, LS(seg(q, vec2(fm0[i], fy[i] - .08), vec2(fm0[i], fy[i])), 1.2));
    float f = (q.x - fm0[i]) / fl[i];
    float yc = fy[i] + .02 + .055 * sin(f * 12. - t * 8. + float(i)) * f;
    float hh = .075 * (1. - f * .85);
    float m = step(0., f) * step(f, 1.) * smoothstep(hh, hh - spx * 1.2, abs(q.y - yc));
    lay(sc, sa, i == 1 ? RED : vec3(.7, .5, .2), m);
  }
  return vec4(sc, sa);
}
// the sea serpent: four humps, a raised neck and a head, in pen and hatching; q in serpent units, waterline at 0
vec4 serpentArt(vec2 q, float t, float mv){
  vec3 sc = vec3(0.); float sa = 0.;
  float wl = .04 * sin(q.x * 3. + t * 1.4) * mv;
  vec3 body = vec3(.82, .72, .50);
  float xs[4] = float[4](0., 2.15, 4.15, 5.8);
  float rxs[4] = float[4](1.0, .95, .8, .5);
  float rys[4] = float[4](1.15, 1.0, .82, .5);
  float vis = step(wl, q.y);
  for (int i = 0; i < 4; i++) {
    float bob = .14 * sin(t * .8 + float(i) * 1.5) * mv;
    vec2 e = vec2((q.x - xs[i]) / rxs[i], (q.y - wl) / (rys[i] * (1. + bob)));
    float r = length(e);
    float m = smoothstep(1. + spx * .8, 1. - spx * .6, r) * vis;
    float scale = step(.5, fract(r * 5. + .12 * e.x)) * smoothstep(.45, .9, r);
    float low = step(fract(q.y * 8.), .3) * smoothstep(.75, .0, q.y);
    vec3 col = body * (.8 + .2 * e.y);
    float contour = step(.55, fract(e.y * 9. + e.x * 1.5)) * (1. - e.y) * .5 * smoothstep(.0, .35, r);
    col = mix(col, INK, scale * .45 + low * .6 + contour * .4);
    lay(sc, sa, col, m);
    lay(sc, sa, INK, LS(abs(r - 1.) * rxs[i], 1.1) * vis * step(r, 1.15));
    float sp = step(abs(q.x - xs[i]), .22 * (1. - clamp((q.y - rys[i]) / .4, 0., 1.))) * step(rys[i] * .96, q.y) * step(q.y, rys[i] + .4);
    lay(sc, sa, INK * 1.2, sp * .92 * step(.0, 1.2 - length(vec2(e.x * .4, e.y))));
  }
  // raised neck (a bent capsule) and head facing left
  vec2 A0 = vec2(-.55, .15), B0 = vec2(-1.05, .95), C0 = vec2(-1.6, 1.55);
  float sdN = min(seg(q, A0, B0) - .3, seg(q, B0, C0) - .23);
  vec2 hq = rot2(-.3) * (q - vec2(-2.05, 1.8));
  float sdH = (length(hq / vec2(.66, .3)) - 1.) * .3;
  vec2 jq = rot2(.2) * (q - vec2(-2.1, 1.52));
  float sdJ = (length(jq / vec2(.5, .15)) - 1.) * .15;
  float sdAll = min(sdN, min(sdH, sdJ));
  float nm = smoothstep(spx * .8, -spx * .5, sdAll) * vis;
  lay(sc, sa, body * (.9 - .1 * smoothstep(.0, 1., q.y - 1.2)), nm);
  lay(sc, sa, INK, LS(abs(sdAll), 1.1) * vis);
  for (int i = 0; i < 4; i++) {            // belly bands on the neck
    vec2 bp = mix(A0, B0, float(i) / 4.);
    lay(sc, sa, INK, LS(abs(length(q - bp) - .27), .8) * step(sdN, 0.) * step(q.x, bp.x + .1) * .35);
  }
  lay(sc, sa, INK, LS(seg(q, vec2(-1.55, 1.98), vec2(-1.4, 2.38)), 1.1) * vis);       // horns
  lay(sc, sa, INK, LS(seg(q, vec2(-1.72, 2.02), vec2(-1.68, 2.45)), 1.1) * vis);
  lay(sc, sa, INK, LS(seg(q, vec2(-2.6, 1.66), vec2(-1.8, 1.64)), 1.0) * .9);          // mouth
  lay(sc, sa, vec3(.95, .9, .6), smoothstep(.1, .08, length(q - vec2(-2.0, 1.95))) * .95);
  lay(sc, sa, INK, LS(abs(length(q - vec2(-2.0, 1.95)) - .09), 1.0) + smoothstep(.04, .03, length(q - vec2(-2.02, 1.95))));
  // water: ripple strokes at the humps' feet
  for (int i = 0; i < 5; i++) {
    float cxs = -1.4 + float(i) * 2.0;
    float dd = abs(q.y + .09 + .028 * sin(q.x * 6. + t * 2. + float(i)));
    lay(sc, sa, INK * 1.15, LS(dd, .85) * step(abs(q.x - cxs), .8) * (1. - nm) * .75);
  }
  return vec4(sc, sa);
}

void main(){
  pw = fwidth(vUv.y);
  float A = uA;
  vec2 p = vUv * vec2(A, 1.);
  vec4 s = texture(uS, vUv);
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r);
  bool lv1 = uLv < 1.5;
  float t = uT;
  float mv = lv1 ? 0. : 1.;
  vec4 B = texture(uBase, clamp(vUv + grad * vec2(.45 / A * 1.6, .45), 0., 1.));
  vec3 col = B.rgb;
  float sea = B.a;
  // the ink field: rings in the paper (refraction above), a little relief, spots under resting dice
  float hv = abs(s.r) * 6.;
  float fwh = max(fwidth(hv), 1e-4);
  float env = smoothstep(.12, .35, hv + abs(s.g) * 12.);
  float lines = max(1. - smoothstep(.6, 1.7, abs(hv - .38) / fwh), 1. - smoothstep(.6, 1.7, abs(hv - .8) / fwh) * 1.) * env;
  float ring = smoothstep(.22, .85, hv) * .22 + lines * .55;
  col *= 1. + (grad.x - grad.y) * 5.;
  col = mix(col, INK * 1.35, ring * (.6 + .4 * sea) * .8);
  col = mix(col, INK * 1.5, smoothstep(.15, .8, s.b) * (.55 + .4 * fbm(p * 40.)) * .5);
  // wave marks that ink in and out
  {
    float cs = .068;
    vec2 g = floor(p / cs), f = fract(p / cs) - .5;
    float h = hash21(g + 1.);
    if (h > .5 && sea > .55) {
      vec2 l = f - (hash22(g + 4.) - .5) * .3;
      float life = .5 + .5 * sin(t * .6 + h * 30.);
      float yw = .11 * sin(l.x * TAU * 1.5 + t * 1.4 + h * 9.);
      float m = L(abs(l.y - yw) * cs, .9) * step(abs(l.x), .12 + .26 * life);
      float boost = (uBig > 0. && uBigKind > 4.5) ? uBig : 0.;
      col = mix(col, INK * 1.2, m * clamp(life * .75 + boost, 0., 1.) * .5 * sea);
    }
  }
  // the route: dashes and dots, inked behind the ship (Lv.2/3) or in full (Lv.1)
  float us = uShip.w, fade = uShip2.x;
  vec2 shipP = uShip.xy;
  if (p.y > uShip2.y && p.y < uShip2.z) {
    float best = 1e9, bu = 0., bacc = 0., acc = 0.;
    vec2 prev = rpt(0);
    for (int i = 1; i < 47; i++) {
      vec2 cur = rpt(i);
      vec2 pa = p - prev, ba = cur - prev;
      float bl = length(ba);
      float h = clamp(dot(pa, ba) / (bl * bl), 0., 1.);
      float d = length(pa - ba * h);
      if (d < best) { best = d; bu = (float(i - 1) + h) / 46.; bacc = acc + h * bl; }
      acc += bl;
      prev = cur;
    }
    if (best < .02) {
      float lim = lv1 ? 1.01 : us;
      float vis = step(bu, lim);
      float wet = lv1 ? 0. : smoothstep(us - .05, us, bu);
      float ph = fract(bacc * 62.);
      float dash = step(ph, .56) + step(.72, ph) * step(ph, .84) * .9;
      float line = L(best, 1.15 + wet * .9) * min(dash, 1.);
      col = mix(col, RED * (1. - .25 * wet), line * vis * (lv1 ? .82 : .9) * fade);
    }
    // waypoint rings that appear as the ship passes them
    for (int i = 1; i < 7; i++) {
      vec2 wp = rpt(i * 46 / 7 + 3);
      float seen = lv1 ? 1. : smoothstep(0., .02, us - float(i * 46 / 7 + 3) / 46.);
      col = mix(col, RED, L(abs(length(p - wp) - .011), 1.0) * seen * .85 * fade);
    }
  }
  // the sea serpent
  {
    vec2 org = vec2(max(min(A * .60, A - .5), .22), .70);
    float S = .065;
    vec2 q = (p - org) / S;
    if (q.x > -3.0 && q.x < 7.0 && q.y > -.4 && q.y < 3.0 && sea > .01) {
      spx = pw / S;
      vec4 sp = serpentArt(q, t, mv);
      col = mix(col, sp.rgb, sp.a * (.2 + .8 * step(.0, sea)));
    }
  }
  // the second ship, at anchor
  {
    vec2 org = vec2(A * .68, .21);
    float S = .042;
    vec2 q = (p - org) / S;
    q.y += .03 * sin(t * 1.1) * mv;
    if (A > 1.3 && abs(q.x) < 3.3 && q.y > -.5 && q.y < 2.2) {
      spx = pw / S;
      vec4 sh = shipArt(q, t, .5, 0.);
      col = mix(col, sh.rgb, sh.a);
    }
  }
  // the compass needle
  {
    vec2 cc = vec2(min(A * .86, A - .27), .36);
    float R = .19;
    vec2 d = p - cc;
    if (length(d) < R * .7) {
      float field = texture(uS, vec2(cc.x / A, cc.y)).g;
      float an = .07 * sin(t * 2.3) * mv + field * 4.;
      if (uBig > 0. && uBigKind > 2.5 && uBigKind < 4.5) an += uBigAge * 9. * uBig;
      vec2 dr = rot2(an) * d;
      float hwN = .016 * (1. - abs(dr.y) / (R * .58));
      float inN = step(abs(dr.y), R * .58) * smoothstep(hwN, hwN - pw * 1.2, abs(dr.x));
      vec3 nc = dr.y > 0. ? RED : vec3(.88, .82, .66);
      col = mix(col, nc, inN * .96);
      col = mix(col, INK, L(abs(abs(dr.x) - hwN) , 1.0) * step(abs(dr.y), R * .58) * step(abs(dr.x), hwN + pw) * .9);
      col = mix(col, vec3(.85, .68, .3), smoothstep(R * .045, R * .04, length(d)));
      col = mix(col, INK, L(abs(length(d) - R * .045), 1.0) * .9);
    }
  }
  // the ship under sail (the one on the route)
  {
    float S = .075;
    float heading = uShip.z;
    vec2 sq0 = (p - shipP) / S;
    // Lv.3: the ink field heels and yaws it
    vec2 sg = vec2(texture(uS, uShip.xy / vec2(A, 1.) + vec2(uTexel.x * 6., 0.)).r - texture(uS, uShip.xy / vec2(A, 1.) - vec2(uTexel.x * 6., 0.)).r,
                   texture(uS, uShip.xy / vec2(A, 1.) + vec2(0., uTexel.y * 6.)).r - texture(uS, uShip.xy / vec2(A, 1.) - vec2(0., uTexel.y * 6.)).r);
    vec2 hd = vec2(cos(heading), sin(heading));
    float heel = dot(sg, vec2(-hd.y, hd.x)) * 3.2;
    float yaw = dot(sg, hd) * 2.4;
    float pitch = .045 * sin(t * 1.3) * mv;
    float ang = clamp(heading * .55, -.5, .5) + clamp(yaw, -.5, .5) + pitch;
    vec2 q = rot2(ang) * sq0;
    q.y += .04 * sin(t * 1.7 + 1.) * mv;
    q.x += q.y * clamp(heel, -.4, .4) * .5;
    if (abs(q.x) < 3.5 && q.y > -.55 && q.y < 2.25) {
      spx = pw / S;
      float bill = .55 + .35 * sin(t * 1.6) * mv + clamp(abs(heel), 0., .4);
      vec4 sh = shipArt(q, t, bill, 1.);
      col = mix(col, sh.rgb, sh.a * fade);
    }
  }
  // big moments
  if (uBig > 0.) {
    float k = uBig;
    if (uBigKind > 4.5) {
      vec2 c0 = vec2(A * .5, .5), e = p - c0;
      float sz = .11 * smoothstep(0., .6, uBigAge);
      float x1 = min(L(abs(e.x - e.y) * .7071, 2.4), 1.) * step(max(abs(e.x), abs(e.y)), sz);
      float x2 = min(L(abs(e.x + e.y) * .7071, 2.4), 1.) * step(max(abs(e.x), abs(e.y)), sz);
      float circ = L(abs(length(e) - sz * 1.45), 1.4) * step(.5, fract(atan(e.y, e.x) * 6.)) * smoothstep(.3, .8, uBigAge);
      col = mix(col, RED * 1.05, max(max(x1, x2), circ) * .95);
      col += vec3(1., .78, .35) * exp(-dot(e, e) * 6.) * k * .5;
    } else if (uBigKind < 2.5) {
      float pr = clamp(uBigAge / 1.4, 0., 1.);
      float yl = .5 + .17 * sin(p.x / A * TAU * 1.2 + .8);
      float dash = step(.5, fract(p.x * 26.));
      float m = L(abs(p.y - yl), 1.8) * dash * step(p.x / A, pr * .9 + .05);
      float tip = L(abs(length(p - vec2(A * (pr * .9 + .05), .5 + .17 * sin((pr * .9 + .05) * TAU * 1.2 + .8))) - .014), 1.4);
      col = mix(col, RED, max(m, tip) * min(1., k * 1.6));
    } else {
      vec2 cc = vec2(min(A * .86, A - .27), .36);
      float r = length(p - cc);
      col += vec3(1., .8, .4) * (exp(-pow((r - .21 - uBigAge * .12) * 12., 2.)) * 1.1 + exp(-r * r * 30.) * .55) * min(1., k * 1.4);
    }
  }
  float lum = dot(col, vec3(.33));
  col *= mix(.88 + .24 * vnoise(gl_FragCoord.xy * .5), 1., smoothstep(.25, .55, lum));
  o = vec4(max(col, 0.), 1.);
}`;

/** The route, as fractions of the tray width and height (Catmull-Rom through these, left to right across the sea). The shader never sees them: it gets the sampled points. */
const WPS: ReadonlyArray<readonly [number, number]> = [[.16, .42], [.27, .30], [.38, .40], [.50, .30], [.61, .38], [.70, .56], [.80, .60], [.93, .55]];
const NSEG = 46;
function routeAt(u: number): [number, number] {
  const n = WPS.length, f = Math.min(Math.max(u, 0), 0.9999) * (n - 1), i = Math.floor(f), t = f - i;
  const g = (k: number) => WPS[Math.min(Math.max(k, 0), n - 1)];
  const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
  const c = (k: 0 | 1) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t);
  return [c(0), c(1)];
}
/** Seconds the ship needs for the whole route; the trail is wiped and the voyage starts over after this. */
export const CHART_VOYAGE = 74;
const STILL_PROGRESS = 0.47;

export class ChartScene extends SimScene {
  private base: Target | null = null;
  private bake: Prog | null = null;
  private dirty = true;
  private gl: WebGL2RenderingContext | null = null;
  private lv = 1;
  private clock = 0;
  private route = new Float32Array(96);
  private routeA = -1;
  constructor() {
    super("board.sea_chart", FIELD_UPDATE, DRAW, (rt, sp) => {
      for (const im of rt.input.takeImpacts()) { const land = im.kind === "land"; sp.add(im.x, im.y, 0.05 + 0.035 * im.s, (land ? -0.4 : -0.2) * im.s, land ? -0.07 : 0, land ? 1 : 0.3); }
      for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.06, 0, 0, 0.7);
    });
  }
  init(rt: Rt) {
    super.init(rt);
    this.bake = new Prog(rt.gl, FULLSCREEN_VS, BAKE, "board.sea_chart.bake");
  }
  resize(rt: Rt) {
    super.resize(rt);
    this.dirty = true;
  }
  draw(rt: Rt) {
    const gl = (this.gl = rt.gl);
    if (!this.base || this.base.w !== rt.w || this.base.h !== rt.h) {
      if (this.base) freeTarget(gl, this.base);
      this.base = makeTarget(gl, rt.w, rt.h, false, true);
      this.dirty = true;
    }
    if (this.dirty && this.bake) {
      this.dirty = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.base.fbo);
      gl.viewport(0, 0, this.base.w, this.base.h);
      gl.disable(gl.BLEND);
      this.bake.use().f("uA", rt.A);
      drawFullscreen(gl, rt.vao);
    }
    if (rt.A !== this.routeA) {
      this.routeA = rt.A;
      for (let i = 0; i <= NSEG; i++) { const [x, y] = routeAt(i / NSEG); this.route[i * 2] = x * rt.A; this.route[i * 2 + 1] = y; }
    }
    this.lv = rt.level;
    this.clock = rt.t;
    super.draw(rt);
  }
  protected bindExtra(p: Prog) {
    const A = this.routeA;
    const still = this.lv < 2;
    const cyc = still ? STILL_PROGRESS : (this.clock / CHART_VOYAGE) % 1;
    const [fx, fy] = routeAt(cyc), [gx, gy] = routeAt(Math.min(cyc + 0.01, 0.9999)), [hx, hy] = routeAt(Math.max(cyc - 0.01, 0));
    const heading = Math.atan2((gy - hy), (gx - hx) * A);
    const fade = still ? 1 : Math.min(1, cyc / 0.03) * Math.min(1, (1 - cyc) / 0.07);
    let lo = 9, hi = -9;
    for (let i = 0; i <= NSEG; i++) { const y = this.route[i * 2 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
    p.tex("uBase", 1, this.base ? this.base.tex : null).f("uLv", this.lv).v4a("uRoute", this.route)
      .v4("uShip", fx * A, fy, heading, cyc).v4("uShip2", fade, lo - 0.03, hi + 0.03, 0);
  }
  dispose() {
    if (this.base && this.gl) freeTarget(this.gl, this.base);
    this.base = null;
    this.bake?.dispose();
    super.dispose();
  }
}
export const chartScene = () => new ChartScene();
