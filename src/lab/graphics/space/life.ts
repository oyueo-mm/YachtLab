import * as THREE from "three";
import type { SpaceUniforms } from "./heaven";

/** Doves: two bent wing panels and a body, flapped and flown in the vertex shader (one instanced draw). */
export class Doves {
  readonly mesh: THREE.InstancedMesh;
  private mat: THREE.ShaderMaterial;
  constructor(private n: number, shared: SpaceUniforms) {
    // x: along the wing (sign = side), y: 0 body / 1 wing, z: along the body
    const pos: number[] = [];
    const tri = (...v: number[]) => pos.push(...v);
    for (const s of [-1, 1]) {
      tri(0, 1, -0.16, s * 0.42, 1, -0.2, 0, 1, 0.16); tri(s * 0.42, 1, -0.2, s * 0.46, 1, 0.12, 0, 1, 0.16);
      tri(s * 0.42, 1, -0.2, s * 0.98, 1, 0.12, s * 0.46, 1, 0.12);
      tri(0, 0, -0.42, s * 0.07, 0, -0.1, 0, 0, 0.3); tri(0, 0, 0.26, s * 0.14, 0, 0.52, 0, 0, 0.48);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) seed.set([((i * 0.618) % 1), ((i * 0.377 + 0.2) % 1), ((i * 0.733 + 0.5) % 1), i % 2 ? 1 : -1], i * 4);
    geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4));
    this.mat = new THREE.ShaderMaterial({
      uniforms: shared, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform float uT; varying vec3 vP; varying float vD, vW;
        vec3 path(float t){ float a = aSeed.w * t * (.10 + .05 * aSeed.y) + aSeed.x * 6.283; float r = 2.6 + 3.2 * aSeed.y;
          return vec3(cos(a) * r * 1.15, 1.2 + 1.7 * aSeed.z + .35 * sin(t * .4 + aSeed.x * 9.), sin(a) * r * .55 - 2.2); }
        void main(){
          vec3 c = path(uT), f = normalize(path(uT + .05) - c), r = normalize(cross(f, vec3(0., 1., 0.))), u = cross(r, f);
          float glide = smoothstep(-.2, .5, sin(uT * .7 + aSeed.x * 20.)), ph = uT * (8. + 3. * aSeed.y) + aSeed.x * 30.;
          float ax = abs(position.x), flap = position.y * (sin(ph - ax * 1.4) * mix(.55, .06, glide) + .18) * ax * (1. + ax * .4);
          float s = .15 + .05 * aSeed.z;
          vec3 w = c + (r * position.x + u * flap - f * position.z) * s;
          vP = w; vW = flap; vec4 v = viewMatrix * vec4(w, 1.); vD = -v.z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: /* glsl */ `
        precision highp float; varying vec3 vP; varying float vD, vW; uniform vec3 uSun, uSunC, uSkyC, uFogC, uGate, uGateC; uniform vec2 uFog; uniform float uPulse;
        void main(){ vec3 N = normalize(cross(dFdx(vP), dFdy(vP))); float l = abs(dot(N, uSun)); vec3 g = uGate - vP;
          vec3 c = .85 * (uSunC * (.25 + .6 * l) + uSkyC * .55 + uGateC * uPulse * .5 / (1. + dot(g, g)));
          gl_FragColor = vec4(mix(c, uFogC, 1. - exp(-max(0., vD - uFog.x) / uFog.y)), 1.); }`,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, n);
    this.mesh.frustumCulled = false;
  }
  set amount(k: number) { this.mesh.count = Math.max(1, Math.round(this.n * k)); }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.mesh.dispose(); }
}

/** Drifting motes and down feathers, near to far: they are what makes the depth of the space readable when it moves. */
export class Motes {
  readonly points: THREE.Points;
  private mat: THREE.ShaderMaterial;
  readonly scale = { value: 300 };
  constructor(private n: number, shared: SpaceUniforms, burst: { value: number }) {
    const geo = new THREE.BufferGeometry(), p = new Float32Array(n * 3), s = new Float32Array(n * 2);
    let r = 91;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) { p.set([rnd(), rnd(), rnd()], i * 3); s.set([rnd(), rnd() < 0.16 ? 1 : 0], i * 2); }
    geo.setAttribute("position", new THREE.BufferAttribute(p, 3));
    geo.setAttribute("aS", new THREE.BufferAttribute(s, 2));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...shared, uPx: this.scale, uBurst: burst }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec2 aS; uniform float uT, uPx, uBurst; varying float vA, vK, vR;
        void main(){ vec3 q = position; float t = uT * (.012 + .02 * aS.x) + uBurst * .02 * aS.x;
          q.y = fract(q.y + t * (aS.y > .5 ? -1. : 1.));
          vec3 w = vec3((q.x - .5) * 9., q.y * 6. - 1.6, q.z * 9. - 3.);
          w.x += sin(uT * .5 + aS.x * 40.) * .3; w.z += cos(uT * .4 + aS.x * 60.) * .2;
          vec4 v = viewMatrix * vec4(w, 1.); gl_Position = projectionMatrix * v; vK = aS.y; vR = uT * (.4 + aS.x) + aS.x * 30.;
          gl_PointSize = uPx * mix(.018 + .02 * aS.x, .11, aS.y) / -v.z;
          vA = smoothstep(0., .12, q.y) * smoothstep(1., .85, q.y) * smoothstep(.8, 2.2, -v.z) * (.6 + .4 * sin(uT * 1.7 + aS.x * 50.)); }`,
      fragmentShader: /* glsl */ `
        precision highp float; varying float vA, vK, vR; uniform vec3 uSunC, uGateC;
        void main(){ vec2 q = gl_PointCoord * 2. - 1.;
          if (vK > .5) { float c = cos(vR), s = sin(vR); q = mat2(c, -s, s, c) * q; q.y /= .28 + .5 * abs(sin(vR * .7)); q.x += .25 * q.y * q.y;
            float w = (1. - q.x * q.x) * .55; float a = smoothstep(0., .25, w - abs(q.y) * .55) * vA * .9; gl_FragColor = vec4(vec3(1.7, 1.5, 1.35) * (1. - .25 * step(abs(q.y), .07)) * a, a); return; }
          float a = exp(-dot(q, q) * 4.) * vA; gl_FragColor = vec4(uGateC * .5 * a, 0.); }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
  }
  set amount(k: number) { this.points.geometry.setDrawRange(0, Math.round(this.n * k)); }
  dispose() { this.points.geometry.dispose(); this.mat.dispose(); }
}
