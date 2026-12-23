/**
 * GRAPHICS-METHOD-1: candidate dice materials. The surface comes from scripts/art3d/dice (a solid cut out of a 3D pattern, so grain and veins run over the
 * edges); clear stones are lit from inside: the view ray is bent into the cube, bounced off its far walls and tinted by the distance it travels.
 */
import * as THREE from "three";
import { loadMap } from "./baked";

const FILES = import.meta.glob("./assets/dice/*.webp", { query: "?url", import: "default", eager: true }) as Record<string, string>;
type Inside = { kind: 0 | 1 | 2; tint: [number, number, number]; absorb: [number, number, number]; ior: number };
type Spec = { clearcoat?: number; coatRough?: number; env: number; masks?: boolean; glow?: { low: number; high: number; k: number }; inside?: Inside; sheen?: number };
const SPECS: Record<string, Spec> = {
  classic: { env: 0.55, clearcoat: 0.7, coatRough: 0.08 },
  wood_walnut: { env: 0.4, clearcoat: 0.35, coatRough: 0.3 },
  marble_black: { env: 0.75, clearcoat: 0.8, coatRough: 0.05 },
  gold: { env: 1.9, masks: true },
  ruby: { env: 1.0, clearcoat: 1, coatRough: 0.03, inside: { kind: 0, tint: [1.6, 0.21, 0.29], absorb: [0.18, 2.4, 1.9], ior: 1.76 } },
  frost: { env: 1.0, masks: true, inside: { kind: 1, tint: [0.80, 0.95, 1.0], absorb: [1.25, 0.42, 0.16], ior: 1.31 } },
  lava: { env: 0.3, masks: true, glow: { low: 0xd01800, high: 0xffc24a, k: 1.5 } },
  galaxy: { env: 0.9, clearcoat: 1, coatRough: 0.03, inside: { kind: 2, tint: [0.42, 0.30, 1.0], absorb: [1, 1, 1], ior: 1.45 } },
  heaven_wing: { env: 0.85, clearcoat: 0.6, coatRough: 0.06, masks: true },
  hell_ember: { env: 0.9, clearcoat: 0.9, coatRough: 0.05, masks: true, glow: { low: 0xc01400, high: 0xffb03c, k: 1.35 } },
};
export const NEXT_DICE = Object.keys(SPECS);

/** Random lattice for the noise inside clear dice. One filtered fetch replaces eight hashes, with the same shape of noise. */
function latticeTexture(): THREE.Data3DTexture {
  const n = 32, data = new Uint8Array(n * n * n * 4); let h = 0x2545f491;
  for (let i = 0; i < data.length; i++) { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; data[i] = h >>> 24; }
  const t = new THREE.Data3DTexture(data, n, n, n); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}

const INSIDE_HEAD = /* glsl */ `
uniform vec3 inTint, inAbsorb; uniform float inIor; uniform float uTime;
varying vec3 vObj, vObjN, vObjEye; varying vec3 vWx, vWy, vWz; varying float vPip;
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
uniform mediump sampler3D uLattice;
vec4 vn4(vec3 p){ vec3 i = floor(p), f = fract(p); return texture(uLattice, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 32.0); }
float vn(vec3 p){ return vn4(p).r; }
/** distance to the wall ahead, starting inside the cube */
float exitBox(vec3 o, vec3 d, out vec3 n){ vec3 t = (0.5 * sign(d) - o) / d; float m = min(t.x, min(t.y, t.z)); n = -sign(d) * step(t.xyz, vec3(m + 1e-5)); return max(m, 0.0); }
vec3 studio(vec3 d, float r){ vec3 w = normalize(vWx * d.x + vWy * d.y + vWz * d.z); return textureCubeUV(envMap, w, r).rgb; }
#if INSIDE_KIND == 1
// ice scatters the room into a smooth top-to-bottom gradient, so the sharp studio map is not needed
vec3 seen(vec3 d){ float h = normalize(vWx * d.x + vWy * d.y + vWz * d.z).y; return mix(vec3(0.16, 0.17, 0.19), vec3(0.86, 0.84, 0.82), smoothstep(-0.7, 0.9, h)); }
#else
vec3 seen(vec3 d){ return studio(d, 0.10); }
#endif
vec3 insideOf(){
  vec3 I = normalize(vObj - vObjEye), N = normalize(vObjN); vec3 d = refract(I, N, 1.0 / inIor); vec3 p = vObj * 0.985; vec3 n; vec3 sum = vec3(0.0); float len = 0.0;
#if INSIDE_KIND == 2
  // deep space held in resin: gas and stars at several depths slide past each other as the die turns
  float t = exitBox(p, d, n); vec3 a = vec3(0.012, 0.010, 0.045);
  for (int k = 0; k < 4; k++) { vec3 q = p + d * t * (float(k) + 0.5) / 4.0; vec3 qw = q + 0.22 * vn4(q * 3.0).gba; vec4 big = vn4(qw * 3.1 + 3.0); float c = big.r * 0.58 + vn(qw * 12.0) * 0.42; float g = smoothstep(0.46, 0.92, c);
    vec3 hue = mix(vec3(0.16, 0.24, 0.95), vec3(0.95, 0.22, 0.62), smoothstep(0.3, 0.75, big.g)); a += hue * g * 0.45 * (1.0 - float(k) * 0.10);
    vec3 s = q * 13.0; vec3 i = floor(s); float hs = h31(i + 7.0); if (hs > 0.955) { vec3 c2 = i + 0.5 + 0.3 * (vec3(h31(i + 1.0), h31(i + 2.0), h31(i + 3.0)) - 0.5); vec3 r = c2 - s; r -= d * dot(r, d); a += vec3(0.95, 0.93, 1.0) * smoothstep(0.16, 0.0, length(r)) * (0.8 + 0.5 * sin(uTime * 2.0 + hs * 90.0)) * 1.4; } }
  return a;
#else
  float amp = 1.0;
  for (int k = 0; k < (INSIDE_KIND == 1 ? 2 : 3); k++) {
    float t = exitBox(p, d, n); len += t; p += d * t;
  #if INSIDE_KIND == 0
    // cut stone: each far wall is a step-cut pavilion, rings of flat facets leaning toward its middle
    vec3 w = p * (1.0 - abs(n)); vec3 aw = abs(w); float mx = max(aw.x, max(aw.y, aw.z)); vec3 lean = sign(w) * step(vec3(mx - 1e-5), aw);
    float ring = floor(mx * 8.0); vec3 fn = normalize(n + lean * (0.16 + 0.15 * mod(ring, 2.0) + 0.05 * ring));
  #else
    vec3 fn = normalize(n + (vn4(p * 3.0).gba - 0.5) * 0.35);
  #endif
    vec3 tr = exp(-inAbsorb * len); vec3 o = refract(d, fn, inIor); float leak = dot(o, o) > 0.01 ? 0.75 : 0.06;
    sum += amp * leak * tr * seen(leak > 0.1 ? o : reflect(d, fn)); amp *= 1.0 - leak * 0.8; d = reflect(d, fn); p -= n * 0.002;
  }
  sum += amp * exp(-inAbsorb * len) * 0.35;
  #if INSIDE_KIND == 1
  // ice: a milky core with trapped air and a few fracture sheets
  vec3 q = vObj * 0.98; vec3 e = refract(I, N, 1.0 / inIor); float m = 0.0;
  for (int k = 0; k < 3; k++) { vec3 s = q + e * (0.10 + 0.26 * float(k)); float core = exp(-dot(s, s) * 5.0); m += core * (0.08 + 0.48 * smoothstep(0.55, 0.8, vn(s * 7.0))); m += 0.14 * smoothstep(0.016, 0.0, abs(vn(s * 3.1 + 4.0) - 0.5)) * (1.0 - 0.2 * float(k)); }
  return mix(sum * inTint + vec3(0.10, 0.30, 0.42), vec3(0.74, 0.91, 1.0), clamp(m, 0.0, 0.85));
  #endif
  return sum * inTint;
#endif
}`;

/** One material for the whole die (one draw call; the current dice need six materials). */
export async function loadDieMaterial(name: string, env: THREE.Texture): Promise<{ material: THREE.MeshPhysicalMaterial; tick: (t: number) => void; dispose: () => void }> {
  const s = SPECS[name]; const url = (k: string) => FILES[`./assets/dice/${name}.${k}.webp`];
  const [map, surf, mask] = await Promise.all([loadMap(url("c"), true, 1), loadMap(url("s"), false, 1), s.masks ? loadMap(url("m"), false, 1) : null]);
  // the sheets are stored top row first
  for (const t of [map, surf, mask]) if (t) { t.repeat.set(1, -1); t.offset.set(0, 1); }
  const time = { value: 0 }; const m = new THREE.MeshPhysicalMaterial({ map, normalMap: surf, roughnessMap: surf, roughness: 1, metalness: s.masks ? 1 : 0, metalnessMap: mask, envMap: env, envMapIntensity: s.env, clearcoat: s.clearcoat ?? 0, clearcoatRoughness: s.coatRough ?? 0.1, vertexColors: true });
  const inside = s.inside, lattice = inside && inside.kind > 0 ? latticeTexture() : null;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: time, uLattice: { value: lattice }, gLow: { value: new THREE.Color(s.glow?.low ?? 0) }, gHigh: { value: new THREE.Color(s.glow?.high ?? 0) }, gK: { value: s.glow?.k ?? 0 }, inTint: { value: new THREE.Vector3(...(inside?.tint ?? [1, 1, 1])) }, inAbsorb: { value: new THREE.Vector3(...(inside?.absorb ?? [0, 0, 0])) }, inIor: { value: inside?.ior ?? 1.5 } });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aPip; varying vec3 vObj, vObjN, vObjEye, vWx, vWy, vWz; varying float vPip;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvObj = position; vObjN = normal; vObjEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz; vWx = modelMatrix[0].xyz; vWy = modelMatrix[1].xyz; vWz = modelMatrix[2].xyz; vPip = aPip;");
    let f = sh.fragmentShader;
    // surface sheet: r, g = normal, b = roughness; mask sheet: r = metal, g = glow or frost cover
    f = f.replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * texture2D(roughnessMap, vRoughnessMapUv).b;").replace("#include <metalnessmap_fragment>", s.masks ? "vec3 masks = texture2D(metalnessMap, vMetalnessMapUv).rgb; float metalnessFactor = masks.r;" : "float metalnessFactor = 0.0;")
      .replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replace("vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;", "vec3 mapN; mapN.xy = texture2D( normalMap, vNormalMapUv ).xy * 2.0 - 1.0; mapN.z = sqrt(max(0.0, 1.0 - dot(mapN.xy, mapN.xy)));"));
    if (s.glow) f = f.replace("#include <common>", "#include <common>\nuniform vec3 gLow, gHigh; uniform float gK, uTime; varying vec3 vObj;")
      .replace("#include <emissivemap_fragment>", "float gl = masks.g; gl *= 0.86 + 0.14 * sin(uTime * 1.7 + vObj.x * 5.0 + vObj.y * 4.0); totalEmissiveRadiance += gK * gl * mix(gLow, gHigh, smoothstep(0.25, 0.95, gl));");
    if (inside) f = f.replace("#include <envmap_physical_pars_fragment>", `#include <envmap_physical_pars_fragment>\n#define INSIDE_KIND ${inside.kind}\n${INSIDE_HEAD}`)
      .replace("#include <opaque_fragment>", `float cover = max(smoothstep(0.4, 0.6, vPip), ${s.masks ? "masks.g" : "0.0"}); float fr = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 5.0);
        if (cover < 0.98) outgoingLight = mix(insideOf() * (1.0 - 0.6 * fr) * vColor.r + totalSpecular${s.clearcoat ? " + clearcoatSpecularDirect * material.clearcoat + clearcoatSpecularIndirect * material.clearcoat" : ""}, outgoingLight, cover);\n#include <opaque_fragment>`);
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `die-${s.masks ? 1 : 0}-${s.glow ? 1 : 0}-${inside?.kind ?? "x"}`;
  return { material: m, tick: (t) => { time.value = t; }, dispose: () => { m.dispose(); map.dispose(); surf.dispose(); mask?.dispose(); lattice?.dispose(); } };
}
