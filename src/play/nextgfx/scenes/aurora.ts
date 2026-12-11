import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 오로라 (ENGINE-NEXT-3). Curtains of light over a dark polar floor of ice: the existing board's "light curtains that ripple like a fluid and reflect on the ice".
 *  - Lv.1 a still of the curtains over the ice. Lv.2 the curtains flow (domain-warped ribbons, colour from green through cyan to violet with height), their
 *    reflection slides over the ice, stars glint.
 *  - Lv.3 a wave field: a landing drops a ring that crosses the sky as a rainbow band and pulls the curtains toward it; a rolling die drags the light with it.
 *  - Big moments: straight/small = a second, brighter curtain sweeps across; full house/bonus = the sky changes colour in turn (hue wheel);
 *    yacht/win = the corona: rays fan from the middle, the whole sky floods and the ice flashes with its reflection.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float h = c.r, v = c.g, pull = c.b;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  v += (l + r + d + u - 4. * h) * .44;
  float edge = min(min(vUv.x, 1. - vUv.x), min(vUv.y, 1. - vUv.y));
  v *= .9965 * mix(.92, 1., smoothstep(0., .06, edge));
  h = (h + v) * .9993;
  pull = max(0., pull - .006);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float k = exp(-dot(q, q) * 1.5);
    h += sa.w * k; v += sb.x * k; pull = max(pull, sb.y * k);
  }
  o = vec4(clamp(h, -1.2, 1.2), clamp(v, -.5, .5), clamp(pull, 0., 1.), 1.);
}`;
const DRAW = `${DRAW_HEAD}
const float TAU = 6.28318530718;
vec3 hsv(float h, float s, float v){ vec3 k = clamp(abs(fract(h + vec3(0., 2. / 3., 1. / 3.)) * 6. - 3.) - 1., 0., 1.); return v * mix(vec3(1.), k, s); }
// the curtains: x position bends with fbm, brightness is a ribbon along a warped line, colour grows with height
vec3 curtains(vec2 p, float t, float shift, float amp){
  vec3 acc = vec3(0.);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 q = vec2(p.x * 1.6 + fi * 3.1, t * .05 + fi);
    float warp = (fbm3(q) - .5) * 1.4 + (fbm3(q * 2.3 + 5.) - .5) * .4;
    float x = p.x + warp * .35 * 1.;
    float ribbon = fbm3(vec2(x * 7. + fi * 2., t * .1 + fi * 5.));
    float band = smoothstep(.35, .75, ribbon) * exp(-pow((p.y - (.62 + .1 * sin(x * 4. + fi + t * .1))) * 3., 2.) * .9);
    float rays = .6 + .4 * vnoise(vec2(x * 60., fi));
    float hue = .38 + (p.y - .35) * .55 + shift + fi * .04;
    acc += hsv(hue, .75, 1.) * band * rays * amp * (.55 + .2 * fi);
  }
  return acc;
}
// a spruce: tiers of drooping boughs, coverage in x and a snow-lit edge in y
vec2 spruce(vec2 p, vec2 base, float h, float seed){
  vec2 q = (p - base) / h;
  if (q.y < 0. || q.y > 1.) return vec2(0.);
  float tier = fract(q.y * 6. + seed);
  float w = (1. - q.y) * (.16 + .1 * tier) * (1. + .1 * sin(q.y * 40. + seed * 9.));
  float body = smoothstep(w, w - .01, abs(q.x)) + smoothstep(.012, .0, abs(q.x)) * .0;
  float snow = smoothstep(.85, 1., tier) * body * smoothstep(w * .2, w, abs(q.x) + .0);
  return vec2(body, snow);
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  // the waves and pulls bend the sky
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r);
  vec2 q = p - grad * .22;
  float shift = 0.;
  float flood = 0.;
  if (uBig > 0. && uBigKind > 2.5 && uBigKind < 4.5) shift = fract(uBigAge * .35) * uBig;
  if (uBig > 0. && uBigKind > 4.5) flood = uBig;
  // floor: dark blue ice with fine cracks
  vec2 f = p * 560.;
  vec3 col = mix(vec3(.01, .03, .06), vec3(.03, .09, .13), fbm(f * .006));
  float cr = smoothstep(.03, .0, abs(fbm(f * .012) - .5) - .0);
  col += vec3(.04, .1, .14) * cr * .5;
  // sky light = curtains (their mirror image lies on the ice, fainter and sliding)
  float amp = 1.15 + .5 * s.b + .9 * flood;
  vec3 sky = curtains(vec2(q.x, q.y), t, shift, amp);
  vec3 refl = curtains(vec2(q.x + sin(t * .2) * .02, 1. - q.y * .9 + .08), t * .9 + 4., shift, amp) * (.35 + .25 * fbm3(f * .02));
  col += sky + refl * .7;
  // stars
  vec2 g = p * 70.; float h = hash21(floor(g));
  col += vec3(.8, .9, 1.) * smoothstep(.06, 0., length(fract(g) - .5 - (hash22(floor(g)) - .5) * .5)) * step(.93, h) * (.5 + .5 * sin(t * 2. + h * 50.)) * .6;
  // the world under the sky: a moon, far ridges, a snowfield and spruces that stand in the snow
  {
    vec2 mp = vec2(uA * .12, .86);
    float md = length(p - mp);
    col += vec3(.75, .85, 1.) * (smoothstep(.04, .035, md) * .95 + exp(-md * md * 90.) * .25);
    float ridge = .3 + .07 * fbm3(vec2(p.x * 3., 5.)) + .05 * sin(p.x * 2.3);
    col = mix(col, vec3(.02, .05, .09), smoothstep(ridge + .004, ridge - .004, p.y) * .85);
    float snowY = .17 + .035 * fbm3(vec2(p.x * 5., 9.));
    float sf = smoothstep(snowY + .006, snowY - .006, p.y);
    vec3 snowCol = mix(vec3(.12, .18, .26), vec3(.3, .4, .5), fbm(f * .01 + 3.)) + sky * .5 + vec3(.55, .65, .8) * exp(-md * md * 2.) * .08;
    snowCol += vec3(.1) * smoothstep(.02, .0, abs(fbm3(f * vec2(.02, .06)) - .5) - .01) * .6;   // wind ripples in the drift
    col = mix(col, snowCol, sf);
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      float side = i < 5 ? fi / 5. * .16 : 1. - (fi - 4.) / 5. * .16;
      float h = .26 + .22 * hash11(fi * 2.7 + 1.);
      vec2 base = vec2(uA * side + (hash11(fi * 5.1) - .5) * .03, .12 + .05 * hash11(fi * 3.3));
      vec2 sp = spruce(p, base, h, hash11(fi * 7.));
      vec3 tc = vec3(.01, .035, .05) + vec3(.02, .05, .06) * (1. - (p.y - base.y) / h);
      col = mix(col, tc, sp.x * .96);
      col += vec3(.45, .55, .7) * sp.y * .55 + sky * sp.x * .15;
    }
  }
  // wave rings as a rainbow band
  float ring = clamp(abs(s.g) * 6., 0., 1.);
  col += hsv(fract(s.r * 2. + .55), .7, 1.) * ring * .45;
  // big moments
  if (uBig > 0.) {
    float k = uBig;
    if (uBigKind < 2.5) {
      float fx = fract(uBigAge * .55);
      col += curtains(vec2(p.x + (1. - fx) * 1.4 - .7, q.y), t + 20., .12, 1.8) * k * smoothstep(.0, .2, fx) * .7;
    } else if (uBigKind > 4.5) {
      vec2 d = p - vec2(uA * .5, .62);
      float ang = atan(d.y, d.x);
      float rays = pow(.5 + .5 * sin(ang * 14. + uBigAge * 2.), 3.) * exp(-length(d) * 2.2);
      col += hsv(fract(ang / TAU + uBigAge * .3), .6, 1.) * rays * k * 1.1 + vec3(.6, 1., .9) * exp(-dot(d, d) * 8.) * k * .8;
    }
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .3;
  o = vec4(max(col, 0.), 1.);
}`;
export const auroraScene = () => new SimScene("board.aurora", UPDATE, DRAW, (rt, sp) => {
  for (const im of rt.input.takeImpacts()) { const land = im.kind === "land"; sp.add(im.x, im.y, 0.05 + 0.035 * im.s, (land ? -0.45 : -0.2) * im.s, land ? -0.08 : 0, land ? 1 : 0.4); }
  for (const d of rt.input.dice.values()) if (!d.resting && d.speed > 0.3) sp.add(d.x, d.y, 0.04, 0, Math.min(0.08, d.speed * 0.01), 0.5);
});
