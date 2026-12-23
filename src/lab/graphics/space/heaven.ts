import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { NOISE, noiseTexture } from "./glsl";
import { Puffs, type PuffAt } from "./puffs";

export const SUN = new THREE.Vector3(-0.55, 0.62, 0.55).normalize();
const U = () => ({
  uT: { value: 0 }, uSun: { value: SUN.clone() }, uSunC: { value: new THREE.Color(4.3, 3.6, 2.9) }, uSkyC: { value: new THREE.Color(0.34, 0.62, 1.5) },
  uGndC: { value: new THREE.Color(0.5, 0.42, 0.62) }, uFogC: { value: new THREE.Color(0.78, 0.74, 1.0) }, uFog: { value: new THREE.Vector2(9, 60) },
  uGate: { value: new THREE.Vector3(0, 1.55, 0.1) }, uGateC: { value: new THREE.Color(5.2, 3.6, 1.5) }, uPulse: { value: 1 }, uNoise: { value: null as THREE.Data3DTexture | null },
});
export type SpaceUniforms = ReturnType<typeof U>;

const VS = /* glsl */ `
attribute vec3 color; varying vec3 vP, vN, vL; varying float vAO, vD;
void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vL = position; vN = normalize(mat3(modelMatrix) * normal); vAO = color.r;
  vec4 v = viewMatrix * w; vD = -v.z; gl_Position = projectionMatrix * v; }`;

/** kind: 0 marble, 1 gold, 2 rock, 3 glow */
const FS = (kind: number) => /* glsl */ `
precision highp float;
varying vec3 vP, vN, vL; varying float vAO, vD;
uniform vec3 uSun, uSunC, uSkyC, uGndC, uFogC, uGate, uGateC; uniform vec2 uFog; uniform float uT, uPulse;
${NOISE}
void main(){
  vec3 N = normalize(gl_FrontFacing ? vN : -vN), V = normalize(cameraPosition - vP);
  vec3 q = vL;
  float ao = mix(.22, 1., vAO * vAO);
#if ${kind} == 3
  gl_FragColor = vec4(uGateC * 1.6 * uPulse, 1.); return;
#endif
  // surface relief: broad unevenness + fine grain, as a bump on the normal
  float k = ${kind === 2 ? "3.2" : "7."}, a = ${kind === 2 ? ".9" : kind === 1 ? ".10" : ".16"};
  vec4 r1 = nz(q * k), r2n = nz(q * k * 4.3 + 2.); float b0 = r1.x * .8 + r2n.x * .2;
  vec3 g = r1.yzw * .8 + r2n.yzw * .55; N = normalize(N - a * (g - N * dot(g, N)));
#if ${kind} == 0
  float vein = abs(fbm3(q * 1.7 + r1.x * 1.1) + .16 * (r2n.x - .5) - .47);
  float v1 = smoothstep(.035, .0, vein), v2 = smoothstep(.16, .0, vein);
  vec3 alb = mix(vec3(.86, .84, .82), vec3(.72, .70, .71), b0 * .8);
  alb = mix(alb, vec3(.52, .48, .47), v2 * .34); alb = mix(alb, vec3(.62, .43, .2), v1 * .55);
  float rough = .34 + .3 * b0, metal = 0.; vec3 f0 = vec3(.045);
#elif ${kind} == 1
  vec3 alb = vec3(.05); float rough = .22 + .34 * b0, metal = 1.; vec3 f0 = mix(vec3(1., .66, .27), vec3(.92, .52, .2), b0);
#else
  vec3 alb = mix(vec3(.34, .29, .27), vec3(.62, .54, .47), smoothstep(.3, .62, fbm3(q * vec3(1.6, 6., 1.6) + r1.x))); 
  float grass = smoothstep(.55, .85, N.y) * smoothstep(-.25, -.02, q.y); alb = mix(alb, mix(vec3(.3, .36, .16), vec3(.52, .5, .22), b0), grass);
  float rough = .9, metal = 0.; vec3 f0 = vec3(.03);
#endif
  float nl = dot(N, uSun), wrap = clamp((nl + .22) / 1.22, 0., 1.);
  float sh = mix(.25, 1., smoothstep(.1, .75, vAO));
  vec3 dif = uSunC * wrap * sh + mix(uGndC * .55, uSkyC, N.y * .5 + .5) * ao;
  // the gate's own light: warm, falls off with distance, and bleeds through thin marble (feathers)
  vec3 gd = uGate - vP; float gl2 = dot(gd, gd); gd /= sqrt(gl2);
  float gn = clamp(dot(N, gd) * .7 + .3, 0., 1.);
  vec3 gate = uGateC * uPulse * gn / (1. + gl2 * 1.3) * mix(ao, 1., .3);
  dif += gate;
  vec3 col = alb * dif * (1. - metal);
#if ${kind} == 0
  col += alb * uSunC * vec3(1., .62, .4) * .22 * pow(clamp(dot(-V, uSun) * .5 + .5, 0., 1.), 2.) * vAO;
#endif
  // speculars: sun lobe, sky reflection from a two-tone environment
  vec3 H = normalize(uSun + V); float nh = clamp(dot(N, H), 0., 1.), r2 = rough * rough, d = nh * nh * (r2 * r2 - 1.) + 1.;
  float D = r2 * r2 / (3.1416 * d * d), fr = pow(1. - clamp(dot(N, V), 0., 1.), 5.);
  vec3 F = f0 + (1. - f0) * fr * (1. - rough * .7);
  vec3 R = reflect(-V, N);
  float hz = smoothstep(-.35, .5, R.y);
  vec3 env = mix(uGndC * .5, mix(uFogC * 1.5, uSkyC * 1.1, smoothstep(.1, .9, R.y)), hz) + uSunC * .55 * pow(clamp(dot(R, uSun), 0., 1.), mix(60., 5., rough));
  env += uGateC * uPulse * .5 * pow(clamp(dot(R, gd), 0., 1.), 8.) / (1. + gl2 * .5);
  col += F * env * mix(ao, 1., .2) + F * D * uSunC * .3 * max(nl, 0.) * sh;
  // aerial perspective: distance and depth below the terrace both sink into the glowing haze
  float f = 1. - exp(-max(0., vD - uFog.x) / uFog.y); f = clamp(f, 0., 1.);
  col = mix(col, uFogC, f);
  gl_FragColor = vec4(col, 1.);
}`;

const KIND: Record<string, number> = { marble: 0, gold: 1, rock: 2, glow: 3 };

/** The heaven gate as a space: gate, wings, stairs, islands and a sea of clouds around them. The gate is about 3 units high and faces +z. */
export class HeavenSpace {
  readonly root = new THREE.Group();
  readonly uniforms: SpaceUniforms = U();
  private mats: THREE.ShaderMaterial[] = [];
  private isles: { o: THREE.Object3D; y: number; p: number }[] = [];
  readonly puffs: Puffs;
  private veil: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
  private disposables: { dispose(): void }[] = [];
  private noise = noiseTexture();

  constructor(gltf: THREE.Group, tex: { a: THREE.Texture; b: THREE.Texture }, clouds: PuffAt[], isles: [number, number, number, number, number][]) {
    this.uniforms.uNoise.value = this.noise.tex;
    for (const kind of [0, 1, 2, 3]) this.mats.push(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS(kind), uniforms: this.uniforms, side: THREE.DoubleSide }));
    gltf.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      this.disposables.push(m.geometry);
      m.material = this.mats[KIND[(m.material as THREE.Material).name.replace(/\.\d+$/, "")] ?? 0];
    });
    this.root.add(gltf.getObjectByName("gate")!);
    const src = [gltf.getObjectByName("isle0")!, gltf.getObjectByName("isle1")!];
    isles.forEach(([k, x, y, z, s], i) => {
      const o = src[k].clone();
      o.position.set(x, y, z); o.scale.setScalar(s); o.rotation.y = i * 1.3 + 0.3;
      this.root.add(o); this.isles.push({ o, y, p: i * 1.7 });
    });
    // the light inside the frame: a slow curtain, brighter toward the rim, that everything around is lit by
    this.veil = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.ShaderMaterial({ uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `precision highp float; varying vec2 q; uniform float uT, uPulse; uniform vec3 uGateC; ${NOISE}
        void main(){ float r = length(q), a = atan(q.x, q.y); float w = n3(vec3(q * vec2(5., 1.2) + vec2(0., -uT * .22), uT * .12)) * .6 + n3(vec3(q * vec2(13., 2.) + vec2(0., -uT * .4), 4.)) * .4;
          float k = .42 + .6 * w * w + .8 * smoothstep(.35, 1., r) * (.6 + .4 * w) + .5 * exp(-r * r * 5.); gl_FragColor = vec4(uGateC * uPulse * k * .62, 1.); }` }));
    this.veil.scale.set(0.6, 0.98, 1); this.veil.position.set(0, 1.55, 0); this.veil.renderOrder = 4;
    this.root.add(this.veil);
    this.puffs = new Puffs(tex.a, tex.b, clouds, this.uniforms);
    this.root.add(this.puffs.mesh);
  }

  update(t: number) {
    this.uniforms.uT.value = t;
    this.uniforms.uPulse.value = 1 + 0.06 * Math.sin(t * 0.9) + 0.03 * Math.sin(t * 2.3);
    for (const i of this.isles) i.o.position.y = i.y + 0.06 * Math.sin(t * 0.35 + i.p);
  }
  dispose() {
    for (const m of this.mats) m.dispose();
    for (const d of this.disposables) d.dispose();
    this.veil.geometry.dispose(); this.veil.material.dispose();
    this.puffs.dispose();
    this.noise.drop();
  }
}

/**
 * Loads a quantised model with its nodes' transforms applied: the shaders read the model's own coordinates (marble veins, moss on top faces), and the
 * scene places the parts itself.
 */
export async function loadModel(buf: ArrayBuffer) {
  const root = (await new GLTFLoader().parseAsync(buf, "")).scene;
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const q = m.geometry.getAttribute("position"), p = new Float32Array(q.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < q.count; i++) v.fromBufferAttribute(q, i).applyMatrix4(m.matrixWorld).toArray(p, i * 3);
    m.geometry.setAttribute("position", new THREE.BufferAttribute(p, 3));
  });
  root.traverse((o) => { o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.setScalar(1); });
  return root;
}
