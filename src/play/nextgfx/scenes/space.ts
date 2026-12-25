import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 우주 (ENGINE-NEXT-3). The existing board's system — a sun, three dashed orbits, planets — as a living sky: a domain-warped nebula, three depths of stars
 * that drift and twinkle (parallax), planets that really orbit (Lv.2).
 *  - Lv.3 gravity wells: a hit digs a well in a field; the nebula and every star near it bend toward it (a lens), the well relaxes; a die at rest keeps a small mass.
 *  - Big moments: straight/small = shooting stars streak across; full house/bonus = the planets flare in a row and the orbits ring;
 *    yacht/win = a star is born in the middle (flare, shock ring that bends the stars, a bloom of colour).
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float well = c.r;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  well = mix(well, (l + r + d + u) * .25, .1) * .9955;
  float flash = max(0., c.g - .012);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    well = max(well, sa.w * exp(-dot(q, q) * 1.1));
    flash = max(flash, sb.x * exp(-dot(q, q) * .5));
  }
  o = vec4(clamp(well, 0., 1.5), clamp(flash, 0., 1.), 0., 1.);
}`;
const DRAW = `${DRAW_HEAD}
const float TAU = 6.28318530718;
vec3 stars(vec2 p, float scale, float t, float seed, float twinkle){
  vec2 g = p * scale; vec2 id = floor(g); vec2 f = fract(g);
  float h = hash21(id + seed);
  if (h < .78) return vec3(0.);
  vec2 pos = .2 + .6 * hash22(id + seed + 3.);
  float d = length(f - pos);
  float tw = mix(1., .5 + .5 * sin(t * (1.5 + h * 3.) + h * 40.), twinkle);
  float s = smoothstep(.12, 0., d) * tw + smoothstep(.35, 0., d) * .15 * tw;
  vec3 col = mix(vec3(.75, .8, 1.), vec3(1., .85, .7), hash21(id + seed + 9.));
  return col * s * (.5 + h);
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  // gravity wells bend the lookup toward the well's centre of mass (gradient of the field)
  vec2 gp = vec2(texture(uS, vUv + vec2(uTexel.x * 2., 0.)).r - texture(uS, vUv - vec2(uTexel.x * 2., 0.)).r, texture(uS, vUv + vec2(0., uTexel.y * 2.)).r - texture(uS, vUv - vec2(0., uTexel.y * 2.)).r);
  vec2 q = p - gp * .55;
  vec2 c0 = vec2(uA * .5, .5);
  float born = (uBig > 0. && uBigKind > 4.5) ? uBig : 0.;
  float shock = born > 0. ? smoothstep(.1, 0., abs(length(q - c0) - uBigAge * .7)) * born : 0.;
  q += normalize(q - c0 + 1e-4) * shock * .04;
  // nebula: warped clouds in three hues
  vec2 w = q * 2.2;
  vec2 wp = w + vec2(fbm3(w + t * .01), fbm3(w + 7.)) * 1.6;
  float n1 = fbm(wp), n2 = fbm(wp * 1.7 + 5.), n3 = fbm(wp * .8 + 11.);
  vec3 col = vec3(.03, .03, .1) + vec3(.35, .12, .6) * smoothstep(.35, .8, n1) * .5 + vec3(.9, .25, .6) * smoothstep(.45, .85, n2) * .3 + vec3(.15, .4, .9) * smoothstep(.4, .8, n3) * .32;
  float dust = smoothstep(.5, .75, fbm(wp * 1.3 + 20.));
  col *= 1. - dust * .5;
  // three depths of stars
  col += stars(q + vec2(t * .002, 0.), 38., t, 1., uMove) * .8;
  col += stars(q * 1.0 + vec2(t * .004, 0.) + 7., 62., t, 2., uMove) * .55;
  col += stars(q + vec2(t * .007, 0.) + 3., 22., t, 3., uMove);
  // the system of the existing board: three dashed ellipse orbits tilted, sun in the middle
  vec2 oc = (q - c0) * 560.;
  float tilt = -.28, ct = cos(tilt), st = sin(tilt);
  vec2 oo = vec2(ct * oc.x + st * oc.y, -st * oc.x + ct * oc.y);
  vec3 orb = vec3(0.);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 rad = vec2(110. + fi * 90., 46. + fi * 37.) * .78;
    float e = length(oo / rad);
    float line = smoothstep(.012, 0., abs(e - 1.)) * (.5 + .5 * step(.5, fract(atan(oo.y / rad.y, oo.x / rad.x) / TAU * 40.)));
    col += vec3(.75, .7, 1.) * line * .22 * (1. + born + (uBig > 0. && uBigKind > 2.5 && uBigKind < 4.5 ? uBig * 2. : 0.));
    // planet on the orbit
    float ang = t * (.16 - fi * .05) + fi * 2.1;
    vec2 pp = vec2(cos(ang) * rad.x, sin(ang) * rad.y);
    vec2 d = oo - pp;
    float pr = (11. + fi * 6.) * .78;
    float disc = smoothstep(pr, pr - 1.5, length(d));
    vec2 lp = d / pr;
    float lit = clamp(dot(normalize(vec3(lp, sqrt(max(0., 1. - dot(lp, lp))))), normalize(vec3(-.5, .6, .6))), 0., 1.);
    vec3 hue = fi < .5 ? vec3(.5, .8, 1.) : fi < 1.5 ? vec3(1., .62, .48) : vec3(.78, .63, 1.);
    col = mix(col, hue * (.15 + .95 * lit), disc);
    col += hue * exp(-dot(d, d) / (pr * pr * 4.)) * .12;
  }
  float sun = length(oc);
  col += vec3(1., .85, .5) * (exp(-sun * sun / 600.) * .6 + exp(-sun * sun / 90.) * 1.1) ;
  // what the dice did: flashes of nearby stars
  col += vec3(.7, .8, 1.) * s.g * .25;
  // big moments
  if (uBig > 0. && uBigKind < 2.5) {
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float ph = fract(uBigAge * .9 - fi * .22);
      vec2 a = vec2(hash11(fi * 3.1) * uA, .9 - fi * .2);
      vec2 pos = a + vec2(1., -.45) * ph * 1.2 - vec2(.3, 0.);
      vec2 dd = p - pos; vec2 dir = normalize(vec2(1., -.45));
      float along = dot(dd, -dir), perp = abs(dd.x * dir.y - dd.y * dir.x);
      col += vec3(.9, .95, 1.) * smoothstep(.004, 0., perp) * smoothstep(.25, 0., along) * step(0., along) * uBig;
    }
  }
  if (born > 0.) {
    float r = length(q - c0);
    col += vec3(1., .85, .6) * exp(-r * r * 40.) * born * 1.4 + vec3(.9, .5, 1.) * smoothstep(.12, 0., abs(r - uBigAge * .7)) * born * .5;
  }
  // worlds in the corners: a banded gas giant with a ring and shadow, and a cratered moon, both lit from the star at the upper left
  {
    vec2 c = vec2(uA * .94, .08); vec2 q = (p - c) / .2;
    float r = length(q);
    float ringD = abs(length(vec2(q.x, q.y * 3.2)) - 1.45);
    float ring = smoothstep(.12, .0, ringD) * (.5 + .5 * sin(length(vec2(q.x, q.y * 3.2)) * 40.));
    float disc = smoothstep(1., .96, r);
    float lat = q.y * 6. + fbm3(vec2(q.x * 2., q.y * 7.)) * 1.2;
    vec3 band = mix(vec3(.75, .5, .32), vec3(.95, .82, .6), .5 + .5 * sin(lat * 2.2));
    float lit = clamp(dot(normalize(vec3(q, sqrt(max(1. - r * r, 0.)))), normalize(vec3(-.6, .5, .6))), 0., 1.);
    vec3 planet = band * (.12 + .95 * lit);
    col = mix(col, vec3(.8, .7, .55) * (.4 + .5 * lit), ring * step(q.y, .0) * .8);
    col = mix(col, planet, disc);
    col = mix(col, vec3(.8, .7, .55) * (.4 + .5 * lit), ring * step(0., q.y) * (1. - disc) * .8);
    col += vec3(.5, .6, 1.) * smoothstep(1.12, .98, r) * (1. - disc) * .12 * lit;
    vec2 mc = vec2(uA * .07, .9); vec2 mq = (p - mc) / .07;
    float mr = length(mq);
    float md = smoothstep(1., .94, mr);
    float crat = 0.;
    for (int i = 0; i < 4; i++) { float fi = float(i); vec2 cc = (hash22(vec2(fi, 3.)) - .5) * 1.2; float cr = .15 + .2 * hash11(fi + 5.); float d = length(mq - cc); crat += smoothstep(cr, cr * .6, d) * .25 - smoothstep(cr * 1.1, cr, d) * .0; }
    float mlit = clamp(dot(normalize(vec3(mq, sqrt(max(1. - mr * mr, 0.)))), normalize(vec3(-.5, .6, .6))), 0., 1.);
    col = mix(col, vec3(.62, .62, .66) * (.15 + .9 * mlit) * (1. - crat), md);
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .3;
  o = vec4(max(col, 0.), 1.);
}`;
export const spaceScene = () => new SimScene("board.space", UPDATE, DRAW, (rt, sp) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.09 + 0.05 * im.s, 0.55 + 0.5 * im.s, im.kind === "land" ? 1 : 0.5);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.07, 0.25);
});
