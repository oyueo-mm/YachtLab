import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 대리석 (ENGINE-NEXT-3). Polished white marble with grey and gold veins and a deep, glassy sheen.
 *  - Lv.1 a still of the stone: warped veins, translucent depth, soft reflection. Lv.2 a band of light travels slowly across the polish and the veins catch it.
 *  - Lv.3 a light field: a hit sends light along the nearest veins (it spreads only where a vein is), and the polish takes a faint ring of reflection.
 *  - Big moments: straight/small = a sweep of reflected light; full house/bonus = the veins fill with gold in turn; yacht/win = a golden light runs through the whole network from the middle.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  float light = max(c.r * .985, max(max(l, r), max(d, u)) * .975);
  float ring = c.g * .96;
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    light = max(light, sa.w * exp(-dot(q, q) * 2.));
    ring = max(ring, sb.x * smoothstep(.45, .0, abs(length(q) - 1.)));
  }
  o = vec4(clamp(light, 0., 1.2), clamp(ring, 0., 1.), 0., 1.);
}`;
const DRAW = `${DRAW_HEAD}
float vein(vec2 p, float seed, float w){
  vec2 q = p * 2.4 + seed;
  q += vec2(fbm3(q * 1.3 + 1.), fbm3(q * 1.3 + 8.)) * 1.7;
  float n = abs(fbm(q * 1.1) - .5) * 2.;
  return smoothstep(w, 0., n);
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec2 f = p * 560.;
  // translucent stone body
  float cloud = fbm(f * .004 + 2.);
  vec3 col = mix(vec3(.82, .82, .84), vec3(.96, .95, .94), cloud);
  col *= .92 + .08 * fbm(f * .03);
  float v1 = vein(p, 3., .07), v2 = vein(p * 1.7 + 4., 9., .05), v3 = vein(p * .8, 21., .1);
  float veins = max(v1, max(v2 * .7, v3 * .5));
  col = mix(col, vec3(.38, .38, .42), v1 * .75);
  col = mix(col, vec3(.55, .55, .6), v2 * .5);
  vec3 gold = vec3(.85, .64, .22);
  float goldMask = vein(p * 1.2 + 11., 31., .05);
  col = mix(col, gold, goldMask * .55);
  // polish: a sheen band that travels, stronger on the veins
  float band = pow(.5 + .5 * sin(p.x * 3. + p.y * 1.6 - t * .35), 6.);
  col += vec3(1., 1., .98) * band * (.18 + .12 * veins) * (.4 + .6 * uMove);
  col += vec3(1., .96, .85) * s.g * .35;
  // light running along the veins
  col += vec3(1., .85, .5) * s.r * veins * 1.3;
  // big moments
  if (uBig > 0.) {
    float k = uBig, tv = uBigAge;
    vec2 ctr = vec2(uA * .5, .5);
    if (uVar > .5 && uVar < 1.5) {
      // proposal A: the light travels only inside the veins
      if (uBigKind < 2.5) { float w = smoothstep(.25, 0., abs(p.x - (tv * (uA + .6) * .6 - .2))); col += vec3(1., .82, .45) * veins * w * k * 1.5; }
      else if (uBigKind < 4.5) { float a = smoothstep(0., .6, tv * 1.2), b = smoothstep(.5, 1.1, tv * 1.2), c = smoothstep(1., 1.6, tv * 1.2); col = mix(col, gold * 1.15, clamp(v1 * a + v2 * b * .8 + v3 * c * .6, 0., 1.) * k); }
      else {
        float seed = 0.;
        for (int i = 0; i < 3; i++) { vec2 c = vec2(uA * (.2 + .3 * float(i)), .3 + .2 * mod(float(i) * 1.7, 1.)); seed += smoothstep(tv * .7 + .08, tv * .7 - .2, length(p - c)); }
        col += vec3(1., .85, .5) * veins * clamp(seed, 0., 1.) * k * 1.4;
      }
    } else if (uVar > 1.5) {
      // proposal B: thin reflections on the polish and glints on the gold veins
      float glint = pow(max(0., sin(hash21(floor(f / 5.)) * 40. + tv * 11.)), 14.);
      if (uBigKind < 2.5) { float d = abs(p.x * .8 + p.y * .6 - (tv * (uA + 1.) * .8 - .4)); col += vec3(1.) * smoothstep(.025, 0., d) * k * .9 + vec3(.9, .95, 1.) * smoothstep(.09, 0., d) * k * .15; }
      else if (uBigKind < 4.5) col += gold * goldMask * (.45 + glint * 2.2) * k;
      else {
        float lines = 0.;
        for (int i = 0; i < 3; i++) lines += smoothstep(.025, 0., abs(p.x * .8 + p.y * .6 - (tv * (uA + 1.) * .8 - .4 - .25 * float(i))));
        col += vec3(1.) * lines * k * .8 + vec3(1., .9, .6) * (goldMask + veins * .4) * glint * 2.4 * k;
      }
    } else {
    if (uBigKind < 2.5) col += vec3(1.) * smoothstep(.18, 0., abs(p.x - (uBigAge * (uA + .6) * .6 - .2))) * k * .35;
    else if (uBigKind < 4.5) { float r = length(p - ctr); col = mix(col, gold * 1.1, (goldMask + v2 * .6) * smoothstep(uBigAge * .55 + .1, uBigAge * .55 - .1, r) * k); }
    else { float r = length(p - ctr); float front = smoothstep(.1, 0., abs(r - uBigAge * .85)); col += vec3(1., .82, .4) * (veins * (smoothstep(uBigAge * .85 + .05, uBigAge * .85 - .3, r)) * 1.1 + front * .5) * k; }
    }
  }
  // carved medallions in the corners: a rosette of petals in relief, lit from the upper left, with a thin gold inlay ring
  for (int k = 0; k < 4; k++) {
    vec2 c = vec2(k < 2 ? .075 : uA - .075, (k & 1) == 0 ? .11 : .89);
    vec2 q = (p - c) / .06; float r = length(q), a = atan(q.y, q.x);
    float pet = .5 + .5 * cos(a * 8.);
    float rel = smoothstep(1., .9, r) * (.5 + .5 * pet * smoothstep(.2, .8, r) + .4 * smoothstep(.3, .0, r));
    vec2 gq = vec2(cos(a), sin(a)) * (.5 + .5 * pet) ;
    float lightK = dot(normalize(q + 1e-3), vec2(-.6, .6)) * (pet - .5) * 1.4 * smoothstep(.1, .8, r);
    col = mix(col, col * (.78 + .34 * (rel + lightK)), smoothstep(1.02, .95, r));
    col = mix(col, vec3(.86, .66, .25), smoothstep(.05, .0, abs(r - 1.12)) * .8);
    col = mix(col, vec3(.86, .66, .25), smoothstep(.1, .0, r - .08) * .6);
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .22;
  o = vec4(max(col, 0.), 1.);
}`;
export const marbleScene = () => new SimScene("board.marble.v2", UPDATE, DRAW, (rt, sp) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.1 + 0.05 * im.s, 0.8 + 0.4 * im.s, im.kind === "land" ? 0.9 : 0.4);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.06, 0.25);
});
