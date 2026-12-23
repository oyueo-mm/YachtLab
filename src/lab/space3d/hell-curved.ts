import * as THREE from "three";
import { DICE_GLSL } from "./base/composite";
import { createHellZone } from "./hell-zone";
import { HELL_FLOOR_BODY } from "./hell-floor";
import pcLit from "./assets/curved/pc_lit.webp";
import pcLL from "./assets/curved/pc_lavalight.webp";
import pcGlow from "./assets/curved/pc_glow.webp";
import phLit from "./assets/curved/ph_lit.webp";
import phLL from "./assets/curved/ph_lavalight.webp";
import phGlow from "./assets/curved/ph_glow.webp";

/**
 * Hell A with a curved floor (SPACE-3D-1, candidate being refined): the bottom ~58% is a top-down cracked-basalt forecourt baked in Blender from the game camera
 * (scripts/art3d/celestial/hell_floor.py), lit by the moon, with a live lava stream drawn over it in the plate shader; the top ~40% is the castle valley rendered into its own target.
 * Two fixed layouts only (the bake is made for them): the PC strip 960x300 and the phone 360x380, at pixel ratio 1.
 */
export type CurvedKind = "pc" | "phone";
const URLS = { pc: { lit: pcLit, lavalight: pcLL, glow: pcGlow }, phone: { lit: phLit, lavalight: phLL, glow: phGlow } };
const PARAMS: Record<CurvedKind, Record<string, number>> = {
  pc: { w: 960, h: 300, bh: .42, afov: 37, aly: 60, cy: 9, cz: 14, lz: -2, lg: 2.4, gg: .8, ll: .1, hg: 1.1, hw: .7, sk: 1, fs: .5, cg: .1 },
  phone: { w: 360, h: 380, bh: .4, afov: 42, aly: 58, cy: 9, cz: 14, lz: -2, lg: 2.4, gg: .8, ll: .1, hg: 1.1, hw: .7, sk: .5926, seam: .86, fs: .5, cw: .3, cg: .1 },
};
export const CURVED_FLOOR = DICE_GLSL + HELL_FLOOR_BODY;

export function createHellCurved(kind: CurvedKind) {
  const P = PARAMS[kind], url = URLS[kind];
  const num = (k: string, d: number) => P[k] ?? d;
  const w = P.w, h = P.h;
  const size = Math.floor(Math.min(112, w / 6.2, h / 3.9)), W = w / size, H = h / size;
  // back scene: the castle valley, drawn into its own target at 1:1 pixels and shown in the top band
  const zoneA = createHellZone();
  const bandH = Math.round(num("bh", .36) * h);
  const rtA = new THREE.WebGLRenderTarget(w, bandH, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, samples: 4 });
  const camA = new THREE.PerspectiveCamera(num("afov", 50), w / bandH, 1, 2000);
  camA.position.set(num("ax", 0), num("ay", 12), num("az", 24)); camA.lookAt(num("alx", 0), num("aly", 36), num("alz", -128));
  // front scene: the forecourt
  const zone = createHellZone({ wide: true, curve: true });
  const S = num("k", .06);
  zone.scene.scale.setScalar(S); zone.scene.position.set(W / 2, num("y", -.25), num("z", 5.9));
  const cam = new THREE.PerspectiveCamera(num("fov", 40), w / h, 0.1, 400);
  cam.position.set(W / 2, num("cy", 11), num("cz", 8)); cam.lookAt(W / 2, num("ly", 0), num("lz", 0)); cam.updateProjectionMatrix();
  const f = (n: number) => n.toFixed(4);
  const uT = { value: 3.2 };
  zone.scene.children.forEach((o) => { if ((o as THREE.Mesh).isMesh) o.visible = false; });   // only the embers stay: the floor is the baked plate
  const ld = (url: string) => { const t = new THREE.TextureLoader().load(url); t.colorSpace = THREE.NoColorSpace; return t; };
  const plateMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uLit: { value: ld(url.lit) }, uGlow: { value: ld(url.glow) }, uLL: { value: ld(url.lavalight) }, uT: { value: 3.2 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D uLit, uGlow, uLL; uniform float uT; const float SK = ${f(num('sk', 1.0))}; const float ASP = ${f(w / h)};
      float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), u = fract(p); u = u*u*(3.-2.*u); return mix(mix(hh(i), hh(i+vec2(1,0)), u.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), u.x), u.y); }
      // the lava is drawn here, live, in the stream's own coordinates: the ground point under each pixel gives (across, along) the stream, so crust plates can drift down it
      const vec3 CAM = vec3(0., -14., 9.);
      float sx(float y){ return SK * (1.5 * sin(y * .33 + .4) + .7 * sin(y * .81 + 2.)); }
      float swd(float y){ float tt = clamp((y + 9.) / 12., 0., 1.), tp = pow(clamp((2.9 - y) / 1.6, 0., 1.), .7); return SK * (1.1 - .6 * tt) * (1. + .08 * sin(y * 1.7)) * tp; }
      float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * vn(p); p = p * 2.03 + 11.; a *= .5; } return s; }
      vec2 cellh(vec2 i){ return vec2(hh(i), hh(i + 17.3)); }
      vec3 vor(vec2 p){ vec2 g = floor(p), f = fract(p); float d1 = 8., d2 = 8.; vec2 id = vec2(0.);
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){ vec2 o = vec2(float(i), float(j)); vec2 r = o + cellh(g + o) * .9 + .05 - f; float d = dot(r, r);
          if (d < d1){ d2 = d1; d1 = d; id = g + o; } else if (d < d2) d2 = d; }
        return vec3(sqrt(d2) - sqrt(d1), id); }
      vec3 ramp(float t){ vec3 m = mix(vec3(.10, .006, .001), vec3(2.0, .24, .012), smoothstep(.05, .45, t)); return mix(m, vec3(3.6, 1.15, .16), smoothstep(.45, 1., t)); }
      void main(){ vec3 lit = pow(texture2D(uLit, vUv).rgb, vec3(2.2));
        vec2 nd = vUv * 2. - 1.; vec3 F = normalize(vec3(0., 16., -9.)); vec3 R = normalize(cross(F, vec3(0., 0., 1.))); vec3 Uu = cross(R, F);
        vec3 ray = F + nd.x * .36397 * ASP * R + nd.y * .36397 * Uu; float tt = (-.62 - CAM.z) / ray.z; vec3 P = CAM + tt * ray;
        float cx = sx(P.y), wd = max(swd(P.y), .05); float u = (P.x - cx) / wd; float core = 1. - abs(u);
        // the melt, after the volcano board: a warped skin that tears and closes as it flows, rafts of dark crust riding on it
        vec2 lf = vec2(u * 1.6, (P.y - uT * ${f(num("fs", .5))}) * 1.5); lf += vec2(fbm(lf * .6), fbm(lf * .6 + 7.)) * 1.8;
        float skin = fbm(lf), cc = smoothstep(1., .05, abs(u));
        float tt2 = clamp(cc * .55 + (skin - .5) * 2.1 + .12, 0., 1.);
        float raft = smoothstep(.50, .62, fbm(lf * 1.5 + 30.)); tt2 *= 1. - .78 * raft;
        tt2 *= 1. - smoothstep(.55, .95, abs(u)) * .85;                                      // the banks cool to black crust
        float t = tt2;
        float msk = smoothstep(.1, .5, texture2D(uGlow, vUv).r);
        vec3 lavaC = ramp(t) * msk;
        // the lava's light on the stone: a warm bloom a quarter of a slab wide along the stream, dying out beyond
        float dist = max(abs(P.x - cx) - wd, 0.); float halo = exp(-dist / ${f(num("hw", .55))}) * (1. - msk);
        vec3 stoneL = lit * ${f(num("lg", 1.0))} + vec3(.02);
        vec3 ll = pow(texture2D(uLL, vUv).rgb, vec3(2.2));
        float pulse = 1. + .1 * sin(uT * .8) + .06 * sin(uT * 2.3 + 1.);               // the lava light breathes slowly
        vec3 c = lit * ${f(num("lg", 1.0))} + ll * ${f(num("ll", 1.4))} * pulse + lavaC * pulse * ${f(num("gg", 1.0))} + vec3(1., .13, .02) * halo * (.35 + 2.2 * dot(stoneL, vec3(.33))) * pulse * ${f(num("hg", .5))};
        // the stone sinks into the dark away from the lava and the moon: dark corners, dim near the camera
        vec2 q = vUv - .5; c *= 1. - .55 * smoothstep(.25, .8, length(q * vec2(1.0, 1.2)));
        gl_FragColor = vec4(max(c, 0.), 1.); }` });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), plateMat); plate.frustumCulled = false; plate.renderOrder = -10; zone.scene.add(plate);

  const band = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uRT: { value: rtA.texture }, uT, uLit: { value: null as unknown as THREE.Texture } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D uRT, uLit; uniform float uT;
      const float W = ${f(w)}, H = ${f(h)}, HA = ${f(bandH)};
      float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), u = fract(p); u = u*u*(3.-2.*u); return mix(mix(hh(i), hh(i+vec2(1,0)), u.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), u.x), u.y); }
      float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * vn(p); p = p * 2.03 + 11.; a *= .5; } return s; }
      vec3 lava(float t){ vec3 c = mix(vec3(.03,.005,.003), vec3(.7,.07,.01), smoothstep(0.,.35,t)); c = mix(c, vec3(2.0,.5,.06), smoothstep(.3,.65,t)); return mix(c, vec3(3.4,1.6,.4), smoothstep(.65,1.,t)); }
      void main(){
        vec2 s = vec2(vUv.x, 1. - vUv.y); float x = s.x * W, y = s.y * H;
        float xn = (s.x - .5) * 2.;
        float yE = HA * ${f(num("seam", .9))} * (1. - ${f(num("cv", .06))} * xn * xn);
        float sm = fbm(vec2(x * .012 + uT * .09, y * .035) * 1.3 + vec2(0., 3.)) * .6 + fbm(vec2(x * .03 - uT * .07, y * .08) + 7.) * .4;
        float d = yE - y + (sm - .5) * ${f(num("fz", 26))};      // pixels above the seam, broken up by the smoke
        vec3 sceneC = texture2D(uRT, vec2(s.x, 1. - y / HA)).rgb;
        // the valley behind: dark low, the haze thickens toward the horizon
        vec3 c = sceneC * (.38 + .62 * smoothstep(HA * .02, HA * .45, d));
        float smk = smoothstep(.3, .75, sm) * exp(-pow(max(d, 0.) / (HA * .3), 2.));
        c = mix(c, vec3(.075, .05, .05) + vec3(.16, .04, .015) * exp(-d / (HA * .12)), smk * .85);
        // the haze behind the castle's foot is lit from below, so the walls and towers separate from it
        c += vec3(.22, .095, .07) * exp(-pow((x - W * .5) / (W * ${f(num('cw', .17))}), 2.)) * exp(-pow((d - HA * .13) / (HA * .13), 2.)) * ${f(num('cg', .75))};
        // the far end of the baked floor sinks into the same smoke
        float a = smoothstep(-${f(num("fz", 26))} * .9, ${f(num("fz", 26))} * .5, d);
        gl_FragColor = vec4(c, a);
      }` }));
  (band.material as THREE.ShaderMaterial).uniforms.uLit.value = plateMat.uniforms.uLit.value;
  band.frustumCulled = false; band.renderOrder = 100; zone.scene.add(band);
  let lastEnergy = 0, seed = 1;
  return {
    scene: zone.scene, camera: cam, floor: CURVED_FLOOR, exposure: num("x", .9), bloom: .6, W, H, size, w, h,
    /** Draws the castle valley into its target and advances the forecourt; call it before the composite pass. t is still at Lv.1. */
    prepare(r: THREE.WebGLRenderer, t: number, dt: number, lv: 1 | 2 | 3, energy: number) {
      uT.value = t; plateMat.uniforms.uT.value = t;
      if (lv >= 3 && energy - lastEnergy > 0.12) { seed = (seed * 16807) % 2147483647; const u = seed / 2147483647, v = ((seed * 7) % 1000) / 1000; zone.impact((u - 0.5) * 60, -18 + v * 30, 4 + 12 * energy); }
      lastEnergy = energy;
      zoneA.update(t, dt, lv, camA.position.clone());
      zone.update(t, dt, lv, cam.position.clone().sub(zone.scene.position).divideScalar(S));
      const prev = r.getRenderTarget();
      r.setRenderTarget(rtA); r.setClearColor(0x000000, 1); r.render(zoneA.scene, camA); r.setRenderTarget(prev);
    },
    dispose() { zoneA.dispose(); zone.dispose(); rtA.dispose(); plateMat.dispose(); (band.material as THREE.ShaderMaterial).dispose(); [plateMat.uniforms.uLit, plateMat.uniforms.uGlow, plateMat.uniforms.uLL].forEach((u) => (u.value as THREE.Texture).dispose()); },
  };
}
export type HellCurved = ReturnType<typeof createHellCurved>;
