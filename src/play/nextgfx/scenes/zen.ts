import type { NextScene } from "../core";
import { SimScene, DRAW_HEAD, UPDATE_HEAD } from "./sim";

/**
 * 가산수 정원 2차 (BOARD-ART-REBUILD-3 §2, 1차 시안은 zen-v1.ts에 비교용으로 남김).
 * A dry Japanese rock garden seen from above, lit by a low morning sun. No glow and no particles: the material and the garden itself answer.
 *  - Lv.1 a finished still garden: raked sand (narrow tines, rounded banks), five weathered stones with moss, rings that close around the stones and straight
 *    rakes that stop against the outermost ring, a few fallen leaves, soft canopy shadow.
 *  - Lv.2 the same garden: the canopy shadow drifts, the sun breathes, a few leaves fall, lie a while and are gone.
 *  - Lv.3 the sand is a real field (RGBA16F: height, scuffing, how far the sand was pushed). A landing digs a bowl with a raised rim and pushes the
 *    sand outward; a rolling die ploughs a furrow with a berm on each side and drags the rake lines along. The rake bends where the sand moved,
 *    then the sand slumps and the lines settle back straight over a few seconds.
 * World: x in 0..A, y in 0..1 (y up); the draw works in "floor pixels" F = world * 600 so every size below is 1/600 of the tray height.
 */
const UPDATE_FS = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float h = c.r, sc = c.g;
  vec2 dp = c.ba;
  vec2 tx = vec2(uTexel.x, 0.), ty = vec2(0., uTexel.y);
  vec4 l = texture(uS, vUv - tx), r = texture(uS, vUv + tx), d = texture(uS, vUv - ty), u = texture(uS, vUv + ty);
  // dry sand slumps: the steeper the slope, the faster it relaxes
  float avg = (l.r + r.r + d.r + u.r) * .25;
  float slope = abs(l.r - r.r) + abs(d.r - u.r);
  h += (avg - h) * (.15 + min(.55, slope * 7.));
  h *= .9925;
  // the pushed sand spreads a little and settles: the rake lines come back
  vec2 davg = (l.ba + r.ba + d.ba + u.ba) * .25;
  dp += (davg - dp) * .06;
  dp *= .9955;
  sc = max(0., sc - .0019);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float q2 = dot(q, q), rr = sqrt(q2);
    float push = length(sb.yz);
    if (push > 0.) {
      // a rolling die: a furrow along its path, a berm on each side, the sand dragged forward
      vec2 dir = sb.yz / push;
      float lat = dot(q, vec2(-dir.y, dir.x)), along = dot(q, dir);
      float furrow = exp(-lat * lat * 2.4 - along * along * .5);
      float berm = exp(-pow(abs(lat) - 1.5, 2.) * 3.6 - along * along * .45);
      h += sa.w * (furrow - .55 * berm);
      dp += dir * push * furrow;
    } else {
      // a landing / a hit: a bowl with a raised rim, the sand thrown outward
      float k = exp(-q2 * 2.4) - .55 * exp(-pow(rr - 1.55, 2.) * 3.2);
      h += sa.w * k;
      dp += (rr > .001 ? q / rr : vec2(0.)) * sb.w * rr * exp(-q2 * .85) * 1.5;
    }
    sc = max(sc, sb.x * exp(-q2 * 1.1));
  }
  o = vec4(clamp(h, -.2, .2), clamp(sc, 0., 1.), clamp(dp, vec2(-.11), vec2(.11)));
}`;

const DRAW_FS = `${DRAW_HEAD}
const float TAU = 6.28318530718;
const float LAMBDA = 15.;          // rake spacing (floor px)
const float ZONE = 124.;           // rings run this far from a stone, the straight rake takes over beyond
const vec3 L = vec3(-.5, .4, .5);  // not normalised here: see Ln
vec3 Ln;
float S;                            // size factor for narrow trays
// five stones: (centre x, y, half-axes x, y) in floor px, tilt, height (world), id
vec4 SP(int i){
  float W = uA * 600.;
  float t = 1. - smoothstep(1.5, 2.2, uA);   // a narrow tray: the two groups move to opposite corners so the dice rows stay clear of them
  float xl = max(.165 * W, 230. * S), xr = W - max(.15 * W, 230. * S);
  vec4 r;
  if (i == 0) r = vec4(xl, 332. + 170. * t, 120. * S, 84. * S);
  else if (i == 1) r = vec4(xl + 152. * S, 236. + 170. * t, 66. * S, 48. * S);
  else if (i == 2) r = vec4(xl - 112. * S, 452. + 80. * t, 40. * S, 30. * S);
  else if (i == 3) r = vec4(xr, 290. - 170. * t, 94. * S, 66. * S);
  else r = vec4(xr + 104. * S, 392. - 190. * t, 36. * S, 27. * S);
  return r;
}
const float ROT[5] = float[5](-.34, .52, .2, .26, -.42);
const float STH[5] = float[5](.150, .100, .062, .125, .058);
vec2 stoneLocal(vec2 f, int i){ vec4 s = SP(i); vec2 d = f - s.xy; float c = cos(-ROT[i]), sn = sin(-ROT[i]); return vec2(d.x * c - d.y * sn, d.x * sn + d.y * c) / s.zw; }
float irregular(vec2 l, int i){
  float sd = float(i) * 7.3 + 1.7;
  return 1. + (vnoise(l * 1.7 + sd) - .5) * .46 + (vnoise(l * 4.6 + sd * 1.9) - .5) * .13;
}
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
// distance (floor px, ~Euclidean) from a stone's smooth outline: the rings must follow it without the grit of the rock's own edge
float stoneD(vec2 f){
  float best = 1e5;
  for (int i = 0; i < 5; i++) {
    vec4 s = SP(i); vec2 d = f - s.xy; float c = cos(-ROT[i]), sn = sin(-ROT[i]);
    vec2 q = vec2(d.x * c - d.y * sn, d.x * sn + d.y * c);
    vec2 u = q / (s.zw * .84);
    float k = max(length(u), 1e-3);
    float dE = (k - 1.) * k / max(length(u / (s.zw * .84)), 1e-4);
    // the outline is irregular right at the rock and relaxes to a smooth oval a few rings out
    float dd = dE - (vnoise(u / k * 1.6 + float(i) * 7.3 + 1.7) - .5) * .34 * min(s.z, s.w) * exp(-max(dE, 0.) / 38.);
    best = smin(best, dd, 60.);
  }
  return best;
}
// height of the stones (world units) and which one is on top
float stoneH(vec2 f, out int which){
  float best = 0.; which = 0;
  for (int i = 0; i < 5; i++) {
    vec2 l = stoneLocal(f, i);
    float rr = length(l) * irregular(l, i);
    if (rr < 1.) {
      float sd = float(i) * 7.3;
      float top = pow(max(0., 1. - pow(rr, 2.3)), .46);
      float hh = STH[i] * top * (1. + (vnoise(l * 3.1 + sd) - .5) * .16);
      if (hh > best) { best = hh; which = i; }
    }
  }
  return best;
}
float stoneHq(vec2 f){ int w; return stoneH(f, w); }

float zoneR(vec2 f){ return ZONE + (fbm3(f * .0065 + 9.) - .5) * 16.; }
// the rake: rings close to a stone, straight lines beyond, the lines stop against the last ring
float phaseOf(vec2 f, float sd){
  float line = (f.y + (fbm3(f * .0042) - .5) * 24. + sin(f.x * .0031 + 1.3) * 9.) / LAMBDA;
  float ring = (max(sd, 0.) + (fbm3(f * .006 + 3.) - .5) * 2.4) / LAMBDA + .55;
  float zone = zoneR(f);
  return mix(line, ring, 1. - smoothstep(zone - 1.5, zone + 1.5, sd));
}
float zoneEdge(vec2 f, float sd){ return exp(-pow((sd - zoneR(f)) / 4.2, 2.)); }
// the last ring and the straight rake both die out softly before they meet: the raker lifts the tines, a low bank is left between
float edgeTaper(vec2 f, float sd){ return smoothstep(1., 11., abs(sd - zoneR(f))); }
// narrow tine grooves between wide rounded banks
float tine(float ph){ float c = .5 + .5 * cos(ph * TAU); return -pow(c, 3.4); }

float gAA = 1.;
float sandH(vec2 f, vec4 s){
  vec2 g = f - s.ba * 600.;                   // where this sand came from: pushed sand carries its rake with it
  float sd = stoneD(g);
  float ph = phaseOf(g, sd);
  float disturbed = smoothstep(.2, .75, s.g);
  float rake = tine(ph) * .0030 * gAA * (1. - disturbed * .85) * smoothstep(-2., 8., sd) * edgeTaper(g, sd);
  float bank = zoneEdge(g, sd) * .0010 * smoothstep(-2., 8., sd);
  float collar = exp(-pow(max(sd, 0.) / 9., 2.)) * .0012;   // sand heaped against each stone
  return rake + bank + collar + s.r * .5;
}

// leaves: lens shape, pointed tip, stem; returns coverage in a, shaded colour in rgb
vec4 leaf(vec2 f, vec2 c, float ang, float len, float wid, float flut, vec3 tint, float px){
  vec2 d = f - c;
  if (dot(d, d) > len * len * 1.3) return vec4(0.);
  float ca = cos(-ang), sa = sin(-ang);
  vec2 l = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca) / len;
  float x = l.x;
  float hw = wid * flut * pow(max(0., 1. - x * x), .72) * (1. - .28 * x);
  float aa = px / len;
  float a = smoothstep(hw + aa, hw - aa * .5, abs(l.y)) * step(abs(x), 1.);
  float stem = smoothstep(.02 + aa, .0, abs(l.y)) * step(-1.22, x) * step(x, -.95) * .9;
  float vein = smoothstep(.018 + aa, .0, abs(l.y)) * step(-.95, x) * step(x, .8);
  vec3 col = tint * (.78 + .32 * (1. - abs(l.y) / max(hw, .001))) * (1. - vein * .28);
  col *= .9 + .2 * (vnoise(l * 9. + tint.xy * 40.) - .5);
  return vec4(col, max(a, stem));
}

void main(){
  S = clamp(uA / 2.4, .62, 1.);
  Ln = normalize(L);
  vec2 p = vUv * vec2(uA, 1.);
  vec2 f = p * 600.;
  float px = max(length(fwidth(f)), .05);
  vec4 s0 = texture(uS, vUv);
  float e = 1.5 / 600.;
  vec4 sx = texture(uS, vUv + vec2(e / uA, 0.)), sy = texture(uS, vUv + vec2(0., e));
  float sd = stoneD(f);
  // a tine closer than ~3 px would only alias: it fades to flat sand
  gAA = 1. - smoothstep(.16, .42, fwidth(phaseOf(f - s0.ba * 600., sd)));
  float h0 = sandH(f, s0), hx = sandH(f + vec2(1.5, 0.), sx), hy = sandH(f + vec2(0., 1.5), sy);
  vec2 grad = vec2(hx - h0, hy - h0) / e;
  vec3 n = normalize(vec3(-grad * .95, 1.));
  float diff = clamp(dot(n, Ln), 0., 1.) / Ln.z;
  // ---- sand albedo: fine pale grains, a faint warm drift, scuffed sand a touch darker and rougher
  float blotch = fbm(f * .0065) - .5;
  float cell = max(2.2, px * 1.1);
  float grain = hash21(floor(f / cell)) - .5;
  float grain2 = hash21(floor(f / (cell * .5)) + 17.) - .5;
  float gamp = clamp(2.2 / px, 0., 1.);
  vec3 sand = vec3(.80, .78, .71) * (1. + blotch * .10 + (grain * .08 + grain2 * .05) * gamp);
  sand = mix(sand, sand * vec3(.9, .9, .92), s0.g * .45);
  // ---- shadow cast by stones (sun is up-left, so it falls down-right), then contact darkening
  float sh = 0.;
  if (sd < 175.) {
    vec2 ld = normalize(Ln.xy);
    float tanE = Ln.z / length(Ln.xy);
    for (int k = 1; k <= 7; k++) {
      float t = float(k * k) * 2.6 + 4.;
      float hh = stoneHq(f + ld * t) * 600.;
      sh = max(sh, smoothstep(-6., 10., hh - t * tanE));
    }
  }
  sh *= smoothstep(-2., 4., sd);
  float ao = mix(.62, 1., smoothstep(-2., 34., sd));
  // light: warm sun through the canopy, cool sky in the shade
  float dapN = fbm3(f * .0085 + vec2(uT * .010, uT * .004) + vec2(sin(uT * .13) * .6, 0.));
  float dap = mix(.9, 1.07, smoothstep(.38, .62, dapN));
  float beam = smoothstep(-.35, .55, dot(p / vec2(uA, 1.) - vec2(.5), normalize(vec2(.8, -.55)))) * (.5 + .5 * sin(uT * .21));
  vec3 sun = vec3(1., .94, .84) * (1.02 + beam * .07) * dap;
  vec3 sky = vec3(.37, .41, .50);
  float lit = diff * (1. - sh * .86);
  vec3 col = sand * (sky * ao * (.85 - .25 * sh) + sun * lit * .95);
  // grooves hold a little shade
  col *= 1. - (-tine(phaseOf(f - s0.ba * 600., sd))) * gAA * .10 * smoothstep(-2., 8., sd) * (1. - s0.g) * edgeTaper(f - s0.ba * 600., sd);
  // moss creeping on the sand at the stone feet
  float mossS = smoothstep(.52, .7, fbm(f * .03 + 4.) * .8 + exp(-max(sd, 0.) / 20.) * .5) * smoothstep(34., 5., sd) * smoothstep(-1., 3., sd);
  col = mix(col, vec3(.34, .40, .20) * (.55 + .6 * lit) * (.85 + .3 * hash21(floor(f / cell))), mossS * .8);

  // ---- fallen leaves resting on the sand (static: part of the finished still garden)
  float W = uA * 600.;
  for (int i = 0; i < 8; i++) {
    vec4 lf = i == 0 ? vec4(.335 * W, 128., .6, 15.) : i == 1 ? vec4(.372 * W, 504., 2.1, 13.) : i == 2 ? vec4(.585 * W, 152., 4.0, 16.) : i == 3 ? vec4(.66 * W, 520., 1.1, 14.)
      : i == 4 ? vec4(.705 * W, 232., 3.1, 12.) : i == 5 ? vec4(.09 * W + 20., 522., 5.2, 15.) : i == 6 ? vec4(.915 * W, 470., .3, 13.) : vec4(.5 * W + 60., 62., 2.6, 12.);
    vec3 tint = i % 4 == 0 ? vec3(.78, .46, .14) : i % 4 == 1 ? vec3(.62, .2, .11) : i % 4 == 2 ? vec3(.52, .36, .17) : vec3(.66, .58, .2);
    vec4 sh2 = leaf(f - vec2(2.6, -3.4) * (14. / lf.w * .9 + .3), lf.xy, lf.z, lf.w, .36, 1., vec3(0.), px);
    col *= 1. - sh2.a * .32 * (1. - sh);
    vec4 lv = leaf(f, lf.xy, lf.z, lf.w, .36, 1., tint * (.5 + .55 * (sky.b * .2 + sun.r * .8 * lit)), px);
    col = mix(col, lv.rgb, lv.a);
  }

  // ---- stones: weathered rock with strata, grit and moss on the shoulders
  int w;
  float sh0 = stoneH(f, w);
  if (sh0 > 0.) {
    float hxs = stoneHq(f + vec2(1.5, 0.)), hys = stoneHq(f + vec2(0., 1.5));
    vec2 gs = vec2(hxs - sh0, hys - sh0) / e;
    vec2 l = stoneLocal(f, w);
    float fid = float(w);
    float rough = fbm(f * .06 + fid * 5.) - .5;
    vec3 ns = normalize(vec3(-gs * 1.35 - vec2(rough, fbm(f * .06 + fid * 5. + 20.) - .5) * .35, 1.));
    float dS = clamp(dot(ns, Ln) / Ln.z, 0., 1.5);
    float edge = smoothstep(.4, 1., length(l));
    float strata = .5 + .5 * sin((l.y * 6.5 + rough * 3.2 + fid * 2.) * 2.2);
    float speck = hash21(floor(f / max(1.6, px * 1.1)) + fid);
    vec3 base = mix(vec3(.36, .37, .38), vec3(.58, .54, .47), fract(fid * .37 + .15));
    vec3 rock = base * (.8 + .34 * strata + rough * .5) * (.88 + .22 * speck);
    float up = ns.z;
    float mossK = smoothstep(.46, .66, fbm(f * .028 + fid * 3.1) * .7 + up * .35 - edge * .12 + (l.x * -.1 + l.y * .08)) * smoothstep(.78, .98, up);
    vec3 moss = vec3(.25, .31, .13) * (.7 + .5 * speck) * (.55 + .5 * dS);
    rock = mix(rock, moss, mossK * .85);
    vec3 lightS = sky * (.55 + .45 * up) + sun * dS * .9;
    vec3 sc3 = rock * lightS;
    sc3 += vec3(.8, .78, .7) * pow(max(dot(reflect(-Ln, ns), vec3(0., 0., 1.)), 0.), 18.) * .05 * (1. - mossK);
    sc3 *= 1. - edge * .22;
    // the edge is a soft contact, not a cut-out
    float m = smoothstep(0., 3.5, sh0 * 600.);
    col = mix(col, sc3, m);
  }

  // ---- Lv.2: leaves that fall, lie a while, then are gone (drawn above the stones: they come from the canopy)
  if (uMove > .5) {
    for (int i = 0; i < 3; i++) {
      float T = i == 0 ? 19. : i == 1 ? 27. : 34.;
      float off = i == 0 ? .13 : i == 1 ? .52 : .81;
      float tau = fract(uT / T + off);
      float cyc = floor(uT / T + off);
      float rnd = hash11(cyc * 3.7 + float(i) * 11.);
      float lx = (.22 + .56 * rnd) * W + (i == 1 ? 80. : 0.);
      float ly = 90. + hash11(cyc * 5.3 + float(i) * 4.) * 420.;
      float uF = clamp(tau / .5, 0., 1.);
      float z = 1. - uF;
      vec2 c = vec2(lx + (1. - uF) * 150. + sin(uF * 8. + float(i)) * 26. * z, ly + z * z * 300.);
      float ang = uF * 9.5 + sin(uF * 6.) + hash11(cyc + float(i)) * 6.28;
      float flut = mix(.2 + .8 * abs(cos(uF * 13.)), 1., uF * uF);
      float alpha = 1. - smoothstep(.86, 1., tau);
      float len = 15.;
      vec3 tint = i == 0 ? vec3(.78, .46, .14) : i == 1 ? vec3(.62, .2, .11) : vec3(.66, .58, .2);
      vec4 shd = leaf(f - vec2(3. + z * 70., -4. - z * 95.), c, ang, len * (1. + z * .7), .4 * (1. + z * .4), flut, vec3(0.), px);
      col *= 1. - shd.a * .30 * alpha * (1. - z * .55);
      vec4 lv = leaf(f, c, ang, len, .36, flut, tint * (.55 + .5 * sun.r * (.55 + .45 * flut)), px);
      col = mix(col, lv.rgb, lv.a * alpha);
    }
  }
  vec2 vq = (vUv - .5) * vec2(1.05, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .30;
  o = vec4(max(col, 0.), 1.);
}`;

/** The second-generation garden (BOARD-ART-REBUILD-3). One simulation field, one draw; the splats come from the dice (Lv.3). */
export function zenScene(): NextScene {
  return new SimScene("board.zen_garden", UPDATE_FS, DRAW_FS, (rt, sp) => {
    const input = rt.input;
    for (const im of input.takeImpacts()) {
      const land = im.kind === "land";
      sp.add(im.x, im.y, (land ? 0.085 : 0.06) + 0.05 * im.s, -(land ? 0.065 : 0.04) * im.s, land ? 0.9 : 0.55, 0, 0, (land ? 0.07 : 0.04) * im.s);
    }
    for (const d of input.dice.values()) {
      if (d.resting) sp.addRim(d.x, d.y, d.id, 0.085, 0, 0.3, 0, 0, 0.0001);
      else if (d.speed > 0.25) {
        const k = Math.min(0.007, d.speed * 0.0011) / d.speed;
        sp.add(d.x, d.y, 0.05, -Math.min(0.01, d.speed * 0.0016), Math.min(0.8, d.speed * 0.2), d.vx * k, d.vy * k, 0);
      }
    }
  });
}
