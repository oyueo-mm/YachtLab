import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 폭풍 (ENGINE-NEXT-3). Wet dark stone under a storm: cloud shadows crossing, rain ripples in the puddles, far lightning lighting the floor.
 *  - Lv.1 a still of the wet stone (puddle sheen, a few ripples). Lv.2 rain falls (rings spawn and spread on the stone), cloud shadows slide, distant flashes.
 *  - Lv.3 charge: a hit leaves a charge that builds and, when it is high, discharges as a bolt (jagged rays from the point, a flash, a wet glow); close hits
 *    share charge, so two nearby hits discharge together.
 *  - Big moments: straight/small = a squall front of heavier rain sweeps across; full house/bonus = lightning from the top edge in turn;
 *    yacht/win = a great bolt through the board: whole-floor flash, shaken puddles and a ring of thunder.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  float charge = mix(c.r, (l + r + d + u) * .25, .03);   // charge leaks into the neighbours
  float bolt = max(0., c.g - .045);                        // a discharge flash dies fast
  float wet = max(0., c.b - .0009);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float k = exp(-dot(q, q) * .8);
    charge += sa.w * k;
    bolt = max(bolt, sb.x * smoothstep(1.4, .2, sqrt(dot(q, q))));
    wet = max(wet, sb.y * k);
  }
  // a hot enough charge discharges
  if (charge > .85) { bolt = 1.; charge *= .25; }
  o = vec4(clamp(charge, 0., 1.), clamp(bolt, 0., 1.), clamp(wet, 0., 1.), 1.);
}`;
const DRAW = `${DRAW_HEAD}
const float TAU = 6.28318530718;
// rain ripples: each cell spawns a ring on its own period
float ripples(vec2 f, float t, float cellSize){
  vec2 g = f / cellSize; vec2 id = floor(g); vec2 fr = fract(g);
  float acc = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = id + vec2(float(i), float(j));
    float h = hash21(c);
    vec2 pos = hash22(c + 3.) ;
    float ph = fract(t * (.35 + h * .4) + h * 7.);
    float r = ph * .65;
    float d = length(fr - vec2(float(i), float(j)) - pos);
    acc += smoothstep(.05, .0, abs(d - r)) * (1. - ph) * step(.45, h);
  }
  return acc;
}
// a jagged bolt from a point: rays from the centre of a charge
float boltRays(vec2 q, float seed){
  float m = 0.;
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    float a = (fk + hash11(fk * 2.3 + seed)) / 5. * TAU;
    vec2 dir = vec2(cos(a), sin(a));
    float along = dot(q, dir);
    float perp = abs(q.x * dir.y - q.y * dir.x + (fbm3(vec2(along * 9., fk + seed)) - .5) * .35 * min(1., along * 2.));
    m = max(m, smoothstep(.02, .0, perp) * step(0., along) * smoothstep(1.4, .3, along));
  }
  return m;
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec2 f = p * 560.;
  // wet stone: slabs, puddles
  vec2 sl = f / 90.; vec2 sid = floor(sl); vec2 sfr = fract(sl);
  float seam = smoothstep(.03, .0, min(min(sfr.x, 1. - sfr.x), min(sfr.y, 1. - sfr.y)));
  float grain = fbm(f * .05) * .5 + hash21(floor(f * 1.4)) * .25;
  float puddle = smoothstep(.5, .65, fbm(f * .008 + hash21(sid) * 4.)) * (.6 + .4 * s.b);
  vec3 col = mix(vec3(.05, .055, .07), vec3(.14, .15, .18), grain) * (1. - seam * .55) * (.8 + .4 * hash21(sid));
  // cloud shadows sliding across
  float cl = fbm(f * .0035 + vec2(t * .01, t * .004));
  col *= .55 + .7 * smoothstep(.3, .7, cl);
  // rain ripples on the puddles and a fine rain streak sheen
  float rp = ripples(f, t, 26.) + ripples(f + 50., t * 1.2, 40.) * .6;
  float rain = 1. + (uBig > 0. && uBigKind < 2.5 ? uBig * 1.5 : 0.);
  col += vec3(.45, .55, .7) * rp * (.2 + puddle * .8) * rain * (.4 + .6 * uMove);
  col = mix(col, col * 1.25 + vec3(.05, .07, .1), puddle * .5);
  // far lightning every few seconds lights the floor
  float fl = pow(max(0., sin(t * .31 + sin(t * .7) * 2.)), 40.) * uMove;
  // a charge shows as a faint blue glow, a discharge as a bolt and a flash
  col += vec3(.3, .5, 1.) * s.r * .25 * smoothstep(.1, .6, s.r);
  float bl = s.g;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x * 2., 0.)).r - texture(uS, vUv - vec2(uTexel.x * 2., 0.)).r, texture(uS, vUv + vec2(0., uTexel.y * 2.)).r - texture(uS, vUv - vec2(0., uTexel.y * 2.)).r);
  float rays = bl > .05 ? boltRays((p - vec2(0.)) * 0. + vec2(grad.x, grad.y) * 6., floor(t * 8.)) : 0.;
  col += vec3(.75, .85, 1.) * bl * (.25 + .6 * smoothstep(.5, 1., bl)) * (.6 + rays * 2.);
  col += vec3(.7, .8, 1.) * fl * .35;
  // big moments
  if (uBig > 0.) {
    float k = uBig;
    if (uBigKind < 2.5) {
      float front = uBigAge * (uA + .6) * .6 - .2;
      col = mix(col, col * .55 + vec3(.1, .13, .17), smoothstep(.3, .0, abs(p.x - front)) * k);
    } else if (uBigKind < 4.5) {
      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        float on = smoothstep(fi * .5, fi * .5 + .05, uBigAge) * smoothstep(fi * .5 + .35, fi * .5 + .1, uBigAge);
        float x = uA * (.2 + .3 * fi);
        float xx = x + (fbm3(vec2(p.y * 8., fi)) - .5) * .12;
        col += vec3(.8, .88, 1.) * smoothstep(.012, .0, abs(p.x - xx)) * on * 1.4 * smoothstep(0., .1, 1. - p.y + .3);
        col += vec3(.4, .5, .8) * on * .12;
      }
    } else {
      float xx = uA * .5 + (fbm3(vec2(p.y * 6., floor(uBigAge * 14.))) - .5) * .3;
      float flick = step(.35, fract(uBigAge * 9.)) ;
      col += vec3(.85, .92, 1.) * (smoothstep(.015, .0, abs(p.x - xx)) * 1.6 + smoothstep(.12, .0, abs(p.x - xx)) * .5) * k * (.5 + .5 * flick);
      col += vec3(.5, .6, .9) * k * .35 * (1. - smoothstep(.0, .8, uBigAge));
      float r = length(p - vec2(uA * .5, .5));
      col += vec3(.5, .6, .8) * smoothstep(.06, 0., abs(r - uBigAge * .9)) * k * .5;
    }
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.4, 1., length(vq)) * .4;
  o = vec4(max(col, 0.), 1.);
}`;
export const stormScene = () => new SimScene("board.storm", UPDATE, DRAW, (rt, sp) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.1 + 0.04 * im.s, (im.kind === "impact" ? 0.4 : 0.3) * im.s + 0.1, im.s > 0.8 ? 1 : 0, im.kind === "land" ? 1 : 0.4);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.07, 0, 0, 0.5);
});
