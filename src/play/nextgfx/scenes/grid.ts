import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 네온 시티 (COSMETIC-COLLECTION-4). A night city seen from above: dark blocks (4 rows) with neon edges and lit windows, roads of light between them.
 *  - Lv.1 the still city. Lv.2 the same city moving: cars of light run along the roads, signs flicker on some blocks, a scan line sweeps across.
 *  - Lv.3 the same city reacting: light runs along the streets from where a die landed (it spreads only along roads) and the blocks it passes light up; a die at rest keeps its block lit.
 *  - Big moments: straight/small = a scan sweeps and lights what it crosses; full house/bonus = rings of light in street distance; yacht/win = the whole city floods with light from the crossroads.
 * One field: r = light on the horizontal roads, g = light on the vertical roads, b = a held block.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float hl = texture(uS, vUv - vec2(uTexel.x, 0.)).r, hr = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float vd = texture(uS, vUv - vec2(0., uTexel.y)).g, vu = texture(uS, vUv + vec2(0., uTexel.y)).g;
  float h = max(c.r * .985, max(hl, hr) * .975);
  float v = max(c.g * .985, max(vd, vu) * .975);
  h = mix(h, (hl + hr) * .5, .12) * .995; v = mix(v, (vd + vu) * .5, .12) * .995;
  float hold = max(0., c.b - .004);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float k = exp(-dot(q, q) * 1.4);
    h = max(h, sa.w * k); v = max(v, sa.w * k);
    hold = max(hold, sb.x * exp(-dot(q, q) * 3.));
  }
  o = vec4(clamp(h, 0., 1.2), clamp(v, 0., 1.2), clamp(hold, 0., 1.), 1.);
}`;
const DRAW = `${DRAW_HEAD}
const float TAU = 6.28318530718;
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec3 pink = vec3(1., .31, .81), cyan = vec3(.15, .84, 1.);
  float NX = 3.3333 * uA, NY = 4.;       // 4 rows of blocks (cells 1.2 : 1 like the 120 × 100 px cells of the Canvas2D floor), as many columns as the width gives
  vec2 g = vec2(p.x * 3.3333, p.y * NY);
  vec2 id = floor(g), f = fract(g);
  vec3 col = mix(vec3(.03, .015, .06), vec3(.1, .06, .22), smoothstep(1., .0, length((vUv - vec2(.6, .4)) * vec2(1.3, 1.))));
  // roads: faint dashed centre lines on the cell borders, lit by the light that runs along them
  vec2 rd = abs(f - .5);
  float roadH = smoothstep(.02, .0, .5 - rd.y), roadV = smoothstep(.02, .0, .5 - rd.x);   // distance to a horizontal / vertical road centre
  float dashH = step(.5, fract(g.x * 6.)), dashV = step(.5, fract(g.y * 6.));
  float litH = s.r * 1.6, litV = s.g * 1.6;
  col += cyan * roadH * dashH * (.18 + litH) * .8 + pink * roadV * dashV * (.18 + litV) * .8;
  // block: inset from the roads
  vec2 bi = vec2(.092, .11);
  vec2 inb = step(bi, f) * step(f, 1. - bi);
  float inBlock = inb.x * inb.y;
  float hb = hash21(id + 2.), isSign = step(.72, hash21(id + 9.));
  vec3 bc = hb > .5 ? pink : cyan;
  vec2 ec = min(f - bi, 1. - bi - f);            // distance to the block edge (in cell units)
  float edge = smoothstep(.05, .0, min(ec.x, ec.y)) * inBlock;
  vec2 cp = (id + .5) / vec2(3.3333, NY);
  vec4 sc = texture(uS, vec2(cp.x / uA, cp.y));
  float blockLit = max(sc.r, sc.g) + sc.b * 1.5;
  float flick = isSign * (.4 + .6 * max(0., sin(t * 2.2 + hb * 30.)) * (sin(t * 17. + hb * 9.) > -.6 ? 1. : .2)) * uMove;
  col = mix(col, vec3(.035, .02, .07), inBlock * .94);
  col += bc * edge * (.55 + flick * .8 + blockLit * 1.4);
  // windows inside the block
  vec2 wg = (f - bi) / (1. - 2. * bi) * vec2(8., 6.);
  vec2 wid = floor(wg), wf = fract(wg);
  float lit = step(.54, hash21(id * 7. + wid));
  float win = step(.22, wf.x) * step(wf.x, .78) * step(.25, wf.y) * step(wf.y, .72) * inBlock * lit;
  vec3 wc = hash21(id + wid + 3.) > .5 ? vec3(1., .88, .55) : mix(cyan, pink, hash21(id + wid + 8.));
  float blink = 1. - uMove * .6 * step(.97, hash21(wid + id * 3. + floor(t * 1.5)));
  col += wc * win * (.5 + blockLit * .9) * blink;
  // Lv.2 cars of light on the roads
  if (uMove > 0.) {
    float cars = 0.;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float lane = hash21(vec2(id.y, fi + 4.)), sp = (.05 + lane * .09) * (hash21(vec2(id.y, 9.)) > .5 ? 1. : -1.);
      float head = fract(g.x / NX - t * sp * 8. / NX + lane + fi * .33) * NX;
      float d = mod(g.x - head + NX * .5, NX) - NX * .5;
      cars += step(.55, hash21(vec2(id.y, 2. + fi))) * smoothstep(.0, .25, -d) * smoothstep(-.7, .0, d) * roadH * 1.6;
      float lane2 = hash21(vec2(id.x, fi + 14.)), sp2 = (.05 + lane2 * .09) * (hash21(vec2(id.x, 19.)) > .5 ? 1. : -1.);
      float head2 = fract(g.y / NY - t * sp2 * 6. / NY + lane2 + fi * .33) * NY;
      float d2 = mod(g.y - head2 + NY * .5, NY) - NY * .5;
      cars += step(.55, hash21(vec2(id.x, 12. + fi))) * smoothstep(.0, .25, -d2) * smoothstep(-.7, .0, d2) * roadV * 1.6;
    }
    col += mix(pink, cyan, hash21(id)) * cars * .7;
    float sx = fract(t * .07) * (uA + .5) - .25;
    col += cyan * smoothstep(.08, .0, abs(p.x - sx)) * .12;
  }
  // big moments
  if (uBig > 0.) {
    float k = uBig, bl = 0.;
    if (uBigKind < 2.5) bl = smoothstep(.12, .0, abs(p.x - (uBigAge * (uA + .4) * .75 - .1))) * k;
    else if (uBigKind < 4.5) { float r = abs(p.x - uA * .5) + abs(p.y - .5); bl = smoothstep(.07, .0, abs(fract(r * 2.4 - uBigAge * 1.2) - .5) * .5) * k * .9; }
    else { float r = abs(p.x - uA * .5) + abs(p.y - .5); bl = smoothstep(uBigAge * 1.4 + .1, uBigAge * 1.4 - .25, r) * k * (.75 + .25 * step(.5, fract(uBigAge * 18.))); }
    col += (roadH + roadV + edge + win * .5) * mix(pink, cyan, hash21(id)) * bl * .9;
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .35;
  o = vec4(max(col, 0.), 1.);
}`;
export const gridScene = () => new SimScene("board.neon_grid", UPDATE, DRAW, (rt, sp) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.04 + 0.02 * im.s, 0.8 + 0.4 * im.s, im.kind === "land" ? 1 : 0.3);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.03, 0.35, 0.9);
}, 2);
