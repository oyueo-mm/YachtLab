import { DRAW_HEAD, UPDATE_HEAD } from "../sim";
import type { Splats } from "../../kit";
import type { Rt } from "../../core";
import { celScene } from "../celestial/base";
import { glslVec3 } from "../celestial/layout";
import { HELL2 } from "./layout2";
import { KIT2 } from "./glsl2";
import { HELL_FX } from "./fx4";

/**
 * 지옥 2차 (CELESTIAL-INFERNAL-2, admin-lab prototype): the first pass kept for comparison, this one painted as one illustration (see heaven2.ts).
 *  - A gothic obsidian cathedral-fortress (portal, rose window with tracery, lancet windows, flying buttresses, spires, a broken tower) stands on the far cliff of a bottomless
 *    chasm; red mist rises out of the abyss and ties the cliff, the debris and the floor lip into one space; heavy chains (links turn alternately face-on and edge-on)
 *    hang in three depths. The floor is a field of black glass shards in perspective with a few thin cracks and an engraved seal: no lava, nothing like the volcano.
 *  - Direction A "흑요석 요새": a black eclipse over the fortress. Direction B "봉인의 심연": a colossal engraved seal hangs in the sky and the chains are anchored to it.
 *  - Lv.2: chains sway, windows flicker, embers rise, winged shapes circle. Lv.3: a landing lights the nearest cracks and the heat crawls along the crack network (an excitable
 *    medium in the floor's own perspective), the engraved seal answers, the chains rattle. Moments: small straight = an ember comet, straight = the chains break link by link,
 *    bonus = the seal's rings ignite outward, full house = the cathedral doors burst open and a shaft of light rises, yacht = the seal shatters in a shockwave, win = gold corona.
 * Dice affinity (lab): hell dice fiercer; heaven dice sanctify: the cracks close under gold light and the seal turns gold.
 * Field (RGBA16F): r crack heat, g seal heat (both along the networks), b embers / a brand under a resting die, a shock (chains rattle).
 */
const NETWORKS = `
const float FL = .36;
const float HY = .95;
vec2 fworld(vec2 q){ float z = 1. / (HY - q.y); return vec2(q.x * z, z); }
vec2 ftile(vec2 q){ float z = 1. / (HY - q.y); return vec2(q.x * z * 1.1, z * 2.8) * 2.3; }
// the crack network of the floor in its own perspective: shard edges, patchy so it reads as cracks and not as tiles
float crackAt(vec2 q, float w){
  if (q.y > FL + .004) return 0.;
  vec2 vc = vcell(ftile(q) * .85, .9);
  float pat = smoothstep(.3, .5, vnoise(ftile(q) * .35 + 4.) + .12 * vnoise(ftile(q) * 1.2));
  return smoothstep(w, 0., vc.x) * pat;
}
// the engraved seal in world metres of the floor: rings, a band of glyph blocks, spokes (w widens every line; the simulation uses it fat)
float sealAt(vec2 q, float w){
  if (q.y > FL) return 0.;
  vec2 d = fworld(q) - vec2(0., 1.36); float r = length(d) / .47;
  if (r > 1.12) return 0.;
  float a = 0.;
  a = max(a, smoothstep(.03 + w, .012, abs(r - 1.)));
  a = max(a, smoothstep(.022 + w, .008, abs(r - .9)));
  a = max(a, smoothstep(.022 + w, .008, abs(r - .6)));
  a = max(a, smoothstep(.03 + w, .012, abs(r - .3)));
  float sp = abs(fract(atan(d.y, d.x) * 8. / 6.2831853) - .5);
  a = max(a, smoothstep(.04 + w * .5, .012, sp) * step(.3, r) * step(r, .6));
  if (w > .02) a = max(a, step(.6, r) * step(r, .9) * .8);
  return a;
}
`;

const UPDATE = `${UPDATE_HEAD}
${KIT2}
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

const pal = (k: keyof (typeof HELL2.pal)[0]) => `mix(${glslVec3(HELL2.pal[0][k])}, ${glslVec3(HELL2.pal[1][k])}, V)`;

/** `grade`: GLSL of the lab-only light / material / depth candidates (celestial4): `uVar` then picks the candidate (0 = the product look) instead of the A/B design. */
const drawSrc = (grade: string | null) => `${DRAW_HEAD}
uniform float uAff, uLv;
${KIT2}
${NETWORKS}
const float HZ = .5;
float V, HW;
vec2 eclP; float eclR;
vec3 cTop, cMid, cLow, cGlow, cOS, cOM, cOL, cOG, cInk, cEmber, cCrack, cSeal, cBone, cMist, cIron;
vec4 fld;
float gBreak, gOpen, gFlare, gShock, gRing;

vec3 magma(float t){ return t < 1. ? mix(vec3(.16, .0, .03), cCrack, clamp(t, 0., 1.)) : mix(cCrack, vec3(1., .9, .62), clamp(t - 1., 0., 1.)); }
vec3 obs(float t){ return ramp4(clamp(t, 0., 1.), cOS, cOM, cOL, cOG); }
// an obsidian solid: ink outline, a fill, a thin rim of ember light on the edges that face the glow (the eclipse above, the abyss below)
vec3 gsolid(vec3 col, float d, vec3 fill, float w, vec2 toLight){
  float a = cov(d);
  if (a < .003 && d > .02) return col;
  vec2 n = normalize(vec2(dFdx(d), dFdy(d)) + 1e-6);
  float edge = smoothstep(-px * 5., -px * .5, d);
  float rim = (max(dot(n, toLight), 0.) * .9 + max(-n.y, 0.) * .5) * edge;
  col = mix(col, cInk, a);
  return mix(col, fill + cEmber * rim * .55, cov(d + w));
}

// ── the sky: blood-red horizon, bruised violet; A a black eclipse with a hard thin corona, B an empty sky for the seal ──
vec3 skyAt(vec2 q){
  float y = q.y;
  vec3 c = mix(cLow, cMid, smoothstep(HZ - .05, HZ + .3, y));
  c = mix(c, cTop, smoothstep(HZ + .22, 1.05, y));
  if (V < .5) {
    vec2 d = q - eclP; float r = length(d);
    float ang = atan(d.y, d.x);
    float st = pow(smoothstep(.45, .9, vnoise(vec2(ang * 5., 2.)) * .6 + vnoise(vec2(ang * 17. + uT * .05, 7.)) * .4), 1.6);
    c += cGlow * st * exp(-r * 3.2) * .28 + cGlow * exp(-max(r - eclR, 0.) * 22.) * .55;
    c = mix(c, vec3(1., .72, .5), smoothstep(.006, .0, abs(r - eclR - .004)) * .9);
    c = mix(c, vec3(.012, .006, .02), cov(r - eclR));
  }
  return c;
}

// ── ash clouds: dark puffs lit from below by the red horizon, rimmed with a line of ember ──
vec3 ashRow(vec3 col, vec2 q, float yr, float sr, float seed, float haze, float drift){
  float w = sr * 3.1;
  float x = q.x + drift * uT + seed * 10.;
  float cj = floor(x / w);
  for (int j = -1; j <= 1; j++) {
    float id = cj + float(j);
    if (hash11(id * 1.7 + seed) < .4) continue;
    float cx = (id + .2 + .6 * hash11(id * 5.1 + seed)) * w - drift * uT - seed * 10.;
    float sc = sr * (.75 + hash11(id * 3.3 + seed));
    if (abs(q.x - cx) > sc * 2.4 || q.y > yr + sc * 1.9 || q.y < yr - sc * .6) continue;
    for (int k = 0; k < 7; k++) {
      float fk = float(k);
      float hk = hash11(id * 9. + fk * 3.7 + seed);
      vec2 off; float rr;
      if (k < 3) { off = vec2((fk - 1.) * .7 + (hk - .5) * .2, .08 * hk); rr = .46 + .14 * hk; }
      else if (k < 6) { off = vec2((fk - 4.) * .55 + (hk - .5) * .3, .42 + .14 * hk); rr = .5 + .16 * hk; }
      else { off = vec2((hk - .5) * .4, .84 + .2 * hk); rr = .36 + .12 * hk; }
      vec2 c = vec2(cx, yr) + off * sc;
      float r = rr * sc;
      vec2 d = q - c;
      float dd = length(d) - r;
      if (dd > px * 2.) continue;
      float a = cov(dd) * smoothstep(yr - sc * .3, yr - sc * .3 + px * 2., q.y);
      if (a < .003) continue;
      vec2 n = d / max(length(d), 1e-4);
      float lit = clamp(.5 - .5 * n.y * .8 + .15 * (1. - length(d) / r), 0., 1.) * smoothstep(yr + sc * 1.3, yr - sc * .3, q.y);
      vec3 cc = ramp3(lit, cOS * 1.5, mix(cOM, cMid, .5), mix(cMist, cOM, .45));
      cc = mix(cc, cEmber * .7, smoothstep(-px * 3., 0., dd) * smoothstep(.62, .92, lit) * .4);
      cc = mix(cc, mix(cLow, cMid, .5) * .8, haze);
      col = mix(col, cc, a * (1. - haze * .2));
    }
  }
  return col;
}

// ── a lancet (pointed) arch region: half width w, the arch springs at h0 ──
float lancet(vec2 p, float w, float h0){
  if (p.y > h0) return max(length(p - vec2(w, h0)) - 2. * w, length(p - vec2(-w, h0)) - 2. * w);
  return max(abs(p.x) - w, -p.y);
}
float flick(float id){ return 1. + .14 * sin(uT * (6. + hash11(id) * 4.) + hash11(id * 3.) * 20.) * uMove; }
vec3 winGlow(vec2 p, float w, float h0, float id){
  float t = clamp(p.y / (h0 + w * 1.7), 0., 1.);
  vec3 g = mix(cCrack * 1.05, vec3(1., .72, .42), smoothstep(.35, 1., 1. - t + .2 * hash11(id)));
  return g * flick(id) * (1. + gOpen * .6) * mix(.12, 1., step(.4, hash11(id * 7.3 + 1.)));
}
// a window: ink frame, glowing glass, a mullion and a transom
vec3 lancetWin(vec3 col, vec2 p, float S, float w, float h0, float id){
  float d = lancet(p, w, h0) * S;
  if (d > .006) return col;
  col = mix(col, cInk, cov(d + .0012) );
  vec3 g = winGlow(p, w, h0, id);
  g = mix(g, cInk, smoothstep(.015 * 1., .0, abs(p.x)) * .8 * step(.0, h0 + w * 1.7 - p.y));
  g = mix(g, cInk, smoothstep(.018, .0, abs(p.y - h0 * .65)) * .7);
  return mix(col, g, cov(d + .0026));
}

// masonry: a running bond of blocks, each a little lighter or darker, with dark seams
float ashlar(vec2 p, float sc, out float seam){
  vec2 g = vec2(p.x * sc, p.y * sc * 1.5);
  g.x += floor(g.y) * .5;
  vec2 id = floor(g), f = fract(g);
  seam = smoothstep(.09, .0, min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)));
  return hash21(id) - .5;
}
// ── the cathedral-fortress ──
vec3 tower(vec3 col, vec2 p, float S, float cx, float w, float h, float sp, vec2 L, float id, float broken){
  vec2 q2 = p - vec2(cx, 0.);
  float top = h;
  if (broken > .5) top = h - .5 + (vnoise(vec2(q2.x * 7., id)) - .5) * .5 - smoothstep(0., w, q2.x) * .35;
  float body = max(abs(q2.x) - w, max(-q2.y, q2.y - top));
  float spire = broken > .5 ? 1e3 : sdTri(vec2(q2.x, q2.y - h), w * 1.12, sp);
  float d = min(body, spire) * S;
  if (d > .01) return col;
  float u = clamp(q2.x / w, -1., 1.);
  float lt = clamp(.35 + .28 * u * (-sign(L.x) * -1.) * 0. + .2 * smoothstep(0., h, q2.y) + (hash11(id + floor(q2.y * 3.)) - .5) * .15 + .12 * u * L.x, 0., 1.);
  vec3 f = obs(lt * .8);
  f = mix(f, obs(.9 * lt + .12), smoothstep(.0, .06, abs(fract(q2.y * 3.5) - .5) - .45) * .0);
  f *= mix(.5, 1.1, smoothstep(0., h, q2.y));
  float sm; float tn = ashlar(q2 + vec2(id, 0.), 4.5, sm);
  f = mix(f * (1. + tn * .55), f * .55, sm * .6);
  col = gsolid(col, d, f, .0026, L);
  // masonry belts, windows, a gold-less iron crown
  for (int k = 1; k < 3; k++) { float by = h * float(k) / 3.; col = mix(col, cInk, smoothstep(.012, .004, abs(q2.y - by) * S) * step(abs(q2.x), w) * .7); }
  for (int k = 0; k < 3; k++) {
    float wy = .28 + h * .3 * float(k);
    if (wy + .3 < top) col = lancetWin(col, q2 - vec2(0., wy), S, w * .26, .18, id + float(k));
  }
  if (broken < .5) {
    // spire: stepped by a thin inner line and crowned with a finial; little pinnacles at the shoulders
    col = mix(col, cInk, smoothstep(.003, .0, abs(q2.x) * S - .0) * step(h, q2.y) * step(q2.y, h + sp * .96) * .6);
    col = gsolid(col, (length(q2 - vec2(0., h + sp + .03)) - .04) * S, obs(.7), .002, L);
    col = gsolid(col, sdTri(q2 - vec2(-w * .95, h), .06, .26) * S, obs(.45), .0022, L);
    col = gsolid(col, sdTri(q2 - vec2(w * .95, h), .06, .26) * S, obs(.45), .0022, L);
  }
  return col;
}

vec3 cathedral(vec3 col, vec2 q, vec3 H, vec2 L){
  vec2 p = (q - H.xy) / H.z; float S = H.z;
  if (abs(p.x) > 4.6 || p.y < -.05 || p.y > 4.4) return col;
  // far walls with battlements and the broken left-over tower of the right wing
  for (int s = 0; s < 2; s++) {
    float sg = s == 0 ? -1. : 1.;
    vec2 wp = vec2(p.x - sg * 3.4, p.y);
    float battle = step(.5, fract(p.x * 4.)) * .12;
    float wall = max(abs(wp.x) - 1.2, max(-wp.y, wp.y - (.95 + battle))) * S;
    if (wall < .01) {
      vec3 wc = obs(.28 + .12 * smoothstep(.0, .9, p.y));
      float wsm; float wtn = ashlar(p, 4.5, wsm);
      wc = mix(wc * (1. + wtn * .5), wc * .55, wsm * .6);
      col = gsolid(col, wall, wc, .0026, L);
      col = lancetWin(col, vec2(mod(wp.x + 1.2, .8) - .4, wp.y - .3), S, .08, .17, floor((wp.x + 1.2) / .8) + sg * 5.);
    }
  }
  col = tower(col, p, S, -4.6, .4, 1.8, .95, L, 3.1, 0.);
  col = tower(col, p, S, 4.6, .42, 1.7, .9, L, 5.2, 1.);
  col = tower(col, p, S, -1.95, .44, 2.3, 1.15, L, 7.7, 0.);
  col = tower(col, p, S, 1.95, .44, 2.3, 1.15, L, 9.1, 0.);
  // flying buttresses: a pier and an arch from each tower to the nave
  for (int s = 0; s < 2; s++) {
    float sg = s == 0 ? -1. : 1.;
    float pier = max(abs(p.x - sg * 1.24) - .1, max(-p.y, p.y - .95)) * S;
    col = gsolid(col, pier, obs(.34 + .1 * sg * L.x), .0024, L);
    vec2 ap = p - vec2(sg * 1.24, 1.0);
    float arc = max(abs(length(ap) - .24) - .055, -ap.y) * S;
    col = gsolid(col, arc, obs(.4), .0022, L);
  }
  // the nave: a gable, a pointed portal, a rose window with tracery
  float nave = max(abs(p.x) - 1.0, max(-p.y, p.y - 1.75));
  float gable = sdTri(vec2(p.x, p.y - 1.75), 1.0, .95);
  float d = min(nave, gable) * S;
  vec3 nc = obs(.3 + .14 * smoothstep(0., 1.9, p.y) + .06 * L.x * p.x);
  nc *= mix(.7, 1.1, smoothstep(0., 1.9, p.y));
  float nsm; float ntn = ashlar(p, 4.5, nsm);
  nc = mix(nc * (1. + ntn * .5), nc * .55, nsm * .6);
  col = gsolid(col, d, nc, .003, L);
  // the portal of the cathedral: it glows like a forge, jambs in layers
  vec2 pp = p - vec2(0., 0.);
  float portal = lancet(pp, .34, .55);
  col = mix(col, cInk, cov((lancet(pp, .44, .62) - .0) * S));
  col = mix(col, obs(.4), cov((lancet(pp, .4, .6)) * S + .002));
  vec3 pg = mix(cEmber * .95, vec3(1., .88, .6), smoothstep(.0, 1., 1. - length(vec2(pp.x * 1.3, pp.y - .15)) * .95)) * (1. + gOpen * 1.2);
  pg = mix(pg, cInk, smoothstep(.02, .0, abs(pp.x)) * .8);
  col = mix(col, pg * flick(9.), cov(portal * S));
  // rose window: ink ring, glowing panes, twelve spokes and a hub
  vec2 rp = p - vec2(0., 1.3);
  float rr = length(rp);
  float rose = (rr - .33) * S;
  if (rose < .01) {
    col = mix(col, cInk, cov(rose + .0008));
    float a = atan(rp.y, rp.x);
    float spoke = smoothstep(.04, .0, abs(fract(a * 12. / (2. * PI)) - .5) * rr * 2.2 - .0);
    float ring2 = smoothstep(.02, .0, abs(rr - .22));
    vec3 pane = mix(cEmber, vec3(1., .78, .48), .35 + .35 * hash21(floor(vec2(a * 12. / (2. * PI), rr * 5.)))) * flick(floor(a * 12. / (2. * PI)));
    pane *= 1. + gOpen * 1.4;
    pane = mix(pane, cInk, clamp(spoke + ring2 + step(rr, .07), 0., 1.) * .85);
    col = mix(col, pane, cov(rose + .0036));
  }
  // a cross-shaped finial on the gable and crocketed pinnacles at the gable's feet
  col = gsolid(col, min(sdBox(p - vec2(0., 2.82), vec2(.025, .14)), sdBox(p - vec2(0., 2.84), vec2(.1, .025))) * S, obs(.6), .002, L);
  for (int s = 0; s < 2; s++) { float sg = s == 0 ? -1. : 1.; col = gsolid(col, sdTri(p - vec2(sg * 1.0, 1.75), .07, .42) * S, obs(.45), .002, L); }
  // archivolts: nested pointed arches around the portal, and two lancets above the doors
  for (int k = 0; k < 3; k++) col = mix(col, cInk, smoothstep(.0035, .0, abs(lancet(pp - vec2(0., 0.), .46 + .06 * float(k), .66) * S)) * .8 * step(0., p.y));
  col = lancetWin(col, p - vec2(-.62, .75), S, .1, .22, 41.);
  col = lancetWin(col, p - vec2(.62, .75), S, .1, .22, 42.);
  // light of the abyss on the foot of the cliff
  col += cEmber * smoothstep(.25, .0, p.y * S) * step(abs(p.x), 4.6) * .22;
  return col;
}

// far spires: plum silhouettes in the mist
vec3 farSpires(vec3 col, vec2 q){
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    float x = (-1.15 + fi * .29 + (hash11(fi * 5.) - .5) * .1) * HW;
    float h = .06 + .09 * hash11(fi * 3. + 1.);
    float w = .014 + .01 * hash11(fi * 7.);
    float b = HZ - .006;
    float d = min(max(abs(q.x - x) - w, max(b - q.y, q.y - (b + h))), sdTri(vec2(q.x - x, q.y - b - h), w * 1.2, .08 + .05 * hash11(fi)));
    col = mix(col, mix(cMid * .9, cMist, .35) * .8, cov(d) * .85);
  }
  return col;
}

// ── a chain: links turn alternately face-on (a ring) and edge-on (a bar); size says how near; sagging between two anchors; it can be broken at a front (x fraction) ──
vec3 chain(vec3 col, vec2 q, vec2 P0, vec2 P1, float sag, float L, float haze, float phase, float breakFront){
  float dx = P1.x - P0.x;
  float t = (q.x - P0.x) / dx;
  if (t < -.02 || t > 1.02) return col;
  float sw = sag + .008 * sin(uT * .8 + phase) * uMove + fld.a * .02;
  float yc = mix(P0.y, P1.y, t) - sw * 4. * t * (1. - t);
  float slope = (P1.y - P0.y) / dx - sw * 4. * (1. - 2. * t) / dx;
  float dy = q.y - yc;
  if (abs(dy) > L * 1.1) return col;
  float arc = 0.;
  for (int i = 0; i < 8; i++) {
    float ti = t * (float(i) + .5) / 8.;
    float s2 = (P1.y - P0.y) / dx - sw * 4. * (1. - 2. * ti) / dx;
    arc += sqrt(1. + s2 * s2) * dx * t / 8.;
  }
  float s = arc / L;
  float v = dy / sqrt(1. + slope * slope) / L;
  v += .05 * sin(s * 3. + uT * 9.) * fld.a * 3.;
  float gone = breakFront > -1. ? step(t, breakFront) : 0.;
  float broke = breakFront > -1. ? smoothstep(.05, .0, abs(t - breakFront)) : 0.;
  float rc = 2. * floor(s * .5 + .5);                 // nearest even centre: a face-on ring
  float cc = 2. * floor(s * .5) + 1.;                  // nearest odd centre: an edge-on bar
  float ringO = (length(vec2(s - rc, v) / vec2(.78, .52)) - 1.) * .5 * L;
  float ringI = (length(vec2(s - rc, v) / vec2(.46, .24)) - 1.) * .2 * L;
  float dRing = max(ringO, -ringI);
  float dBar = (length(vec2(max(abs(s - cc) - .5, 0.), v)) - .17) * L;
  vec3 hzc = mix(cMid, cMist, .4);
  vec3 ironA = ramp4(clamp(.5 - v * .6, 0., 1.), cIron * .4, cIron * .75, cIron * 1.2, cIron * 1.8);
  vec3 barC = ramp4(clamp(.55 - v * .8, 0., 1.), cIron * .3, cIron * .6, cIron, cIron * 1.5);
  ironA = mix(ironA, hzc, haze); barC = mix(barC, hzc, haze);
  vec3 outc = col;
  float a = cov(dBar) * (1. - gone);
  outc = mix(outc, cInk, a);
  outc = mix(outc, barC, cov(dBar + .0022) * (1. - gone));
  float ar = cov(dRing) * (1. - gone);
  vec3 rcol = ironA;
  rcol += cEmber * .35 * smoothstep(.0, 1., -v * .8) * (.4 + gShock * 3.);
  rcol += cBone * .05 * smoothstep(.4, .9, .5 - v);
  outc = mix(outc, cInk, ar);
  outc = mix(outc, rcol, cov(dRing + .0026) * (1. - gone));
  // sparks at a break
  outc += vec3(1., .75, .4) * broke * .9 * step(.5, hash21(floor(vec2(s * 3., v * 3. + uT * 6.))));
  return outc;
}

// ── the far cliff, the abyss with its red mist, the floating wreckage ──
vec3 abyss(vec3 col, vec2 q){
  float cy = HZ - .004 + .02 * (vnoise(vec2(q.x * 8., 2.)) - .5) + .01 * vnoise(vec2(q.x * 25., 4.));
  if (q.y > cy + .012) return col;
  vec3 rock = obs(.16 + .1 * vnoise(vec2(q.x * 30., q.y * 60.)));
  col = mix(col, rock, cov(q.y - (cy + .012)) * 0. + step(q.y, cy + .012));
  col = mix(col, cInk, smoothstep(px * 2., 0., abs(q.y - cy - .012)));
  if (q.y < cy) {
    float t = smoothstep(cy, FL - .02, q.y);
    vec3 ab = mix(vec3(.01, .005, .022), mix(cMist, cGlow, .45) * .9, pow(t, 1.5));
    // far cliff face, in layers: dark vertical strata under the plateau
    float strat = vnoise(vec2(q.x * 22., q.y * 4.));
    ab = mix(ab, obs(.1 + .1 * strat), smoothstep(.0, .5, strat) * smoothstep(cy - .11, cy, q.y) * .9 * (1. - t * .5));
    ab = mix(ab, cInk, smoothstep(.012, .0, abs(fract(q.y * 38. + strat * 3.) - .5) - .45) * .22 * smoothstep(cy - .11, cy, q.y));
    col = ab;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float yb = cy - .02 - .035 * fi;
      float m = fbm(vec2(q.x * (2.6 + fi) + uT * .04 * (1. + fi) * uMove + fi * 7., fi * 5.));
      col = mix(col, mix(cMist, cGlow, .35) * 1.15, smoothstep(.35, .8, m) * exp(-pow((q.y - yb) / (.03 + .01 * fi), 2.)) * .5);
    }
  }
  return col;
}
vec3 debris(vec3 col, vec2 q){
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec2 c = vec2((-.9 + fi * .36 + (hash11(fi * 3.) - .5) * .15) * HW, .405 + .05 * hash11(fi * 7.) + .005 * sin(uT * .5 + fi) * uMove);
    float sz = .02 + .03 * hash11(fi * 5. + 1.);
    vec2 p = rot(hash11(fi) * 3. + uT * .05 * uMove * (fi - 2.5)) * (q - c);
    if (abs(p.x) > sz * 2.2 || abs(p.y) > sz * 2.2) continue;
    float d = sdBox(p, vec2(sz, sz * .6)) - sz * .2 * (vnoise(p / sz * 3. + fi) - .3);
    d = max(d, -(sdBox(p - vec2(sz * .8, sz * .5), vec2(sz * .4)) - 0.));
    vec3 f = obs(.22 + .25 * smoothstep(sz, -sz, p.y));
    col = gsolid(col, d, f, .0022, vec2(0., -1.));
  }
  return col;
}

// a triangle by its three points
float sdTri(vec2 p, vec2 a, vec2 b, vec2 c){
  vec2 e0 = b - a, e1 = c - b, e2 = a - c, v0 = p - a, v1 = p - b, v2 = p - c;
  vec2 pq0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0., 1.), pq1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0., 1.), pq2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0., 1.);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(min(vec2(dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x)), vec2(dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x))), vec2(dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}
// ── winged shapes ──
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
  float nr = batWing(rot(-.3 - fa) * (p - vec2(.1, .07)));
  float fr = batWing(rot(-.1 - fa * .7) * (p - vec2(-.02, .05)));
  return min(min(min(body, head), min(horn, tail)), min(nr, fr));
}
vec3 wyrms(vec3 col, vec2 q, float release){
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float ang = uT * (.16 + .03 * fi) + fi * 1.7;
    vec2 cen = vec2((-.2 + .38 * mod(fi, 2.)) * HW, HZ + .2 + .08 * fi);
    vec2 dp = cen + vec2(cos(ang) * (.3 + .05 * fi) * HW * .5, sin(ang * 1.4) * .06);
    float vx = -sin(ang);
    dp.y += release * (.05 + .08 * fi);
    float sz = .08 - .01 * fi;
    vec2 pp = (q - dp) / sz;
    if (abs(pp.x) > 1.7 || abs(pp.y) > 1.5) continue;
    pp.x *= vx < 0. ? -1. : 1.;
    float sh = texture(uS, clamp(vec2((dp.x + uA * .5) / uA, dp.y), 0., 1.)).a;
    float flap = sin(uT * (3.2 + .4 * fi) + fi) + sh * 1.5;
    float d = wyrm(pp, flap) * sz;
    col = gsolid(col, d, obs(.12), .0018, vec2(0., -1.));
    col = mix(col, vec3(1., .3, .14) * 1.6, smoothstep(.04, .015, length(pp - vec2(.46, .08))) * cov(d));
  }
  return col;
}

// ── direction B: a colossal engraved seal hangs in the sky, rings counter-turning, glyph blocks that light as it charges ──
const vec2 SKYSEAL_C = vec2(.2, .68);
vec3 skySeal(vec3 col, vec2 q, float charge){
  vec2 sc = vec2(SKYSEAL_C.x * HW, SKYSEAL_C.y);
  vec2 d = q - sc; float R = .3;
  float r = length(d) / R;
  if (r > 1.3) return col;
  float ang = atan(d.y, d.x);
  col = gsolid(col, (length(d) - R) * 1., obs(.22 + .12 * smoothstep(1., -1., d.y / R)), .004, vec2(0., -1.));
  if (r < 1.) {
    float a1 = ang + uT * .045 * uMove, a2 = ang - uT * .07 * uMove;
    float lit = .15 + .85 * charge;
    float ringLines = 0.;
    for (int i = 0; i < 5; i++) ringLines = max(ringLines, smoothstep(.014, .004, abs(r - (.94 - .17 * float(i)))));
    col = mix(col, cInk, ringLines * .85);
    col += cEmber * ringLines * .1 * lit;
    float cell = floor(a2 * 16. / (2. * PI));
    float blk = step(.45, hash21(vec2(cell, 3.))) * step(.58, r) * step(r, .77) * step(.04, abs(fract(a2 * 16. / (2. * PI)) - .5));
    col = mix(col, cEmber * (.25 + .9 * lit), blk * .95);
    float tcell = step(.5, fract(a1 * 40. / (2. * PI))) * step(.8, r) * step(r, .9);
    col = mix(col, cEmber * (.2 + .8 * lit), tcell * .7);
    float cell3 = floor(a1 * 9. / (2. * PI));
    float blk3 = step(.5, hash21(vec2(cell3, 8.))) * step(.36, r) * step(r, .5);
    col = mix(col, cSeal * (.2 + .9 * lit), blk3 * .9);
    col = mix(col, cInk, smoothstep(.02, .0, abs(r - .18)) * .9);
    col = mix(col, cEmber * (.2 + .9 * lit), smoothstep(.012, .0, abs(r - .12)) * .9);
    float cross = min(smoothstep(.012, .0, abs(d.x) / R), smoothstep(.012, .0, abs(d.y) / R)) * step(r, .16);
    col = mix(col, cEmber * (.4 + .6 * lit), cross);
  }
  col += cEmber * exp(-pow(max(r - 1., 0.) * 3., 2.)) * .12 * (.4 + charge);
  return col;
}

vec3 embers(vec3 col, vec2 q){
  vec2 cs = vec2(.06, .1);
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    vec2 uv = vec2(q.x + uA * .5, q.y - uT * (.02 + .012 * fk) * (uMove > 0. ? 1. : 0.) - uT * .02 * .0);
    uv = vec2(q.x + uA * .5 + sin(uT * .4 + fk) * .02 * uMove, q.y - (.014 + .012 * fk) * uT * uMove);
    vec2 cid = floor(uv / (cs * (1. + fk * .5)));
    float h = hash21(cid + fk * 13.);
    if (h < .8) continue;
    vec2 c = (cid + .2 + .6 * hash22(cid + 3.)) * cs * (1. + fk * .5);
    c.x += sin(uT * (.6 + h) + h * 30.) * .01 * uMove;
    float tw = .5 + .5 * sin(uT * (2. + h * 4.) + h * 40.);
    float vis = smoothstep(.0, .12, q.y) * smoothstep(.95, .5, q.y);
    float r = .0032 + .0016 * h;
    vec2 dd = vec2(uv.x - c.x, uv.y - c.y);
    col += mix(cEmber, vec3(1., .85, .55), h) * smoothstep(r, 0., length(dd)) * tw * vis * .9;
  }
  return col;
}

// ── the terrace of black glass: shards in perspective, a few thin cracks that breathe and carry heat, the seal engraved in the middle ──
vec3 floorCol(vec2 q, float lipY, float charge){
  vec2 tp = ftile(q);
  vec2 vc = vcell(tp * .85, .9);
  float plate = vc.y;
  float far = smoothstep(0., FL, q.y);
  vec3 base = obs(.1 + .3 * plate + .06 * far);
  float facet = vnoise(tp * 6. + plate * 13.);
  base += cOG * .05 * facet * facet;
  float edge = smoothstep(.16, .0, vc.x);
  base = mix(base, cOG * .75, edge * step(.55, hash21(vec2(plate * 17., 3.))) * .5);       // a bevel that catches light on some shards
  base = mix(base, cInk, smoothstep(.04, .0, vc.x) * .8);
  float sheen = exp(-pow((q.x - eclP.x * .35) * 1.8, 2.)) * smoothstep(0., FL, q.y);
  base += mix(cGlow, cOG, .3) * sheen * .14 * step(.5, hash21(vec2(plate * 31., 5.)));       // the sky's red on the glass
  base += cGlow * smoothstep(.16, .0, lipY - q.y) * .22;                                       // the abyss lights the near edge
  // cracks
  float line = crackAt(q, .035);
  float halo = crackAt(q, .12);
  float heat = fld.r + gFlare;
  float tHeat = uAff > 1.5 ? 1.25 : 1.;
  float breath = .5 + .5 * sin(uT * .8 + plate * 9.) * uMove;
  float flow = step(1.5, uLv) * (vnoise(tp * 2.4 + vec2(uT * .3, -uT * .45)) - .5);                 // Lv.2: the glow runs along the cracks
  vec3 core = magma(.22 + .12 * breath + heat * tHeat * 1.15 + flow * .28);
  if (uAff > .5 && uAff < 1.5) core = mix(core, vec3(1., .86, .5) * (.3 + heat), clamp(heat * 1.5 + .25, 0., 1.));
  float sanct = (uAff > .5 && uAff < 1.5) ? clamp(heat * 1.5, 0., .8) : 0.;
  base += cCrack * halo * (.07 + .5 * heat * tHeat + .06 * flow) * (1. - sanct);
  base = mix(base, core, line * (1. - sanct * .6));
  // the engraved seal: cut lines with a lit lip, kindled by the heat that reaches it
  float sl = sealAt(q, 0.);
  float sh = fld.g + gRing;
  vec3 sc = uAff > .5 && uAff < 1.5 ? vec3(1., .88, .55) : cSeal;
  base = mix(base, cInk, sl * .6 * (1. - clamp(sh, 0., 1.)));
  base += sc * sl * (.1 + .08 * breath + sh * 1.15) * (1. + charge * .5);
  // a die at rest leaves a brand
  base += mix(cEmber, sc, .35) * fld.b * .5;
  return base;
}

vec3 bigFx(vec3 col, vec2 q, float k, float age, float kind, vec3 H){
  if (kind < 1.5) {                       // small straight: an ember comet
    float x = (age / 1.8 - .1) * (uA + .8) - uA * .5 - .4;
    vec2 head = vec2(x, .88 - (x + uA * .5) * .22);
    vec2 d = q - head;
    float tail = smoothstep(.55, .0, -d.x) * step(d.x, 0.) * exp(-abs(d.y + d.x * .22) * 80.);
    col += (cEmber * 1.3 * tail + vec3(1., .9, .7) * exp(-length(d) * 70.) * 1.6) * k;
  } else if (kind < 2.5) {                // straight: sparks fall where the chains break
    float front = age * .55 - .1;
    float fx = mix(-1.1, 1.1, clamp(front, 0., 1.)) * HW;
    float sp = exp(-abs(q.x - fx) * 9.) * smoothstep(HZ - .3, HZ + .4, q.y) * smoothstep(1.02, .7, q.y);
    float gl = step(.55, hash21(floor(vec2(q.x * 70., q.y * 45. - age * 16.)))) * sp;
    col += vec3(1., .8, .5) * gl * k * .9;
  } else if (kind > 3.5 && kind < 4.5) {  // full house: a shaft of light rises from the opened doors
    float on = smoothstep(0., .6, age) * k;
    float w = .035 * (1. + (q.y - H.y) * 3.);
    float shaft = smoothstep(w, w * .2, abs(q.x - H.x + .01 * sin(q.y * 9. + age * 3.))) * smoothstep(H.y - .03, H.y + .1, q.y) * smoothstep(1., .5, q.y);
    col = mix(col, mix(cGlow, vec3(1., .9, .7), .6), shaft * on * .8);
  } else if (kind > 4.5) {                // yacht and win: the seal shatters, a shockwave sweeps the world, every crack white-hot
    col += vec3(1., .85, .7) * exp(-age * 3.5) * .22;
    if (kind > 5.5) {
      vec2 d = (V < .5 ? q - eclP : q - vec2(SKYSEAL_C.x * HW, SKYSEAL_C.y));
      float r2 = length(d);
      col += vec3(1., .82, .45) * exp(-abs(r2 - (V < .5 ? eclR : .3) * 1.28) * 18.) * smoothstep(.3, 1., age) * k * .8;
    }
  }
  return col;
}

${HELL_FX}
${grade ?? ""}
void main(){
  px = max(fwidth(vUv.y) * 1.1, 1e-4);
  V = ${grade ? "0." : "step(.5, uVar)"};
  HW = max(uA * .5, .8);
  cTop = ${pal("top")}; cMid = ${pal("mid")}; cLow = ${pal("low")}; cGlow = ${pal("glow")};
  cOS = ${pal("obsS")}; cOM = ${pal("obsM")}; cOL = ${pal("obsL")}; cOG = ${pal("obsG")}; cInk = ${pal("ink")};
  cEmber = ${pal("ember")}; cCrack = ${pal("crack")}; cSeal = ${pal("seal")}; cBone = ${pal("bone")}; cMist = ${pal("mist")}; cIron = ${pal("iron")};
  eclP = vec2(${HELL2.eclipse[0]} * HW, ${HELL2.eclipse[1]}); eclR = ${HELL2.eclipse[2]};
  vec3 H = V < .5 ? vec3(${HELL2.fort[0]} * HW, HZ, ${HELL2.fort[2]}) : vec3(-.52 * HW, HZ, ${(HELL2.fort[2] * 0.62).toFixed(3)});
  vec2 q = vec2((vUv.x - .5) * uA, vUv.y);
  q.x += step(1.5, uLv) * step(FL, q.y) * sin(q.y * 160. + uT * 2.4) * .0013 * exp(-abs(q.y - HZ) * 9.);   // Lv.2: the air over the chasm shimmers with heat
  fld = texture(uS, vUv);
  float bk = uBig > 0. ? uBigKind : 0.;
  gOpen = abs(bk - 4.) < .5 ? smoothstep(0., .5, uBigAge) * uBig : 0.;
  gFlare = abs(bk - 1.) < .5 ? exp(-pow(uBigAge - .9, 2.) * 3.) * .6 * uBig : (bk > 4.5 ? smoothstep(0., .3, uBigAge) * (1. - smoothstep(1.2, 2., uBigAge)) * 1.3 * uBig : 0.);
  gRing = 0.;
  float breakFront = abs(bk - 2.) < .5 ? clamp(uBigAge * .55 - .1, -.05, 1.05) : -2.;
  vec2 L = V < .5 ? normalize(eclP - H.xy) : normalize(vec2(SKYSEAL_C.x * HW, SKYSEAL_C.y) - H.xy);
  float charge = 0.;
  for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472; vec2 w = vec2(cos(a), sin(a)) * .3; charge = max(charge, texture(uS, clamp(vec2((q.x * 0. + w.x * .5) / uA + .5, .2 + w.y * .35), 0., 1.)).g); }
  float lipY = FL + .008 + .014 * (vnoise(vec2(q.x * 16., 1.)) - .5) * 2.;

  vec3 col = skyAt(q);
  float shock = fld.a;
  if (V < .5) {
    col = ashRow(col, q, HZ + .36, .09, 3.1, .55, .004);
    col = ashRow(col, q, HZ + .22, .08, 7.4, .4, .007);
  } else {
    col = ashRow(col, q, HZ + .36, .06, 3.1, .6, .004);
    col = skySeal(col, q, charge + (abs(bk - 3.) < .5 ? smoothstep(0., 2., uBigAge) : 0.) + (bk > 4.5 ? 1. : 0.));
  }
  col = farSpires(col, q);
  col = abyss(col, q);
  col = cathedral(col, q, H, L);
  col = mix(col, mix(cMist, cGlow, .3) * 1.1, smoothstep(.04, .0, abs(q.y - (HZ - .012))) * (.22 + .18 * vnoise(vec2(q.x * 5. + uT * .05 * uMove, 3.))));
  col = debris(col, q);
  // chains: far and thin, mid, near and heavy; B anchors them to the seal
  if (V < .5) {
    col = chain(col, q, vec2(-1.4 * HW, .62), vec2(-.35 * HW, .79), .05, .011, .45, 1., breakFront);
    col = chain(col, q, vec2(-1.4 * HW, 1.02), vec2(H.x - 3.9 * H.z, HZ + 2.3 * H.z + .02), .14, .026, .15, 2., breakFront);
    col = chain(col, q, vec2(1.4 * HW, .98), vec2(H.x + 4. * H.z, HZ + 1.65 * H.z), .17, .034, 0., 3., breakFront);
  } else {
    vec2 sc = vec2(SKYSEAL_C.x * HW, SKYSEAL_C.y);
    col = chain(col, q, vec2(-1.4 * HW, 1.0), sc + vec2(-.28, .08), .12, .028, .1, 1., breakFront);
    col = chain(col, q, sc + vec2(.28, -.02), vec2(1.4 * HW, .86), .16, .03, .05, 2., breakFront);
    col = chain(col, q, vec2(-1.4 * HW, .64), sc + vec2(-.26, -.1), .08, .016, .35, 3., breakFront);
  }
  {   // the nearest chain hangs straight down into the abyss: drawn in swapped axes
    vec2 sq = vec2(q.y, q.x + .86 * HW - .004 * sin(uT * .7) * uMove);
    if (q.y > .3 && abs(sq.y) < .07) col = chain(col, sq, vec2(1.1, 0.), vec2(.3, 0.), 0., .05, 0., 4., -2.);
  }
  col = wyrms(col, q, gOpen);
  if (q.y < lipY) {
    col = floorCol(q, lipY, charge);
    // the chasm's lip: a dark jagged edge with the abyss's red catching the broken rim
    col = mix(col, cInk, smoothstep(px * 3., 0., abs(q.y - lipY)));
    col += cGlow * smoothstep(px * 6., 0., abs(q.y - lipY + px * 3.)) * .35;
    // seal rings igniting outward (bonus), a shockwave (yacht, win)
    vec2 wd = fworld(q) - vec2(0., 1.36);
    if (abs(bk - 3.) < .5) {
      for (int i = 0; i < 6; i++) {
        float t0 = uBigAge - float(i) * .32;
        if (t0 > 0.) col += cSeal * smoothstep(.02, .0, abs(length(wd) - t0 * .4)) * smoothstep(1., .3, t0) * uBig * 1.1;
      }
    } else if (bk > 4.5) {
      col += vec3(1., .78, .55) * smoothstep(.05, .0, abs(length(wd) - uBigAge * .9)) * smoothstep(1.4, .1, uBigAge) * uBig * 1.2;
    }
  }
  col = embers(col, q);
  col = hellFx(col, q);
${grade ? "  col = hellGrade(col, q, H, lipY);\n" : ""}  // Lv.3 reactions that are not on the floor: the chains' dust and the shock lightens the air a little
  col += cEmber * shock * .05;
  col = bigFx(col, q, uBig, uBigAge, uBig > 0. ? uBigKind : 0., H);
  vec2 vq = vUv - .5;
  col *= 1. - smoothstep(.5, 1.05, length(vq * vec2(1.05, 1.15))) * .25;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

// a landing sets the nearest cracks alight (the heat then crawls along the network) and lights the seal nearby; the chains rattle
const gather = (rt: Rt, sp: Splats) => {
  for (const im of rt.input.takeImpacts()) {
    const s = im.s;
    sp.add(im.x, im.y, 0.1 + 0.05 * s, (im.kind === "land" ? 1 : 0.7) * Math.min(1, 0.6 + s * 0.4), 0.9, 0.5 + 0.5 * s, 0.8 * s);
  }
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.07, 0.5, 0.7, 0.55, 0);
};
export const hell2Scene = () => celScene("board.hell.v2", UPDATE, drawSrc(null), gather);
/** The lab-only grading candidates on the product picture (CELESTIAL-INFERNAL-6). */
export const hell2GradeScene = (id: string, gradeGlsl: string) => celScene(id, UPDATE, drawSrc(gradeGlsl), gather);
