import * as THREE from "three";
import type { SpaceUniforms } from "./heaven";

/** One cloud or smoke billow: position, width, sheet cell (0..3), drift speed, opacity. */
export type PuffAt = { x: number; y: number; z: number; s: number; cell: number; drift?: number; a?: number; flip?: boolean };

/**
 * Volumetric billows as six-way lit impostors (sheets from scripts/art3d/space/clouds.py). One instanced draw call, two texture reads per pixel, and the
 * light may come from anywhere: the sun, the gate behind the cloud, or a die.
 */
export class Puffs {
  readonly mesh: THREE.InstancedMesh;
  private at: PuffAt[];
  private mat: THREE.ShaderMaterial;
  constructor(a: THREE.Texture, b: THREE.Texture, list: PuffAt[], shared: SpaceUniforms, rows: [number, number] = [0.11, 0.79]) {
    // the billow fills the tile's width but not its height: skip the rows that are empty in every cell
    const geo = new THREE.PlaneGeometry(1, rows[1] - rows[0]).translate(0, (rows[0] + rows[1]) / 2 - 0.5, 0);
    // back to front once: neither the camera nor the billows change order
    const at = (this.at = [...list].sort((p, q) => p.z - q.z));
    const cell = new Float32Array(at.length * 4);
    at.forEach((p, i) => cell.set([p.cell, p.drift ?? 0, p.a ?? 1, p.flip ? -1 : 1], i * 4));
    geo.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 4));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...shared, uA: { value: a }, uB: { value: b } },
      transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aCell; varying vec2 vUv; varying vec3 vP, vX, vY, vZ; varying float vD, vA, vF; uniform float uT;
        void main(){
          vec4 c = modelMatrix * vec4(instanceMatrix[3].xyz, 1.); float s = instanceMatrix[0][0] * length(modelMatrix[0].xyz);
          c.x += sin(uT * .05 * aCell.y + aCell.x * 9. + c.z) * .35 * aCell.y;
          float br = 1. + .018 * sin(uT * .3 + c.x * 2.);
          vX = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vY = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vZ = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
          vec3 w = c.xyz + (vX * position.x + vY * position.y) * s * br;
          vP = w; vec4 v = viewMatrix * vec4(w, 1.); vD = -v.z; gl_Position = projectionMatrix * v;
          vF = aCell.w; vec2 q = vec2(position.x * aCell.w, position.y) + .5;
          vUv = (q * .994 + .003 + vec2(mod(aCell.x, 2.), 1. - floor(aCell.x / 2.))) * .5; vA = aCell.z;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv; varying vec3 vP, vX, vY, vZ; varying float vD, vA, vF;
        uniform sampler2D uA, uB; uniform vec3 uSun, uSunC, uSkyC, uGndC, uFogC, uGate, uGateC; uniform vec2 uFog; uniform float uPulse;
        float six(vec3 a, vec3 b, vec3 l){ // l in the sprite's frame
          vec3 p = max(l, 0.), n = max(-l, 0.); p *= p; n *= n;
          return a.x * p.x + b.x * n.x + a.y * p.y + b.y * n.y + b.z * p.z + a.z * n.z; }
        void main(){
          vec4 a = texture2D(uA, vUv), b = texture2D(uB, vUv); float al = a.a * vA; if (al < .004) discard;
          vec3 S = vec3(dot(uSun, vX) * vF, dot(uSun, vY), dot(uSun, vZ));
          vec3 gd = uGate - vP; float g2 = dot(gd, gd); gd /= sqrt(g2);
          vec3 G = vec3(dot(gd, vX) * vF, dot(gd, vY), dot(gd, vZ));
          float sun = six(a.rgb, b.rgb, S); vec3 c = uSunC * sun * mix(.42, 1.02, sun);
          c += mix(uGndC * .35, uSkyC * .85, a.g) * .6;
          c += uGateC * uPulse * six(a.rgb, b.rgb, G) / (1. + g2 * .55);
          float f = 1. - exp(-max(0., vD - uFog.x) / uFog.y);
          c = mix(c, uFogC * (1. + .2 * a.g), f);
          gl_FragColor = vec4(c * al, al);
        }`,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, at.length);
    this.amount = 1;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }
  /** Thins the sea evenly (every depth keeps its share); the ones that stay grow a little so no hole opens. */
  set amount(k: number) {
    const m = new THREE.Matrix4(), grow = 1 + (1 - k) * 0.35;
    this.at.forEach((p, i) => { const on = ((i * 0.618034) % 1) < k ? p.s * grow : 0; m.makeScale(on, on, on).setPosition(p.x, p.y, p.z); this.mesh.setMatrixAt(i, m); });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.mesh.dispose(); }
}
