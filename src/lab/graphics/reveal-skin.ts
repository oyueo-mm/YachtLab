/**
 * GRAPHICS-METHOD-1: the candidate look of the reveal (the item rising out of the capsule, and the close-up of a won item).
 * The staging, timing and input stay those of reveal.ts. Two things change: the item no longer floats over a bare shadow
 * (a pool of the item's light on a dark floor catches it, with a slow breathing glow), and a die with a candidate surface
 * (scripts/art3d/dice) is shown with it, hollowed pips and all.
 */
import * as THREE from "three";
import type { RevealSkin } from "../crane/reveal";
import { dieGeometry } from "./die-geometry";
import { loadDieMaterial, NEXT_DICE } from "./dice-next";

function lightPool(tint: THREE.Color, rank: number) {
  const u = { show: { value: 0 }, t: { value: 0 }, tint: { value: tint.clone().lerp(new THREE.Color(0xfff2da), 0.45) }, k: { value: 0.5 + rank * 0.12 } };
  const m = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: "varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    // a wide soft pool, a tighter hot centre under the item and one faint ring where the light meets the floor
    fragmentShader: `uniform float show, t, k; uniform vec3 tint; varying vec2 p; void main(){
      float r = length(p); float pool = exp(-r * r * 0.20) * 0.55 + exp(-r * r * 1.4) * 0.55;
      float ring = smoothstep(0.07, 0.0, abs(r - (2.35 + 0.05 * sin(t * 0.9)))) * 0.22;
      float a = (pool + ring) * show * k * (0.9 + 0.1 * sin(t * 1.3)) * smoothstep(5.2, 2.6, r);
      gl_FragColor = vec4(tint * a * 0.55, 1.0); }`,
  });
  const g = new THREE.PlaneGeometry(11, 11); const mesh = new THREE.Mesh(g, m); mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0.004; mesh.renderOrder = -1;
  return { mesh, u, dispose: () => { g.dispose(); m.dispose(); } };
}

export const revealSkin: RevealSkin = {
  decorate: (scene, tint, rank) => { const p = lightPool(tint, rank); scene.add(p.mesh); return { tick: (t, show) => { p.u.t.value = t; p.u.show.value = Math.min(1, show * 1.2); }, dispose: () => { scene.remove(p.mesh); p.dispose(); } }; },
  die: async (itemId, env) => {
    const name = itemId.replace(/^dice\./, ""); if (!itemId.startsWith("dice.") || !NEXT_DICE.includes(name)) return null;
    const d = await loadDieMaterial(name, env); return { geometry: dieGeometry("high"), material: d.material, tick: d.tick, dispose: d.dispose };
  },
};
