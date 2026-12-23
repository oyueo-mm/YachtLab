import * as THREE from "three";
import gateUrl from "../assets/space/gate.glb?url";
import cloudA from "../assets/space/cloud.a.webp?url";
import cloudB from "../assets/space/cloud.b.webp?url";
import { CRYSTAL_FLOOR } from "./composite";
import { NOISE } from "./glsl";
import { HeavenSpace, loadModel } from "./heaven";
import { Doves, Motes } from "./life";
import type { PuffAt } from "./puffs";
import type { SpaceWorld } from "./space-scene";

const sheet = (u: string) => new THREE.TextureLoader().loadAsync(u).then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.NoColorSpace; return t; });

function cloudSea(): PuffAt[] {
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), out: PuffAt[] = [];
  // [count, z far..near, y low..high, half width, size, clear gap around the gate's axis]
  for (const [n, z0, z1, y0, y1, X, s0, s1, gap] of [[26, -34, -18, -5, 1.5, 34, 8, 14, 0], [22, -17, -7, -5, -1.2, 18, 5, 8, 0], [20, -5, -1.5, -3.6, -1.6, 9, 3, 5, 2], [14, 0, 3, -3.4, -2.2, 6, 2.4, 3.6, 1.6]]) {
    for (let i = 0; i < n; i++) {
      let x = (rnd() * 2 - 1) * X;
      if (Math.abs(x) < gap) x = Math.sign(x || 1) * (gap + rnd() * (X - gap));
      out.push({ x, y: y0 + rnd() * (y1 - y0), z: z0 + rnd() * (z1 - z0), s: s0 + rnd() * (s1 - s0), cell: Math.floor(rnd() * 4), drift: 0.4 + rnd(), flip: rnd() < 0.5 });
    }
  }
  return out;
}

const SKY = /* glsl */ `
precision highp float; varying vec3 vD; uniform float uT, uPulse, uMoment; ${NOISE}
void main(){
  vec3 v = normalize(vD); float y = v.y;
  vec3 c = mix(vec3(1.55, .98, .74), vec3(.42, .52, 1.05), smoothstep(-.02, .2, y)); c = mix(c, vec3(.03, .17, .66), smoothstep(.08, .46, y));
  vec2 q = v.xz / (abs(y) + .18) + uT * .006;
  float ci = n3(vec3(q * vec2(1.2, 3.), 1.)) * .5 + n3(vec3(q * vec2(2.6, 7.), 4.)) * .3 + n3(vec3(q * vec2(6., 15.), 7.)) * .2;
  c = mix(c, vec3(1.25, 1., .86), smoothstep(.48, .85, ci) * .6 * smoothstep(.02, .2, y));
  // shafts fan out from the gate and turn slowly against each other
  vec2 g = v.xy - vec2(0., .03); float r = length(g), a = atan(g.x, g.y);
  float ray = n3(vec3(a * 7. + uT * .03, uT * .07, 2.)) * n3(vec3(a * 17. - uT * .05, uT * .1, 9.));
  c += vec3(1.5, 1., .5) * exp(-r * 5.) * uPulse;
  c += vec3(1.5, 1.05, .6) * ray * exp(-r * 2.6) * (1.6 + 5. * uMoment) * smoothstep(.02, .12, r);
  gl_FragColor = vec4(c, 1.);
}`;

export class HeavenWorld implements SpaceWorld {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 150);
  readonly floor = CRYSTAL_FLOOR;
  readonly exposure = 0.4;
  private space: HeavenSpace;
  private doves: Doves;
  private motes: Motes;
  private burst = { value: 0 };
  private uMoment = { value: 0 };
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private look = new THREE.Vector3();
  private home = new THREE.Vector3();
  constructor(gltf: THREE.Group, private a: THREE.Texture, private b: THREE.Texture) {
    this.space = new HeavenSpace(gltf, { a, b }, cloudSea(), [[0, -6.2, 1.6, -9, 1.2], [1, 5.4, 2.6, -8, 0.9], [0, 9.5, 0.6, -16, 1.8], [1, -11, 3.4, -18, 1.8], [1, 3.4, 0.1, -4.4, 0.6]]);
    const u = this.space.uniforms;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(70, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...u, uMoment: this.uMoment }, vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: SKY }));
    this.sky.renderOrder = -10;
    this.doves = new Doves(9, u);
    this.motes = new Motes(150, u, this.burst);
    this.scene.add(this.sky, this.space.root, this.doves.mesh, this.motes.points);
  }
  static async load() {
    const [a, b, g] = await Promise.all([sheet(cloudA), sheet(cloudB), fetch(gateUrl).then((r) => { if (!r.ok) throw new Error("모델을 불러오지 못했어요"); return r.arrayBuffer(); }).then(loadModel)]);
    return new HeavenWorld(g, a, b);
  }
  /** Tall trays keep the gate in the upper half and the clouds below it; wide ones use the full height. */
  frame(aspect: number, px: number) {
    const k = Math.min(1, Math.max(0, (aspect - 0.95) / 0.9)), c = this.camera;
    c.aspect = aspect;
    c.fov = 46 - 16 * k;
    this.home.set(0, 2 - 0.1 * k, 9.4 - 0.2 * k);
    this.look.set(0, 0.1 + 1.25 * k, 0);
    c.position.copy(this.home);
    c.lookAt(this.look);
    c.updateProjectionMatrix();
    this.motes.scale.value = px / Math.tan((c.fov * Math.PI) / 360) / 2;
  }
  detail(puffs: number, life: number) {
    this.space.puffs.amount = puffs;
    this.doves.amount = life;
    this.motes.amount = life;
  }
  update(t: number, energy: number, moment: number) {
    this.space.update(t);
    const u = this.space.uniforms;
    u.uPulse.value *= 1 + 0.6 * energy + 2.2 * moment * moment;
    this.uMoment.value = moment;
    this.burst.value += (energy * 0.6 + moment * 2) * 0.4;
    // a slow sway gives parallax; hits push the view down a hair, like weight arriving on the glass
    this.camera.position.set(this.home.x + 0.28 * Math.sin(t * 0.11), this.home.y + 0.1 * Math.sin(t * 0.17) - 0.03 * energy, this.home.z);
    this.camera.lookAt(this.look);
  }
  dispose() {
    this.space.dispose(); this.doves.dispose(); this.motes.dispose();
    this.sky.geometry.dispose(); this.sky.material.dispose(); this.a.dispose(); this.b.dispose();
  }
}
