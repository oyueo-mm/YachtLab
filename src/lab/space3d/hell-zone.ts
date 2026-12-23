import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { NOISE } from "./glsl";
import slabUrl from "./assets/hell-slab.webp";
import wallUrl from "./assets/hell-wall.webp";
import plateUrl from "./assets/hell-plate.webp";

/**
 * SPACE-3D-1 (lab prototype): the "지옥 A" zone as a real-time 3D space instead of a picture: a gothic fortress on an obsidian crag under a blood-red eclipse,
 * a lava river, a cracked obsidian plaza (the dice floor), smoke layers, embers and chains. It exposes a scene and update/dispose only; the renderer and camera
 * belong to the caller (the common base lets this scene sit behind the dice). Units: 1 = one tenth of a dice edge times 10, i.e. the plaza is 140 x 44 units
 * around the origin (the tray), y is up, -z is away from the viewer. Everything is drawn by hand-written shaders so the same look costs few draw calls.
 */
export type HellZone = {
  scene: THREE.Scene;
  update(t: number, dt: number, level: 1 | 2 | 3, cam?: THREE.Vector3): void;
  /** A die landed at (x, z) of the floor: a pulse runs through the plaza cracks. */
  impact(x: number, z: number, strength: number): void;
  /** Quality step: share of the smoke banks and of the embers that are drawn (1 = all). */
  detail(smoke: number, embers: number): void;
  dispose(): void;
  stats(): { draws: number; triangles: number };
};

const FOG = /* glsl */ `
uniform vec3 uFogA; uniform vec3 uFogB; uniform float uFogD;
vec3 applyFog(vec3 col, vec3 wp, vec3 cam){
  float d = length(wp - cam);
  float hF = exp(-max(wp.y, 0.) * .032);              // thicker low, thin high: the haze lies in the valley
  float f = 1. - exp(-d * uFogD * (.35 + .65 * hF));
  vec3 fc = mix(uFogB, uFogA, clamp(wp.y / 70., 0., 1.));
  return mix(col, fc, clamp(f, 0., .96));
}`;

const VS = /* glsl */ `
uniform mat4 uRootInv;
varying vec3 vW; varying vec3 vN; varying vec3 vObj; varying float vA; varying float vB;
attribute float aA; attribute float aB;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.);
  vW = (uRootInv * w).xyz; vN = normalize(mat3(modelMatrix) * normal); vObj = position; vA = aA; vB = aB;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const COMMON_FS = /* glsl */ `
precision highp float;
varying vec3 vW; varying vec3 vN; varying vec3 vObj; varying float vA; varying float vB;
uniform float uT; uniform vec3 uCam; uniform float uMove;
uniform vec4 uImp[4];
${NOISE}
${FOG}
const vec3 MOON_DIR = normalize(vec3(0., .17, -1.));
vec3 skyCol(vec3 d){
  float h = clamp(d.y, -.2, 1.);
  vec3 hor = vec3(.075, .045, .045), top = vec3(.010, .010, .014);
  vec3 c = mix(hor, top, pow(clamp(h * 1.6, 0., 1.), .55));
  float m = max(dot(d, MOON_DIR), 0.);
  c += vec3(.55, .05, .03) * pow(m, 26.) * .18;          // the eclipse's wide glow bleeds into the haze
  return c;
}
vec3 perturb(vec3 n, vec3 p, float sc, float amp){
  float e = .35 / sc;
  float c = fbm3(p * sc);
  vec3 g = vec3(fbm3((p + vec3(e, 0, 0)) * sc) - c, fbm3((p + vec3(0, e, 0)) * sc) - c, fbm3((p + vec3(0, 0, e)) * sc) - c);
  return normalize(n - amp * (g - n * dot(g, n)) / e * .35);
}
// the lit surface: a dim cold-red key from the eclipse behind, red sky fill, orange lava light from below, a glossy sheen of the red haze
float gRim = 1.;
vec3 shade(vec3 alb, vec3 n, vec3 wp, float rough, float lavaNear, float lavaY){
  vec3 V = normalize(uCam - wp);
  vec3 L = normalize(vec3(-.35, .55, -.75));
  float key = max(dot(n, L), 0.);
  float wrap = max(dot(n, normalize(vec3(.25, .45, .85))), 0.);          // a faint front fill so silhouettes keep some form
  vec3 col = alb * (vec3(.44, .44, .50) * key * .8 + vec3(.22, .21, .22) * wrap * .45);
  col += alb * vec3(.08, .078, .085) * (n.y * .5 + .5) * .8;             // sky hemisphere
  float up = pow(clamp(1. - lavaY / 24., 0., 1.), 2.4);                           // lava light climbs the walls and fades with height
  col += alb * vec3(1.0, .34, .08) * lavaNear * up * (.55 + .45 * max(n.y, 0.)) * .8;
  vec3 R = reflect(-V, n); float fr = pow(1. - max(dot(n, V), 0.), 4.) * (1. - rough) + .02 * (1. - rough);
  col += skyCol(vec3(R.x, abs(R.y) * .6 + .02, R.z)) * fr * 1.0;
  float rim = pow(1. - max(dot(n, V), 0.), 3.) * max(dot(n, normalize(vec3(0., .2, -1.))) * .5 + .5, 0.);
  col += vec3(1.4, .20, .12) * rim * 2.6 * gRim * (1. - rough * .8);           // the eclipse's rim light on the edges that face away from us
  return col;
}`;

const STONE_FS = /* glsl */ `${COMMON_FS}
uniform sampler2D uWall;
void main(){
  gRim = .22;
  vec3 n = normalize(vN);
  vec3 p = vW;
  // masonry: courses (rows) with offset joints, plus weathering in three sizes (big stains, medium chips, fine grain)
  float row = floor(p.y / 1.4);
  float off = h11(row) * 3.;
  vec2 q = vec2(p.x + p.z + off, p.y);                                   // facing-agnostic horizontal coord
  vec2 cell = vec2(fract((q.x) / 3.2), fract(p.y / 1.4));
  float mortar = smoothstep(.0, .06, cell.x) * smoothstep(.0, .09, cell.y);
  float stain = fbm3(p * .09);
  float chip = fbm3(p * .6);
  float grain = vn3(p * 3.1);
  // baked ashlar (Blender): real block relief and joints; faces use their own horizontal coordinate, roofs and ledges the plan
  vec2 tuv = mix(vec2(dot(p.xz, vec2(-n.z, n.x)), p.y), p.xz, smoothstep(.55, .85, abs(n.y))) / 14.;
  vec3 wt = texture2D(uWall, tuv).rgb;
  vec3 alb = wt * mix(.55, 1.05, stain) * (.85 + .3 * chip) * (.9 + .2 * grain);
  mortar = 1.;
  vec3 nn = perturb(n, p, .55, 1.6 * mortar + .4);
  vec3 col = shade(alb, nn, vW, .55 + .3 * chip, vA, vW.y - vB);
  float lowH = exp(-max(vW.y - vB, 0.) * .1);                          // the lava in front of the castle lights it from low, one side only
  col += alb * vec3(1., .36, .09) * pow(max(dot(nn, normalize(vec3(.96, .1, .26))), 0.), 1.6) * lowH * 2.6;
  // a faint, hot seam where the keep rests on the crag
  col += vec3(1., .3, .06) * exp(-max(vW.y - vB, 0.) * .16) * smoothstep(-1.5, 0., vW.y - vB) * vA * .38 * (.5 + .5 * max(n.z, 0.));
  col = applyFog(col, vW, uCam);
  gl_FragColor = vec4(col, 1.);
}`;

const METAL_FS = /* glsl */ `${COMMON_FS}
void main(){
  gRim = .12;
  vec3 n = perturb(normalize(vN), vW, 2.5, .9);
  vec3 alb = vec3(.07, .065, .07) * (.8 + .4 * fbm3(vW * 1.3));
  vec3 col = shade(alb, n, vW, .35, vA, vW.y - vB);
  col = applyFog(col, vW, uCam);
  gl_FragColor = vec4(col, 1.);
}`;

const TERRAIN_FS = /* glsl */ `${COMMON_FS}
uniform vec3 uRiver; uniform sampler2D uSlab; uniform float uPlazaX; uniform vec4 uRing; uniform vec4 uTow[12]; uniform vec4 uRefl; uniform sampler2D uPlate; uniform vec4 uCur;                                                   // x centre amplitude, z: wavelength, w unused
float riverX(float z){ return 9. * sin(z * .021) + 4. * sin(z * .053 + 1.7); }
vec3 lavaRamp(float t){
  vec3 c = mix(vec3(.02, .004, .003), vec3(.55, .05, .01), smoothstep(0., .35, t));
  c = mix(c, vec3(1.7, .42, .05), smoothstep(.3, .65, t));
  return mix(c, vec3(3.2, 1.5, .35), smoothstep(.65, 1., t));
}
void main(){
  gRim = .10;
  vec3 n = normalize(vN);
  vec3 p = vW;
  float slope = 1. - n.y;
  float lava = vA;                                                       // 1 inside the river bed
  float plaza = smoothstep(-175., -110., p.z) * (1. - smoothstep(uPlazaX, uPlazaX + 58., abs(p.x)));
  // obsidian: dark glass with big flow-banding, scratched in fine grain; the cliffs are rough dark basalt
  float band = fbm(p.xz * .05 + 3.);
  float fine = vn(p.xz * 5.);
  vec3 obs = mix(vec3(.030, .029, .037), vec3(.085, .078, .090), band) * (.85 + .3 * fine);
  float strata = .75 + .5 * vn(vec2(p.y * .42 + fbm(p.xz * .03) * 6., 3.));
  vec3 rock = mix(vec3(.034, .032, .034), vec3(.11, .092, .086), fbm3(p * .13)) * (.65 + .7 * fbm3(p * .7)) * strata;
  vec2 sl = p.xz / vec2(9., 5.5); vec2 sid = floor(sl + vec2(.5 * mod(floor(sl.y), 2.), 0.)); vec2 sf = fract(sl + vec2(.5 * mod(floor(sl.y), 2.), 0.)) - .5;
  float sj = 1. - smoothstep(.0, .035, min(.5 - abs(sf.x), .5 - abs(sf.y)));
  obs *= (.75 + .6 * h21(sid)) * mix(1., .18, sj * plaza);
  vec4 sb = texture2D(uSlab, p.xz / (uRing.z > 0. ? 52. : uCur.x > .5 ? 44. : 30.));
  obs = mix(obs, sb.rgb * 1.9, plaza);
  vec3 alb = mix(obs, rock, smoothstep(.3, .75, slope + (1. - plaza) * .25));
  vec3 nn = perturb(n, p, mix(1.3, .45, smoothstep(.1, .5, slope)), mix(.12, .75, smoothstep(.1, .5, slope)));
  // faceted rock: on the slopes the shading normal leans toward the true face normal, so the cliffs break into planes
  vec3 fN = normalize(cross(dFdx(vW), dFdy(vW))); fN *= sign(dot(fN, n));
  nn = normalize(mix(nn, fN, .75 * smoothstep(.12, .45, slope)));
  float rough = mix(.18, .7, smoothstep(.1, .5, slope));
  // cracks in the plaza and the near crag: thin molten seams, brighter near the river
  float cr = cracks(p.xz * .085 + vec2(3.1, 1.7) + fbm(p.xz * .04) * 1.4);
  float pch = smoothstep(.2, .45, fbm(p.xz * .03 + 7.)) * (1. - smoothstep(.0, .5, slope * 1.6)) * plaza + smoothstep(.2, .5, slope) * .03;
  float seam = (1. - smoothstep(.0, .05, cr)) * pch;
  float seamBig = (1. - smoothstep(.0, .16, cr)) * pch;
  float pulse = .55 + .45 * sin(uT * .9 + band * 9.) * uMove;
  // an impact pulse: a ring of heat running out of the die's landing spot
  float imp = 0.;
  for (int i = 0; i < 4; i++) { vec4 I = uImp[i]; float d = length(p.xz - I.xy); imp += exp(-pow((d - I.z * 38.) / (3.5 + I.z * 5.), 2.)) * exp(-I.z * 1.6) * I.w; }
  float heat = smoothstep(.0, 1., .35 + (1. - smoothstep(0., 90., abs(p.z + 20.))) * .35 + slope * .5);
  // the lit cracks belong to the lava: the river and two branches running out of it; further away the joints are cold black
  vec2 rq = p.xz - vec2(riverX(-55.), -55.); float wob = (fbm(p.xz * .06) - .5) * 14.;
  float dB1 = abs(dot(rq, normalize(vec2(.8, -.6)))) + wob, dB2 = abs(dot(rq, normalize(vec2(-.8, -.6)))) + wob;
  float along = smoothstep(-6., 4., rq.y + 6.);
  float nearLava = (1. - smoothstep(3., 20., abs(p.x - riverX(p.z)) + wob * .5)) * (1. - smoothstep(-30., 20., p.z));
  float branches = max(1. - smoothstep(2., 16., dB1), 1. - smoothstep(2., 16., dB2)) * along * (1. - smoothstep(-5., 45., p.z));
  float lavaMask = clamp(max(nearLava * smoothstep(-135., -112., p.z), branches), 0., 1.);
  if (uRing.z > 0. || uCur.x > .5) lavaMask = 0.;
  float tile = sb.a * plaza * (1. - smoothstep(.2, .5, slope)) * lavaMask;
  float seamI = seam * (.17 + .3 * heat) * pulse * (1. - plaza) + tile * (.9 + .5 * heat) * pulse + sb.a * plaza * imp * 2.4;
  vec3 col = shade(alb, nn, vW, rough, vB * (1. - lava) + lava, max(p.y, 0.) * 1.4 + 6.);
  col += vec3(1., .26, .05) * seamI * (1. - lava) * 1.3;
  if (uRing.z > 0.) {
    if (uRefl.w < .5) {
    // the courtyard ring: a wide groove cut into the stone, molten lava with cooled crust drifting in it, glowing walls, collapsed in places, cracks running outward
    vec2 rq2 = (p.xz - uRing.xy) / uRing.zw; float rd = length(rq2); float an = atan(rq2.y, rq2.x);
    float wv = .055 + .05 * vn(vec2(an * 2.3, 1.7)) + .03 * vn(vec2(an * 7.1, 4.3));       // groove width varies around the ring
    float gd = abs(rd - 1.) - wv;                                                          // <0 inside the groove
    float inG = 1. - smoothstep(-.012, .012, gd);
    float wall = exp(-pow(max(gd, 0.) / .035, 2.)) * (1. - inG);                           // glowing inner wall and lip
    float cave = smoothstep(.55, .8, vn(vec2(an * 3.1 + 5., 2.)));                         // collapsed stretches: rubble covers the groove
    vec2 fl2 = vec2(an * 5., rd * 22.) + vec2(uT * .35 * uMove, 0.);
    float wp = fbm(fl2 + fbm(fl2 * 1.9 + uT * .1 * uMove) * 1.2);
    float crust2 = smoothstep(.5, .66, wp);
    float lv2 = (1. - crust2) * (.7 + .3 * fbm(fl2 * 3.));
    vec3 lcol = lavaRamp(clamp(lv2 * 1.1, 0., 1.)); lcol = mix(lcol, vec3(.02, .01, .01), crust2 * .93);
    col = mix(col, col * mix(1., .5, smoothstep(.97, .5, rd)), 1.);
    // shallow relief inside the ring: concentric rune bands and a spoked seal, kept low in contrast
    float runes = step(.5, fract(an * 3.8197 + rd * 2.)) * smoothstep(.1, .14, abs(fract(rd * 6.) - .5)) * (smoothstep(.34, .4, rd) * (1. - smoothstep(.8, .86, rd)));
    col *= 1. - .22 * runes;
    col = mix(col, lcol * (1. - cave * .9), inG * (1. - cave * .85));
    col += vec3(1.1, .26, .06) * wall * (.45 + .55 * lv2) * (1. - cave * .8) * .9;
    col += vec3(.9, .13, .05) * exp(-pow(max(abs(rd - 1.) - wv, 0.) / .22, 2.)) * .18 * (.6 + .4 * lv2) * (1. - cave * .6);
    // lava cracks leave the ring in three directions and fade into the stone
    float rays = 0.;
    for (int k = 0; k < 3; k++) { float a0 = float(k) * 2.1 + .6; float da = abs(mod(an - a0 + 3.14159, 6.28318) - 3.14159);
      float cr3 = cracks(rq2 * 3.2 + float(k) * 7.); float onR = (1. - smoothstep(0., .035, cr3));
      rays = max(rays, onR * (1. - smoothstep(.12, .42, da)) * smoothstep(1.05, 1.12, rd) * (1. - smoothstep(1.2, 1.9, rd))); }
    col += lavaRamp(.55 + .3 * wp) * rays * .75;
    // lit around the ring, dark in the corners
    col *= mix(.55, 1.12, exp(-pow(max(rd - 1., 0.) / .75, 2.)));
    }
    if (uRefl.w > .5) {
      // the polished floor holds a dim, broken reflection of the castle and the eclipse: the baked plate, mirrored about the castle's foot, seen through scratches, joints and dry islands
      vec2 ruv = vec2((p.x - uRefl.x) / (2. * uRefl.z * 1.78) + .5, (p.z - uRefl.y) / (2. * uRefl.z) + .5);
      vec2 dist = (vec2(fbm(p.xz * .09), fbm(p.xz * .09 + 9.)) - .5) * .02;
      vec3 pl = vec3(0.); for (int i = 0; i < 4; i++) { vec2 o = vec2(cos(float(i) * 1.57), sin(float(i) * 1.57)) * .004; pl += texture2D(uPlate, ruv + dist + o).rgb * .25; }
      float inWin = step(0., ruv.x) * step(ruv.x, 1.) * step(0., ruv.y) * step(ruv.y, 1.);
      float scr = .75 + .25 * fbm(vec2(p.x * .5, p.z * 3.));
      float isl = 1. - smoothstep(.56, .7, fbm(p.xz * .05 + 4.));
      float keep = (1. - .8 * sj) * scr * (.6 + .4 * isl);
      float lum = smoothstep(.12, .45, pl.r);
      col += pl * (.7 + 3.2 * lum) * inWin * keep * (.5 + .5 * smoothstep(0., .4, ruv.y)) * .75;
    }
    if (uRing.z > 0.) {} // (shadow block below shares the courtyard mode)
    // the moonlight comes in low from behind the castle: every tower throws a long shadow down the courtyard
    float shd = 0.;
    for (int i = 0; i < 12; i++) { vec4 T = uTow[i]; float dz = p.z - T.y; float len = T.w * 1.3; float w = T.z * (1. - clamp(dz / len, 0., 1.)) + .05;
      shd = max(shd, (1. - smoothstep(w * .8, w * 1.25, abs(p.x - T.x - dz * (T.x * .012 + .14 * sign(T.x + .01))))) * smoothstep(-2., 4., dz) * (1. - smoothstep(len * .85, len, dz))); }
    col *= 1. - .35 * shd * (1. - step(.5, uRefl.w));
  }
  if (uCur.x > .5) {
    // the forecourt: one lava stream runs from the castle gate straight to the front edge, crusted and cracked, with cooled stone on both banks
    float mz = p.z * .04;
    float mx = 4.2 * sin(mz) + 1.6 * sin(mz * 2.3 + 1.1);
    float d0 = p.x - mx; float dd = abs(d0);
    float wl = 2.4 + 1.1 * vn(vec2(p.z * .11, 2.)) + .5 * vn(vec2(p.z * .4, 7.));
    float inS = 1. - smoothstep(wl * .86, wl, dd);
    float bank = exp(-pow(max(dd - wl, 0.) / 2.6, 2.)) * (1. - inS);
    vec2 sf2 = vec2(d0 * .55, p.z * .16 - uT * .22 * uMove);
    float sw = fbm(sf2 + fbm(sf2 * 2.1 - uT * .06 * uMove) * 1.3);
    float cr2 = smoothstep(.46, .62, sw + .1 * (dd / wl));
    float lvS = (1. - cr2) * (.75 + .25 * fbm(sf2 * 3.5));
    vec3 sCol = lavaRamp(clamp(lvS * 1.1, 0., 1.)); sCol = mix(sCol, vec3(.02, .008, .006), cr2 * .9);
    col = mix(col, sCol, inS);
    col += vec3(1., .22, .05) * bank * (.55 + .45 * lvS) * 1.1;
    // fine hairline cracks leaving the stream across the slabs
    float hc = cracks(p.xz * .11 + vec2(1.7, 4.1)); col += lavaRamp(.5) * (1. - smoothstep(0., .03, hc)) * exp(-pow(dd / 9., 2.)) * .55 * (1. - inS);
    // moonlight: a long red wash that grows toward the horizon, dark corners
    float far = smoothstep(40., -90., p.z);
    col += vec3(.5, .06, .03) * far * .2 * (.6 + .4 * fbm(p.xz * .03)) * exp(-pow(p.x / 120., 2.));
    col *= mix(1., .55, smoothstep(40., 150., dd));
  }
  // lava river: crust plates drifting on a glowing flow
  vec2 fl = p.xz * vec2(.11, .08) + vec2(0., -uT * .05 * uMove);
  float warp = fbm(fl * 2. + fbm(fl * 3.7 - uT * .03 * uMove) * 1.4);
  float crust = smoothstep(.42, .62, warp + .25 * fbm(p.xz * .5));
  float glow = (1. - crust) * (.65 + .35 * fbm(p.xz * 1.5 + uT * .2 * uMove)) + (1. - crust) * imp;
  vec3 lv = lavaRamp(clamp(glow * 1.05, 0., 1.)) * (1. + imp * 1.2);
  lv = mix(lv, vec3(.012, .006, .006) + lavaRamp(.12) * .6, crust * .93);
  col = mix(col, lv, lava);
  col = applyFog(col, vW, uCam);
  gl_FragColor = vec4(col, 1.);
}`;

const SKY_FS = /* glsl */ `
precision highp float;
varying vec3 vW; uniform float uT; uniform vec3 uCam; uniform float uMove;
${NOISE}
const vec3 MOON_DIR = normalize(vec3(0., .17, -1.));
void main(){
  vec3 d = normalize(vW - uCam);
  float h = clamp(d.y, -.2, 1.);
  vec3 hor = vec3(.085, .05, .05), mid = vec3(.030, .026, .032), top = vec3(.007, .007, .011);
  vec3 c = mix(hor, mid, smoothstep(0., .22, h)); c = mix(c, top, smoothstep(.18, .9, h));
  // the eclipse: a dark red disc, a hard bright ring and a wide corona
  vec3 right = normalize(cross(MOON_DIR, vec3(0., 1., 0.))), upv = cross(right, MOON_DIR);
  vec2 m2 = vec2(dot(d, right), dot(d, upv)) / max(dot(d, MOON_DIR), .05);
  float r = length(m2); float R = .50;
  float disc = 1. - smoothstep(R - .004, R + .004, r);
  float mott = fbm(m2 * 7. + 4.) * .6 + fbm(m2 * 19.) * .4;
  c = mix(c, mix(vec3(1.05, .085, .06), vec3(.42, .035, .03), smoothstep(-.55, .6, m2.y / R)) * (.5 + .9 * mott), disc);
  float ring = exp(-pow((r - R) / .014, 2.)) * 11. + exp(-pow((r - R) / .05, 2.)) * 2.2;
  ring += exp(-pow((r - R) / .0025, 2.)) * 7. * vec3(1.).x;
  float outer = 1. - smoothstep(0., 1., (r - R) / .55);
  c += mix(vec3(1., .09, .05), vec3(1., .42, .30), clamp(exp(-pow((r - R) / .0035, 2.)), 0., 1.)) * ring * (1. + .15 * sin(uT * .5) * uMove) + vec3(.50, .05, .035) * outer * outer * .16 * (step(R, r));
  // clouds: dark banks lit from behind by the eclipse, two layers drifting at different speeds
  vec2 cuv = d.xz / (d.y + .28);
  float c1 = fbm(cuv * .55 + vec2(uT * .006 * uMove, 3.));
  float c2 = fbm(cuv * 1.3 + vec2(-uT * .011 * uMove, 9.));
  float cl = smoothstep(.40, .72, c1 * .65 + c2 * .5) * smoothstep(-.02, .12, d.y);
  float edge = clamp((c1 - fbm(cuv * .55 + vec2(uT * .006 * uMove, 3.) + vec2(.05, -.1))) * 8. + .5, 0., 1.);
  vec3 cc = mix(vec3(.016, .015, .020), vec3(.13, .075, .075), edge * (1. - smoothstep(0., .8, h)) * .6 + exp(-pow((r - R) / .16, 2.)) * .45);
  c = mix(c, cc, cl * .93 * (1. - disc * .8));
  gl_FragColor = vec4(c, 1.);
}`;

const SMOKE_VS = /* glsl */ `
varying vec2 vUv; varying vec3 vW;
uniform mat4 uRootInv;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = (uRootInv * w).xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SMOKE_FS = /* glsl */ `
precision highp float; varying vec2 vUv; varying vec3 vW;
uniform float uT; uniform vec3 uCam; uniform float uSeed; uniform float uMove; uniform float uDensity; uniform float uLift; uniform float uLit;
${NOISE}
void main(){
  vec2 p = vUv * vec2(7., 2.2) + vec2(uSeed * 13., uSeed * 5.) + vec2(uT * .012 * uMove * (1. + uSeed * .3), 0.);
  float a = fbm(p + fbm(p * 1.7 + uT * .01 * uMove) * .9);
  float vert = smoothstep(0., .22, vUv.y) * (1. - smoothstep(.28, .62, vUv.y));      // thickest low, feathering out upward
  float side = smoothstep(0., .1, vUv.x) * (1. - smoothstep(.9, 1., vUv.x));
  float al = smoothstep(.42, .85, a) * vert * side * uDensity * smoothstep(.4, 7., vW.y);
  vec3 col = mix(vec3(.022, .022, .028), vec3(.105, .085, .095), uLit * (.35 + .65 * a));
  col = mix(col, vec3(.26, .075, .035), (1. - smoothstep(0., .32, vUv.y)) * uLift * (.4 + .6 * a) * (1. - uLit * .6));   // lit orange from the lava below
  gl_FragColor = vec4(col, al);
}`;

const EMBER_VS = /* glsl */ `
attribute vec4 aSeed; uniform float uT; uniform float uMove; uniform float uPx;
varying float vL;
void main(){
  float life = fract(aSeed.w + uT * (.035 + aSeed.z * .03) * uMove);
  vec3 p = position;
  p.y += life * (40. + aSeed.x * 40.);
  p.x += sin(uT * .6 + aSeed.y * 40.) * 3.5 * life + life * 10. * (aSeed.x - .5);
  p.z += cos(uT * .5 + aSeed.x * 30.) * 3. * life;
  vL = (1. - life) * smoothstep(0., .06, life);
  vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uPx * (.5 + aSeed.z) * (1. - life * .6) * length(modelMatrix[0].xyz) / max(-mv.z, length(modelMatrix[0].xyz)) * 90.;
}`;
const EMBER_FS = /* glsl */ `
precision highp float; varying float vL;
void main(){ vec2 c = gl_PointCoord - .5; float d = length(c); float a = smoothstep(.5, .0, d); gl_FragColor = vec4(vec3(2.4, .75, .16) * a * a * vL, a * vL); }`;

// ---------------------------------------------------------------- geometry kit
type G = THREE.BufferGeometry;
const rnd = (() => { let s = 1234567; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
const M = new THREE.Matrix4();
function place(g: G, x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1, rz = 0): G {
  M.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)), new THREE.Vector3(sx, sy, sz));
  const c = g.clone(); c.applyMatrix4(M); return c;
}
const box = (w: number, h: number, d: number): G => new THREE.BoxGeometry(w, h, d).toNonIndexed();
const cyl = (r0: number, r1: number, h: number, seg = 14): G => new THREE.CylinderGeometry(r1, r0, h, seg, 1).toNonIndexed();
const cone = (r: number, h: number, seg = 12): G => new THREE.ConeGeometry(r, h, seg, 1).toNonIndexed();
const clean = (g: G): G => { for (const k of Object.keys(g.attributes)) if (!["position", "normal"].includes(k)) g.deleteAttribute(k); return g; };
/** A pointed (gothic) arch silhouette, width w, shoulder height s, apex height h, extruded d deep. */
function addLoc(g: G, w: number, h: number) { const p = g.attributes.position; const a = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { a[i * 2] = p.getX(i) / w; a[i * 2 + 1] = p.getY(i) / h; } g.setAttribute("aLoc", new THREE.BufferAttribute(a, 2)); }
function arch(w: number, s: number, h: number, d: number): G {
  const sh = new THREE.Shape();
  sh.moveTo(-w / 2, 0); sh.lineTo(-w / 2, s);
  sh.quadraticCurveTo(-w / 2, s + (h - s) * .75, 0, h);
  sh.quadraticCurveTo(w / 2, s + (h - s) * .75, w / 2, s);
  sh.lineTo(w / 2, 0); sh.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 5 }).toNonIndexed();
  return g;
}
/** Chain of two ropes (catenary) as a tube. */
function chain(a: THREE.Vector3, b: THREE.Vector3, sag: number, r: number): G {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 18; i++) { const t = i / 18; const p = a.clone().lerp(b, t); p.y -= Math.sin(Math.PI * t) * sag; pts.push(p); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, r, 5, false).toNonIndexed();
}

function setAttrs(g: G, a: number, b: number) {
  const n = g.attributes.position.count;
  g.setAttribute("aA", new THREE.BufferAttribute(new Float32Array(n).fill(a), 1));
  g.setAttribute("aB", new THREE.BufferAttribute(new Float32Array(n).fill(b), 1));
}

// ---------------------------------------------------------------- terrain height
const riverX = (z: number) => 9 * Math.sin(z * 0.021) + 4 * Math.sin(z * 0.053 + 1.7);
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hash2(x: number, y: number) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x: number, y: number) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy; const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy); return (hash2(ix, iy) * (1 - ux) + hash2(ix + 1, iy) * ux) * (1 - uy) + (hash2(ix, iy + 1) * (1 - ux) + hash2(ix + 1, iy + 1) * ux) * uy; }
function ridgedN(x: number, y: number) { let a = 0.5, s = 0; for (let i = 0; i < 5; i++) { s += a * (1 - Math.abs(vnoise(x, y) * 2 - 1)); x = x * 2.07 + 5.3; y = y * 2.07 + 1.9; a *= 0.5; } return s; }
function fbmN(x: number, y: number) { let a = 0.5, s = 0; for (let i = 0; i < 4; i++) { s += a * vnoise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 9; a *= 0.5; } return s; }
const PLATEAU = { x: 0, z: -138, hx: 66, hz: 58, h: 6 };
function heightAt(x: number, z: number): { h: number; lava: number } {
  if (FLAT) return { h: 0.12 * fbmN(x * 0.1, z * 0.1), lava: 0 };
  let h = 0;
  // high ridges left, right and behind: a natural bowl around the plaza
  const side = sstep(WIDE_X, WIDE_X + 92, Math.abs(x));
  h += side * (38 + 70 * ridgedN(x * 0.018 + 2, z * 0.018)) * sstep(-40, -150, -Math.abs(z + 20) * .5 - 40) * 0 + side * (20 + 64 * ridgedN(x * 0.014 + 2, z * 0.016));
  h += sstep(-230, -330, z) * (18 + 14 * ridgedN(x * 0.02, z * 0.02));
  // plateau of the fortress
  const dx = Math.abs(x - PLATEAU.x) / PLATEAU.hx, dz = Math.abs(z - PLATEAU.z) / PLATEAU.hz;
  const pm = 1 - sstep(0.75, 1.08, Math.max(dx, dz) + 0.12 * fbmN(x * 0.07, z * 0.07));
  h += pm * (PLATEAU.h + 3.5 * fbmN(x * 0.1, z * 0.1));
  // rough ground between the plaza and the crag
  const zone = sstep(-70, -125, z) * (1 - pm);
  h += zone * (1.5 + 4 * ridgedN(x * 0.035, z * 0.035));
  // the river bed: flows from the foot of the crag to the front of the plaza and runs out under the tray's far edge
  const cx = riverX(z);
  const w = 2.6 + 2.2 * sstep(-100, -50, z);
  const inRiver = (1 - sstep(w * 0.7, w * 1.3, Math.abs(x - cx))) * sstep(-118, -104, z) * (1 - sstep(-62, -50, z));
  h -= inRiver * (WIDE_X > 100 ? 0 : 2.6);
  h += (1 - inRiver) * 0;
  return { h, lava: WIDE_X > 100 ? 0 : inRiver > 0.35 ? sstep(0.35, 0.65, inRiver) : 0 };
}

// ---------------------------------------------------------------- the zone
const TW: [number, number, number, number, number][] = [   // x, z, radius, height, spire height
  [-17, -128 + 10, 5.2, 62, 46], [17, -128 + 10, 5.2, 62, 46], [0, -128 + 6, 4.4, 52, 62],
  [-37, -128 + 20, 4.4, 40, 11], [37, -128 + 20, 4.4, 46, 34], [-51, -128 + 14, 3.6, 32, 24], [51, -128 + 14, 3.6, 26, 4],
  [-29, -128 - 18, 4, 56, 40], [29, -128 - 18, 4, 56, 40], [-45, -128 - 4, 3.3, 30, 14], [45, -128 - 4, 3.3, 41, 30], [0, -128 - 38, 4.8, 66, 52],
];
let WIDE_X = 58;
let FLAT = false;
/** `wide` lays the slab plaza out to both sides (the looking-down composition); the default keeps the original valley between two ridges. */
export function createHellZone(opts: { wide?: boolean; ring?: [number, number, number, number]; refl?: [number, number, number]; curve?: boolean } = {}): HellZone {
  WIDE_X = opts.wide ? 220 : 58; FLAT = !!opts.curve;
  const scene = new THREE.Scene();
  const disposables: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(o: T): T => { disposables.push(o); return o; };
  const uCam = { value: new THREE.Vector3(0, 9, 46) };
  const uT = { value: 3.2 }, uMove = { value: 0 };
  const uImp = { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] };
  const uFogA = { value: new THREE.Color(0.060, 0.046, 0.050) }, uFogB = { value: new THREE.Color(0.036, 0.030, 0.034) }, uFogD = { value: 0.0046 };
  const uRootInv = { value: new THREE.Matrix4() };
  const shared = { uT, uMove, uCam, uImp, uFogA, uFogB, uFogD, uRootInv };
  const mat = (fs: string, extra: Record<string, { value: unknown }> = {}) => own(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: { ...shared, ...extra } }));

  // --- sky
  const sky = new THREE.Mesh(own(new THREE.SphereGeometry(900, 40, 24)), own(new THREE.ShaderMaterial({ vertexShader: `uniform mat4 uRootInv; varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = (uRootInv * w).xyz; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z = gl_Position.w; }`, fragmentShader: SKY_FS, uniforms: { uT, uCam, uMove, uRootInv }, side: THREE.BackSide, depthWrite: false })));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

  // --- terrain
  const SX = opts.curve ? 1500 : 520, SZ = 420, NX = 230, NZ = 190;
  const tg = new THREE.PlaneGeometry(SX, SZ, NX, NZ); tg.rotateX(-Math.PI / 2); tg.translate(0, 0, -SZ / 2 + 60);
  const pos = tg.attributes.position as THREE.BufferAttribute;
  const lavaA = new Float32Array(pos.count), nearA = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i); const r = heightAt(x, z);
    pos.setY(i, r.h); lavaA[i] = r.lava;
    nearA[i] = Math.exp(-Math.abs(x - riverX(z)) / 9) * sstep(-125, -105, z) * (1 - sstep(-70, -52, z)) * 0.9 + 0.12 * sstep(-190, -120, z) * (1 - sstep(-110, -90, z));
  }
  // lava sits a little lower than its banks: flatten the river surface
  for (let i = 0; i < pos.count; i++) if (lavaA[i] > 0.5) pos.setY(i, -1.2);
  tg.computeVertexNormals();
  tg.setAttribute("aA", new THREE.BufferAttribute(lavaA, 1)); tg.setAttribute("aB", new THREE.BufferAttribute(nearA, 1));
  const slabTex = own(new THREE.DataTexture(new Uint8Array([40, 38, 46, 0]), 1, 1)); slabTex.needsUpdate = true;
  const slabUniform = { value: slabTex as THREE.Texture };
  new THREE.TextureLoader().load(slabUrl, (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; slabUniform.value = t; disposables.push(t); });
  const plateTex = own(new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)); plateTex.needsUpdate = true;
  const plateUniform = { value: plateTex as THREE.Texture };
  new THREE.TextureLoader().load(plateUrl, (t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; plateUniform.value = t; disposables.push(t); });
  const terrain = new THREE.Mesh(own(tg), mat(TERRAIN_FS, { uSlab: slabUniform, uPlazaX: { value: opts.curve ? 900 : opts.wide ? 200 : 62 }, uCur: { value: new THREE.Vector4(opts.curve ? 1 : 0, 0, 0, 0) }, uTow: { value: TW.map((t) => new THREE.Vector4(t[0], t[1], t[2] * 1.3, t[3] + t[4])) }, uRefl: { value: opts.refl ? new THREE.Vector4(opts.refl[0], opts.refl[1], opts.refl[2], 1) : new THREE.Vector4() }, uPlate: plateUniform, uRing: { value: opts.ring ? new THREE.Vector4(opts.ring[0], opts.ring[1], opts.ring[2], opts.ring[3]) : new THREE.Vector4(0, 0, 0, 0) } }));
  const wallTex = own(new THREE.DataTexture(new Uint8Array([40, 40, 44, 255]), 1, 1)); wallTex.needsUpdate = true;
  const wallUniform = { value: wallTex as THREE.Texture };
  new THREE.TextureLoader().load(wallUrl, (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; wallUniform.value = t; disposables.push(t); });
  scene.add(terrain);

  // --- the fortress (one merged mesh: keep, cathedral, towers, buttresses, battlements)
  const gy = PLATEAU.h + 1.5;                                         // plateau top
  const parts: G[] = [];
  const add = (g: G) => parts.push(clean(g));
  const FZ = -128;
  // curtain wall + gate block
  add(place(box(96, 17, 6), 0, gy + 8.5, FZ + 22));
  // stepped buttresses: a deep foot, a narrower shaft and a pinnacle, so the front has real depth and long shadows
  const BUT = [-42, -30, -18, 18, 30, 42];
  for (const bx of BUT) { add(place(box(4.4, 15, 9), bx, gy + 7.5, FZ + 29)); add(place(box(2.8, 11, 5.6), bx, gy + 20.5, FZ + 27.4)); add(place(cone(2.0, 6, 4), bx, gy + 29, FZ + 27.4, Math.PI / 4)); }
  for (let i = 0; i < 44; i++) add(place(box(1.6, 2.2, 1.8), -46 + i * 2.1, gy + 18.1, FZ + 23.8));   // merlons front
  // gatehouse: two piers and a lintel leave a deep open arch; a stepped gable block, a rose window and a tiered roof above
  for (const sx of [-1, 1]) { add(place(box(6, 31, 8), sx * 8, gy + 15.5, FZ + 27)); add(place(cone(3.6, 11, 4), sx * 8, gy + 36.5, FZ + 27, Math.PI / 4)); }
  add(place(box(22, 5, 8), 0, gy + 28.5, FZ + 27));
  add(place(box(16, 8, 8), 0, gy + 35, FZ + 19));
  add(place(cone(6.2, 15, 4), 0, gy + 46.5, FZ + 19, Math.PI / 4));
  // two wide wings flank the gatehouse so the whole front reads as one mass: keeps with pyramid roofs and a second row of merlons
  for (const sx of [-1, 1]) { add(place(box(34, 27, 22), sx * 33, gy + 13.5, FZ + 10)); add(place(cone(13.5, 13, 4), sx * 33, gy + 33.5, FZ + 10, Math.PI / 4)); for (let i = 0; i < 12; i++) add(place(box(1.5, 2.0, 1.6), sx * 33 - 15.5 + i * 2.8, gy + 28.2, FZ + 20.6)); }
  // cathedral behind the wall: nave, transept, steep roofs
  add(place(box(30, 36, 62), 0, gy + 18, FZ - 12));
  add(place(box(64, 28, 20), 0, gy + 14, FZ - 4));
  const gable = new THREE.Shape(); gable.moveTo(-15.5, 0); gable.lineTo(0, 30); gable.lineTo(15.5, 0); gable.lineTo(-15.5, 0);
  const gg = new THREE.ExtrudeGeometry(gable, { depth: 64, bevelEnabled: false }).toNonIndexed();
  add(place(gg, 0, gy + 36, FZ - 44));
  const gable2 = new THREE.Shape(); gable2.moveTo(-11, 0); gable2.lineTo(0, 22); gable2.lineTo(11, 0); gable2.lineTo(-11, 0);
  add(place(new THREE.ExtrudeGeometry(gable2, { depth: 66, bevelEnabled: false }).toNonIndexed(), 0, gy + 28, FZ - 38, Math.PI / 2 * 0, 1, 1, 1));
  // flying buttresses along the nave: a pier outside and a quarter arch leaning on the wall
  const fly = new THREE.TorusGeometry(11.5, .85, 6, 14, Math.PI / 2).toNonIndexed();
  for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) {
    const z = FZ - 36 + k * 11.5;
    add(place(box(2.6, 24, 3.2), sx * 27, gy + 12, z));
    add(place(cone(1.2, 5, 4), sx * 27, gy + 26.5, z, Math.PI / 4));
    add(place(fly, sx * 15.5, gy + 22, z, sx < 0 ? Math.PI : 0, 1, 1, 2.2));
    add(place(fly, sx * 15.5, gy + 12, z, sx < 0 ? Math.PI : 0, .8, .7, 1.6));
  }
  // the great west front: two spire towers and a pointed centre gable
  const wins: { x: number; y: number; z: number; ry: number; s: number }[] = [];
  for (const [x, z, r, h, sp] of TW) {
    add(place(cyl(r * 1.12, r, h, 16), x, gy + h / 2, z));
    add(place(cyl(r * 1.35, r * 1.35, 1.4, 16), x, gy + h - 3, z));                               // corbel ring
    add(place(cyl(r * 1.25, r * 1.25, 2.2, 16), x, gy + h + .6, z));                              // gallery
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; add(place(box(1.3, 2.2, 1.3), x + Math.cos(a) * r * 1.25, gy + h + 2.5, z + Math.sin(a) * r * 1.25, -a)); }
    add(place(cone(r * 1.22, sp, 16), x, gy + h + 1.6 + sp / 2, z));
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; const px = x + Math.cos(a) * r * 1.3, pz = z + Math.sin(a) * r * 1.3; add(place(cyl(.9, .9, 7, 8), px, gy + h + 4.5, pz)); add(place(cone(1.1, 6, 8), px, gy + h + 11, pz)); }
    add(place(cyl(.22, .22, 8, 6), x, gy + h + 1.6 + sp + 3, z));                                // finial
    // buttress fins up the shaft
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; add(place(box(.5, h * .8, 1.1), x + Math.cos(a) * r * 1.02, gy + h * .42, z + Math.sin(a) * r * 1.02, -a)); }
    for (let k = 0; k < 4; k++) wins.push({ x: x + Math.sin((k - 1.5) * .45) * r * 1.0, y: gy + h * (.3 + k * .15), z: z + Math.cos((k - 1.5) * .45) * r * 1.0, ry: (k - 1.5) * .45, s: r / 4.5 });
  }
  const stone = new THREE.Mesh(own(setAndMerge(parts, 0.55, gy)), mat(STONE_FS, { uWall: wallUniform })); scene.add(stone);
  function setAndMerge(ps: G[], a: number, b: number) { const g = mergeGeometries(ps)!; setAttrs(g, a, b); return g; }

  // --- emissive windows, rose window, great door (instanced pointed arches)
  const emitMat = own(new THREE.ShaderMaterial({
    vertexShader: `uniform mat4 uRootInv; attribute float aPh; attribute vec2 aLoc; varying vec2 vLoc; varying float vPh; varying vec3 vW; void main(){ vPh = aPh; vLoc = aLoc; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = (uRootInv * w).xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `precision highp float; varying vec2 vLoc; varying float vPh; varying vec3 vW; uniform float uT; uniform float uMove; uniform vec3 uCam; ${FOG}
      void main(){ float fl = .8 + .2 * sin(uT * 7. * uMove + vPh * 31.) * sin(uT * 3.1 * uMove + vPh * 11.);
        float edge = smoothstep(.0, .13, .5 - abs(vLoc.x)); float depth = mix(1.25, .35, clamp(vLoc.y, 0., 1.)) * (.45 + .55 * edge);
        float mull = 1. - .85 * (1. - smoothstep(.0, .035, abs(vLoc.x))) - .8 * (1. - smoothstep(.0, .03, abs(vLoc.y - .45)));
        vec3 c = mix(vec3(.9, .22, .04), vec3(2.3, .8, .16), depth) * depth * mull * fl * .4; gl_FragColor = vec4(applyFog(c, vW, uCam), 1.); }`,
    uniforms: { uT, uMove, uCam, uFogA, uFogB, uFogD, uRootInv },
  }));
  const winG = arch(1.7, 2.4, 5.2, .4); addLoc(winG, 1.7, 5.2); const instN = wins.length + 14;
  const im = new THREE.InstancedMesh(own(winG), emitMat, instN); const ph = new Float32Array(instN);
  const dummy = new THREE.Object3D(); let ii = 0;
  for (const w of wins) { dummy.position.set(w.x, w.y, w.z); dummy.rotation.set(0, w.ry, 0); dummy.scale.set(w.s, w.s, 1); dummy.updateMatrix(); im.setMatrixAt(ii, dummy.matrix); ph[ii++] = rnd(); }
  for (let k = 0; k < 14; k++) { const x = -42 + k * 6.5, w = k % 2 ? .9 : 1.2; if (BUT.some((b) => Math.abs(b - x) < 3) || Math.abs(x) < 12) continue; dummy.position.set(x, gy + 5, FZ + 25.4); dummy.rotation.set(0, 0, 0); dummy.scale.set(w, w, 1); dummy.updateMatrix(); im.setMatrixAt(ii, dummy.matrix); ph[ii++] = rnd(); }
  im.count = ii; winG.setAttribute("aPh", new THREE.InstancedBufferAttribute(ph, 1)); im.frustumCulled = false; scene.add(im);
  // the great door: a tall arch glowing from inside, and a rose window on the cathedral front
  const door = new THREE.Mesh(own(arch(8, 11, 22, 1)), emitMat.clone()); own(door.material as THREE.Material);
  door.geometry.setAttribute("aPh", new THREE.BufferAttribute(new Float32Array(door.geometry.attributes.position.count).fill(.5), 1));
  addLoc(door.geometry, 8, 22);
  (door.material as THREE.ShaderMaterial).vertexShader = `uniform mat4 uRootInv; attribute float aPh; attribute vec2 aLoc; varying vec2 vLoc; varying float vPh; varying vec3 vW; void main(){ vPh = aPh; vLoc = aLoc; vec4 w = modelMatrix * vec4(position, 1.); vW = (uRootInv * w).xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
  (door.material as THREE.ShaderMaterial).fragmentShader = emitMat.fragmentShader.replace("* fl * .4;", "* fl * 1.1;"); (door.material as THREE.ShaderMaterial).needsUpdate = true;
  door.position.set(0, gy - 1, FZ + 25.2); scene.add(door);
  const rose = new THREE.Mesh(own(new THREE.CircleGeometry(3.1, 40)), door.material as THREE.Material); rose.position.set(0, gy + 35, FZ + 23.2);
  const roseG = rose.geometry; addLoc(roseG, 6.2, 6.2); roseG.setAttribute("aPh", new THREE.BufferAttribute(new Float32Array(roseG.attributes.position.count).fill(.2), 1)); scene.add(rose);

  // --- chains across the sky: real links (alternate quarter turns), hung from the great towers out to the cliffs
  const ch: G[] = [];
  const link = new THREE.TorusGeometry(1.5, .5, 5, 8).toNonIndexed(); link.scale(.8, 1.2, .8);
  const tops = TW.filter((t) => t[3] > 58).map((t) => new THREE.Vector3(t[0], gy + t[3] + 8, t[1]));
  const q = new THREE.Quaternion(), qa = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), Mx = new THREE.Matrix4();
  for (const t of tops) for (const sd of [-1, 1]) {
    const b = new THREE.Vector3(sd * (150 + rnd() * 40), t.y + 28 + rnd() * 20, t.z + 20), sag = 26 + rnd() * 18;
    const at = (u: number) => { const p = t.clone().lerp(b, u); p.y -= Math.sin(Math.PI * u) * sag; return p; };
    const N = Math.round(t.distanceTo(b) / 2.2);
    for (let i = 0; i < N; i++) {
      const p = at(i / N), tg = at((i + .5) / N).sub(p).normalize();
      q.setFromUnitVectors(up, tg); qa.setFromAxisAngle(up, (i % 2) * Math.PI / 2); q.multiply(qa);
      Mx.compose(p, q, new THREE.Vector3(1, 1, 1)); const g = link.clone(); g.applyMatrix4(Mx); ch.push(clean(g));
    }
  }
  const chainMesh = new THREE.Mesh(own((() => { const g = mergeGeometries(ch)!; setAttrs(g, .1, 0); return g; })()), mat(METAL_FS)); chainMesh.frustumCulled = false; scene.add(chainMesh);

  // --- smoke banks
  const smokeUniforms: THREE.ShaderMaterial[] = [];
  const smokeQuads: THREE.Mesh[] = [];
  const smokeDefs: [number, number, number, number, number, number, number][] = [[-60, 14, 300, 46, .55, .9, 0], [-110, 22, 360, 60, .75, 1.0, .25], [-165, 30, 420, 76, .6, 1.1, .6], [-230, 38, 520, 100, .7, 1.0, .9], [-20, 6, 220, 22, .45, .8, 0], [-190, 62, 540, 150, .6, .7, .8], [-150, 12, 220, 34, .55, 1.0, .55], [-85, 44, 300, 110, .42, .6, .35]];
  smokeDefs.forEach(([z, y, w, h, den, lift, lit], i) => {
    const m = own(new THREE.ShaderMaterial({ vertexShader: SMOKE_VS, fragmentShader: SMOKE_FS, transparent: true, depthWrite: false, uniforms: { uT, uCam, uMove, uRootInv, uSeed: { value: i + 1 }, uDensity: { value: den }, uLift: { value: lift }, uLit: { value: lit } } }));
    smokeUniforms.push(m);
    const q = new THREE.Mesh(own(new THREE.PlaneGeometry(w, h)), m); q.position.set(0, y + h / 2 - 4, z); q.renderOrder = 2 + i; q.frustumCulled = false; scene.add(q); smokeQuads.push(q);
  });

  // --- the glow of the lava at the foot of the crag: a wide additive band that lights the haze and the underside of the walls
  const glow = new THREE.Mesh(own(new THREE.PlaneGeometry(330, 40)), own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT, uMove },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uT; uniform float uMove; ${NOISE}
      void main(){ float n = fbm(vec2(vUv.x * 9., uT * .08 * uMove)); float a = exp(-pow((vUv.y - .12) / .15, 2.)) * smoothstep(0., .08, vUv.y) * smoothstep(0., .12, vUv.x) * (1. - smoothstep(.88, 1., vUv.x)) * (.55 + .7 * n);
        gl_FragColor = vec4(vec3(1.1, .34, .07) * a * .32, 1.); }` })));
  glow.position.set(0, 14, -190); glow.renderOrder = 6; glow.frustumCulled = false; scene.add(glow);

  // --- embers
  const EN = 360, ep = new Float32Array(EN * 3), es = new Float32Array(EN * 4);
  for (let i = 0; i < EN; i++) {
    const near = rnd() < .55; ep[i * 3] = (rnd() - .5) * (near ? 150 : 220); ep[i * 3 + 1] = near ? .4 : 3 + rnd() * 6; ep[i * 3 + 2] = near ? 24 - rnd() * 52 : -40 - rnd() * 130;
    es[i * 4] = rnd(); es[i * 4 + 1] = rnd(); es[i * 4 + 2] = rnd(); es[i * 4 + 3] = rnd();
  }
  const eg = new THREE.BufferGeometry(); eg.setAttribute("position", new THREE.BufferAttribute(ep, 3)); eg.setAttribute("aSeed", new THREE.BufferAttribute(es, 4));
  const embers = new THREE.Points(own(eg), own(new THREE.ShaderMaterial({ vertexShader: EMBER_VS, fragmentShader: EMBER_FS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { uT, uMove, uPx: { value: 1.2 } } })));
  embers.frustumCulled = false; embers.renderOrder = 8; scene.add(embers);

  // --- time, level, impacts
  let lastT = 3.2; const imps: { x: number; z: number; age: number; s: number }[] = [];
// the forecourt mode shows only the floor and the embers; the castle valley is drawn by a second zone behind it
  if (opts.curve) scene.children.forEach((o) => { if (o !== terrain && o !== embers) o.visible = false; });
    const api: HellZone = {
    scene,
    update(t, dt, level, cam) {
      scene.updateMatrixWorld(); uRootInv.value.copy(scene.matrixWorld).invert();
      if (cam) uCam.value.copy(cam);
      uMove.value = level >= 2 ? 1 : 0; uT.value = level >= 2 ? t : 3.2; lastT = t;
      for (const i of imps) i.age += dt * 0.9;
      while (imps.length && imps[0].age > 3.2) imps.shift();
      const list = uImp.value;
      for (let k = 0; k < 4; k++) { const i = imps[imps.length - 1 - k]; list[k].set(i ? i.x : 0, i ? i.z : 0, i ? i.age : 9, level >= 3 && i ? i.s : 0); }
    },
    impact(x, z, strength) { imps.push({ x, z, age: 0, s: Math.min(1.4, .35 + strength * .06) }); if (imps.length > 8) imps.shift(); },
    detail(smoke, em) {
      // the faint banks go first: the two nearest and the farthest stay
      const keep = Math.max(2, Math.round(smokeQuads.length * smoke)), order = [0, 4, 3, 1, 2];
      smokeQuads.forEach((q, i) => { q.visible = order.indexOf(i) < keep; });
      embers.geometry.setDrawRange(0, Math.max(40, Math.round(EN * em)));
    },
    dispose() { disposables.forEach((d) => d.dispose()); },
    stats() { let d = 0, t = 0; scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh || (o as THREE.Points).isPoints) { d++; const g = m.geometry; t += g.index ? g.index.count / 3 : g.attributes.position.count / ((o as THREE.Points).isPoints ? 1 : 3); } }); return { draws: d, triangles: Math.round(t) }; },
  };
  void lastT;
  return api;
}
