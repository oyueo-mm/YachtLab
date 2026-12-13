import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/** 1차 시안(비교용, 연구실 전용): 재설계 전 마름모/망치 자국 판. ART-METAL-1 전후 비교에만 쓰고 운영에는 연결하지 않는다.

 * 실버·브론즈 플레이트 (COLLECTION-4). Two metal sheets on one stiff-metal simulation (the gold table's: a hit presses the sheet and it rebounds as a slow ripple).
 *  silver = polished chrome with a diamond tread, cold light that glides quickly; bronze = hammered metal with dimples, rivets and green patina at the seams, warm light that moves slowly.
 *  - Lv.1 the still sheet. Lv.2 the same sheet moving: light bands slide over it and the tread / dimples glint. Lv.3 the same sheet reacting: a landing dents it (the light shades the ripple).
 *  - Big moments: straight/small = a band of light sweeps; full house/bonus = rings run out of the middle; yacht/win = the sheet flares from the middle.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float h = c.r, v = c.g, glow = c.b;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  v += (l + r + d + u - 4. * h) * .3 - h * .02;
  v *= .985;
  h = (h + v) * .999;
  glow = max(0., glow - .004);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float k = exp(-dot(q, q) * 1.5);
    h = min(h, -sa.w * k);
    v += sb.x * k;
    glow = max(glow, sb.y * exp(-dot(q, q) * .6));
  }
  o = vec4(clamp(h, -.6, .6), clamp(v, -.3, .3), clamp(glow, 0., 1.), 1.);
}`;
const draw = (bronze: boolean) => `${DRAW_HEAD}
#define BRONZE ${bronze ? 1 : 0}
const float TAU = 6.28318530718;
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r) * 3.;
  vec2 f = p * 560.;
  vec2 nrm = vec2(0.);
  float tex = 0.;
#if BRONZE
  // hammered: a dimple in every cell (a small bowl: its normal points to the cell centre)
  vec2 cell = f / 62.; vec2 id = floor(cell), fr = fract(cell) - .5;
  vec2 off = (vec2(hash21(id), hash21(id + 5.)) - .5) * .35;
  vec2 q = fr - off; float dd = length(q);
  nrm = -q * smoothstep(.5, .1, dd) * 1.6;
  tex = smoothstep(.5, .0, dd);
  vec3 base = mix(vec3(.30, .17, .07), vec3(.74, .46, .21), .5 + .5 * fbm3(f * .01));
#else
  // diamond tread: lozenges in rows, alternately turned, lit on one side
  vec2 cell = vec2(f.x / 100., f.y / 56.); vec2 id = floor(cell), fr = fract(cell) - .5;
  float turn = mod(id.x + id.y, 2.) > .5 ? 1. : -1.;
  vec2 q = vec2(fr.x * 44., fr.y * 24. * 1.8);
  float along = dot(q, normalize(vec2(1., turn * .9))), across = dot(q, normalize(vec2(-turn * .9, 1.)));
  float lozenge = smoothstep(11., 7., abs(along)) * smoothstep(3.6, 1.6, abs(across));
  nrm = vec2(sign(across) * .6, 0.) * lozenge * (turn > 0. ? 1. : -1.) * vec2(.8, .6);
  tex = lozenge;
  vec3 base = mix(vec3(.55, .58, .62), vec3(.86, .89, .92), .5 + .5 * fbm3(f * .004 + vec2(0., f.x * .002)));
#endif
  vec3 n = normalize(vec3(-grad + nrm * .5, 1.));
  vec3 L = normalize(vec3(-.35, -.5, .8));
  float lit = clamp(dot(n, L), 0., 1.);
  vec3 col = base * (.45 + .75 * lit) + (BRONZE == 1 ? vec3(.2, .1, .03) : vec3(.12, .14, .17)) * tex * .4;
  // light band gliding over the sheet
#if BRONZE
  float x = fract(t * .07) * (uA + 1.2) - .4; float bw = .09; vec3 bandc = vec3(1., .78, .5);
#else
  float x = fract(t * .16) * (uA + 1.2) - .4; float bw = .2; vec3 bandc = vec3(.92, .97, 1.);
#endif
  float band = smoothstep(bw, 0., abs(p.x - p.y * .5 - x));
  col += bandc * band * (BRONZE == 1 ? .2 : .32) * (.5 + .8 * tex + .6 * lit);
  float tw = pow(max(0., sin(t * 1.3 + hash21(id) * 70.)), 90.);
  col += bandc * tw * tex * .8;
#if BRONZE
  // patina: green blooms toward the seams
  vec2 e = min(p, vec2(uA, 1.) - p);
  float edge = smoothstep(.22, .0, min(e.x * .5, e.y));
  float bloom = smoothstep(.5, .75, fbm3(f * .012 + 7.)) * edge;
  col = mix(col, vec3(.2, .55, .47) * (.5 + .5 * lit), bloom * .75);
  // seam and rivets
  float seam = smoothstep(.004, .0, abs(min(e.x, e.y) - .018));
  col *= 1. - seam * .5;
  vec2 rp = fract(p * vec2(9., 9.)) - .5; col += vec3(.9, .6, .3) * smoothstep(.1, .06, length(rp)) * smoothstep(.04, .0, abs(min(e.x, e.y) - .03)) * .5;
#endif
  col += bandc * s.b * (BRONZE == 1 ? .5 : .7) * (.3 + tex);
  if (uBig > 0.) {
    float k = uBig; vec2 ctr = vec2(uA * .5, .5); float r = length(p - ctr);
    if (uBigKind < 2.5) { float front = uBigAge * (uA + .6) * .6 - .2; col += bandc * smoothstep(.2, .0, abs(p.x - front)) * k * .5; }
    else if (uBigKind < 4.5) { col += bandc * smoothstep(.06, .0, abs(fract(r * 3. - uBigAge * 1.2) - .5) * .5) * k * .6; }
    else { col += bandc * (exp(-r * r * 5.) * .8 + smoothstep(.1, .0, abs(r - uBigAge * .9)) * .6) * k * (.6 + .6 * tex); }
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .35;
  o = vec4(max(col, 0.), 1.);
}`;
const gather = (rt: Parameters<ConstructorParameters<typeof SimScene>[3]>[0], sp: Parameters<ConstructorParameters<typeof SimScene>[3]>[1]) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.07 + 0.04 * im.s, 0.12 * im.s, 0.02 * im.s, im.kind === "land" ? 0.9 : 0.3);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.07, 0.05, 0, 0.3);
};
export const silverSceneV1 = () => new SimScene("board.silver_plate.v1", UPDATE, draw(false), gather);
export const bronzeSceneV1 = () => new SimScene("board.bronze_plate.v1", UPDATE, draw(true), gather);
