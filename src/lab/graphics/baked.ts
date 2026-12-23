/**
 * GRAPHICS-METHOD-1: shared runtime for models made in Blender (scripts/art3d). A model arrives as a GLB plus small WebP maps: light that never
 * changes is path-traced offline and baked, so the phone only looks it up; what it still computes is what must answer motion (reflections and the
 * shadows of moving parts). Lab only until the OWNER adopts a candidate.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Must match LIGHTMAP_SCALE in scripts/art3d/lib/bake.py. Cycles stores irradiance / PI. */
const LIGHTMAP_SCALE = 4;

export async function loadGlb(url: string): Promise<THREE.Group> {
  const buf = await (await fetch(url)).arrayBuffer();
  return (await new GLTFLoader().parseAsync(buf, "")).scene;
}
async function bitmap(url: string) {
  const blob = await (await fetch(url)).blob();
  return createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}
export async function loadMap(url: string, srgb: boolean, channel = 0): Promise<THREE.Texture> {
  const t = new THREE.Texture(await bitmap(url));
  t.flipY = false; t.channel = channel; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
/** An equirectangular view rendered from inside the model, stored as (value / 32) ^ 1/4 in 8 bits. */
export async function loadPanorama(url: string): Promise<THREE.DataTexture> {
  const b = await bitmap(url); const c = document.createElement("canvas"); c.width = b.width; c.height = b.height;
  const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(b, 0, 0); b.close();
  const src = g.getImageData(0, 0, c.width, c.height).data; const out = new Uint16Array(c.width * c.height * 4);
  const lut = Array.from({ length: 256 }, (_, v) => THREE.DataUtils.toHalfFloat(Math.pow(v / 255, 4) * 32)); const one = THREE.DataUtils.toHalfFloat(1);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = (y * c.width + x) * 4, o = ((c.height - 1 - y) * c.width + x) * 4;
    out[o] = lut[src[i]]; out[o + 1] = lut[src[i + 1]]; out[o + 2] = lut[src[i + 2]]; out[o + 3] = one;
  }
  const t = new THREE.DataTexture(out, c.width, c.height, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** Gives every material of a still model its baked light (diffuse) and baked occlusion (keeps reflections out of corners). */
export function applyBakedLight(root: THREE.Object3D, light: THREE.Texture, ao: THREE.Texture, envOf: (name: string) => { map: THREE.Texture; k: number }) {
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const s = mat as THREE.MeshPhysicalMaterial; const e = envOf(s.name);
      s.lightMap = light; s.lightMapIntensity = Math.PI * LIGHTMAP_SCALE; s.aoMap = ao; s.aoMapIntensity = 1; s.envMap = e.map; s.envMapIntensity = e.k; s.vertexColors = false;
    }
  });
}
/** Baked light already contains the room; the environment must only add mirror-like reflections, never a second ambient light. */
export function specularOnlyEnv(mat: THREE.Material) {
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <lights_fragment_maps>", THREE.ShaderChunk.lights_fragment_maps.replace("iblIrradiance += getIBLIrradiance( geometryNormal );", "")); };
  mat.customProgramCacheKey = () => "baked-spec-env";
}

/** Clear moulded plastic or glass: see-through face on, milky toward the edge, full-strength highlights at every angle. Same curve as clear_plastic() in Blender. */
export function clearShell(env: THREE.Texture, o: { tint?: number; face?: number; edge?: number; power?: number; env?: number; roughness?: number; side?: THREE.Side }) {
  const m = new THREE.MeshPhysicalMaterial({ color: o.tint ?? 0xeaf4ff, roughness: o.roughness ?? 0.04, metalness: 0, transparent: true, depthWrite: false, envMap: env, envMapIntensity: o.env ?? 1, side: o.side ?? THREE.FrontSide, premultipliedAlpha: true });
  const face = (o.face ?? 0.05).toFixed(3), edge = (o.edge ?? 0.55).toFixed(3), power = (o.power ?? 2.6).toFixed(2);
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `
      float shellF = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), ${power});
      float shellA = mix(${face}, ${edge}, shellF);
      vec3 spec = totalSpecular;
      gl_FragColor = vec4(totalDiffuse * shellA + spec, clamp(shellA + 0.6 * max(spec.r, max(spec.g, spec.b)), 0.0, 1.0));`)
      .replace("#include <premultiplied_alpha_fragment>", "");
  };
  m.customProgramCacheKey = () => `shell-${face}-${edge}-${power}`;
  return m;
}
