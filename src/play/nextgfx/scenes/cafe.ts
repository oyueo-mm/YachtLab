import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 디저트 카페 테이블 (CAFE-1). A top-down café table: oak planks, a linen gingham placemat in the middle for the dice, a strawberry cake, a latte, macarons, cookies, a vase
 *    of flowers and a napkin around it, lit by a window.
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
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float sdBox(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
float fill(float d){ return smoothstep(.0016, -.0016, d); }
void put(inout vec3 col, float d, vec3 c){ col = mix(col, c, fill(d)); }
void shadow(inout vec3 col, float d, float k){ col *= 1. - k * smoothstep(.03, -.012, d); }
// round rim lighting for a flat disc seen from above: light from the upper left
vec3 disc(vec2 q, float r, vec3 base, float dome){ float k = length(q) / r; vec3 n = normalize(vec3(q / r * dome, sqrt(max(1. - k * k * dome * dome, .05)))); float l = dot(n, normalize(vec3(-.45, .55, .7))); return base * (.78 + .38 * l); }
vec3 petalFlower(vec2 q, float r, vec3 pc, vec3 cc, float petals, float seed){
  float a = atan(q.y, q.x), d = length(q);
  float rr = r * (.62 + .38 * abs(cos(a * petals * .5)));
  vec3 c = mix(pc * .78, pc * 1.08, smoothstep(0., rr, d));
  c = mix(c, pc * 1.12, .35 * smoothstep(.6, 1., d / rr));
  c *= .92 + .1 * sin(a * petals * 2. + seed);
  return mix(c, cc, smoothstep(r * .26, r * .2, d));
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r);
  float sc = clamp(uA / 1.7, .55, 1.) * 1.3;              // props shrink on narrow trays so the corners never meet
  float a = uA;
  // ---- oak table (warm, long grain, plank seams)
  vec2 wp = p * vec2(1., 1.) ;
  float plank = floor(wp.y / .27);
  float grain = fbm3(vec2(wp.x * 2.2 + plank * 7., wp.y * 38.)) ;
  vec3 wood = mix(vec3(.64, .43, .26), vec3(.78, .56, .35), grain);
  wood *= .94 + .1 * hash11(plank);
  wood *= 1. - .22 * smoothstep(.012, .0, abs(fract(wp.y / .27) - .0) * .27) - .22 * smoothstep(.012, .0, (1. - fract(wp.y / .27)) * .27);
  wood = mix(wood, wood * vec3(.85, .8, .78), .35 * smoothstep(.58, .75, fbm3(wp * vec2(3., 30.) + 4.)));
  vec3 col = wood;
  // ---- linen placemat: cream, small pink gingham, woven threads, stitched hem
  vec2 mc = vec2(a * .5, .5);
  vec2 mh = vec2(a * .5 - .19, .5 - .15);
  float dm = sdBox(p - mc, mh, .035);
  shadow(col, dm - .004, .3);
  vec2 f = (p + grad * .02) * 560.;
  float cell = 22.;
  float sx = step(.5, fract(f.x / cell)), sy = step(.5, fract(f.y / cell));
  vec3 cream = vec3(.985, .94, .90);
  vec3 lin = cream * (1. - .17 * sx) * (1. - .17 * sy) + vec3(.07, .0, .02) * (sx + sy) * .5;
  lin = mix(lin, lin * vec3(1., .86, .9), .6 * sx * sy);
  float tx = .5 + .5 * sin(f.x * 1.9), ty = .5 + .5 * sin(f.y * 1.9);
  lin *= .93 + .07 * mix(tx, ty, .5);
  lin *= .96 + .06 * (hash21(floor(f * .8)) - .5);
  vec3 n = normalize(vec3(-grad * 9., 1.));
  lin *= .84 + .3 * dot(n, normalize(vec3(-.4, .5, .75)));
  float stitch = smoothstep(.0012, .0, abs(dm + .014)) * step(.5, fract((p.x + p.y) * 70.));
  lin = mix(lin, vec3(.86, .5, .6), stitch * .8);
  lin *= 1. - .1 * smoothstep(.0, -.006, dm) * smoothstep(-.012, -.003, dm);
  put(col, dm, lin);
  // ---- window light: a pane grid laid across the table, drifting slowly (Lv.2+)
  vec2 wq = rot(-.5) * (p - mc) + vec2(t * .012, t * .005);
  vec2 cellw = wq / vec2(.62, .5); vec2 fw = abs(fract(cellw) - .5);
  float pane = smoothstep(.43, .38, max(fw.x, fw.y));
  float winL = pane * (.65 + .35 * fbm3(p * 2.2 + t * .02));
  // ---- props (back to front); each: shadow first, then body
  // crumbs
  { vec2 cg = p / .06; vec2 id = floor(cg); float ch = hash21(id); vec2 o2 = (hash22(id) - .5) * .5; float dd = length(fract(cg) - .5 - o2) * .06;
    put(col, dd - .0032, mix(col, vec3(.55, .32, .17), step(.93, ch))); }
  // napkin + fork (bottom centre-left)
  { vec2 q = rot(.18) * (p - vec2(a * .36, .105 * sc + .02)); float d = sdBox(q, vec2(.115, .07) * sc, .006);
    shadow(col, d, .28); vec3 nc = vec3(.97, .86, .86) * (.9 + .12 * hash21(floor(q * 400.))); nc *= 1. - .1 * smoothstep(.0, .01, abs(q.y)) * 0. ;
    nc = mix(nc, vec3(.9, .62, .7), step(.5, fract(q.y * 26. / sc)) * .35); nc *= .92 + .1 * (q.x / .115 + 1.) * .5;
    put(col, d, nc);
    vec2 fq = rot(.18) * (p - vec2(a * .36 + .02, .105 * sc + .02)); float fh = sdBox(fq, vec2(.085, .007) * sc, .004);
    shadow(col, fh, .25); put(col, fh, vec3(.86, .88, .92) * (.9 + .25 * smoothstep(.007, -.007, fq.y)));
    for (int i = 0; i < 3; i++) { float tx2 = (float(i) - 1.) * .011 * sc; put(col, sdBox(fq - vec2(-.1 * sc, tx2), vec2(.026, .0028) * sc, .0015), vec3(.86, .88, .92)); } }
  // cake on a plate (lower left)
  { vec2 c = vec2(.15 * sc + .035, .2 * sc + .02); vec2 q = (p - c) / sc; float r = .115;
    shadow(col, length(q) - r, .34);
    put(col, length(q) - r, vec3(.97, .965, .96) * (.9 + .14 * smoothstep(-.05, .1, q.x * -1. + q.y)));
    put(col, abs(length(q) - r * .86) - .0022, vec3(.55, .66, .86));
    float cr = r * .66; vec3 cc = disc(q, cr, vec3(.99, .93, .88), .8);
    float a2 = atan(q.y, q.x);
    // whipped cream rosettes around the edge, a strawberry between each pair, chocolate drizzle across
    float ring = abs(length(q) - cr * .78); float rose = step(.5, fract(a2 * 7. / 6.2832)) ;
    for (int i = 0; i < 8; i++) { float ang = float(i) * .7854 + .2; vec2 pq = q - cr * .78 * vec2(cos(ang), sin(ang)); put(cc, length(pq) - .021, mix(vec3(1., .97, .93), vec3(.94, .88, .84), smoothstep(-.02, .02, pq.x - pq.y))); }
    put(cc, length(q) - cr * .5, mix(vec3(.98, .9, .86), vec3(1., .97, .94), .5 + .5 * sin(a2 * 3. + length(q) * 60.) ));
    put(cc, max(abs(fract((q.x - q.y * .6) * 24.) - .5) * .042 - .0016, length(q) - cr * .5), vec3(.32, .17, .1));
    put(cc, length(q - vec2(.0, .003)) - .026, vec3(.86, .12, .2)); put(cc, length(q - vec2(-.007, .01)) - .007, vec3(1., .5, .55) * .9);
    for (int i = 0; i < 5; i++) { float ang = float(i) * 1.2566; put(cc, length(q - vec2(.0, .003) - .015 * vec2(cos(ang), sin(ang))) - .0016, vec3(.98, .84, .5)); }
    put(cc, sdBox(rot(.6) * (q - vec2(.02, .043)), vec2(.011, .005), .004), vec3(.28, .52, .24));
    put(col, length(q) - cr, cc); }
  // fork next to the plate
  { vec2 q = rot(1.25) * (p - vec2(.3 * sc + .055, .17 * sc + .03)); float d = sdBox(q, vec2(.09, .007) * sc, .004);
    shadow(col, d, .25); put(col, d, vec3(.86, .88, .92) * (.9 + .25 * smoothstep(.007, -.007, q.y)));
    for (int i = 0; i < 3; i++) put(col, sdBox(q - vec2(-.1 * sc, (float(i) - 1.) * .011 * sc), vec2(.026, .0028) * sc, .0015), vec3(.86, .88, .92)); }
  // macarons (upper left): three pastel shells, ruffled feet, glossy dot
  for (int i = 0; i < 3; i++) { float fi = float(i);
    vec2 c = vec2(.11 + fi * .062, .86 - fi * .018 + .02 * sc) * vec2(sc, 1.) + vec2(.03, 0.); vec2 q = (p - c) / sc; float r = .031;
    vec3 mc3 = fi < .5 ? vec3(.99, .66, .76) : fi < 1.5 ? vec3(.72, .86, .62) : vec3(.97, .85, .5);
    shadow(col, length(q) - r, .38);
    float ruffle = r * (1. + .05 * sin(atan(q.y, q.x) * 14. + fi));
    put(col, length(q) - ruffle, mc3 * .7);
    put(col, length(q) - r * .86, disc(q, r * .86, mc3, .75));
    col = mix(col, vec3(1.), fill(length(q - vec2(-.01, .011)) - .004) * .55); }
  // cookies (lower right): wobbly golden discs with chocolate chunks
  for (int i = 0; i < 2; i++) { float fi = float(i);
    vec2 c = vec2(a - (.14 + fi * .075) * sc - .02, (.2 - fi * .07) * sc + .03); vec2 q = (p - c) / sc; float r = .062 - fi * .007;
    float wob = r * (1. + .05 * (fbm3(q * 30. + fi * 9.) - .5));
    shadow(col, length(q) - wob, .38);
    vec3 ck = mix(vec3(.82, .56, .27), vec3(.92, .7, .4), fbm3(q * 22. + fi)); ck = mix(ck, ck * .72, smoothstep(.75, 1., length(q) / wob));
    ck *= .85 + .3 * dot(normalize(vec3(q / r * .6, .8)), normalize(vec3(-.45, .55, .7)));
    put(col, length(q) - wob, ck);
    vec2 g = q / .02; vec2 id = floor(g); float hh = hash21(id + fi * 13.);
    put(col, max(length(fract(g) - .5 - (hash22(id) - .5) * .4) * .02 - .0055 * step(.55, hh), length(q) - wob * .86), vec3(.22, .12, .08)); }
  // coffee cup + saucer + spoon (upper right)
  vec2 cupC = vec2(a - .15 * sc - .03, 1. - .12 * sc - .03);
  { vec2 q = (p - cupC) / sc; float r = .105;
    shadow(col, length(q) - r, .34);
    put(col, length(q) - r, vec3(.97, .965, .96) * (.92 + .1 * smoothstep(-.06, .08, -q.x + q.y)));
    put(col, abs(length(q) - r * .9) - .0018, vec3(.55, .66, .86));
    vec2 hq = q - vec2(.07, -.002) ; // handle
    put(col, abs(length(q - vec2(.065, .0)) - .03) - .0055, vec3(.95, .945, .94)) ;
    put(col, length(q) - .062, vec3(.99, .985, .98));
    float ripple = texture(uS, vUv).r * 3.;
    vec3 cf = mix(vec3(.2, .1, .06), vec3(.4, .22, .12), smoothstep(.05, -.05, q.x * .6 + q.y));
    // latte-art leaf drifting slowly in the cup
    vec2 lq = rot(t * .15 + ripple) * q;
    float leaf = abs(lq.x) - .02 * (1. - smoothstep(-.03, .035, lq.y)) * (1. - abs(lq.y) * 14. * .4 + .4 * sin(lq.y * 160.) * .12);
    cf = mix(cf, vec3(.96, .86, .72), smoothstep(.0016, -.0016, leaf) * step(abs(lq.y), .035) * .95);
    cf = mix(cf, cf * 1.12, smoothstep(.0015, 0., abs(length(q - vec2(-.012, .01)) - .045)) * .4);
    put(col, length(q) - .054, cf);
    put(col, abs(length(q) - .056) - .002, vec3(.78, .76, .73) * .0 + vec3(.9, .88, .85));
    vec2 sq = rot(-.9) * (q - vec2(-.11, -.07)); float sp = sdBox(sq, vec2(.07, .0055), .004);
    shadow(col, sp, .25); put(col, sp, vec3(.86, .88, .92) * (.9 + .25 * smoothstep(.007, -.007, sq.y))); put(col, length(sq - vec2(-.065, 0.)) - .014, vec3(.86, .88, .92)); }
  // flowers in a little vase (top centre) — they sway at Lv.2+
  { vec2 vc = vec2(a * .56, .9); float sw = sin(t * .9) * .05 * uMove;
    shadow(col, length(p - vc) - .035 * sc, .3);
    put(col, length(p - vc) - .031 * sc, vec3(.9, .94, .95)); put(col, length(p - vc) - .02 * sc, vec3(.15, .3, .22));
    for (int i = 0; i < 4; i++) { float fi = float(i); float ang = fi * 1.5708 + .6 + sw * (1. + fi * .3); vec2 fc = vc + (.04 + .006 * fi) * sc * vec2(cos(ang), sin(ang));
      put(col, sdBox(rot(ang) * (p - vc - .014 * sc * vec2(cos(ang), sin(ang))) - vec2(.014, 0.) * sc, vec2(.028, .0034) * sc, .002), vec3(.27, .5, .26));
      vec2 fq = rot(ang * .7 + sw) * (p - fc) / sc;
      vec3 pc = fi < .5 ? vec3(.99, .62, .72) : fi < 1.5 ? vec3(1., .88, .45) : fi < 2.5 ? vec3(.98, .96, .94) : vec3(.9, .65, .95);
      float rr = .034; float aa = atan(fq.y, fq.x);
      float pf = length(fq) - rr * (.7 + .3 * abs(cos(aa * 2.5)));
      shadow(col, pf + .005, .25);
      put(col, pf, petalFlower(fq, rr, pc, vec3(.95, .72, .2), 5., fi)); } }
  // a few daisies fallen on the mat edge (bottom right of the mat)
  { vec2 q = (p - vec2(a * .72, .09 * sc + .0)) / sc; float rr = .02; shadow(col, length(q) - rr, .2); put(col, length(q) - rr * (.75 + .25 * abs(cos(atan(q.y, q.x) * 3.))), petalFlower(q, rr, vec3(1., .97, .95), vec3(.97, .75, .2), 6., 2.)); }
  // ---- light: warm sun through the window, soft cool shadow elsewhere, vignette
  col *= .97 + .05 * winL; col += vec3(.08, .05, .015) * winL;
  col = mix(col, col * vec3(.94, .95, 1.), (1. - winL) * .07);
  // steam over the cup (Lv.2+)
  for (int i = 0; i < 3; i++) { float fi = float(i); float h = p.y - cupC.y - .02; float dx = p.x - cupC.x - (sin(h * 13. - t * 1.5 + fi * 2.1) * .018 + (fi - 1.) * .016) * (1. + h * 3.);
    float al = smoothstep(.016 + h * .03, .0, abs(dx)) * (1. - smoothstep(.02, .38, h)) * step(0., h) * (.4 + .6 * fbm3(vec2(h * 7. - t * .5, fi * 3.)));
    col = mix(col, vec3(1.), al * .5 * uMove); }
  // powdered sugar where a die stopped
  float sg = smoothstep(.15, .7, s.b) * (.5 + .5 * hash21(floor(f * 1.6)));
  col = mix(col, vec3(1., .99, .97), sg * .85);
  // big moments
  if (uBig > 0.) {
    float k = uBig;
    if (uBigKind < 2.5) { float gust = smoothstep(.3, 0., abs(p.x - (uBigAge * (uA + .6) * .6 - .2))); col = mix(col, vec3(1.), gust * k * .3 * (.5 + .5 * fbm(vec2(f.x * .008, f.y * .004 - uBigAge)))); }
    else if (uBigKind < 4.5) {
      for (int i = 0; i < 3; i++) { float fi = float(i); float y = fract(uBigAge * .7 - fi * .15); vec2 g = vec2(p.x * 28., (1. - y) * 20.); float dd = length(fract(g) - .5 - (hash22(floor(g) + fi) - .5) * .5); col = mix(col, vec3(.97, .4, .6) * (.8 + .4 * hash21(floor(g))), smoothstep(.12, .05, dd) * step(.7, hash21(floor(g) + fi)) * k); }
    } else {
      vec2 g = vec2(p.x * 22., p.y * 14. + uBigAge * 8.); vec2 id = floor(g);
      float dd = length(fract(g) - .5);
      vec3 scx = mix(vec3(.97, .4, .6), mix(vec3(1., .85, .4), vec3(.5, .8, 1.), hash21(id + 3.)), step(.4, hash21(id)));
      col = mix(col, scx, smoothstep(.2, .1, dd) * step(.55, hash21(id + 7.)) * k);
      col = mix(col, vec3(1., .85, .9), k * .2 * step(.5, fract(uBigAge * 7.)));
    }
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .28;
  o = vec4(max(col, 0.), 1.);
}`;
export const cafeScene = () => new SimScene("board.cafe", UPDATE, DRAW, (rt, sp) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.06 + 0.04 * im.s, 0.5 * im.s, 0.03 * im.s, im.kind === "land" ? 1 : 0);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.075, 0.12, 0, 0.8);
});
