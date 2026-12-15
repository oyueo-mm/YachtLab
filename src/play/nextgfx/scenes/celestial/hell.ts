import { DRAW_HEAD, UPDATE_HEAD } from "../sim";
import { celScene } from "./base";
import { CEL_GLSL, CEL_PUFF } from "./glsl";
import { FLOOR_TOP, HELL, HELL_CHAINS, HELL_SPIRES, HORIZON, glslConst, glslVec3 } from "./layout";

/**
 * 지옥 (CELESTIAL-INFERNAL-1, admin-lab prototype, never mounted by the game): an obsidian fortress of gothic spires over a bottomless chasm, colossal chains,
 * an ancient seal cut into black stone, red cracks and embers. Not the volcano: no lava flow, no orange heat. Cold black glass, bone-white seals, blood-red light.
 *  - Direction A "흑요석 요새": the fortress on the far cliffs under a black eclipse, chains across the sky, winged shapes circling. Direction B "봉인의 심연": the same
 *    floor, but the sky is a colossal seal (counter-turning rune rings) with the chains anchored to it, over a deep red abyss.
 *  - Lv.1 a finished still world. Lv.2 the chains sway, the seal and the cracks breathe, embers rise, the winged shapes circle, the windows flicker.
 *  - Lv.3 the dice act on the seal and the cracks: a landing sets the nearest cracks alight and the heat then crawls along the crack network, one fork after
 *    another (an excitable medium, not a flash); the seal's lines and runes catch it in turn; the chains rattle; a die at rest leaves a glowing brand and embers.
 *    A dice affinity (lab only) answers across themes: heaven dice send gold light down the cracks and turn the seal to gold; hell dice make it fiercer.
 *  - Big moments: small straight = a meteor of embers; straight = the chains break link by link; bonus = six rings of the seal ignite outward; full house = a fissure
 *    opens and a column of light rises; yacht = the seal shatters in a shockwave and every crack goes white-hot; win = the same, answered by a gold corona.
 * Field (RGBA16F): r crack heat, g seal heat (both an excitable medium along the line networks), b embers / a brand under a resting die, a shock (the chains rattle).
 */
const NETWORKS = `
const float FL = ${FLOOR_TOP.toFixed(3)};
const vec3 SEAL = vec3(${HELL.seal.join(",")});
// the crack network of the floor: cell edges of a jittered pattern, patchy so it reads as cracks and not as tiles. w = line half-width in cell units
float crackAt(vec2 q, float w){
  if (q.y > FL + .004) return 0.;
  vec2 vc = vcell(q * 5.2, .88);
  float pat = smoothstep(.3, .5, vnoise(q * vec2(2.7, 3.3) + 4.) + .12 * vnoise(q * 9.));
  return smoothstep(w, 0., vc.x) * pat;
}
// the seal: rings, a band of runes, spokes; w widens every line (the simulation uses it fat, the picture thin)
float sealAt(vec2 q, float w){
  vec2 d = q - SEAL.xy; float r = length(d) / SEAL.z;
  if (r > 1.12) return 0.;
  float a = 0.;
  a = max(a, smoothstep(.028 + w, .012, abs(r - 1.)));
  a = max(a, smoothstep(.02 + w, .008, abs(r - .93)));
  a = max(a, smoothstep(.02 + w, .008, abs(r - .64)));
  a = max(a, smoothstep(.028 + w, .012, abs(r - .31)));
  float sp = abs(fract(atan(d.y, d.x) * 8. / 6.2831853) - .5);
  a = max(a, smoothstep(.03 + w * .5, .01, sp) * step(.31, r) * step(r, .64));
  if (w > .02) a = max(a, step(.64, r) * step(r, .93) * .8);
  return a;
}
`;

const UPDATE = `${UPDATE_HEAD}
${CEL_GLSL}
${NETWORKS}
void main(){
  vec4 c = texture(uS, vUv);
  vec4 l = texture(uS, vUv - vec2(uTexel.x, 0.)), r = texture(uS, vUv + vec2(uTexel.x, 0.));
  vec4 d = texture(uS, vUv - vec2(0., uTexel.y)), u = texture(uS, vUv + vec2(0., uTexel.y));
  vec2 q = vec2((vUv.x - .5) * uA, vUv.y);
  float crk = crackAt(q, .1), sl = sealAt(q, .05);
  float nh = max(max(l.r, r.r), max(d.r, u.r));
  float ns = max(max(l.g, r.g), max(d.g, u.g));
  float heat = max(c.r * .9945, crk * max(0., nh * .9935 - .003));
  float seal = max(c.g * .9968, sl * max(0., ns * .996 - .002));
  float emb = max(0., c.b - .0035), shock = max(0., c.a - .02);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 qq = (p - sa.xy) / sa.z;
    float dd = dot(qq, qq);
    heat = max(heat, crk * sa.w * exp(-dd * .5));
    seal = max(seal, sl * sb.x * exp(-dd * .35));
    emb = max(emb, sb.y * exp(-dd * .9));
    shock = max(shock, sb.z * exp(-dd * .12));
  }
  o = vec4(clamp(heat, 0., 1.2), clamp(seal, 0., 1.2), clamp(emb, 0., 1.), clamp(shock, 0., 1.));
}`;

const spires = glslConst("SP", HELL_SPIRES);
const chains = glslConst("CH0", HELL_CHAINS.map((c) => [c[0], c[1], c[2], c[3]]));
const chains2 = glslConst("CH1", HELL_CHAINS.map((c) => [c[4], c[5], 0, 0]));
const pal = (k: keyof (typeof HELL.sky)[0]) => `mix(${glslVec3(HELL.sky[0][k])}, ${glslVec3(HELL.sky[1][k])}, V)`;

const DRAW = `${DRAW_HEAD}
uniform float uAff;
${CEL_GLSL}
${CEL_PUFF}
${NETWORKS}
${spires}
${chains}
${chains2}
const float HZ = ${HORIZON.toFixed(3)};
float V, px, HW;
vec3 cTop, cMid, cLow, cEmber, cObs, cGlint, cCrack, cSeal, cBone;
vec2 eclP; float eclR;
vec4 fld;
float cov(float d){ return smoothstep(px, -px, d); }
vec3 magma(float t){ return t < 1. ? mix(vec3(.16, .0, .03), cCrack, clamp(t, 0., 1.)) : mix(cCrack, vec3(1., .9, .62), clamp(t - 1., 0., 1.)); }

// ── the sky: a black eclipse (A) or a colossal seal (B) over a bruised red horizon ──
vec3 skyAt(vec2 q){
  float y = q.y;
  vec3 c = mix(cLow, cMid, smoothstep(HZ - .03, HZ + .3, y));
  c = mix(c, cTop, smoothstep(HZ + .22, 1.05, y));
  c += cEmber * exp(-max(y - HZ + .02, 0.) * 6.) * .3;
  if (V < .5) {
    vec2 d = q - eclP; float r = length(d);
    float ang = atan(d.y, d.x);
    float st = pow(smoothstep(.35, .9, vnoise(vec2(ang * 5., 2.)) * .6 + vnoise(vec2(ang * 17. + uT * .06, 7.)) * .4), 1.5);
    c += cEmber * (exp(-max(r - eclR, 0.) * 16.) * .95 + st * exp(-r * 3.4) * .45) * step(eclR - px, r + .001);
    c += vec3(1., .5, .3) * smoothstep(.01, .0, abs(r - eclR - .006)) * .55;      // the thin bright edge of the corona
    c = mix(c, vec3(.012, .006, .02), cov(r - eclR));
  }
  return c;
}

// ── the colossal seal of direction B: rune rings that turn against each other, hung with the chains ──
vec3 megaSeal(vec3 col, vec2 q, float charge){
  vec2 sc = vec2(.22 * HW, .7);
  vec2 d = q - sc; float R = .27; float r = length(d) / R;
  if (r > 1.45) return col;
  float ang = atan(d.y, d.x);
  col = mix(col, col * .3 + cMid * .15, smoothstep(1.08, .96, r) * .62);
  float glow = exp(-pow(max(r - 1., 0.) * 2.6, 2.)) * .35;
  col += cSeal * glow * (.5 + .5 * charge);
  float lit = 0.;
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float rr = 1. - .17 * fk;
    float turn = (k % 2 == 0 ? 1. : -1.) * uT * .05 * (1. + fk * .4);
    float ring = smoothstep(.012, .004, abs(r - rr));
    float n = 8. + 4. * fk;
    float a2 = ang + turn;
    float cell = floor(a2 * n / 6.2831853);
    float u = (fract(a2 * n / 6.2831853) - .5) * 2., v = (r - rr + .085) / .075;
    float rune = 0.;
    if (abs(v) < 1. && abs(u) < .8) {
      for (int s = 0; s < 3; s++) {
        float hs = hash21(vec2(cell + fk * 17., float(s) + 3.));
        vec2 a0 = vec2(floor(hs * 3.) - 1., floor(fract(hs * 7.7) * 3.) - 1.) * .6;
        vec2 b0 = vec2(floor(fract(hs * 3.3) * 3.) - 1., floor(fract(hs * 5.1) * 3.) - 1.) * .6;
        rune = max(rune, smoothstep(.16, .08, sdSeg(vec2(u, v), a0, b0)));
      }
    }
    float on = smoothstep(fk * .22, fk * .22 + .22, charge);
    lit = max(lit, max(ring * .8, rune * .7) * (.3 + .7 * on));
    col = mix(col, cSeal * (.55 + 1.0 * on), max(ring, rune) * (.75 + .25 * on) * smoothstep(1.45, .9, r));
  }
  float hub = cov((length(d) - .05 * R));
  col = mix(col, cSeal * 1.2, hub * .8);
  return col;
}

// ── the fortress: spires, towers with a rose window, buttressed walls; black against the glow, lit windows ──
vec3 fortress(vec3 col, vec2 q, float shock){
  float base = HZ - .004;
  float rj = HZ + .012 * vnoise(vec2(q.x * 26., 2.)) + .026 * vnoise(vec2(q.x * 6.5, 5.));
  vec3 rockC = cObs * .75 + cEmber * .03;
  float cliff = cov(q.y - rj) * step(HZ - .04, q.y);
  col = mix(col, rockC, cliff);
  vec3 sil = cObs * .5;
  for (int i = 0; i < ${HELL_SPIRES.length}; i++) {
    vec4 S = SP[i];
    if (V > .5 && mod(float(i), 2.) > .5) continue;
    float x0 = S.x * HW;
    float h = S.y * .78, hw = S.z;
    vec2 p = q - vec2(x0, base);
    if (abs(p.x) > hw * 1.6 || p.y < -.01 || p.y > h + .02) continue;
    float d = 1e3; float win = 0.;
    if (S.w < .5) {                        // a gothic spire: a square tower, corner pinnacles, a needle, lancet windows
      float bodyH = h * .52;
      float body = max(abs(p.x) - hw * .56, max(-p.y, p.y - bodyH));
      float k = clamp((p.y - bodyH) / (h - bodyH), 0., 1.);
      float needle = max(abs(p.x) - hw * .5 * pow(1. - k, 1.5), max(bodyH - p.y, p.y - h));
      float pin = max(abs(abs(p.x) - hw * .82) - hw * .17 * (1. - clamp((p.y - bodyH * .78) / (bodyH * .42), 0., 1.)), max(-p.y, p.y - bodyH * 1.2));
      d = min(min(body, needle), pin);
      for (int k2 = 0; k2 < 2; k2++) {
        vec2 w = p - vec2((float(k2) - .5) * hw * .5, bodyH * (.3 + .36 * float(k2)));
        float arch = max(abs(w.x) - .0075 * (1. - clamp(w.y / .04, 0., 1.) * .85), max(-w.y - .02, w.y - .042));
        win = max(win, cov(arch) * step(hash11(float(k2) * 3. + S.x * 5.), .78));
      }
    } else if (S.w < 1.5) {                // a tower with a cone roof and a rose window
      float body = max(abs(p.x) - hw, max(-p.y, p.y - h * .68));
      float k = clamp((p.y - h * .68) / (h * .32), 0., 1.);
      float roof = max(abs(p.x) - hw * 1.15 * (1. - k), max(h * .68 - p.y, p.y - h));
      d = min(body, roof);
      float rr = length(p - vec2(0., h * .44));
      float rose = smoothstep(hw * .5, hw * .46, rr) * smoothstep(hw * .2, hw * .26, rr) + step(abs(sin(atan(p.y - h * .44, p.x) * 4.)), .13) * smoothstep(hw * .5, hw * .46, rr);
      float slit = smoothstep(.003, .001, abs(p.x)) * step(h * .12, p.y) * step(p.y, h * .3);
      win = max(rose, slit * 1.);
    } else {                               // a buttressed wall with crenellations and tall arched windows
      float wall = max(abs(p.x) - hw * 1.4, max(-p.y, p.y - h * .6));
      float merl = max(abs(p.x) - hw * 1.4, max(h * .6 - p.y, p.y - h * .6 - .016)) + step(.5, fract(p.x / .016)) * 1.;
      float but = max(abs(abs(p.x) - hw * 1.1) - hw * .12, max(-p.y, p.y - h * .85));
      d = min(min(wall, merl), but);
      for (int k = 0; k < 3; k++) {
        vec2 wp = p - vec2((float(k) - 1.) * hw * .8, h * .3);
        float a = max(abs(wp.x) - .005, abs(wp.y) - .028);
        win = max(win, smoothstep(.0015, .0, a) * step(hash11(float(k) + S.x * 7.), .8));
      }
    }
    float a = cov(d);
    if (a > .003) {
      vec3 c = mix(sil, rockC, .35 + .3 * vnoise(p * 60.));
      float flick = .75 + .25 * sin(uT * 3.1 + S.x * 21.) * uMove + shock * 1.5;
      c = mix(c, cEmber * 1.25 * flick, win * .95);
      c += cEmber * .22 * smoothstep(-.02, .0, -p.y + .015);                     // lit from the chasm below
      col = mix(col, c, a);
    }
  }
  return col;
}

// ── the chasm between the cliffs and the terrace: black glass with a deep red light rising from below, torn rocks drifting ──
vec3 abyss(vec3 col, vec2 q, float charge){
  float y = q.y;
  if (y > HZ - .038 || y < FL - .01) return col;
  float t = (HZ - .038 - y) / (HZ - .038 - FL);
  vec3 c = mix(cObs * .55, cCrack * .42, pow(t, 1.8));
  float swirl = fbm3(vec2(q.x * 4. + uT * .03, y * 14. - uT * .06));
  c += cEmber * .22 * swirl * smoothstep(.2, 1., t);
  c += cCrack * .12 * smoothstep(.0, .12, charge) * t;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec2 rp = vec2((hash11(fi * 3.7) - .5) * uA * 1.1, FL + .02 + .06 * hash11(fi * 5.3)) + vec2(sin(uT * .15 + fi * 2.) * .02, sin(uT * .3 + fi) * .008 * uMove);
    vec2 d = (q - rp) / (.016 + .012 * hash11(fi * 9.));
    float sh = max(abs(d.x) + d.y * .4 - .9, max(-d.y - .7 + abs(d.x) * .5, d.y - .8));
    c = mix(c, cObs * .5 + cEmber * .09 * smoothstep(0., 1., d.y * .5 + .5), cov(sh * .02));
  }
  return c;
}

// ── a colossal chain on a sag: links alternate between a ring seen side-on and a bar seen edge-on, lit from the glow below, rattling when the field is shocked ──
vec3 chainLayer(vec3 col, vec2 q, float k, float shock){
  vec4 A = CH0[k > .5 ? (k > 1.5 ? 2 : 1) : 0], B = CH1[k > .5 ? (k > 1.5 ? 2 : 1) : 0];
  vec2 p0 = vec2(A.x * HW, A.y), p1 = vec2(A.z * HW, A.w);
  float sag = B.x, ls = B.y;
  float t = (q.x - p0.x) / (p1.x - p0.x);
  if (t < -.02 || t > 1.02) return col;
  float sw = sin(uT * .6 + k * 2.) * .012 * uMove;
  float cy = mix(p0.y, p1.y, t) - sag * 4. * t * (1. - t) + sw * 4. * t * (1. - t);
  float slope = (p1.y - p0.y) / (p1.x - p0.x) - sag * 4. * (1. - 2. * t) / (p1.x - p0.x);
  vec2 tau = normalize(vec2(1., slope)), nrm = vec2(-tau.y, tau.x);
  float sh = texture(uS, vec2((q.x + uA * .5) / uA, clamp(cy, 0., 1.))).a;
  float rattle = sh * sin(uT * 46. + q.x * 80.) * .012 * uMove;
  float a = (q.x - p0.x) * length(vec2(1., slope));
  float b = (q.y - cy - rattle) * tau.x;
  float per = ls * 1.15;
  float idx = floor(a / per);
  float la = (a - idx * per) - per * .5;
  float odd = mod(idx, 2.);
  float dist;
  if (odd < .5) {
    float e = length(vec2(la / (ls * .62), b / (ls * .4)));
    dist = (abs(e - .74) - .26) * ls * .4;
  } else {
    dist = max(abs(b) - ls * .16, abs(la) - ls * .5) ;
  }
  float cv = cov(dist);
  if (cv < .003) return col;
  float top = clamp(.5 + b / (ls * .5), 0., 1.);                              // which side faces the glow
  vec3 iron = mix(cObs * 1.9, cObs * 3.2 + cGlint * .08, top);
  iron += cEmber * .2 * smoothstep(.3, -.5, b / ls) * (.4 + shock * 3.);
  iron += cBone * .06 * smoothstep(.6, 1., top);
  return mix(col, iron, cv * .96);
}

// ── a winged shape circling: a lean body, a long tail, a horned head and two scalloped bat wings; black with a thin red rim and two red eyes ──
float sdTri(vec2 p, vec2 a, vec2 b, vec2 c){
  vec2 e0 = b - a, e1 = c - b, e2 = a - c, v0 = p - a, v1 = p - b, v2 = p - c;
  vec2 pq0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0., 1.), pq1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0., 1.), pq2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0., 1.);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(min(vec2(dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x)), vec2(dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x))), vec2(dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}
float batWing(vec2 p){
  vec2 S = vec2(0.), W = vec2(.5, .55), T1 = vec2(1.15, .95), T2 = vec2(1.12, .28), T3 = vec2(.78, -.22), T4 = vec2(.3, -.1);
  float d = min(min(sdTri(p, S, W, T1), sdTri(p, S, T1, T2)), min(sdTri(p, S, T2, T3), sdTri(p, S, T3, T4)));
  d = max(d, -(length(p - mix(T1, T2, .5) + vec2(.12, 0.)) - .2));
  d = max(d, -(length(p - mix(T2, T3, .5) + vec2(.1, .02)) - .19));
  d = max(d, -(length(p - mix(T3, T4, .5) + vec2(.04, .08)) - .17));
  return min(d, sdSeg(p, S, W) - .02);
}
float wyrm(vec2 p, float flap){
  float body = sdEll(p, vec2(.34, .1));
  float head = length(p - vec2(.42, .06)) - .09;
  float horn = sdSeg(p, vec2(.44, .1), vec2(.58, .22)) - .018;
  float tail = sdSeg(p, vec2(-.3, -.02), vec2(-.95, -.12 - .05 * sin(uT * 2.))) - .03 * clamp((p.x + .95) / .7, .1, 1.);
  float fa = .6 * flap;
  float near = batWing(rot(-.3 - fa) * (p - vec2(.1, .07)));
  float far = batWing(rot(-.1 - fa * .7) * (p - vec2(-.02, .05)) * vec2(1., 1.) * 1.0);
  return min(min(min(body, head), min(horn, tail)), min(near, far * 1.0));
}
vec3 wyrms(vec3 col, vec2 q, float release){
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float ang = uT * (.16 + .03 * fi) + fi * 1.7;
    vec2 cen = vec2((-.2 + .38 * mod(fi, 2.)) * HW, HZ + .2 + .08 * fi);
    vec2 dp = cen + vec2(cos(ang) * (.3 + .05 * fi) * HW * .5, sin(ang * 1.4) * .06);
    vec2 vel = vec2(-sin(ang), cos(ang * 1.4) * .2);
    dp.y += release * (.05 + .08 * fi);
    float sz = .085 - .01 * fi;
    vec2 pp = (q - dp) / sz;
    if (abs(pp.x) > 1.7 || abs(pp.y) > 1.5) continue;
    pp.x *= vel.x < 0. ? -1. : 1.;
    float sh = texture(uS, clamp(vec2((dp.x + uA * .5) / uA, dp.y), 0., 1.)).a;
    float flap = sin(uT * (3.2 + .4 * fi) + fi) + sh * 1.5;
    float d = wyrm(pp, flap) * sz;
    float a = cov(d);
    vec3 c = cObs * .55;
    c += cEmber * .5 * smoothstep(px * 5., 0., -d) * smoothstep(0., -px * 3.5, d - px * 2.) * 0. ;
    c += cEmber * .16 * smoothstep(-px * 3., 0., d);
    float eye = smoothstep(.04, .015, length(pp - vec2(.46, .08)));
    c = mix(c, vec3(1., .25, .12) * 1.6, eye);
    col = mix(col, c, a);
  }
  return col;
}

// ── the terrace of black glass: big irregular plates, a faint reflection of the glow, cracks that breathe and carry heat, the seal cut into the middle ──
vec3 floorAt(vec2 q, float charge){
  vec2 vc = vcell(q * 5.2, .88);
  float plate = vc.y;
  vec3 base = mix(cObs * .5, cObs * 1.3, plate);
  float facet = vnoise(q * 48. + plate * 13.);
  base += cGlint * .035 * facet * facet;
  float depth = smoothstep(0., FL, q.y);
  base += cEmber * .07 * pow(depth, 2.2) * (.5 + .5 * vnoise(q * vec2(8., 20.) + plate * 7.));
  float gl = pow(clamp(vnoise(q * vec2(3., 9.) + plate * 3.), 0., 1.), 3.) * (.6 + .4 * sin(uT * .5 + plate * 6.));
  base += cGlint * .1 * gl * depth;
  base += cBone * .05 * smoothstep(.012, .0, vc.x) * (.3 + depth);
  // cracks
  float line = crackAt(q, .035);
  float halo = crackAt(q, .12);
  float heat = fld.r;
  float tHeat = uAff > 1.5 ? 1.25 : 1.;
  float breath = .52 + .2 * sin(uT * .8 + plate * 6.2832);
  float inten = line * (breath + heat * 3. * tHeat);
  vec3 cr = magma(inten);
  if (uAff > .5 && uAff < 1.5) cr = mix(cr, vec3(1., .86, .5) * (.3 + inten), smoothstep(.3, 1.4, heat * 2. + (inten - breath) * .5));   // heaven dice: gold light runs through
  base = mix(base, cr, clamp(inten, 0., 1.) * .95 * smoothstep(.0, 1., line));
  base += cCrack * halo * (breath * .12 + heat * .7) * .5;
  // the near ledge toward the chasm: a bevel catching the glow
  float ledge = smoothstep(FL - .022, FL, q.y) * smoothstep(FL + .002, FL - .002, q.y);
  base = mix(base, cEmber * .9 + cBone * .1, ledge * .45);
  // the seal
  float sl = sealAt(q, .0);
  float sheat = fld.g;
  vec2 sd = q - SEAL.xy; float r = length(sd) / SEAL.z;
  vec3 sealCol = cSeal;
  if (uAff > 1.5) sealCol = mix(cSeal, vec3(1., .3, .2), .5);
  if (uAff > .5 && uAff < 1.5) sealCol = vec3(1., .88, .55);
  float dim = .16 + .06 * sin(uT * .6);
  float ann = step(.64, r) * step(r, .93);
  float ang = atan(sd.y, sd.x);
  float cellsN = 16.;
  float cell = floor(ang * cellsN / 6.2831853);
  float rune = 0.;
  if (ann > .5) {
    float u = (fract(ang * cellsN / 6.2831853) - .5) * 2., v = (r - .785) / .125;
    for (int s = 0; s < 3; s++) {
      float hs = hash21(vec2(cell, float(s) + 3.));
      vec2 a0 = vec2(floor(hs * 3.) - 1., floor(fract(hs * 7.7) * 3.) - 1.) * .62;
      vec2 b0 = vec2(floor(fract(hs * 3.3) * 3.) - 1., floor(fract(hs * 5.1) * 3.) - 1.) * .62;
      rune = max(rune, smoothstep(.2, .1, sdSeg(vec2(u * .78, v), a0, b0)));
    }
  }
  float seen = max(sl, rune * .85);
  float lightUp = clamp(sheat * 2.2 + charge * .3, 0., 1.4);
  base = mix(base, cBone * .35, seen * .12);                               // the carving, dark
  base += sealCol * seen * (dim + lightUp * 1.2);
  base += sealCol * exp(-abs(r - .97) * 14.) * lightUp * .18 * step(r, 1.6);
  return base;
}

vec3 embers(vec3 col, vec2 q){
  vec2 cs = vec2(.07, .09);
  for (int k = 0; k < 2; k++) {
    vec2 cid = floor(vec2(q.x + uA * .5, q.y - uT * (.025 + .012 * float(k))) / cs + float(k) * 7.);
    float h = hash21(cid);
    if (h < .8) continue;
    vec2 c = (cid + .5 + (hash22(cid + 3.) - .5) * .5) * cs;
    c.y += uT * (.025 + .012 * float(k)) - float(k) * 7. * cs.y;
    c.x += sin(uT * .8 + h * 30.) * .01 - uA * .5 - float(k) * 7. * cs.x;
    float tw = .55 + .45 * sin(uT * 3. + h * 50.);
    col += cEmber * smoothstep(.0042, .0, length(q - c)) * tw * 1.6;
  }
  // thrown up by a landing
  vec2 gs = vec2(.05);
  vec2 gid = floor(vec2(q.x + uA * .5, q.y) / gs);
  vec2 guv = (gid + .5) * gs;
  float v = texture(uS, vec2(guv.x / uA, guv.y)).b;
  float hh = hash21(gid + 8.);
  if (v > .1 && hh > .35) {
    vec2 c = vec2(guv.x - uA * .5, guv.y) + (hash22(gid + 2.) - .5) * gs * .6 + vec2(sin(uT * 3. + hh * 9.) * .006, (1. - v) * .09);
    col += mix(cEmber, vec3(1., .9, .6), v) * smoothstep(.0045, .0, length(q - c)) * v * 2.2;
  }
  return col;
}

vec3 bigFx(vec3 col, vec2 q, float k, float age, float kind, float charge){
  vec2 sc = SEAL.xy;
  if (kind < 1.5) {                       // small straight: a meteor of embers across the sky, the cracks flare as it passes
    float x = (age / 1.8 - .1) * (uA + .8) - uA * .5 - .4;
    vec2 head = vec2(x, .88 - (x + uA * .5) * .22);
    vec2 d = q - head;
    float tail = smoothstep(.55, .0, -d.x) * step(d.x, 0.) * exp(-abs(d.y + d.x * .22) * 70.);
    col += (cEmber * 1.4 * tail + vec3(1., .9, .7) * exp(-length(d) * 55.) * 2.) * k;
  } else if (kind < 2.5) {                // straight: the chains break link by link, sparks fall
    float front = age * .9 - .35;
    float sp = exp(-abs(q.x / max(HW, .1) - front) * 8.) * smoothstep(HZ - .05, HZ + .45, q.y) * smoothstep(1.02, .7, q.y);
    float gl = step(.5, hash21(floor(vec2(q.x * 60., q.y * 40. - age * 14.)))) * sp;
    col += cEmber * sp * .5 * k + vec3(1., .85, .6) * gl * k * .9;
  } else if (kind < 3.5) {                // bonus: six rings of the seal ignite outward, one after the other
    float r = length(q - sc);
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float t0 = age - fi * .32;
      if (t0 < 0.) continue;
      float rr = t0 * .22;
      col += cSeal * smoothstep(.012, .0, abs(r - rr)) * smoothstep(1., .3, t0) * k * 1.2 * step(q.y, FL + .01);
    }
  } else if (kind < 4.5) {                // full house: a fissure opens in the chasm and a column of light rises
    float on = smoothstep(.0, .6, age) * k;
    float x = (q.x - .0) / HW;
    float w = .035 * (1. + (q.y - HZ) * 4.);
    float colm = smoothstep(w, w * .2, abs(q.x - .02 * sin(q.y * 9. + age * 3.))) * smoothstep(FL, HZ, q.y);
    col += mix(cCrack, vec3(1., .86, .6), .55) * colm * on * (.9 + .3 * vnoise(vec2(q.x * 30., q.y * 8. - age * 5.)));
    col += cCrack * exp(-abs(q.x) * 4.) * smoothstep(FL, HZ + .2, q.y) * on * .25;
  } else {                                // yacht and win: the seal shatters in a shockwave, every crack goes white-hot
    float r = length(q - sc);
    float rr = age * .55;
    col += vec3(1., .75, .5) * smoothstep(.03, .0, abs(r - rr)) * smoothstep(1.4, .1, age) * k * 1.4;
    col += vec3(1., .9, .75) * exp(-age * 3.5) * .35 * step(.0, 1. - age);
    float flash = hash11(floor(age * 14.));
    col += vec3(.9, .6, .6) * step(.88, flash) * smoothstep(1.8, .0, age) * .18;
    if (kind > 5.5) {                     // win: a gold corona answers
      vec2 d = q - eclP;
      float r2 = length(d);
      col += vec3(1., .82, .45) * (exp(-abs(r2 - eclR * 1.25) * 18.) * .8) * smoothstep(.3, 1., age) * k;
    }
  }
  return col;
}

void main(){
  px = max(fwidth(vUv.y) * 1.1, 1e-4);
  V = step(.5, uVar);
  HW = max(uA * .5, .8);
  cTop = ${pal("top")}; cMid = ${pal("mid")}; cLow = ${pal("low")}; cEmber = ${pal("ember")}; cObs = ${pal("obsidian")};
  cGlint = ${pal("glint")}; cCrack = ${pal("crack")}; cSeal = ${pal("seal")}; cBone = ${pal("bone")};
  eclP = vec2(${HELL.sun[0]} * HW, ${HELL.sun[1]}); eclR = ${HELL.sun[2]};
  vec2 q = vec2((vUv.x - .5) * uA, vUv.y);
  fld = texture(uS, vUv);
  // how much of the seal is alight, overall (sampled on its ring): drives the colossal seal of direction B
  float charge = 0.;
  for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472; charge = max(charge, texture(uS, vec2((SEAL.x + cos(a) * SEAL.z * .93) / uA + .5, SEAL.y + sin(a) * SEAL.z * .93)).g); }
  float shock = fld.a;
  vec3 col = skyAt(q);
  float bigk = uBig;
  // ash clouds: dark banks lit from underneath by the glow
  vec3 ashLit = cLow * .42, ashShade = cObs * 1.3;
  col = puffRowC(col, q, HZ + .1, .034, 3.3, .55, .004, 0., vec2(0., HZ - .1), ashLit, ashShade, cEmber, cMid);
  col = puffRowC(col, q, HZ + .27, .05, 9.1, .6, .006, 0., vec2(0., HZ - .1), ashLit * .7, ashShade, cEmber, cMid * .8);
  if (V > .5) col = megaSeal(col, q, charge + (bigk > 0. && uBigKind > 2.5 && uBigKind < 3.5 ? smoothstep(0., 2., uBigAge) : 0.));
  col = fortress(col, q, shock);
  for (int k = 0; k < 3; k++) col = chainLayer(col, q, float(k), shock);
  col = wyrms(col, q, (bigk > 0. && abs(uBigKind - 4.) < .5) ? smoothstep(0., 1., uBigAge) * bigk : 0.);
  col = abyss(col, q, charge);
  if (q.y < FL) col = floorAt(q, charge);
  col = embers(col, q);
  // a landing: a flash of red in the air and the brand under a die at rest
  col += cEmber * fld.a * .22;
  vec3 brand = uAff > .5 && uAff < 1.5 ? vec3(1., .86, .55) : cCrack;
  col += brand * smoothstep(.12, .9, fld.b) * .35 * (.8 + .2 * sin(uT * 7. + fld.b * 20.));
  col = bigFx(col, q, bigk, uBigAge, bigk > 0. ? uBigKind : 0., charge);
  vec2 vq = vUv - .5;
  col *= 1. - smoothstep(.45, 1.05, length(vq * vec2(1.05, 1.2))) * .42;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

export const hellScene = () =>
  celScene("board.hell.v1", UPDATE, DRAW, (rt, sp) => {
    // a landing: heat into the nearest cracks and seal lines, embers, a shock for the chains
    for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.1 + 0.05 * im.s, (im.kind === "land" ? 1 : 0.7) * Math.min(1, 0.6 + im.s * 0.4), 0.9, 0.5 + 0.5 * im.s, 0.8 * im.s);
    // a die at rest keeps a glowing brand and feeds the seal
    for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.07, 0.5, 0.7, 0.55, 0);
  });
