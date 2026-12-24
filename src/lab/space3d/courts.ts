import * as THREE from "three";
import { DICE_GLSL } from "./base/composite";
import { trayDie } from "./tray";
import heavenPcLit from "./assets/courts/heaven_pc_lit.webp";
import heavenPcAux from "./assets/courts/heaven_pc_aux.webp";
import heavenPcShade from "./assets/courts/heaven_pc_shade.webp";
import heavenPcAngel from "./assets/courts/heaven_pc_angel.webp";
import heavenMidLit from "./assets/courts/heaven_mid_lit.webp";
import heavenMidAux from "./assets/courts/heaven_mid_aux.webp";
import heavenMidShade from "./assets/courts/heaven_mid_shade.webp";
import heavenMidAngel from "./assets/courts/heaven_mid_angel.webp";
import heavenPhLit from "./assets/courts/heaven_ph_lit.webp";
import heavenPhAux from "./assets/courts/heaven_ph_aux.webp";
import heavenPhShade from "./assets/courts/heaven_ph_shade.webp";
import heavenPhAngel from "./assets/courts/heaven_ph_angel.webp";
import clouds from "./assets/courts/clouds.webp";

/**
 * SPACE-3D-1 (lab only): the marble court of a temple in the sky, a candidate for the heaven board that was not chosen (12-24) and is kept for comparison. The two chosen
 * boards, the lying door and the keep over the lava, are on the game's own engine: src/play/nextgfx/scenes/courts.
 *
 * The building is baked in Blender from the game camera (scripts/art3d/celestial/heaven_court.py) in separate lights, each of them alone, plus masks:
 *   lit  sun and sky, alpha = where the open sky shows
 *   angel  the angels alone, so they can move over the court and the clouds behind them
 *   aux  gate light
 *   shade  the blurred outline of all that stands above the clouds, a thumbnail
 * The clouds are one seamless tile (cloud_tile.py) laid over itself at two depths; its channels hold sunlight, skylight, height and opacity.
 * Everything that moves is computed live over them: clouds and their shadows, the breathing light of the gate, the angels' wings and robes.
 */
type Shape = "pc" | "mid" | "phone";
type Bake = { lit: string; aux: string; shade: string; angel: string };
const BAKES: Record<Shape, Bake> = { pc: { lit: heavenPcLit, aux: heavenPcAux, shade: heavenPcShade, angel: heavenPcAngel }, mid: { lit: heavenMidLit, aux: heavenMidAux, shade: heavenMidShade, angel: heavenMidAngel }, phone: { lit: heavenPhLit, aux: heavenPhAux, shade: heavenPhShade, angel: heavenPhAngel } };
/** The trays the pictures were laid out for: aspect of the picture and tray height in dice. */
const SHAPES: Record<Shape, { aspect: number; th: number }> = { pc: { aspect: 1920 / 600, th: 300 / 52 }, mid: { aspect: 1280 / 760, th: 650 / 112 }, phone: { aspect: 720 / 760, th: 380 / 58 } };
const TILT = 18;
/** Centre (z) and radius of the emblem on the floor, as in the Blender scene. */
const EMBLEM: Record<Shape, [number, number]> = { pc: [-0.75, 1.9], mid: [-1.35, 1.75], phone: [-1.35, 1.75] };
export type CourtLook = { gain: number; gate: number; sky: number };
const LOOK: CourtLook = { gain: 0.52, gate: 0.58, sky: 0.8 };

const f = (n: number) => n.toFixed(5);
const v3 = (v: THREE.Vector3) => `vec3(${f(v.x)}, ${f(v.y)}, ${f(v.z)})`;

/** Contact line plus the shadow a low key light throws: the die's outline drawn out along the light's way over the floor. */
const floorGlsl = (dir: [number, number], tint: string, k: number, glow: string, wave: string, seam = "") => DICE_GLSL + /* glsl */ `
float thrown(vec2 p){ float s = 1.;
  for (int i = 0; i < 6; i++){ vec4 d = uDice[i]; if (d.z > 8.) continue; vec2 o = p - d.xy; if (dot(o, o) > 12.) continue; vec2 L = vec2(${f(dir[0])}, ${f(dir[1])}); float up = d.z;
    float e = 9.; for (int j = 0; j < 4; j++) e = min(e, dieEdge(o - L * (up + float(j) * .26), uAxA[i], uAxB[i]) - .01 * float(j));
    float far = clamp(dot(o, normalize(L)) * .5, 0., 1.), w = .035 + .10 * far + up * .3; s *= 1. - ${f(k)} / (1. + up * 1.2) * (1. - smoothstep(-w, w, e));
    float g = dieEdge(o, uAxA[i], uAxB[i]); s *= 1. - .62 * (1. - smoothstep(-.02, .10, g)) * max(0., 1. - up * 2.5); } return s; }
vec3 shadeFloor(vec2 p){
  vec3 rp = ripple(p); float ground = clamp(texture2D(uTex, clamp(vUv, .001, .999)).a, 0., 1.);
  vec3 s = scene(vUv + rp.xy * .012 * ground); float sh = thrown(p);
  s *= mix(vec3(1.), mix(${tint}, vec3(1.), sh), ground);
  ${seam}
  return s + (diceGlow(p, ${glow}) * .5 + rp.z * ${wave}) * ground;
}`;
const HEAVEN_FLOOR = floorGlsl([0.32, 0.66], "vec3(.27, .27, .50)", 0.62, "vec3(1.2, .85, .45)", "vec3(1.3, .95, .5)",
    "for (int i = 0; i < 6; i++){ vec4 d = uDice[i]; if (d.z > .6) continue; float g = dieEdge(p - d.xy, uAxA[i], uAxB[i]); s *= mix(vec3(1.), vec3(.12, .092, .085), (1. - smoothstep(.015, .10, g)) * ground * (1. - d.z / .6)); }");
const COMMON = /* glsl */ `
float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), u = fract(p); u = u*u*(3.-2.*u); return mix(mix(hh(i), hh(i+vec2(1,0)), u.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * vn(p); p = p * 2.03 + 11.; a *= .5; } return s; }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }`;

/** Where the angels fly, as in heaven_court.py: shoulders (x, y, z), turn, scale. */
type Angel = { at: [number, number, number]; turn: number; scale: number };
const ANGELS: Record<Shape, Angel[]> = {
  pc: [{ at: [-7.46, 0.85, 0.42], turn: -0.1, scale: 0.71 }, { at: [7.52, 0.95, 0.26], turn: 0.14, scale: 0.74 }],
  mid: [{ at: [0, 0.75, 1.96], turn: 0.1, scale: 0.69 }], phone: [{ at: [0, 0.75, 2.16], turn: 0.1, scale: 0.76 }],
};

/** The angels move on their own layer. */
const WINGS = /* glsl */ `
// How far a point of an angel has moved. l: its place on the figure, x to the side and y toward the feet, 0 between the shoulders; t: the beat.
vec2 sway(vec2 l, float t){
  float ax = abs(l.x), sx = l.x < 0. ? -1. : 1., wing = smoothstep(.16, .75, ax) * (1. - smoothstep(.45, .95, l.y - .25 * ax)); vec2 d = vec2(0.), r = vec2(ax - .16, l.y);
  float turn = .078 * sin(t - ax * .62) + .018 * sin(t * 2. - ax * 1.4); d += vec2(sx * r.y, -r.x) * turn * wing; d.x -= sx * r.x * .030 * cos(t - ax * .62) * wing;   // the wings beat from the shoulder, the tips follow late
  float hair = smoothstep(-.60, -.05, l.y) * (1. - smoothstep(.25, .50, l.y)) * (1. - smoothstep(.12, .34, ax)); d.x += .045 * sin(t * 1.3 - l.y * 4. - .8) * hair;
  float robe = smoothstep(.75, 2.7, l.y) * (1. - wing), side = smoothstep(.45, 1.3, ax) * smoothstep(.6, 1.1, l.y);
  d += vec2(.20 * sin(t * .9 - l.y * 1.5 - .5), .07 * sin(t * 1.1 - l.x * 2.2)) * robe + vec2(.035, .015) * sin(l.y * 6.5 + l.x * 2. - t * 2.3) * robe + vec2(.09, .06) * sin(t * 1.25 - l.y * 2.2) * side;   // robe, sash and hem trail behind
  d.y += .045 * sin(t - 1.2); return d; }
vec4 angels(vec2 uv){ vec4 c = vec4(0.);
  for (int i = 0; i < NA; i++){ vec2 q = uv - uAt[i].xy, l = vec2(dot(uInv[i].xy, q), dot(uInv[i].zw, q)); if (abs(l.x) > 4.6 || abs(l.y) > 4.4) continue;
    vec2 d = sway(l, uT * 1.75 + float(i) * 1.9); d = sway(l - d, uT * 1.75 + float(i) * 1.9); vec2 w = uv - uFwd[i].xy * d.x - uFwd[i].zw * d.y; c = w.y < .001 ? vec4(0.) : texture2D(uAngel, w); }
  return c; }`;

/** Heaven: the finished picture from its lights. G: place on the floor, S: place on the cloud sea far below. */
const HEAVEN = /* glsl */ `
${WINGS}
}
vec3 puff(vec4 t, vec3 warm, vec3 cool){ float s = smoothstep(.30, .84, t.r); return cool * (.30 + .85 * t.g) * (.75 + .5 * t.b) + warm * s * (.80 + .35 * t.b); }
vec3 court(vec2 uv, vec2 G, vec2 S, out float ground){
  vec4 key = texture2D(uLit, uv); ground = key.a; vec3 lit = lin(key.rgb) * GAIN;
  float cs = smoothstep(.40, .64, fbm(G * .20 + vec2(uT * .34, uT * .12))); lit *= mix(vec3(1.08, 1.05, 1.), vec3(.62, .60, .78), cs * .80);   // the shadows of clouds pass over the court
  // the gate's light: breathes, and broad rays turn slowly through it
  float breath = 1. + .20 * sin(uT * 1.25) + .07 * sin(uT * 2.9 + 1.) + uE * .8; vec2 D = G - vec2(0., -13.); float an = D.x / D.y; float ray = vn(vec2(an * 13. + uT * .22, 1.)) * .6 + vn(vec2(an * 31. - uT * .30, 7.)) * .4;
  float gate = pow(texture2D(uAux, uv).r, 2.2); lit += lit / max(max(lit.r, lit.g), .25) * gate * vec3(1.18, .70, .27) * GATE * breath * (.62 + .85 * smoothstep(.25, .8, ray));
  
  // the sky: two decks of cumulus drift at their own pace over the deep blue, the upper one shading the lower
  vec2 cu = (vec2(vn(S * .22 + uT * .13), vn(S * .22 + 9. - uT * .11)) - .5) * .020, un = S / 25. + vec2(uT * .034, uT * .010) + cu, uf = S / 17. + vec2(uT * .017 + .37, uT * .004 + .21) - cu * .6;
  vec4 hi = texture2D(uClouds, un), lo = texture2D(uClouds, uf); float under = texture2D(uClouds, un + vec2(-.028, -.036)).a;
  float veil = smoothstep(.03, .42, texture2D(uShade, uv).r); hi.a *= 1. - .80 * veil; lo.a *= 1. - .45 * veil;   // the clouds thin out behind whatever flies, so white wings stand on deep sky
  vec3 deep = mix(vec3(.040, .075, .27), vec3(.17, .15, .33), smoothstep(.30, .75, fbm(S * .07 + 3. + uT * .02)));
  vec3 far = mix(deep, puff(lo, vec3(.56, .33, .17), vec3(.19, .17, .37)), lo.a * .72) * (1. - .42 * under);
  vec3 sky = mix(far, puff(hi, vec3(1.50, .88, .30), vec3(.25, .165, .33)), hi.a);
  sky *= SKY * mix(vec3(1.), vec3(.42, .36, .56), smoothstep(.05, .90, texture2D(uShade, uv + vec2(-.030, .075)).r));   // whatever flies above throws a soft shadow far down on them
  vec3 c = mix(sky, lit, key.a);
  // shafts of sun between the clouds sweep slowly over court and sky
  float sx = G.x * .86 - G.y * .50, sh = pow(vn(vec2(sx * .55 - uT * .30, 2.)) * .65 + vn(vec2(sx * 1.5 - uT * .42, 5.)) * .35, 3.); c += c * vec3(1.25, .82, .38) * sh * 2.0 * (1. - cs * .7) + vec3(1., .66, .30) * sh * .10;
  vec4 fig = angels(uv); ground *= 1. - fig.a; c = mix(c, lin(fig.rgb) * GAIN * 1.40 * mix(vec3(1.), vec3(1.25, 1.10, .85), sh * 1.6 + uE * .3), fig.a);
  c += vec3(1., .66, .32) * .075 * smoothstep(.42, .85, vn(vec2(an * 6. + uT * .10, 3.))) * smoothstep(1.1, -.2, 1. - uv.y);   // air lit by the gate
  return max(c, 0.);
}`;

export function createCourt(w: number, h: number, dpr = 1, tweak: Partial<CourtLook> = {}) {
  const L = { ...LOOK, ...tweak }, size = trayDie(w, h), W = w / size, H = h / size, ratio = w / h;
  const shape: Shape = ratio > 2.1 ? "pc" : ratio > 1.15 ? "mid" : "phone", bake = BAKES[shape], { aspect, th } = SHAPES[shape], [ez, er] = EMBLEM[shape];
  const D = 1 + th / 2 / Math.tan(Math.PI / 15), tilt = (TILT * Math.PI) / 180;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 400);
  cam.position.set(0, D * Math.cos(tilt), D * Math.sin(tilt)); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  const e = cam.matrixWorld.elements, right = new THREE.Vector3(e[0], e[1], e[2]), up = new THREE.Vector3(e[4], e[5], e[6]), fwd = new THREE.Vector3(-e[8], -e[9], -e[10]);
  const figures = ANGELS[shape];
  const textures: THREE.Texture[] = []; let loaded = 0;
  const ld = (url: string, tile = false) => { const t = new THREE.TextureLoader().load(url, () => { loaded++; }); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = tile; t.minFilter = tile ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping; textures.push(t); return { value: t }; };
  const uT = { value: 3.2 }, uE = { value: 0 };
  // each angel's own axes as they lie in the picture: uFwd leads from the figure to the picture, uInv back
  const bc = new THREE.PerspectiveCamera(24, aspect, 0.1, 400); bc.position.copy(cam.position); bc.quaternion.copy(cam.quaternion); bc.updateMatrixWorld();
  const spot = ({ at: [x, y, z], turn, scale }: Angel, a: number, b: number) => { const c = Math.cos(turn) * scale, s = Math.sin(turn) * scale, p = new THREE.Vector3(x + a * c + b * s, y, z - a * s + b * c).project(bc); return new THREE.Vector2(p.x / 2 + 0.5, p.y / 2 + 0.5); };
  const axes = figures.map((g) => { const o = spot(g, 0, 0), i = spot(g, 1, 0).sub(o), j = spot(g, 0, 1).sub(o), k = i.x * j.y - i.y * j.x; return { o, fwd: new THREE.Vector4(i.x, i.y, j.x, j.y), inv: new THREE.Vector4(j.y / k, -j.x / k, -i.y / k, i.x / k) }; });
  const frames = { uAt: { value: axes.map((q) => q.o) }, uFwd: { value: axes.map((q) => q.fwd) }, uInv: { value: axes.map((q) => q.inv) } };
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: { uLit: ld(bake.lit), uAux: ld(bake.aux), uShade: ld(bake.shade), uAngel: ld(bake.angel), ...frames, uClouds: ld(clouds, true), uT, uE },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D uLit, uAux, uShade; uniform float uT, uE; uniform sampler2D uClouds, uAngel; const int NA = ${figures.length}; uniform vec2 uAt[NA]; uniform vec4 uInv[NA], uFwd[NA];
      const float TA = ${f(aspect)}, VA = ${f(ratio)}, TF = ${f(Math.tan(Math.PI / 15))}, GAIN = ${f(L.gain)}, GATE = ${f(L.gate)}, SKY = ${f(L.sky)}, EZ = ${f(ez)}, ER = ${f(er)}, DEEP = -20.;
      ${COMMON}${HEAVEN}
      void main(){
        vec2 uv = VA <= TA ? vec2(.5 + (vUv.x - .5) * VA / TA, vUv.y) : vec2(vUv.x, 1. - (1. - vUv.y) * TA / VA);   // cover: the tray shows the middle of the picture; a wider tray loses some of the lower edge
        vec2 nd = uv * 2. - 1.; vec3 ray = ${v3(fwd)} + nd.x * TF * TA * ${v3(right)} + nd.y * TF * ${v3(up)}, C = ${v3(cam.position)};
        vec2 G = (C + ray * (-C.y / ray.y)).xz, S = (C + ray * ((DEEP - C.y) / ray.y)).xz; float ground; vec3 c = court(uv, G, S, ground); gl_FragColor = vec4(c, ground); }`,
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); plate.frustumCulled = false; plate.renderOrder = -10; scene.add(plate);
  return {
    scene, camera: cam, floor: HEAVEN_FLOOR, exposure: 1, bloom: 0.16, W, H, size, w, h,
    /** True once every baked texture has arrived. */
    ready: () => loaded === textures.length,
    /** t stands still at Lv.1; at Lv.3 a landing die (energy) makes the gate flare. */
    prepare(_r: THREE.WebGLRenderer, t: number, _dt: number, lv: 1 | 2 | 3, energy: number) { uT.value = t; uE.value = lv >= 3 ? energy : 0; },
    dispose() { mat.dispose(); plate.geometry.dispose(); textures.forEach((x) => x.dispose()); },
  };
}
export type Court = ReturnType<typeof createCourt>;
