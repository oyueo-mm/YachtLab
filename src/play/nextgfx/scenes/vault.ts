import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * 황금 보물창고 (COSMETIC-COLLECTION-4). A hoard of gold coins seen from above, hex-packed, each with a rim, a stamped face and its own tilt; a few gems among them.
 *  - Lv.1 the still hoard under a warm lamp. Lv.2 the same hoard moving: a band of lamp light crosses it, coins catch glints in turn, gold dust drifts up.
 *  - Lv.3 the same hoard reacting: a landing presses the coins down and they spring back as a ring of glints; a die at rest keeps its coins pressed.
 *  - Big moments: straight/small = a band of light sweeps across; full house/bonus = rings of glints from the middle; yacht/win = the whole hoard flares and glints at once.
 * One field: r = press (springs back over ~8 s), g = glint (spreads and fades).
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float press = c.r * .9935;
  float gl = c.g * .955;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).g, r = texture(uS, vUv + vec2(uTexel.x, 0.)).g;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).g, u = texture(uS, vUv + vec2(0., uTexel.y)).g;
  gl = max(gl, max(max(l, r), max(d, u)) * .94);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float q2 = dot(q, q);
    press = max(press, sa.w * exp(-q2 * 1.6));
    gl = max(gl, sb.x * smoothstep(.35, .0, abs(sqrt(q2) - 1.)) + sb.y * exp(-q2 * 2.5));
  }
  o = vec4(clamp(press, 0., 1.), clamp(gl, 0., 1.), 0., 1.);
}`;
const DRAW = `${DRAW_HEAD}
const float TAU = 6.28318530718;
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  const float R = .046;
  vec2 cell = vec2(R * 1.92, R * 1.62);
  // the nearest coin centre among the 3x3 neighbouring cells of a hex-packed lattice
  vec2 base = floor(p / cell);
  float best = 9.; vec2 bc = vec2(0.); vec2 bid = vec2(0.);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 id = base + vec2(float(i), float(j));
    vec2 ctr = (id + vec2(.5 + .5 * mod(id.y, 2.), .5)) * cell + (vec2(hash21(id), hash21(id + 7.3)) - .5) * R * .25;
    float d = length(p - ctr);
    if (d < best) { best = d; bc = ctr; bid = id; }
  }
  float h = hash21(bid + 3.1), h2 = hash21(bid + 11.7);
  vec2 q = (p - bc) / R;
  float d = length(q);
  float press = s.r;
  vec3 dark = vec3(.06, .035, .008);
  vec3 col = dark;
  if (d < .98) {
    vec3 n = normalize(vec3(q * .8 + (vec2(h, h2) - .5) * .5, .9));
    vec3 L = normalize(vec3(-.4, -.5, .8));
    float lit = clamp(dot(n, L) * .8 + .35 - press * .45, 0., 1.4);
    vec3 gold = mix(vec3(.5, .31, .05), vec3(1., .8, .3), clamp(lit, 0., 1.));
    gold *= .8 + .3 * h;
    float rim = smoothstep(.72, .86, d) * (1. - smoothstep(.9, .98, d));
    float ring = smoothstep(.04, .0, abs(d - .6)) * .35;
    float ang = atan(q.y, q.x) + h * TAU;
    float stamp = smoothstep(.06, .0, abs(d - (.2 + .12 * pow(abs(cos(ang * 2.5)), 2.))) ) * .5;
    col = gold * (1. + rim * .35) + vec3(1., .9, .6) * rim * .25 * clamp(dot(normalize(q + .001), vec2(-.6, -.8)) * .5 + .5, 0., 1.);
    col *= 1. - ring - stamp * .6;
    col += vec3(1., .9, .6) * stamp * .25;
    col *= 1. - smoothstep(.9, .98, d) * .6;
    // a gem here and there instead of a plain coin
    float gem = step(.965, hash21(bid + 21.));
    vec3 gc = hash21(bid + 5.) > .66 ? vec3(.75, .05, .14) : hash21(bid + 5.) > .33 ? vec3(.05, .6, .35) : vec3(.15, .3, .85);
    float facet = abs(sin(ang * 3.) * .5 + .5);
    col = mix(col, gc * (.5 + .7 * facet + .4 * lit), gem * smoothstep(.75, .65, d));
  }
  // lamp: a warm pool in the middle, darker toward the edges
  col *= .55 + .65 * smoothstep(1.1, .0, length((vUv - vec2(.5, .46)) * vec2(1.2, 1.))) ;
  if (uMove > 0.) {
    // Lv.2 a slanted band of lamp light and coins catching glints in turn
    float x = fract(t * .11) * (uA + 1.4) - .5;
    float band = smoothstep(.18, .0, abs(p.x - p.y * .5 - x));
    col += vec3(1., .88, .55) * band * .22 * (.4 + hash21(bid));
    float tw = pow(max(0., sin(t * 1.2 + h * 80.)), 40.);
    col += vec3(1., .95, .7) * tw * smoothstep(.5, .0, d) * .9;
    // dust motes
    vec2 g = p * 90.;
    float dh = hash21(floor(vec2(g.x, g.y + t * 6. * (.4 + hash11(floor(g.x))))));
    col += vec3(1., .9, .6) * step(.992, dh) * .5;
  }
  // Lv.3 glints that ran through the pile
  col += vec3(1., .92, .62) * s.g * (.35 + .65 * pow(max(0., sin(h * 40. + t * 4.)), 3.)) * smoothstep(1., .2, d) * 1.2;
  if (uBig > 0.) {
    float k = uBig;
    vec2 ctrp = vec2(uA * .5, .5);
    float r = length(p - ctrp);
    if (uBigKind < 2.5) { float front = uBigAge * (uA + .6) * .6 - .2; col += vec3(1., .85, .45) * smoothstep(.2, .0, abs(p.x - front)) * k * .55; }
    else if (uBigKind < 4.5) { col += vec3(1., .85, .45) * smoothstep(.07, .0, abs(fract(r * 3. - uBigAge * 1.2) - .5) * .5) * k * .7; }
    else { col += vec3(1., .88, .5) * (exp(-r * r * 5.) * .8 + smoothstep(.12, .0, abs(r - uBigAge * .9)) * .7) * k; col *= 1. + k * .25 * pow(max(0., sin(hash21(bid) * 60. + uBigAge * 20.)), 6.); }
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .3;
  o = vec4(max(col, 0.), 1.);
}`;
export const vaultScene = () => new SimScene("board.gold_vault", UPDATE, DRAW, (rt, sp) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.09 + 0.05 * im.s, im.kind === "land" ? 0.9 : 0.35, 0.8 * im.s);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.06, 0.45, 0);
});
