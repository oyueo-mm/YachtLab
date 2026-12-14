import { DRAW_HEAD, UPDATE_HEAD } from "../sim";
import { celScene } from "./base";
import { CEL_GLSL, CEL_PUFF } from "./glsl";
import { FLOOR_TOP, HEAVEN, HEAVEN_ISLES, HORIZON, glslConst, glslVec3 } from "./layout";

/**
 * 천국 (CELESTIAL-INFERNAL-1, admin-lab prototype, never mounted by the game): a marble temple above a sea of clouds, floating gardens, a waterfall, golden light.
 *  - Direction A "정오의 대리석 신전": noon, a columned temple behind a balustrade, a high bright sun. Direction B "황혼의 공중 정원": dusk, a gate of light, rose-gold clouds.
 *  - Lv.1 a finished still world. Lv.2 the clouds drift, the waterfall runs, the sun shafts breathe, doves circle, feathers fall, dust glitters in the light.
 *  - Lv.3 the dice act on the weather: a landing sends a ring of light through the cloud sea (a wave on the field), parts the clouds and loosens feathers; a die at
 *    rest is blessed (a halo grows under it), the doves rise away from a hit. A dice affinity (lab only) answers in kind or across: heaven dice brighten it,
 *    hell dice leave ember cracks in the marble.
 *  - Big moments (each its own): small straight = a ribbon of light with feathers; straight = a stair of light climbing to the sun; bonus = six pillars of light;
 *    full house = the temple opens and releases doves; yacht = the heavens open (clouds part, a sunburst halo); win = the same with a rainbow.
 * Field (RGBA16F): r wave height, g wave velocity, b blessing (a halo under a die at rest), a burst (feathers, parted clouds).
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  float h = c.r, v = c.g, bless = c.b, burst = c.a;
  v += (l + r + d + u - 4. * h) * .4;
  v *= .987;
  h = (h + v) * .9985;
  bless = max(0., bless - .0032);
  burst = max(0., burst - .0085);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float dd = dot(q, q);
    h += sa.w * exp(-dd * 2.2);
    burst = max(burst, sb.x * exp(-dd * .35));
    bless = max(bless, sb.y * exp(-dd * .8));
  }
  o = vec4(clamp(h, -1., 1.), clamp(v, -1., 1.), clamp(bless, 0., 1.), clamp(burst, 0., 1.2));
}`;

const isles = glslConst("ISL", HEAVEN_ISLES.map((i) => [i.x, i.y, i.s, i.seed]));
const isleFlags = glslConst("ISF", HEAVEN_ISLES.map((i) => [i.tree ?? 9, i.shrine ?? 9, i.fall ? 1 : 0, 0]));
const pal = (k: keyof (typeof HEAVEN.sky)[0]) => `mix(${glslVec3(HEAVEN.sky[0][k])}, ${glslVec3(HEAVEN.sky[1][k])}, V)`;

const DRAW = `${DRAW_HEAD}
uniform float uAff;
${CEL_GLSL}
${CEL_PUFF}
${isles}
${isleFlags}
const float FL = ${FLOOR_TOP.toFixed(3)};
const float HZ = ${HORIZON.toFixed(3)};
const int NISL = ${HEAVEN_ISLES.length};
float V, px, HW;
vec2 sunP;
vec3 cTop, cMid, cLow, cLit, cShade, cGold, cStone, cShd, cGrass;
vec4 fld;      // the field under this pixel: wave height, wave velocity, blessing, burst
vec3 tintR;    // what a reaction is made of (gold, or ember when hell dice act on heaven)
float gain;    // how strongly the board answers (heaven dice raise it)
float cov(float d){ return smoothstep(px, -px, d); }

// ── sky: three bands, the sun with a soft corona and long shafts ──
vec3 skyAt(vec2 q){
  float y = q.y;
  vec3 c = mix(cLow, cMid, smoothstep(HZ - .04, HZ + .26, y));
  c = mix(c, cTop, smoothstep(HZ + .18, 1.05, y));
  vec2 d = q - sunP; float r = length(d);
  c += cGold * (exp(-r * 2.4) * .42 + exp(-r * 8.) * .5);
  float ang = atan(d.y, d.x);
  float ray = vnoise(vec2(ang * 6.5, 3.)) * .55 + vnoise(vec2(ang * 17. + uT * .04, 8.)) * .45;
  c += cGold * pow(smoothstep(.42, .88, ray), 1.7) * exp(-r * 1.3) * .32;
  c = mix(c, vec3(1., .98, .9), smoothstep(.052 + px, .052 - px, r));
  return c;
}

vec3 puffRow(vec3 col, vec2 q, float yr, float sr, float seed, float haze, float drift, float lift){
  return puffRowC(col, q, yr, sr, seed, haze, drift, lift, sunP, cLit, cShade, cGold, mix(cLow, cLit, .35));
}

// ── a floating island: grass cap with an overhang, craggy strata rock narrowing to a tip, warm sun on one face, cool shade on the other, cloud-lit underside ──
vec3 island(vec3 col, vec2 q, int i){
  vec4 I = ISL[i], F = ISF[i];
  vec2 c = vec2(I.x * HW, I.y); float sz = I.z, sd = I.w;
  c.y += .006 * sin(uT * .55 + sd * 3.) * uMove;
  vec2 p = (q - c) / sz;
  if (abs(p.x) > 1.6 || p.y > 2.2 || p.y < -1.8) return col;
  float t1 = vnoise(vec2(p.y * 3.4 + sd * 7., sd)), t2 = vnoise(vec2(p.y * 11. + sd * 3., 4. + sd)), t3 = vnoise(vec2(p.y * 27. + sd, 9.));
  float hw = (1.04 + p.y * .66) * (.86 + .3 * t1) + (t2 - .5) * .22 + (t3 - .5) * .06;
  hw += .1 * smoothstep(-.12, -.34, p.y) * smoothstep(-.5, -.34, p.y);          // a ledge under the cap
  float tipY = -1.28 - (t1 - .5) * .45;
  float under = max(abs(p.x) - max(hw, 0.), -p.y + tipY * -1. - 2. * 0. - (-tipY) * 0.);
  under = max(abs(p.x) - hw, tipY - p.y);
  float cap = max(p.y - .2 * sqrt(max(0., 1. - p.x * p.x)) * (.9 + .2 * vnoise(vec2(p.x * 5., sd))), abs(p.x) - 1.06);
  float d = (p.y > 0. ? cap : under) * sz;
  float a = cov(d);
  bool hasProp = F.x < 8. || F.y < 8.;
  if (a < .003 && !hasProp) return col;
  float haze = clamp(1. - sz * 5.5, 0., .5);
  vec2 toSun = normalize(sunP - c);
  vec2 n = normalize(vec2(dFdx(d), dFdy(d)) + 1e-6);
  float face = clamp(.5 + .5 * dot(vec2(p.x, p.y + .15) * vec2(1., .8), vec2(toSun.x, .35)) , 0., 1.);
  float lit = clamp(face * 1.15 + (t2 - .5) * .35, 0., 1.);
  float strata = .5 + .5 * sin(p.y * 30. + t1 * 9. + p.x * 1.5);
  vec3 sunRock = mix(cStone * .86, cGold * 1.0, .28), shadeRock = mix(cShd * .62, cShade * .6, .5);
  vec3 rock = mix(shadeRock, sunRock, lit);
  rock *= .8 + .2 * strata;
  rock *= .62 + .38 * smoothstep(tipY, -.1, p.y);                              // darker toward the tip
  rock += cLit * .22 * smoothstep(-.5, tipY, p.y) * (.5 + .5 * t1);               // lit from below by the clouds
  float grassA = smoothstep(.06, -.04, p.y + (vnoise(vec2(p.x * 8. + sd, 1.)) - .5) * .16 + .0) * step(-.34, p.y);
  float drip = step(.55, hash11(floor(p.x * 12. + sd * 3.))) * smoothstep(-.1, -.32, p.y) * smoothstep(-.4, -.2, p.y);
  grassA = max(grassA, drip * .9 * step(abs(p.x), .92));
  vec3 gr = mix(cGrass * .55, cGrass * 1.12, lit) * (.88 + .24 * vnoise(vec2(p.x * 30., p.y * 45.)));
  float fl = step(.945, hash21(floor(vec2(p.x * 24., p.y * 34.) + sd)));
  gr = mix(gr, mix(vec3(1., .96, .8), vec3(1., .75, .85), step(.5, hash11(sd + floor(p.x * 24.)))), fl * .9);
  vec3 sc = mix(rock, gr, grassA);
  if (F.x < 8.) {                      // a tree: trunk and a cloud of leaves in two lobes
    vec2 tp = p - vec2(F.x, .12);
    float trunk = cov(sdBox(tp - vec2(0., .16), vec2(.02, .18)) * sz);
    float lobes = 1e3;
    lobes = min(lobes, (length((tp - vec2(0., .5)) / vec2(.24, .2)) - 1.) * .2);
    lobes = min(lobes, (length((tp - vec2(.15, .4)) / vec2(.17, .15)) - 1.) * .15);
    lobes = min(lobes, (length((tp - vec2(-.15, .4)) / vec2(.16, .14)) - 1.) * .14);
    float crown = cov(lobes * sz);
    float cl = clamp(.5 + .6 * dot(normalize(tp - vec2(0., .45) + 1e-4), toSun), 0., 1.);
    vec3 leaf = mix(cGrass * .48, cGrass * 1.18, cl);
    leaf = mix(leaf, vec3(1., .86, .9), step(.93, hash21(floor(tp * 40.))) * .8);
    sc = mix(sc, vec3(.4, .27, .22), trunk * step(-.2, p.y));
    sc = mix(sc, leaf, crown);
    a = max(a, max(trunk * step(-.2, p.y), crown));
  }
  if (F.y < 8.) {                      // a tiny shrine: three columns and a pediment
    vec2 sp = p - vec2(F.y, .2);
    float body = 1e3;
    for (int k = 0; k < 3; k++) body = min(body, sdBox(sp - vec2(-.2 + .2 * float(k), .1), vec2(.03, .1)));
    float roof = max(max(abs(sp.x) - .3, sp.y - (.34 - abs(sp.x) * .35)), .2 - sp.y);
    float sa2 = cov(min(body, roof) * sz);
    sc = mix(sc, mix(cShd, cStone, .55 + .4 * clamp(sp.x * 2. * toSun.x, -.6, .6)), sa2);
    a = max(a, sa2);
  }
  float rim = smoothstep(-px * 5., 0., d) * max(0., dot(n, toSun));
  sc = mix(sc, cGold * 1.3, rim * .65);
  sc = mix(sc, mix(cLow, cMid, .55), haze);
  return mix(col, sc, a);
}

// ── the waterfall: leaves the lip of an island, free-falls, widens and breaks into mist in the cloud sea ──
vec3 waterfall(vec3 col, vec2 q, vec2 top, float w, float bottom){
  if (q.y > top.y || q.y < bottom - .06) return col;
  float fall = top.y - q.y;
  float ww = w * (1. + fall * .9);
  float dx = q.x - top.x - sin(q.y * 14. + 1.) * .004;
  float inside = smoothstep(ww, ww * .5, abs(dx));
  float strk = vnoise(vec2(dx / ww * 5., q.y * 9. + uT * 3.2 * uMove));
  strk = .6 + .5 * strk + .25 * vnoise(vec2(dx / ww * 14., q.y * 26. + uT * 5.5 * uMove));
  float fade = smoothstep(bottom - .06, bottom + .05, q.y);
  vec3 wc = mix(vec3(.62, .82, 1.), vec3(1., 1., 1.), clamp(strk - .4, 0., 1.)) * (.82 + .3 * strk);
  col = mix(col, wc, inside * fade * .88);
  float m = fbm3(vec2(q.x * 12. - uT * .1 * uMove, q.y * 9.)) * exp(-pow((q.x - top.x) / (.09 + fall * .05), 2.)) * exp(-pow((q.y - bottom) / .07, 2.));
  col = mix(col, vec3(1., 1., 1.), clamp(m * 2.3, 0., .75));
  return col;
}

// ── the temple of direction A: three steps, six fluted columns, an entablature and a pediment, a warm door of light ──
vec3 temple(vec3 col, vec2 q, vec3 hero, float open){
  vec2 p = (q - hero.xy) / hero.z;
  if (abs(p.x) > 1.9 || p.y < -.15 || p.y > 2.2) return col;
  vec2 toSun = normalize(sunP - hero.xy);
  float a = 0.; vec3 c = vec3(0.);
  // cella wall + the door
  float wall = cov(sdBox(p - vec2(0., .72), vec2(.98, .45)) * hero.z);
  vec3 wc = mix(cGold * .5, cStone * .7, .3 + .4 * smoothstep(.0, .9, p.y));
  float door = cov(sdBox(p - vec2(0., .5), vec2(.2 + open * .16, .26 + open * .06)) * hero.z);
  vec3 glow = mix(vec3(1., .86, .5), vec3(1., .98, .86), smoothstep(.0, .9, 1. - length(p - vec2(0., .5)) * 1.1));
  c = mix(wc, glow, door); a = wall;
  // steps
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float s = cov(sdBox(p - vec2(0., .05 + .1 * fk), vec2(1.7 - .15 * fk, .05)) * hero.z);
    vec3 sc2 = mix(cShd, cStone, .55 + .3 * fk * .5) * (.85 + .15 * smoothstep(.2, -.2, p.x - .0));
    c = mix(c, sc2, s); a = max(a, s);
  }
  // columns
  for (int k = 0; k < 6; k++) {
    float xc = -1.1 + .44 * float(k);
    float cd = sdBox(p - vec2(xc, .76), vec2(.07, .46)) * hero.z;
    float cvg = cov(cd);
    float u = (p.x - xc) / .07;
    float shade = clamp(.55 + .42 * u * toSun.x + .15 * cos(u * 7.), 0., 1.);
    vec3 cc = mix(cShd, cStone, shade);
    float cap = cov(sdBox(p - vec2(xc, 1.2), vec2(.1, .045)) * hero.z);
    float bas = cov(sdBox(p - vec2(xc, .32), vec2(.1, .03)) * hero.z);
    c = mix(c, cc, cvg); c = mix(c, cStone * (.9 + .1 * shade), max(cap, bas));
    a = max(a, max(cvg, max(cap, bas)));
  }
  // entablature + pediment + the gold sun in the tympanum
  float ent = cov(sdBox(p - vec2(0., 1.3), vec2(1.32, .09)) * hero.z);
  float ped = cov(max(max(abs(p.x) - 1.38, 1.39 - p.y), p.y - (1.39 + (1.38 - abs(p.x)) * .3)) * hero.z);
  vec3 pc = mix(cShd, cStone, .55 + .35 * clamp(p.x * toSun.x * .6, -.4, .4) + .25);
  float disc = cov((length(p - vec2(0., 1.52)) - .11) * hero.z);
  c = mix(c, cStone * .96, ent); c = mix(c, pc, ped);
  c = mix(c, mix(cGold, vec3(1., .96, .8), .3), disc * ped);
  a = max(a, max(ent, ped));
  // gold trim
  float trim = cov(sdBox(p - vec2(0., 1.2), vec2(1.34, .012)) * hero.z) * .0;
  c = mix(c, cGold, trim);
  // warm spill of the door onto the steps
  c += cGold * door * .0;
  float rimL = smoothstep(.02, -.01, abs(p.x) - 1.38) * 0.;
  c += cGold * rimL;
  return mix(col, c, a);
}

// ── the gate of direction B: two pillars, a ring of light, a bright opening ──
vec3 gate(vec3 col, vec2 q, vec3 hero, float open){
  vec2 p = (q - hero.xy) / hero.z;
  if (abs(p.x) > 2.4 || p.y < -.15 || p.y > 3.2) return col;
  vec2 toSun = normalize(sunP - hero.xy);
  float r = length(p - vec2(0., 1.6));
  // the halo behind: a soft disc, a thin ring, ticks
  float halo = exp(-pow(max(r - 1.2, 0.) * 1.5, 2.));
  col += cGold * halo * .22 * (.85 + .15 * sin(uT * .8));
  float ringD = abs(r - 1.55) - .015;
  float tick = step(.5, fract(atan(p.y - 1.6, p.x) * 7.5 / PI)) * step(abs(r - 1.7), .05);
  col = mix(col, cGold * 1.2, cov(ringD * hero.z) * .8 + tick * .5 * smoothstep(-.1, .6, p.y));
  float a = 0.; vec3 c = vec3(0.);
  float arch = max(abs(r - 1.0) - .13, -(p.y - 1.6) * 1. - .0);
  arch = max(arch, -p.y + .5);
  float pil = min(sdBox(p - vec2(-1.13, .95), vec2(.13, .95)), sdBox(p - vec2(1.13, .95), vec2(.13, .95)));
  float body = cov(min(arch, pil) * hero.z);
  float u = clamp(p.x * toSun.x * .5, -.5, .5);
  c = mix(cShd, cStone, .55 + u * .5);
  a = body;
  float openW = cov(max(length(vec2(p.x, (p.y - 1.6) * .82)) - .87 - open * .08, -p.y + .1) * hero.z);
  vec3 glow = mix(vec3(1., .9, .6), vec3(1., 1., .95), smoothstep(1.1, .0, length(p - vec2(0., 1.)) ));
  c = mix(c, glow, openW * (1. - body)); a = max(a, openW);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float s = cov(sdBox(p - vec2(0., .05 + .1 * fk), vec2(1.8 - .15 * fk, .05)) * hero.z);
    c = mix(c, mix(cShd, cStone, .6), s); a = max(a, s);
  }
  float cap = cov(sdBox(p - vec2(0., 2.7), vec2(.14, .14)) * hero.z * 1.0);
  c = mix(c, cGold, cap * .0);
  return mix(col, c, a);
}

// ── the terrace floor: big polished tiles, thin gold inlay, veins, the sun's reflection ──
vec3 marbleFloor(vec2 q){
  vec2 tp = q / .21;
  vec2 id = floor(tp), f = fract(tp);
  float tone = hash21(id);
  vec3 base = mix(cStone * .84, cStone * .9, tone);
  base = mix(base, cShd, (1. - tone) * .12);
  vec2 vp = tp * vec2(.85, .5) + id * 3.7;
  float vein = abs(fbm(vp * 1.7 + vec2(0., hash21(id) * 9.)) - .5);
  base = mix(base, cShd * .88, smoothstep(.028, .0, vein) * .55);
  base *= .96 + .06 * vnoise(q * 34.);
  float edge = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)) * .21;
  base = mix(base, cGold * .9, smoothstep(.0042, .0022, edge) * .8);
  base *= 1. - smoothstep(.0072, .0, edge - .0072) * .12;
  vec2 cc = f - .5; float dia = abs(cc.x) + abs(cc.y);
  base = mix(base, cGold, smoothstep(.04, .028, dia) * step(.5, hash21(id + 5.)) * .7);
  // a gold ring and a sun at the middle of the terrace
  vec2 mc = q - vec2(0., FL * .5);
  float rr = length(mc);
  float ring = smoothstep(.006, .002, abs(rr - .15)) + smoothstep(.004, .0015, abs(rr - .125)) * .6 + smoothstep(.004, .0015, abs(rr - .05));
  float spokes = smoothstep(.12, .0, abs(fract(atan(mc.y, mc.x) * 12. / (2. * PI)) - .5) - .46) * step(rr, .125) * step(.05, rr);
  base = mix(base, cGold, clamp(ring + spokes * .6, 0., 1.) * .5 * smoothstep(.0, .02, FL * .5 + .16 - q.y + .0));
  // the sun's long reflection and a soft light from the temple side
  float refl = exp(-pow((q.x - sunP.x * .85) * 2.4, 2.)) * smoothstep(0., FL, q.y) * (.6 + .4 * vnoise(vec2(q.x * 14., q.y * 30. - uT * .4 * uMove)));
  base += cGold * refl * .14;
  base *= .78 + .3 * smoothstep(0., FL, q.y);
  return base;
}

float baluster(vec2 q){
  float x = mod(q.x + .0375, .075) - .0375;
  float post = sdBox(vec2(x, q.y - FL - .02), vec2(.0105, .02)) - .004 * (1. - abs(x) / .014);
  float rail = sdBox(vec2(q.x, q.y - FL - .047), vec2(5., .0065));
  float baseRail = sdBox(vec2(q.x, q.y - FL - .003), vec2(5., .0045));
  return min(min(post, rail), baseRail);
}

// ── a dove: body, head, a flapping pair of wings, a fan tail ──
float dove(vec2 p, float flap){
  float body = sdEll(p - vec2(0., 0.), vec2(.5, .25));
  float head = length(p - vec2(.5, .13)) - .17;
  float tail = max(sdBox(p - vec2(-.62, -.02), vec2(.2, .1)), -(p.x + .45) * .0) ;
  float w1 = sdEll(rot(-.15 - flap * .9) * (p - vec2(-.05, .16)) - vec2(0., .38), vec2(.17, .46));
  float w2 = sdEll(rot(.15 + flap * .5) * (p - vec2(.0, .1)) + vec2(0., .22), vec2(.15, .38));
  return min(min(body, head), min(tail * .6, min(w1, w2 * .9)));
}
vec3 doves(vec3 col, vec2 q, float release){
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float ph = fi * 1.9;
    float sp = .22 + .05 * fi;
    float ang = uT * sp + ph;
    vec2 cen = vec2((-.3 + (i < 4 ? 0. : .5)) * HW, HZ + .13 + .06 * mod(fi, 3.));
    vec2 dp = cen + vec2(cos(ang) * (.26 + .03 * fi), sin(ang * 1.3) * .09);
    vec2 vel = vec2(-sin(ang) * (.26 + .03 * fi), cos(ang * 1.3) * .12);
    dp.y += release * (.08 + .05 * fi) * smoothstep(0., 1., release);
    dp.x += release * .12 * (fi - 3.);
    float alarm = texture(uS, clamp((dp + vec2(uA * .5, 0.)) / vec2(uA, 1.), 0., 1.)).a;
    dp.y += smoothstep(.1, .6, alarm) * .09 * gain;
    float sz = .021 + .002 * mod(fi, 3.);
    vec2 pp = (q - dp) / sz;
    if (abs(pp.x) > 1.6 || abs(pp.y) > 1.6) continue;
    pp.x *= vel.x < 0. ? -1. : 1.;
    float flap = sin(uT * 9.5 + ph * 3.) * (uMove > 0. ? 1. : .6) + .4;
    float d = dove(pp, flap) * sz;
    float a = cov(d);
    vec3 dc = mix(vec3(.7, .76, .9), vec3(1., 1., 1.), clamp(.55 + pp.y * .5, 0., 1.));
    dc = mix(dc, cGold, .1 + .1 * smoothstep(-.1, .5, pp.x));
    float eye = smoothstep(.06, .03, length(pp - vec2(.56, .16)));
    dc = mix(dc, vec3(.18, .12, .12), eye);
    float beak = smoothstep(.06, .03, length(pp - vec2(.7, .1) ));
    dc = mix(dc, vec3(1., .65, .3), beak);
    col = mix(col, dc, a);
  }
  return col;
}

// ── feathers: a few drift down forever, and the burst field shakes more loose around a landing ──
float feather(vec2 p){
  float lens = length(p / vec2(1., .26)) - 1.;
  float spine = sdSeg(p, vec2(-1.1, 0.), vec2(1.15, 0.)) - .03;
  return min(max(lens, -.0), spine);
}
vec3 feathers(vec3 col, vec2 q){
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float spd = .016 + .006 * hash11(fi);
    float yy = 1.08 - fract(uT * spd + hash11(fi * 3.1)) * 1.2;
    float xx = (hash11(fi * 7.7) - .5) * uA * 1.1 + sin(uT * .5 + fi * 2.1) * .06;
    vec2 pp = rot(sin(uT * .7 + fi) * .9 + fi) * (q - vec2(xx, yy)) / .026;
    if (abs(pp.x) > 1.4 || abs(pp.y) > 1.4) continue;
    float d = feather(pp) * .026;
    col = mix(col, mix(vec3(1., 1., 1.), cLit, .3) * (.9 + .1 * sin(fi)), cov(d) * .85 * (.5 + .5 * smoothstep(.0, .3, yy)));
  }
  // loosened by a landing
  vec2 cs = vec2(.075);
  vec2 cid = floor(vec2(q.x + uA * .5, q.y) / cs);
  vec2 cuv = (cid + .5) * cs;
  float v = texture(uS, vec2(cuv.x / uA, cuv.y)).a;
  float hh = hash21(cid + 4.);
  if (v > .12 && hh > .45) {
    vec2 j = (hash22(cid + 9.) - .5) * cs * .5;
    vec2 c = vec2(cuv.x - uA * .5, cuv.y) + j + vec2(sin(uT * 2. + hh * 9.) * .012, (1. - v) * -.07 + .02);
    vec2 pp = rot(hh * 6. + (1. - v) * 3.) * (q - c) / .03;
    if (abs(pp.x) < 1.4 && abs(pp.y) < 1.4) col = mix(col, vec3(1., .99, .95), cov(feather(pp) * .03) * clamp(v * 2., 0., .95));
  }
  return col;
}
vec3 motes(vec3 col, vec2 q){
  vec2 cs = vec2(.045);
  vec2 cid = floor(vec2(q.x + uA * .5, q.y) / cs);
  float h = hash21(cid);
  if (h < .88 || q.y < FL) return col;
  vec2 c = (cid + .2 + .6 * hash22(cid + 3.)) * cs - vec2(uA * .5, 0.);
  c.y += sin(uT * .6 + h * 20.) * .008; c.x += cos(uT * .5 + h * 11.) * .006;
  float tw = .5 + .5 * sin(uT * 2.2 + h * 40.);
  float near = exp(-length(c - sunP) * 1.5);
  return col + cGold * smoothstep(.0035, .0, length(q - c)) * tw * (.35 + near) * .9;
}

// ── big moments ──
vec3 bigFx(vec3 col, vec2 q, float k, float age, float kind){
  vec2 d = q - sunP; float r = length(d);
  float ang = atan(d.y, d.x);
  if (kind < 1.5) {                       // small straight: a ribbon of light crosses
    float x = (age / 2. - .1) * (uA + .6) - uA * .5 - .3;
    float rib = exp(-pow((q.x - x) * 5., 2.)) * smoothstep(0., .2, q.y);
    float wave = .5 + .5 * sin(q.y * 26. - age * 10. + q.x * 6.);
    col += cGold * rib * (.25 + .35 * wave) * k;
  } else if (kind < 2.5) {                // straight: a stair of light up to the sun
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      float on = smoothstep(fi * .22, fi * .22 + .25, age);
      vec2 a0 = vec2(-.9 + fi * .24, FL * .5 + fi * .075);
      float s = smoothstep(.004, -.004, sdBox(q - a0 - vec2(.09, .0), vec2(.1, .014)));
      col += mix(cGold, vec3(1.), .5) * s * on * k * (.7 + .3 * sin(age * 8. + fi));
      col += cGold * exp(-length(q - a0 - vec2(.09, 0.)) * 14.) * on * k * .4;
    }
  } else if (kind < 3.5) {                // bonus: six pillars of light, one after the other
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float on = smoothstep(fi * .3, fi * .3 + .3, age) * smoothstep(3.2, 2.4, age);
      float x = -.6 + fi * .24;
      float w = .018 + .006 * sin(q.y * 30. + age * 5. + fi);
      float pil = smoothstep(w, w * .3, abs(q.x - x)) * smoothstep(.0, .15, q.y) * smoothstep(1.05, .55, q.y);
      col += mix(cGold, vec3(1.), .6) * pil * on * .55 + cGold * exp(-abs(q.x - x) * 10.) * on * .1;
    }
  } else if (kind < 4.5) {                // full house: the temple opens (the door is wider, see the main) and light pours out
    vec2 tc = HERO_C;
    vec2 e = q - tc - vec2(0., .02);
    float er = length(e);
    float fan = pow(smoothstep(.35, .95, vnoise(vec2(atan(e.y, e.x) * 5., 2.)) * .6 + vnoise(vec2(atan(e.y, e.x) * 15. + age * .5, 5.)) * .4), 1.6);
    col += mix(cGold, vec3(1.), .5) * (exp(-er * 4.) * .7 + fan * exp(-er * 1.6) * .5) * smoothstep(.0, .4, age) * k;
  } else {                                // yacht and win: the heavens open
    float open = smoothstep(.0, 1.2, age) * k;
    float rays = pow(smoothstep(.4, .9, vnoise(vec2(ang * 9. + age * .4, 1.)) * .55 + vnoise(vec2(ang * 26. - age * .3, 4.)) * .45), 1.4);
    col += mix(cGold, vec3(1.), .45) * (rays * exp(-r * .9) * .75 + exp(-r * 3.) * .9) * open;
    float ringR = fract(age * .32) * 1.6;
    col += vec3(1., .96, .85) * smoothstep(.02, .0, abs(r - ringR)) * smoothstep(1.6, .3, ringR) * k;
    if (kind > 5.5) {                     // win: a rainbow arch over the terrace
      float rr = length(vec2(q.x * .8, q.y - .05)) ;
      float band = (rr - .78) / .09;
      if (band > 0. && band < 1. && q.y > FL) {
        vec3 rb = .5 + .5 * cos(6.2832 * (band * .75 + vec3(0., .33, .67)));
        col = mix(col, rb, .42 * smoothstep(.0, .3, age) * k * smoothstep(0., .12, band) * smoothstep(1., .88, band));
      }
    }
  }
  return col;
}

void main(){
  px = max(fwidth(vUv.y) * 1.1, 1e-4);
  V = step(.5, uVar);
  HW = max(uA * .5, .8);
  sunP = mix(vec2(${HEAVEN.sun[0].join(",")}), vec2(${HEAVEN.sun[1].join(",")}), V) * vec2(HW, 1.);
  cTop = ${pal("top")}; cMid = ${pal("mid")}; cLow = ${pal("low")}; cLit = ${pal("cloudLit")}; cShade = ${pal("cloudShade")};
  cGold = ${pal("gold")}; cStone = ${pal("stone")}; cShd = ${pal("shade")}; cGrass = ${pal("grass")};
  vec2 q = vec2((vUv.x - .5) * uA, vUv.y);
  fld = texture(uS, vUv);
  // the affinity answers: the heaven dice raise the board, the hell dice turn the light to embers
  gain = uAff < .5 ? 1. : uAff < 1.5 ? 1.4 : 1.15;
  tintR = uAff > 1.5 ? vec3(1., .3, .12) : cGold;
  float eased = clamp(fld.r, -1., 1.);
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r);
  vec2 qd = q + grad * .12 * gain;

  vec3 col = skyAt(q);
  float partBig = (uBig > 0. && uBigKind > 4.5) ? smoothstep(0., 1.4, uBigAge) * uBig : 0.;
  float lift = max(fld.a * .06 * gain, partBig * .07);
  // far to near: islands with their clouds between them
  for (int i = 0; i < NISL; i++) {
    col = island(col, q, i);
    if (i == 1) col = puffRow(col, qd, HZ + .12, .03, 2.1, .5, .006, 0.);
    if (i == 3) col = puffRow(col, qd, HZ + .06, .038, 4.3, .35, .01, 0.);
  }
  vec4 fallI = ISL[4];
  col = waterfall(col, q, vec2(fallI.x * HW - fallI.z * .86, fallI.y - .004), .011, HZ - .02);
  // the sea of clouds: the sky seen under it, then six rows of puffs from the haze at the horizon to the terrace
  col = mix(col, mix(mix(cLow, cLit, .35), mix(cMid, cTop, .5) * .74, smoothstep(HZ - .005, FL, q.y) ), smoothstep(HZ + .004, HZ - .004, q.y));
  col = puffRow(col, qd, HZ - .01, .016, 11.3, .62, .004, 1.);
  col = puffRow(col, qd, HZ - .024, .022, 3.7, .5, .007, 1.);
  vec3 hero = vec3(${HEAVEN.hero[0]} * HW, ${HEAVEN.hero[1]}, ${HEAVEN.hero[2]});
  float full = (uBig > 0. && abs(uBigKind - 4.) < .5) ? smoothstep(0., .5, uBigAge) * uBig : 0.;
  if (V < .5) col = temple(col, q, hero, full); else col = gate(col, q, vec3(hero.xy, hero.z * .56), full);
  col = puffRow(col, qd, HZ - .045, .03, 8.1, .36, .011, 1.);
  col = puffRow(col, qd, HZ - .068, .04, 2.9, .22, .013, 1.);
  col = puffRow(col, qd, HZ - .093, .05, 6.2, .1, .016, 1.);
  col = puffRow(col, qd, FL + .012, .058, 13.4, .04, .02, 1.);
  // the terrace and its balustrade
  if (q.y < FL + .07) {
    float bal = cov(baluster(q));
    vec3 bc = mix(cShd, cStone, clamp(.5 + .5 * (q.x < sunP.x ? 1. : .4) * (.5 + (q.y - FL) * 9.), 0., 1.));
    if (q.y < FL) {
      vec3 fl = marbleFloor(q);
      col = fl;
    } else {
      float under = smoothstep(FL + .06, FL, q.y);
      col *= 1. - .0 * under;
    }
    col = mix(col, bc, bal);
    col *= 1. - smoothstep(FL, FL - .05, q.y) * .0;
  }
  if (q.y < FL) {
    // the balustrade's soft shadow on the stone and the light under the sun
    col *= 1. - smoothstep(FL - .05, FL, q.y) * .12;
  }
  // the dice are white: the terrace and the cloud sea stay a step darker than the sky so they read
  col *= q.y < HZ ? mix(.88, 1., smoothstep(FL, HZ, q.y) * .6) : 1.;
  col = doves(col, q, full);
  col = feathers(col, q);
  col = motes(col, q);

  // Lv.3: the dice on the weather
  float wv = fld.r;
  col += tintR * smoothstep(.015, .09, abs(wv)) * .28 * gain * (q.y < FL ? 1.1 : .6);
  col += tintR * fld.a * exp(-0. ) * .12 * gain;
  float bl = fld.b;
  vec2 bq = q;
  col += mix(tintR, vec3(1., .98, .9), .4) * bl * (.3 + .25 * sin(length(grad) * 0. + uT * 3.)) * gain;
  col = mix(col, col + tintR * .35, smoothstep(.5, .9, bl) * .5);
  if (uAff > 1.5) {                       // hell dice on heaven: ember cracks run through the marble, the light goes red-gold
    float cr = vedge(q * 7. + 3., .85);
    float line = smoothstep(.018, .004, cr);
    float heat = clamp(bl * 1.3 + abs(wv) * 3. + fld.a * .6, 0., 1.);
    col = mix(col, vec3(.1, .02, .02), line * heat * .75 * step(q.y, FL + .02));
    col += vec3(1., .35, .1) * line * heat * 1.1 * step(q.y, FL + .02);
  }
  col = bigFx(col, q, uBig, uBigAge, uBig > 0. ? uBigKind : 0.);
  // a warm vignette; the centre stays calm so the dice and the sheet read
  vec2 vq = vUv - .5;
  col *= 1. - smoothstep(.5, 1.05, length(vq * vec2(1.05, 1.15))) * .22;
  o = vec4(clamp(col, 0., 1.), 1.);
}`.replace("HERO_C", `vec2(${HEAVEN.hero[0]} * HW, ${HEAVEN.hero[1] + 0.05})`);

export const heavenScene = () =>
  celScene("board.heaven.v1", UPDATE, DRAW, (rt, sp) => {
    // a landing: a ring of light through the clouds, a wide burst that parts them and loosens feathers
    for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.05 + 0.03 * im.s, (im.kind === "land" ? 0.5 : 0.28) * im.s, 0.55 + 0.4 * im.s, 0);
    // a die at rest is blessed: a halo on its rim
    for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.075, 0, 0, 0.8);
  });
