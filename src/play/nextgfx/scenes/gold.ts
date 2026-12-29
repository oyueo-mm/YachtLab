import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 황금 (ENGINE-NEXT-3). A table of brushed gold with engraved ornament: radial-symmetric filigree (a folded pattern), anisotropic brushing, a moving light.
 *  - Lv.1 a still of the gold with its engraving. Lv.2 a band of light travels over the metal (brushed highlights slide, filigree catches glints, tiny sparks).
 *  - Lv.3 a pressed-metal field: a hit presses the gold in and it rebounds as a slow ripple that shades the brushing; a die at rest keeps a soft dent. The ornament
 *    near a landing lights up in gold.
 *  - Big moments: straight/small = a bright band sweeps across; full house/bonus = the filigree opens in rings, line by line;
 *    yacht/win = the ornament opens fully, a golden burst of light from the middle and a shower of sparks.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float h = c.r, v = c.g, glow = c.b;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  v += (l + r + d + u - 4. * h) * .3 - h * .02;    // stiff metal: rebounds as a slow ripple
  v *= .985;
  h = (h + v) * .999;
  glow = max(0., glow - .004);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float k = exp(-dot(q, q) * 1.5);
    h = min(h, -sa.w * k) * 1. + h * 0.;
    v += sb.x * k;
    glow = max(glow, sb.y * exp(-dot(q, q) * .6));
  }
  o = vec4(clamp(h, -.6, .6), clamp(v, -.3, .3), clamp(glow, 0., 1.), 1.);
}`;
const DRAW = `${DRAW_HEAD}
const float TAU = 6.28318530718;
// engraved filigree: fold the plane into a kaleidoscope and draw scrolls
float ornament(vec2 p, float open){
  vec2 q = p - vec2(uA * .5, .5);
  float r = length(q), a = atan(q.y, q.x);
  float n = 8.;
  float fa = abs(mod(a, TAU / n) - TAU / n * .5);
  vec2 fp = vec2(cos(fa), sin(fa)) * r * 5.;
  float m = 0.;
  m = max(m, smoothstep(.06, .0, abs(sin(fp.x * 3.1) * .5 + sin(fp.y * 4.3) * .5 - .1 * sin(r * 20.)) - .05));
  m = max(m, smoothstep(.04, .0, abs(fract(r * 6.) - .5) - .45 + .0) * .6);
  m = max(m, smoothstep(.05, .0, abs(fa * 4. - 1. - sin(r * 30.) * .2) - .0) * smoothstep(.15, .35, r) * .6);
  return clamp(m * (.7 + .3 * open), 0., 1.);
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec2 f = p * 560.;
  // brushed texture: noise stretched along x
  float brush = fbm3(vec2(f.x * .004, f.y * .6)) * .6 + fbm3(vec2(f.x * .02, f.y * 1.4)) * .4;
  float open = 0.;
  if (uBig > 0. && uBigKind > 2.5) {
    float r = length(p - vec2(uA * .5, .5));
    open = uBigKind > 4.5 ? uBig : smoothstep(uBigAge * .55 + .1, uBigAge * .55 - .1, r) * uBig;
  }
  float orn = ornament(p, open);
  // surface height: the ornament is engraved, the dice press it
  float hgt = s.r * .5 - orn * .02;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r) * 3.;
  vec3 n = normalize(vec3(-grad + (brush - .5) * vec2(.0, .12), 1.));
  // anisotropic highlight: light bands that slide, stretched along the brushing
  vec3 base = vec3(.62, .45, .14);
  float band = pow(.5 + .5 * sin(p.x * 5. - p.y * 1.4 - t * .5 + n.x * 6. + (brush - .5) * 3.), 5.);
  float band2 = pow(.5 + .5 * sin(p.x * 11. + p.y * 2. + t * .35 + n.x * 9.), 12.);
  vec3 col = base * (.55 + .5 * brush) + vec3(1., .82, .4) * (band * .5 + band2 * .35) * (.4 + .6 * uMove) + vec3(.85, .62, .2) * .15 * (1. - smoothstep(.0, 1., length(vUv - vec2(.3, .8))));
  col *= 1. - orn * .45;                       // engraving is darker in its grooves
  col += vec3(1., .85, .45) * orn * (.1 + .5 * open + s.b * .9 + .25 * band);   // ... and lights up
  // glints and sparks
  vec2 g = f / 14.; float h = hash21(floor(g));
  col += vec3(1., .95, .7) * step(.985, h) * smoothstep(.2, .0, length(fract(g) - .5)) * (.4 + .6 * sin(t * 3. + h * 60.)) * uMove;
  // big moments
  if (uBig > 0.) {
    float k = uBig;
    if (uBigKind < 2.5) {
      float front = uBigAge * (uA + .6) * .6 - .2;
      col += vec3(1., .85, .45) * smoothstep(.2, .0, abs(p.x - front)) * k * .5;
    } else if (uBigKind > 4.5) {
      float r = length(p - vec2(uA * .5, .5));
      col += vec3(1., .85, .45) * (exp(-r * r * 6.) * .9 + smoothstep(.1, 0., abs(r - uBigAge * .8)) * .6) * k;
      for (int i = 0; i < 20; i++) {
        float id = float(i) + 60.;
        float ang = hash11(id) * TAU, sp = .2 + .7 * hash11(id * 2.7);
        vec2 pos = vec2(uA * .5, .5) + vec2(cos(ang), sin(ang)) * sp * uBigAge * .8;
        col += vec3(1., .9, .5) * smoothstep(.01, .0, length(p - pos)) * k * 1.5;
      }
    }
  }
  // gems set in the corners: round-cut stones with facets, a gold bezel and a glint that travels with the light
  for (int k = 0; k < 4; k++) {
    vec2 c = vec2(k < 2 ? .06 : uA - .06, (k & 1) == 0 ? .09 : .91);
    vec2 q = (p - c) / .04; float r = length(q), a = atan(q.y, q.x);
    float bezel = smoothstep(1.35, 1.25, r) * smoothstep(.95, 1.05, r);
    float facet = floor(a / 6.2832 * 8. + .5);
    float fa = hash11(facet + float(k) * 7.);
    vec3 gem = mix(k % 2 == 0 ? vec3(.55, .05, .12) : vec3(.08, .2, .62), k % 2 == 0 ? vec3(1., .35, .4) : vec3(.5, .75, 1.), fa) * (.6 + .6 * smoothstep(.0, 1., 1. - r));
    gem += vec3(1.) * smoothstep(.12, .0, length(q - vec2(-.35, .4))) * .8;
    gem += vec3(1., .95, .8) * pow(.5 + .5 * sin(t * 1.2 + float(k) * 1.5 + a * 2.), 12.) * smoothstep(1., .4, r) * .6;
    col = mix(col, vec3(.95, .74, .3) * (.6 + .5 * smoothstep(1.35, 1., r)), bezel);
    col = mix(col, gem, smoothstep(1., .95, r));
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .35;
  o = vec4(max(col, 0.), 1.);
}`;
export const goldScene = () => new SimScene("board.gold_table", UPDATE, DRAW, (rt, sp) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.07 + 0.04 * im.s, 0.12 * im.s, 0.02 * im.s, im.kind === "land" ? 0.9 : 0.3);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.07, 0.05, 0, 0.3);
});
