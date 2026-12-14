import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 해도 1차 시안 (ENGINE-NEXT-3, BOARD-ART-REBUILD-3 비교용 보존본). An old sea chart on parchment: ink wave hatching, latitude lines, a compass rose, a route with a sailing ship.
 *  - Lv.1 a still of the chart (paper fibres, stains, hatching, compass). Lv.2 wave marks bleed in and fade in ink, the ship sails the dotted route, the paper breathes.
 *  - Lv.3 an ink-ripple field: a hit sends concentric ink rings over the paper (the hatching bends with them), the ship heels, the compass needle shakes;
 *    a die at rest leaves an ink spot that slowly dries.
 *  - Big moments: straight/small = a new route is inked across the chart; full house/bonus = the compass rose turns and glows;
 *    yacht/win = a treasure mark: an X inks in at the middle, rays of gold wash over the paper and the whole chart's wave marks ink in at once.
 */
export const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float h = c.r, v = c.g, ink = c.b;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  v += (l + r + d + u - 4. * h) * .45;
  float edge = min(min(vUv.x, 1. - vUv.x), min(vUv.y, 1. - vUv.y));
  v *= .9958 * mix(.92, 1., smoothstep(0., .06, edge));
  h = (h + v) * .9992;
  ink = max(0., ink - .0011);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float k = exp(-dot(q, q) * 1.5);
    h += sa.w * k; v += sb.x * k;
    ink = max(ink, sb.y * smoothstep(1., .3, sqrt(dot(q, q))));
  }
  o = vec4(clamp(h, -1., 1.), clamp(v, -.5, .5), clamp(ink, 0., 1.), 1.);
}`;
const DRAW = `${DRAW_HEAD}
const float TAU = 6.28318530718;
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * h); }
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r);
  vec2 q = p + grad * .03;
  vec2 f = q * 560.;
  // parchment
  float fib = fbm(f * .5) * .5 + fbm(f * .08) * .5;
  vec3 col = mix(vec3(.84, .72, .5), vec3(.93, .84, .64), fib);
  col *= .92 + .08 * hash21(floor(f * .9));
  float stain = smoothstep(.55, .8, fbm(f * .006 + 6.));
  col = mix(col, vec3(.62, .46, .26), stain * .35);
  col *= 1. - smoothstep(.55, 1., length((vUv - .5) * vec2(1.2, 1.))) * .45;   // darkened, burnt edges
  vec3 ink = vec3(.18, .12, .08);
  float inkA = 0.;
  // latitude / longitude lines
  vec2 gl = abs(fract(f / 140.) - .5);
  inkA = max(inkA, smoothstep(.006, .0, .5 - max(gl.x, gl.y) + .0) * 0.);
  float lx = smoothstep(.007, .0, abs(fract(f.x / 140.) - .5) - .497), ly = smoothstep(.007, .0, abs(fract(f.y / 140.) - .5) - .497);
  inkA = max(inkA, max(lx, ly) * .35);
  // wave hatching: little "~" marks on a loose grid, inked in and out in turn
  vec2 wc = f / 46.; vec2 wid = floor(wc); vec2 wf = fract(wc) - .5;
  float wh = hash21(wid);
  float life = uMove > 0. ? .5 + .5 * sin(t * .6 + wh * 30.) : .8;
  vec2 wp = wf - (hash22(wid + 2.) - .5) * .3;
  float wave = smoothstep(.06, .0, abs(wp.y - sin(wp.x * 12.) * .12) - .02) * step(abs(wp.x), .32) * step(.55, wh);
  float boost = (uBig > 0. && uBigKind > 4.5) ? uBig : 0.;
  inkA = max(inkA, wave * clamp(life + boost, 0., 1.) * .75);
  // ink rings of the ripples
  inkA = max(inkA, smoothstep(.12, .6, abs(s.g) * 4.) * .4 + smoothstep(.3, .9, abs(s.r)) * .15);
  // compass rose at the lower right, needle shaking with the field
  vec2 cc = vec2(uA * .82, .3);
  vec2 d = (p - cc);
  float cr = length(d);
  float shake = (uBig > 0. && uBigKind > 2.5 && uBigKind < 4.5) ? uBigAge * 3. : 0.;
  float ca = atan(d.y, d.x) - shake + s.g * 2.;
  float points = smoothstep(.01, .0, abs(cr - .09 * (.4 + .6 * pow(abs(cos(ca * 2.)), 6.)) * 1.) - .0) * 0.;
  float star = smoothstep(.0, .012, .11 * pow(abs(cos(ca * 2.)), 4.) * (cr < .11 ? 1. : 0.) - cr + .0 * cr) ;
  inkA = max(inkA, star * .55);
  inkA = max(inkA, smoothstep(.003, .0, abs(cr - .13)) * .6 + smoothstep(.003, .0, abs(cr - .145)) * .35);
  // a dotted route with a ship
  float rd = 1e9; vec2 pr = vec2(0.);
  vec2 A0 = vec2(uA * .08, .25), A1 = vec2(uA * .35, .6), A2 = vec2(uA * .6, .4), A3 = vec2(uA * .9, .75);
  rd = min(seg(p, A0, A1), min(seg(p, A1, A2), seg(p, A2, A3)));
  float dots = smoothstep(.004, .0, rd) * step(.5, fract(length(p) * 90.));
  inkA = max(inkA, dots * .6);
  float tt = fract(t * .03);
  vec2 ship = tt < .33 ? mix(A0, A1, tt * 3.) : tt < .66 ? mix(A1, A2, (tt - .33) * 3.) : mix(A2, A3, (tt - .66) * 3.);
  vec2 sd = p - ship;
  float heel = s.g * 1.5;
  float hull = smoothstep(.003, .0, max(abs(sd.x) - .018, abs(sd.y + .006) - .004)) + smoothstep(.003, .0, seg(sd, vec2(0., 0.), vec2(heel * .02, .04)) - .001) + smoothstep(.002, .0, length(sd - vec2(heel * .01, .03 )) - .014) * .6;
  inkA = max(inkA, clamp(hull, 0., 1.) * .9);
  // ink spots under resting dice, drying
  col = mix(col, ink * 1.4, smoothstep(.2, .8, s.b) * (.5 + .4 * fib) * .6);
  col = mix(col, ink, clamp(inkA, 0., 1.));
  // big moments
  if (uBig > 0.) {
    float k = uBig;
    if (uBigKind > 4.5) {
      vec2 c0 = vec2(uA * .5, .5); vec2 e = p - c0;
      float xm = min(smoothstep(.006, .0, abs(e.x - e.y)), smoothstep(.006, .0, abs(e.x + e.y))) * step(max(abs(e.x), abs(e.y)), .06 * smoothstep(0., .5, uBigAge));
      float x2 = max(smoothstep(.006, .0, abs(e.x - e.y)), smoothstep(.006, .0, abs(e.x + e.y))) * step(max(abs(e.x), abs(e.y)), .07 * smoothstep(0., .5, uBigAge));
      col = mix(col, vec3(.55, .1, .08), x2 * .95);
      col += vec3(1., .8, .35) * exp(-dot(e, e) * 7.) * k * .55;
    } else if (uBigKind < 2.5) {
      float y = p.y; float route = smoothstep(.004, .0, abs(p.y - (.5 + .25 * sin(p.x * 6.))) - .001) * step(p.x, uBigAge * (uA + .2) * .8);
      col = mix(col, vec3(.4, .1, .1), route * k);
    } else col += vec3(1., .85, .5) * exp(-cr * cr * 60.) * k * .5;
  }
  o = vec4(max(col, 0.), 1.);
}`;
export const chartSceneV1 = () => new SimScene("board.sea_chart.v1", UPDATE, DRAW, (rt, sp) => {
  for (const im of rt.input.takeImpacts()) { const land = im.kind === "land"; sp.add(im.x, im.y, 0.05 + 0.035 * im.s, (land ? -0.4 : -0.2) * im.s, land ? -0.07 : 0, land ? 1 : 0.3); }
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.06, 0, 0, 0.7);
});
