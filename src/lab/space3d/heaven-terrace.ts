import * as THREE from "three";
import { DICE_GLSL } from "./base/composite";
import { trayDie } from "./tray";
import wideLit from "./assets/heaven/pc_lit.webp";
import wideDoor from "./assets/heaven/pc_door.webp";
import wideDeep from "./assets/heaven/pc_deep.webp";
import wideSea from "./assets/heaven/pc_sea.webp";
import midLit from "./assets/heaven/mid_lit.webp";
import midDoor from "./assets/heaven/mid_door.webp";
import midDeep from "./assets/heaven/mid_deep.webp";
import midSea from "./assets/heaven/mid_sea.webp";
import phLit from "./assets/heaven/ph_lit.webp";
import phDoor from "./assets/heaven/ph_door.webp";
import phDeep from "./assets/heaven/ph_deep.webp";
import phSea from "./assets/heaven/ph_sea.webp";

/**
 * Heaven, second candidate (SPACE-3D-1; lab only): a round door of light lying in a marble terrace, two wings of carved feathers, a broken rim over a sea of clouds.
 * Terrace and clouds are baked in Blender from the game camera (scripts/art3d/celestial/heaven_floor.py, heaven_clouds.py) in separate passes; everything that moves is computed live over them:
 * the clouds drift, their shadows cross the marble, mist laps at the rim, the door breathes and a gleam runs round its rays, gold motes rise.
 */
type Bake = { lit: string; door: string; deep: string; sea: string; aspect: number };
const BAKES: Record<"wide" | "mid" | "phone", Bake> = {
  wide: { lit: wideLit, door: wideDoor, deep: wideDeep, sea: wideSea, aspect: 1920 / 600 },
  mid: { lit: midLit, door: midDoor, deep: midDeep, sea: midSea, aspect: 1280 / 760 },
  phone: { lit: phLit, door: phDoor, deep: phDeep, sea: phSea, aspect: 720 / 760 },
};
/** The cameras the pictures were baked from; r, dz: radius and place of the door. */
const LOOK = {
  pc: { fov: 40, at: [0, 17, 8], to: [0, 0, -5], r: 6.2, dz: -9.5, gain: .72, door: .12, sea: .80 },
  phone: { fov: 68, at: [0, 22, 10], to: [0, 0, -6], r: 6.8, dz: -14, gain: .72, door: .12, sea: .80 },
};
export type HeavenLook = (typeof LOOK)["pc"];
const FLOOR = DICE_GLSL + /* glsl */ `
vec3 shadeFloor(vec2 p){
  vec3 rp = ripple(p); float ground = clamp(texture2D(uTex, clamp(vUv, .001, .999)).a, 0., 1.);
  vec3 s = scene(vUv + rp.xy * .012 * ground);
  float sh = pow(diceShadow(p), 1.25);                                                   // on sunlit marble a shadow is filled by the sky, so it goes blue and not black
  s *= mix(vec3(1.), mix(vec3(.20, .24, .36), vec3(1.), sh), ground);
  return s + (diceGlow(p, vec3(1.2, .85, .45)) * .5 + rp.z * vec3(1.3, .95, .5)) * ground;
}`;

export function createHeavenTerrace(kind: "pc" | "phone", w = kind === "pc" ? 960 : 360, h = kind === "pc" ? 300 : 380, dpr = 1, tweak: Partial<HeavenLook> = {}) {
  const L = { ...LOOK[kind], ...tweak }, size = trayDie(w, h), W = w / size, H = h / size;
  const bake = kind === "phone" ? BAKES.phone : w / h > BAKES.mid.aspect ? BAKES.wide : BAKES.mid;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(L.fov, w / h, .1, 400);
  cam.position.fromArray(L.at); cam.lookAt(L.to[0], L.to[1], L.to[2]); cam.updateMatrixWorld();
  const f = (n: number) => n.toFixed(5), v3 = (v: THREE.Vector3) => `vec3(${f(v.x)}, ${f(v.y)}, ${f(v.z)})`;
  const e = cam.matrixWorld.elements, right = new THREE.Vector3(e[0], e[1], e[2]), up = new THREE.Vector3(e[4], e[5], e[6]), fwd = new THREE.Vector3(-e[8], -e[9], -e[10]);
  const textures: THREE.Texture[] = []; let loaded = 0;
  const ld = (url: string) => { const t = new THREE.TextureLoader().load(url, () => { loaded++; }); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; textures.push(t); return { value: t }; };
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: { uLit: ld(bake.lit), uDoor: ld(bake.door), uDeep: ld(bake.deep), uSea: ld(bake.sea), uT: { value: 3.2 }, uE: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D uLit, uDoor, uDeep, uSea; uniform float uT, uE;
      const float TA = ${f(bake.aspect)}, VA = ${f(w / h)}, TF = ${f(Math.tan((L.fov * Math.PI) / 360))};
      float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), u = fract(p); u = u*u*(3.-2.*u); return mix(mix(hh(i), hh(i+vec2(1,0)), u.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), u.x), u.y); }
      float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * vn(p); p = p * 2.03 + 11.; a *= .5; } return s; }
      vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
      void main(){
        vec2 uv = VA <= TA ? vec2(.5 + (vUv.x - .5) * VA / TA, vUv.y) : vec2(vUv.x, 1. - (1. - vUv.y) * TA / VA);      // cover, as for hell: one picture for every tray shape
        vec2 nd = uv * 2. - 1.; vec3 ray = ${v3(fwd)} + nd.x * TF * TA * ${v3(right)} + nd.y * TF * ${v3(up)}, C = ${v3(cam.position)};
        vec2 G = (C + ray * ((.3 - C.y) / ray.y)).xz, S = (C + ray * ((-8. - C.y) / ray.y)).xz;                           // the point on the terrace, the point on the cloud sea
        vec2 dv = G - vec2(0., ${f(L.dz)}); float dr = length(dv) / ${f(L.r)}, da = atan(dv.y, dv.x), face = 1. - smoothstep(.97, 1., dr);
        // the feathers breathe: a slow wave runs outward along each wing and lifts the tips a little, a gold gleam rides on it
        vec3 dm = texture2D(uDeep, uv).rgb; float wph = uT * 1.1 - dr * 2.1, lift = sin(wph + dm.b * .8) * dm.b * dm.g; vec2 luv = uv + vec2(sign(uv.x - .5) * -.35 / TA, 1.) * lift * .0042;
        float deep = dm.r;
        vec4 key = texture2D(uLit, luv); vec3 lit = lin(key.rgb) * ${f(L.gain)}, door = lin(texture2D(uDoor, uv).rgb);
        // the shadows of high clouds cross the marble
        float shade = smoothstep(.42, .72, fbm(G * .11 + vec2(uT * .16, uT * .05))); lit *= mix(vec3(1.), vec3(.66, .73, .87), shade * .8);
        // the door breathes; a gleam goes round its rays
        float gl = pow(.5 + .5 * sin(wph * .5 + 1.2), 14.); lit *= 1. + vec3(.55, .34, .06) * gl * dm.g * (.25 + dm.b) * (1. + uE); lit *= 1. + .10 * lift;
        float breath = 1. + .16 * sin(uT * .9) + uE * .9, sweep = pow(.5 + .5 * cos(da * 2. - uT * .55), 9.) * smoothstep(.15, .5, dr);
        lit += door * ${f(L.door)} * breath * (1. + face * sweep * .5);
        lit += face * lit * vec3(1., .8, .5) * .28 * sweep;
        // light pours out of the door over the terrace in slowly turning rays, warm near the frame and gone before the rim
        vec2 dd = dv / max(length(dv), .01), d2 = dd * mat2(cos(uT * .05), sin(uT * .05), -sin(uT * .05), cos(uT * .05)); float ry = vn(d2 * 5.5 + 20.) * .6 + vn(dd * 13. + 40. - uT * .12) * .4, out_ = smoothstep(.97, 1.03, dr) * exp(-max(dr - 1., 0.) * 1.9);
        lit += (lit * 1.5 + .05) * vec3(1., .70, .30) * out_ * (.22 + 1.5 * smoothstep(.42, .75, ry)) * .62 * breath;
        lit = mix(lit, lit * vec3(1.14, .89, .62), face * smoothstep(.35, 1., dr) * .75);                                  // the face deepens to gold toward its frame
        // the cloud sea sways slowly and its edges churn
        vec2 su = .5 + (uv - .5) / 1.12; vec2 wv = vec2(fbm(S * .22 + uT * .06), fbm(S * .22 + 9. - uT * .05)) - .5;
        su += vec2(.034 * sin(uT * .11), .008 * sin(uT * .043)) + wv * vec2(1. / TA, 1.) * .035;
        vec3 sea = lin(texture2D(uSea, su).rgb); float sl = dot(sea, vec3(.33)); sea = sea * mix(vec3(.80, .96, 1.22), vec3(1.10, 1.02, .92), smoothstep(.10, .62, sl)) * ${f(L.sea)};
        // mist: streams over the sea and laps at the foot of the rim
        float m = fbm(S * vec2(.16, .30) + vec2(uT * .26, 0.) + wv * 1.4); vec3 mist = mix(vec3(.62, .74, .95), vec3(1.05, .98, .88), smoothstep(.35, .7, m));
        sea = mix(sea, mist, smoothstep(.45, .80, m) * .45);
        float veil = clamp(deep * (.45 + 1.7 * (m - .3)), 0., .9); sea = mix(sea, mist, deep * .35 * key.a);     // the deeper the rock hangs, the more of it is lost in the sea of clouds
        vec3 c = mix(sea, lit, key.a * (1. - veil));
        // a broad shaft of sun from the upper left
        float sx = uv.x * TA + (1. - uv.y) * -.55; c += vec3(1., .86, .6) * .05 * smoothstep(.45, .8, vn(vec2(sx * 2.3 + uT * .05, 3.))) * smoothstep(-.1, .9, uv.y);
        float cl = dot(c, vec3(.3, .55, .15)); c *= mix(vec3(.84, .74, 1.02), vec3(1.16, .90, .60), smoothstep(.06, .50, cl));       // evening: gold where the sun lies, violet in the shade
        gl_FragColor = vec4(max(c, 0.), key.a * (1. - deep)); }`,
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); plate.frustumCulled = false; plate.renderOrder = -10; scene.add(plate);
  // motes of gold light rising from the door
  const N = kind === "phone" ? 46 : 70, seeds = new Float32Array(N * 4); let rs = 7; const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647; for (let i = 0; i < seeds.length; i++) seeds[i] = rnd();
  const mg = new THREE.BufferGeometry(); mg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3)); mg.setAttribute("seed", new THREE.BufferAttribute(seeds, 4));
  const mm = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: mat.uniforms.uT, uE: mat.uniforms.uE, uPx: { value: (h * dpr) / 300 } },
    vertexShader: `attribute vec4 seed; uniform float uT, uE, uPx; varying float vA; void main(){ float k = fract(seed.x + uT * (.045 + .05 * seed.y)); float a = seed.z * 6.283 + sin(uT * .3 + seed.w * 6.) * .3, r = ${f(L.r)} * (.25 + 1.1 * seed.w) * (1. + .35 * k);
      vec3 p = vec3(cos(a) * r, .4 + k * 6., ${f(L.dz)} + sin(a) * r); vA = smoothstep(0., .15, k) * smoothstep(1., .5, k) * (.55 + .45 * sin(uT * (1.5 + 2. * seed.y) + seed.x * 40.)) * (1. + uE * 2.); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); gl_PointSize = uPx * (2.4 + 3.4 * seed.y); }`,
    fragmentShader: "precision mediump float; varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(3.4, 2.2, .7) * pow(max(1. - d, 0.), 1.6) * vA, 0.); }",
  });
  const motes = new THREE.Points(mg, mm); motes.frustumCulled = false; scene.add(motes);
  return {
    scene, camera: cam, floor: FLOOR, exposure: 1, bloom: .22, W, H, size, w, h,
    /** True once every baked texture has arrived. */
    ready: () => loaded === textures.length,
    /** t stands still at Lv.1; at Lv.3 a landing die (energy) makes the door and the motes flare. */
    prepare(_r: THREE.WebGLRenderer, t: number, _dt: number, lv: 1 | 2 | 3, energy: number) { mat.uniforms.uT.value = t; mat.uniforms.uE.value = lv >= 3 ? energy : 0; },
    dispose() { mat.dispose(); mm.dispose(); mg.dispose(); plate.geometry.dispose(); textures.forEach((x) => x.dispose()); },
  };
}
export type HeavenTerrace = ReturnType<typeof createHeavenTerrace>;
