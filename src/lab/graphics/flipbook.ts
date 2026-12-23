/** GRAPHICS-METHOD-1: plays an effect that was simulated offline (scripts/art3d/fx) as one flat picture per moment: 8×4 tiles, colour already multiplied by alpha. */
import * as THREE from "three";
import { loadMap } from "./baked";
import fire from "./assets/fx/fire.webp?url";
import frost from "./assets/fx/frost.webp?url";
import light from "./assets/fx/light.webp?url";
import nova from "./assets/fx/nova.webp?url";
import petal from "./assets/fx/petal.webp?url";
import volt from "./assets/fx/volt.webp?url";
import water from "./assets/fx/water.webp?url";

const URLS = { fire, frost, light, nova, petal, volt, water };
export type FlipId = keyof typeof URLS;
export const FLIP_SECONDS = 1.15;
/** Which simulated effect belongs to which die. */
export const LANDING: Record<string, FlipId> = { lava: "fire", hell_ember: "fire", frost: "frost", heaven_wing: "light", gold: "light", galaxy: "nova", space: "nova", ruby: "light", sakura: "petal", flower: "petal", thunder: "volt", abyss: "water", sea_pearl: "water" };

export async function loadFlipbook(id: FlipId) {
  const map = await loadMap(URLS[id], false); map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
  const u = { map: { value: map }, f: { value: -1 } }; const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: "varying vec2 p; void main(){ p = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    // two neighbouring moments are mixed, so 32 pictures move smoothly at any frame rate
    fragmentShader: "uniform sampler2D map; uniform float f; varying vec2 p; vec4 at(float i){ i = min(i, 31.0); vec2 c = vec2(mod(i, 8.0), floor(i / 8.0)); return texture2D(map, (c + 0.006 + vec2(p.x, 1.0 - p.y) * 0.988) / vec2(8.0, 4.0)); } void main(){ gl_FragColor = mix(at(floor(f)), at(floor(f) + 1.0), fract(f)); }",
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.rotation.x = -Math.PI / 2; mesh.visible = false;
  return { mesh, /** seconds since the start; outside the clip nothing is drawn */ at: (t: number) => { mesh.visible = t >= 0 && t < FLIP_SECONDS; u.f.value = (t / FLIP_SECONDS) * 32; }, dispose: () => { map.dispose(); geo.dispose(); mat.dispose(); } };
}
