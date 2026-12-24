import * as THREE from "three";
import { NOISE, TONE } from "./glsl";

export const MAX_DICE = 6;
export type FloorDie = { x: number; z: number; h: number; heat: number };

/**
 * Last pass of a board space: bloom, the play floor and the film curve in one full-screen draw.
 *
 * The dice camera sees the floor (y = 0) square-on, so the floor is a screen-space layer: a pixel IS a floor position. That makes a polished floor over a
 * living space almost free: joints, veins, refraction, soft contact shadows and the light of the dice are all evaluated here, exactly under the dice.
 */
export class Composite {
  readonly u = {
    uTex: { value: null as THREE.Texture | null }, uBloom: { value: null as THREE.Texture | null }, uSize: { value: new THREE.Vector2(6, 6) }, uT: { value: 0 },
    uExp: { value: 1 }, uBloomK: { value: 0.32 }, uFloor: { value: 1 },
    uDice: { value: Array.from({ length: MAX_DICE }, () => new THREE.Vector4(0, 0, 9, 0)) }, uAxA: { value: Array.from({ length: MAX_DICE }, () => new THREE.Vector4(.46, 0, 0, 0)) }, uAxB: { value: Array.from({ length: MAX_DICE }, () => new THREE.Vector2(0, .46)) }, uRip: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 99, 0)) },
  };
  private quad = new THREE.Mesh(new THREE.BufferGeometry(), undefined as unknown as THREE.Material);
  private cam = new THREE.Camera();
  private down: THREE.ShaderMaterial;
  private main: THREE.ShaderMaterial;
  private rt: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget[] = [];

  constructor(floor: string, private bloom: boolean, samples: number) {
    this.quad.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad.frustumCulled = false;
    const opt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: true, samples });
    if (bloom) this.b = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(4, 4, opt));
    const vs = `varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
    this.down = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: vs, uniforms: { uTex: { value: null }, uPx: { value: new THREE.Vector2() }, uCut: { value: 0 } }, fragmentShader: `
      precision highp float; varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uPx; uniform float uCut;
      vec3 s(vec2 o){ vec3 c = texture2D(uTex, vUv + o * uPx).rgb; float l = max(c.r, max(c.g, c.b)); return c * (uCut > 0. ? smoothstep(uCut, uCut * 2.4, l) : 1.) / (1. + l * .12); }
      void main(){ vec3 c = s(vec2(0)) * .2; for (int i = 0; i < 8; i++){ float a = float(i) * .7854 + .4; c += s(vec2(cos(a), sin(a)) * (mod(float(i), 2.) < .5 ? 1.3 : 2.6)) * .1; } gl_FragColor = vec4(c, 1.); }` });
    this.main = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: vs, uniforms: this.u, defines: bloom ? { BLOOM: 1 } : {}, fragmentShader: `
      precision highp float; varying vec2 vUv; uniform sampler2D uTex, uBloom; uniform vec2 uSize; uniform float uT, uExp, uBloomK, uFloor; uniform vec4 uDice[${MAX_DICE}], uAxA[${MAX_DICE}], uRip[4]; uniform vec2 uAxB[${MAX_DICE}];
      ${NOISE}${TONE}
      vec3 scene(vec2 uv){ return texture2D(uTex, clamp(uv, .001, .999)).rgb; }
      ${floor}
      void main(){
        vec2 p = vec2(vUv.x, 1. - vUv.y) * uSize; // die edges from the tray's top-left corner
        vec3 c = shadeFloor(p);
        #ifdef BLOOM
        c += texture2D(uBloom, vUv).rgb * uBloomK;
        #endif
        vec2 v = vUv - .5; c *= 1. - dot(v, v) * .5;
        c = tone(c * uExp); float lm = dot(c, vec3(.3, .59, .11)); c = mix(vec3(lm), c, 1.18); c = mix(c, c * c * (3. - 2. * c), .35);
        gl_FragColor = vec4(c + (h13(vec3(gl_FragCoord.xy, 1.)) - .5) / 255., 1.);
      }` });
  }
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  /** Puts die i on the floor pass: centre, height above rest, heat, and how it is turned (its three half edges seen from above, so the shadow has the die's own outline at any angle). */
  setDie(i: number, x: number, z: number, h: number, heat: number, quat: readonly [number, number, number, number]) {
    this.u.uDice.value[i].set(x, z, h, heat);
    this.q.set(quat[0], quat[1], quat[2], quat[3]);
    const a = this.u.uAxA.value[i], b = this.u.uAxB.value[i], E = 0.46;
    this.v.set(E, 0, 0).applyQuaternion(this.q); a.x = this.v.x; a.y = this.v.z;
    this.v.set(0, E, 0).applyQuaternion(this.q); a.z = this.v.x; a.w = this.v.z;
    this.v.set(0, 0, E).applyQuaternion(this.q); b.set(this.v.x, this.v.z);
  }
  resize(w: number, h: number, W: number, H: number) {
    this.rt.setSize(w, h);
    this.b.forEach((b, i) => b.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2))));
    this.u.uSize.value.set(W, H);
  }
  private pass(r: THREE.WebGLRenderer, m: THREE.Material, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    r.setRenderTarget(to);
    r.render(this.quad, this.cam);
  }
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera) {
    r.setRenderTarget(this.rt);
    r.render(scene, cam);
    let src: THREE.WebGLRenderTarget = this.rt;
    this.b.forEach((b, i) => {
      const u = this.down.uniforms;
      u.uTex.value = src.texture; u.uPx.value.set(1.6 / src.width, 1.6 / src.height); u.uCut.value = i ? 0 : 2.2;
      this.down.uniformsNeedUpdate = true;
      this.pass(r, this.down, b);
      src = b;
    });
    this.u.uTex.value = this.rt.texture;
    if (this.bloom) this.u.uBloom.value = src.texture;
    this.pass(r, this.main, null);
  }
  dispose() { this.rt.dispose(); for (const b of this.b) b.dispose(); this.down.dispose(); this.main.dispose(); this.quad.geometry.dispose(); }
}

/** Contact shadow + warm glow of the dice on the floor; shared by the floor shaders. Shadows fall to the lower right (key light upper left). */
export const DICE_GLSL = /* glsl */ `
float smx(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25; }
float slab2(vec2 o, vec2 v, vec2 a, vec2 b, vec2 c){ vec2 n = vec2(-v.y, v.x) / max(length(v), 1e-4); return abs(dot(o, n)) - abs(dot(a, n)) - abs(dot(b, n)) - abs(dot(c, n)); }
// distance (die edges) from the outline of a turned die seen from above, corners rounded; negative inside
float dieEdge(vec2 o, vec4 A, vec2 c){ vec2 a = A.xy, b = A.zw; float d = -9.;
  if (dot(a, a) > 1e-4) d = slab2(o, a, a, b, c); if (dot(b, b) > 1e-4) d = smx(d, slab2(o, b, a, b, c), .22); if (dot(c, c) > 1e-4) d = smx(d, slab2(o, c, a, b, c), .22); return d; }
float diceShadow(vec2 p){ float s = 1.;
  for (int i = 0; i < ${MAX_DICE}; i++){ vec4 d = uDice[i]; if (d.z > 8.) continue; vec2 o = p - d.xy; if (dot(o, o) > 9.) continue;
    float k = 1. / (1. + d.z * 1.5);
    float e = dieEdge(o - vec2(.10, .15) * (1. + d.z * 1.6), uAxA[i], uAxB[i]), w = .13 + d.z * .4; s *= 1. - .55 * k * (1. - smoothstep(-w, w * 2., e));      // the soft shadow, falling to the lower right
    float g = dieEdge(o - vec2(.025, .04), uAxA[i], uAxB[i]); s *= 1. - .78 * (1. - smoothstep(-.05, .13, g)) * max(0., 1. - d.z * 2.5); } return s; }            // and the dark line right under a die that touches
vec3 diceGlow(vec2 p, vec3 c){ vec3 g = vec3(0.); for (int i = 0; i < ${MAX_DICE}; i++){ vec4 d = uDice[i]; if (d.z > 8.) continue; vec2 o = p - d.xy; g += c * d.w / (1. + dot(o, o) * 3.5); } return g; }
vec3 ripple(vec2 p){ vec3 r = vec3(0.); for (int i = 0; i < 4; i++){ vec4 q = uRip[i]; if (q.z > 2.5) continue; vec2 o = p - q.xy; float d = length(o), x = d - q.z * 2.6;
    float w = exp(-x * x * 22.) * q.w * exp(-q.z * 1.7); r += vec3(o / max(d, .001) * w * sin(x * 16.), w); } return r; }
`;

/** Polished crystal-marble floor: the space shows through, joints and gold inlay sit exactly on the dice's plane. */
export const CRYSTAL_FLOOR = DICE_GLSL + /* glsl */ `
vec3 shadeFloor(vec2 p){
  vec2 uv = vUv; vec3 rp = ripple(p);
  vec2 c = p - vec2(uSize.x * .5, uSize.y); // tiles are centred on the axis of the gate
  float T = 1.5; vec2 id = floor(c / T + vec2(.5, 0.)), f = (fract(c / T + vec2(.5, 0.)) - .5) * T; vec2 a = T * .5 - abs(f); float ed = min(a.x, a.y);
  float n = fbm3(vec3(p * 1.1, 3.) + fbm3(vec3(p * 2.3, 1.)) * 1.3), vein = 1. - smoothstep(0., .045, abs(n - .46)), cloudy = smoothstep(.34, .62, n);
  // each slab is a slightly different lens
  vec2 tilt = (vec2(h13(vec3(id, 1.)), h13(vec3(id, 5.))) - .5) * .012; float bev = 1. - smoothstep(.0, .055, ed);
  vec2 nrm = tilt + (a.x < a.y ? vec2(sign(f.x), 0.) : vec2(0., sign(f.y))) * bev * .011 + rp.xy * .05;
  vec3 s = scene(uv + vec2(nrm.x, -nrm.y));
  float near = smoothstep(.35, 1.1, p.y / uSize.y);
  float milk = uFloor * mix(.03, .40, near) * mix(.6, 1.2, cloudy); milk = clamp(milk + vein * mix(.05, .22, near) * uFloor, 0., .92);
  float sh = diceShadow(p);
  vec3 lit = vec3(1.0, .80, .70) * (.5 + .35 * n) + s * .3;
  vec3 col = mix(s * mix(1., sh, .55), lit * sh, milk);
  float joint = 1. - smoothstep(.012, .022, ed); col = mix(col, vec3(1.25, .72, .22) * (.35 + 1.1 * n) * sh, joint * mix(.45, .85, near) * uFloor);
  col += bev * (a.x < a.y ? step(f.x, 0.) : step(f.y, 0.)) * vec3(.5, .42, .34) * .3 * uFloor;
  col += diceGlow(p, vec3(1.5, .95, .45)) + rp.z * vec3(1.6, 1.15, .6);
  return col;
}`;
/** No floor layer: the space brings its own ground at y = 0 and only takes the dice's shadows. */
export const BARE_FLOOR = DICE_GLSL + /* glsl */ `
vec3 shadeFloor(vec2 p){ vec3 rp = ripple(p); return scene(vUv + rp.xy * .01) * diceShadow(p) + diceGlow(p, vec3(1.2, .8, .4)) + rp.z * vec3(1.2, .85, .45); }`;
