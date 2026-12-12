import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 디저트 카페 식탁보 (ENGINE-NEXT-3). A pink gingham tablecloth with woven threads, soft window light and a few dessert crumbs.
 *  - Lv.1 a still of the cloth (woven checks, light from the upper left, crumbs). Lv.2 window light drifts and steam curls up over the cloth.
 *  - Lv.3 a cloth field: a landing presses a dimple and wrinkles spread from it (shaded folds that relax); a die that stops leaves a puff of powdered sugar.
 *  - Big moments: straight/small = a gust of steam sweeps across; full house/bonus = sugar sprinkles fall in rows; yacht/win = a shower of sprinkles and the
 *    gingham flashes pink and cream.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float h = c.r, v = c.g, sugar = c.b;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  v += (l + r + d + u - 4. * h) * .22 - h * .015;   // cloth: soft, springy
  v *= .975;
  h = (h + v) * .998;
  sugar = max(0., sugar - .0014);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float k = exp(-dot(q, q) * 1.4);
    h = h - sa.w * k * .5; v += sb.x * k;
    sugar = max(sugar, sb.y * smoothstep(1.3, .4, sqrt(dot(q, q))));
  }
  o = vec4(clamp(h, -.8, .8), clamp(v, -.4, .4), clamp(sugar, 0., 1.), 1.);
}`;
const DRAW = `${DRAW_HEAD}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r);
  vec2 f = (p + grad * .02) * 560.;
  // gingham: two stripe sets (cream and pink), crossing = deeper pink
  float cell = 30.;
  float sx = step(.5, fract(f.x / cell)), sy = step(.5, fract(f.y / cell));
  vec3 cream = vec3(.99, .92, .9), pink = vec3(.93, .55, .66), deep = vec3(.82, .38, .52);
  vec3 col = mix(cream, pink, max(sx, sy) * .0 + (sx + sy) * .5);
  col = (sx > .5 && sy > .5) ? deep : (sx > .5 || sy > .5) ? pink : cream;
  // woven threads: fine lines in both directions
  float tx = .5 + .5 * sin(f.x * 1.9), ty = .5 + .5 * sin(f.y * 1.9);
  col *= .92 + .08 * mix(tx, ty, .5);
  col *= .96 + .06 * (hash21(floor(f * .8)) - .5);
  // cloth shading: wrinkles from the field and a soft window light
  vec3 n = normalize(vec3(-grad * 9., 1.));
  float lit = dot(n, normalize(vec3(-.4, .5, .75)));
  col *= .8 + .35 * lit;
  float win = fbm3(p * 1.5 + vec2(t * .02, 0.));
  col *= .9 + .22 * smoothstep(.3, .7, win) * mix(.6, 1., uMove) - .08 * (1. - smoothstep(.0, 1., 1. - length(vUv - vec2(.2, .9))));
  // crumbs
  vec2 cg = f / 70.; float ch = hash21(floor(cg));
  col = mix(col, vec3(.55, .32, .18), smoothstep(.1, .06, length(fract(cg) - .5 - (hash22(floor(cg)) - .5) * .5)) * step(.93, ch));
  // steam wisps rising (Lv.2)
  float steam = fbm(vec2(f.x * .008, f.y * .004 - t * .05));
  col = mix(col, vec3(1.), smoothstep(.55, .85, steam) * .13 * uMove * smoothstep(.0, 1., vUv.y));
  // powdered sugar where a die stopped
  float sg = smoothstep(.15, .7, s.b) * (.5 + .5 * hash21(floor(f * 1.6)));
  col = mix(col, vec3(1., .99, .97), sg * .85);
  // big moments
  if (uBig > 0.) {
    float k = uBig;
    if (uBigKind < 2.5) col = mix(col, vec3(1.), smoothstep(.3, 0., abs(p.x - (uBigAge * (uA + .6) * .6 - .2))) * k * .3 * steam);
    else if (uBigKind < 4.5) {
      for (int i = 0; i < 3; i++) { float fi = float(i); float y = fract(uBigAge * .7 - fi * .15); vec2 g = vec2(p.x * 28., (1. - y) * 20.); float dd = length(fract(g) - .5 - (hash22(floor(g) + fi) - .5) * .5); col = mix(col, vec3(.97, .4, .6) * (.8 + .4 * hash21(floor(g))), smoothstep(.12, .05, dd) * step(.7, hash21(floor(g) + fi)) * k); }
    } else {
      vec2 g = vec2(p.x * 22., p.y * 14. + uBigAge * 8.); vec2 id = floor(g);
      float dd = length(fract(g) - .5);
      vec3 sc = mix(vec3(.97, .4, .6), mix(vec3(1., .85, .4), vec3(.5, .8, 1.), hash21(id + 3.)), step(.4, hash21(id)));
      col = mix(col, sc, smoothstep(.2, .1, dd) * step(.55, hash21(id + 7.)) * k);
      col = mix(col, vec3(1., .85, .9), k * .2 * step(.5, fract(uBigAge * 7.)));
    }
  }
  // on the table: a cup of coffee with latte art and steam, and a cookie with chips (top-down), each with a soft shadow
  {
    vec2 c = vec2(uA * .93, .84); vec2 q = (p - c) / .085; float r = length(q);
    col *= 1. - smoothstep(1.7, .8, length(q - vec2(.18, -.22))) * .3;
    col = mix(col, vec3(.97, .96, .94) * (.9 + .1 * smoothstep(1.2, 1., r)), smoothstep(1.45, 1.4, r));
    col = mix(col, vec3(.88, .86, .83), smoothstep(.04, .0, abs(r - 1.1)) * .5);
    col = mix(col, vec3(.99, .98, .97), smoothstep(.97, .92, r));
    float inner = smoothstep(.82, .78, r);
    vec2 lq = q * 1.2; float leaf = smoothstep(.3, .0, abs(abs(lq.x) - .5 * (.55 - abs(lq.y)) ) - .0) * smoothstep(.6, .0, abs(lq.y));
    vec3 coffee = mix(vec3(.22, .11, .06), vec3(.78, .6, .42), smoothstep(.35, .0, abs(lq.x) * (1.3 - lq.y) ) * smoothstep(.65, .0, abs(lq.y)));
    col = mix(col, coffee, inner);
    col += vec3(1.) * smoothstep(.9, .6, length(q - vec2(-.5, .55))) * .0;
    float handle = smoothstep(.2, .1, abs(q.y)) * smoothstep(1.5, 1.4, abs(q.x - 1.35)) * step(1., q.x) * .0;
    float steam = 0.;
    for (int i = 0; i < 3; i++) { float fi = float(i); vec2 sq = p - c - vec2(.03 * sin(t * .7 + fi * 2. + (p.y - c.y) * 20.) + (fi - 1.) * .03, .09); float h = clamp((p.y - c.y - .05) / .15, 0., 1.); steam += smoothstep(.014 * (1. + h), .0, abs(sq.x)) * step(0., p.y - c.y - .07) * smoothstep(.0, .3, h) * (1. - h) * (.5 + .5 * sin(t + fi + p.y * 30.)); }
    col = mix(col, vec3(1.), clamp(steam, 0., 1.) * .35);
    vec2 kc = vec2(uA * .05, .12); vec2 kq = (p - kc) / .07; float kr = length(kq) * (1. + .06 * sin(atan(kq.y, kq.x) * 6.));
    col *= 1. - smoothstep(1.6, .8, length(kq - vec2(.2, -.25))) * .28;
    vec3 ck = mix(vec3(.78, .56, .28), vec3(.6, .38, .17), smoothstep(.5, 1., kr)) * (.9 + .15 * fbm3(kq * 8.));
    float chips = 0.; for (int i = 0; i < 6; i++) { float fi = float(i); vec2 cc = (hash22(vec2(fi, 7.)) - .5) * 1.3; chips = max(chips, smoothstep(.16, .1, length(kq - cc))); }
    ck = mix(ck, vec3(.18, .09, .05), chips);
    col = mix(col, ck, smoothstep(1., .94, kr));
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .25;
  o = vec4(max(col, 0.), 1.);
}`;
export const cafeScene = () => new SimScene("board.cafe", UPDATE, DRAW, (rt, sp) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.06 + 0.04 * im.s, 0.5 * im.s, 0.03 * im.s, im.kind === "land" ? 1 : 0);
  for (const d of rt.input.dice.values()) if (d.resting) sp.add(d.x, d.y, 0.075, 0.12, 0, 0.8);
});
