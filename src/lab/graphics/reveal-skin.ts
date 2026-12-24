/**
 * GRAPHICS-METHOD-1: the candidate look of the reveal (the item rising out of the capsule, and the close-up of a won item).
 * The staging, timing and input stay those of reveal.ts. Two things change: the item no longer floats over a bare shadow
 * (a lacquered plinth with a gold inlay under it, in front of the machine's own blurred arcade, lit from one side so its shadow lands on the plinth), and a die with a candidate surface
 * (scripts/art3d/dice) is shown with it, hollowed pips and all.
 */
import { boardPlace } from "./board-place";
import * as THREE from "three";
import arcadeUrl from "./assets/crane/reveal-arcade.webp?url";
import plinthUrl from "./assets/crane/plinth-top.webp?url";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import type { RevealSkin } from "../crane/reveal";
import { boardStillUrl } from "../../play/board-stills";
import { dieGeometry } from "../../dice3d/next/geometry";
import { loadDieMaterial, NEXT_DICE } from "../../dice3d/next/material";
import { markNextDieFailed, nextDiceForced, nextDieOf } from "../../dice3d/next/rollout";
import { studioScene } from "../../dice3d/studio-env";
import { loadDiceTable } from "../../dice3d-loader";
import { itemById, lookAt } from "../../economy/live/catalog";

/** The arcade behind the machine, out of focus: a Blender render (scripts/art3d/scenes/reveal_arcade.py) with real depth of field, so the bulbs are round bokeh and the cabinets are glowing silhouettes. */
function bokeh(): THREE.Texture {
  const t = new THREE.Texture(); t.colorSpace = THREE.SRGBColorSpace;
  const img = new Image(); img.onload = () => { t.image = img; t.needsUpdate = true; }; img.src = arcadeUrl; return t;
}

/** The shop's own picture of a board (its build-time still, the same one the shop card shows), else the board's drawn floor; null leaves the plain slab. */
async function boardFace(id: string): Promise<CanvasImageSource | null> {
  const url = await boardStillUrl(id);
  if (url) { const img = new Image(); img.src = url; await img.decode(); return img; }
  return null;
}

/** The machine's own colours: the item stands on a navy lacquer plinth with a gold ring, the room behind is the arcade the machine stands in. */
function stage(scene: THREE.Scene, tint: THREE.Color, rank: number, r: THREE.WebGLRenderer, lights: { key: THREE.SpotLight; rim: THREE.DirectionalLight; hemi: THREE.HemisphereLight }) {
  const own: { dispose: () => void }[] = []; const keep = <T extends { dispose: () => void }>(x: T) => (own.push(x), x);
  // the room: soft arcade light, cropped like CSS "cover" to this frame
  const bg = keep(bokeh()); scene.background = bg; scene.backgroundIntensity = 1; scene.fog = new THREE.Fog(0x0a1224, 14, 30);
  // one clear lamp from above and a little to the front-left; the item's shadow is a soft blob right under it (a hard shadow map read as an unexplained dark block far from the item)
  lights.key.position.set(-1.3, 9.2, 2.6); lights.key.color.setHex(0xffe9cf); lights.key.angle = 0.42; lights.key.penumbra = 0.9; lights.key.castShadow = false; lights.hemi.color.setHex(0x8fa6d8); lights.hemi.groundColor.setHex(0x0a0e1a);
  // the plinth: dark lacquer top that reflects the room, a gold inlay ring, a brushed steel rim
  const top = keep(new THREE.MeshStandardMaterial({ color: 0x07102e, emissive: 0x0a1a48, emissiveIntensity: 0.75, roughness: 0.75, metalness: 0.1, envMapIntensity: 0.05 }));
  const rim = keep(new THREE.MeshStandardMaterial({ color: 0x8d97ab, roughness: 0.38, metalness: 1, envMapIntensity: 0.8 }));
  const gold = keep(new THREE.MeshStandardMaterial({ color: 0xd9a64a, roughness: 0.28, metalness: 1, envMapIntensity: 1.2 }));
  // a material's own envMap is what makes its envMapIntensity count (the scene's environment ignores it): the lacquer must reflect little, the metals a lot
  for (const m of [top, rim, gold]) m.envMap = scene.environment;
  // the top comes from Blender (scripts/art3d/scenes/reveal_plinth.py): lacquer, gold inlay and steel bevel lit by the same upper-left lamp as the stage, so no realtime light is needed on it
  const side = keep(new THREE.CylinderGeometry(2.0, 2.15, 0.26, 96, 1, true)); const disc = new THREE.Mesh(side, rim); disc.position.y = -0.131;
  const tex = keep(new THREE.Texture()); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const img = new Image(); img.onload = () => { tex.image = img; tex.needsUpdate = true; }; img.src = plinthUrl;
    // a half-size mirror pass of the room and the item: only the lacquer shows it, softly, over the baked top
  const mirror = new Reflector(new THREE.CircleGeometry(2.0, 96), { textureWidth: 384, textureHeight: 384, clipBias: 0.003, multisample: 0, shader: {
    name: "PlinthMirror", uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, tMap: { value: tex }, k: { value: 0.35 } },
    vertexShader: "uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vP; void main(){ vUv = textureMatrix * vec4(position, 1.0); vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform sampler2D tDiffuse, tMap; uniform float k; varying vec4 vUv; varying vec2 vP; void main(){ vec4 base = texture2D(tMap, vP / 2.2 * 0.5 + 0.5); vec3 r = min(texture2DProj(tDiffuse, vUv).rgb, vec3(1.2)); float lac = smoothstep(1.9, 1.78, length(vP)); vec3 c = mix(base.rgb, base.rgb * 0.45 + r * 1.1, k * lac); c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.72) * 0.92; gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}" } });
  const cap = mirror; cap.rotation.x = -Math.PI / 2; cap.position.y = 0.003; keep({ dispose: () => mirror.dispose() });
  const g = new THREE.Group(); g.add(disc, cap); g.scale.set(0.9, 1, 0.9); scene.add(g); // a little smaller and greyer than the first pass: the product, not the plinth, is the subject
  // the item's own light, kept small: a pool under it on the lacquer (the colour is the rank's, never a wash over the room)
  const u = { show: { value: 0 }, tint: { value: tint.clone().lerp(new THREE.Color(0xffe2b0), 0.75) }, k: { value: 0.17 + rank * 0.03 } };
  const pm = keep(new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: "varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform float show, k; uniform vec3 tint; varying vec2 p; void main(){ float r = length(p); float a = (exp(-r * r * 0.55) * 0.6 + exp(-r * r * 2.6) * 0.5) * show * k * smoothstep(1.9, 1.0, r); gl_FragColor = vec4(tint * a * 0.5, 1.0); }" }));
  const pg = keep(new THREE.PlaneGeometry(6, 6)); const pool = new THREE.Mesh(pg, pm); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.01; pool.renderOrder = -1; scene.add(pool);
  const bm = keep(new THREE.ShaderMaterial({ uniforms: { show: u.show }, transparent: true, depthWrite: false,
    vertexShader: "varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform float show; varying vec2 p; void main(){ float r = length(p * vec2(1.0, 1.15)); gl_FragColor = vec4(0.0, 0.0, 0.02, 0.7 * show * exp(-r * r * 1.7) * smoothstep(1.9, 0.9, r)); }" }));
  const blob = new THREE.Mesh(pg, bm); blob.rotation.x = -Math.PI / 2; blob.position.set(0.4, 0.006, -0.3); // the lamp is up-left and in front, so the shadow falls right and back
  scene.add(blob);
  // the item's light spilling down onto the plinth: a faint cone from the item to the lacquer (it ties the two together)
  const cu = { show: u.show, tint: u.tint };
  const cm = keep(new THREE.ShaderMaterial({ uniforms: cu, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: "varying float h; varying float f; void main(){ h = position.y / 1.45 + 0.5; vec4 mv = modelViewMatrix * vec4(position, 1.0); f = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }",
    fragmentShader: "uniform float show; uniform vec3 tint; varying float h; varying float f; void main(){ float a = pow(clamp(1.0 - h, 0.0, 1.0), 1.6) * 0.09 * show * pow(f, 2.0); gl_FragColor = vec4(tint * a, 1.0); }" }));
  const cg = keep(new THREE.CylinderGeometry(0.55, 1.15, 1.45, 40, 1, true)); const cone = new THREE.Mesh(cg, cm); cone.position.y = 0.73; scene.add(cone);
  const size = new THREE.Vector2();
  return {
    tick: (_t: number, show: number) => {
      u.show.value = Math.min(1, show * 1.2); r.getSize(size); const k = size.x / Math.max(1, size.y) / 1.6; bg.repeat.set(Math.min(1, k), Math.min(1, 1 / k)); bg.offset.set((1 - bg.repeat.x) / 2, (1 - bg.repeat.y) / 2);
    },
    dispose: () => { scene.remove(g, pool, blob, cone); own.forEach((d) => d.dispose()); },
  };
}

/** The die's pictures start with the sealed capsule; past this the painted die takes the stage, so the plinth is never left empty. */
export const DIE_WAIT_MS = 2000;
/** `p`, or null once `ms` have gone by; what arrives after that goes to `late`. */
export function inTime<T>(p: Promise<T>, ms: number, late: (v: T) => void): Promise<T | null> {
  return new Promise((resolve, reject) => {
    let over = false; const timer = setTimeout(() => { over = true; resolve(null); }, ms);
    p.then((v) => { clearTimeout(timer); if (over) late(v); else resolve(v); }, (e) => { clearTimeout(timer); if (!over) reject(e); });
  });
}
/**
 * The won die as the game's own table draws it (D-1712): the same list, level and fallbacks (switched off, a failed picture or shader, a software renderer: the painted die).
 * null = the painted die.
 */
const dieOfGame: NonNullable<RevealSkin["die"]> = async (itemId, _env, o) => {
  const item = itemById(itemId), look = item && lookAt(item, o.level).dice, ref = look ? nextDieOf(look) : null;
  if (!ref || (!nextDiceForced() && (await loadDiceTable())?.softwareGL(o.renderer) !== false)) return null;
  // the table's own studio light: the machine's teal cloth and blue arcade would turn gold green
  const pm = new THREE.PMREMGenerator(o.renderer), room = studioScene(), light = pm.fromScene(room.scene, 0.03); room.dispose(); pm.dispose();
  try {
    const d = await inTime(loadDieMaterial(ref.name, light.texture, ref.level), DIE_WAIT_MS, (late) => late.dispose());
    if (!d) { light.dispose(); return null; } // a slow line, not a broken die: the next one may still have it
    d.lite(o.low); const before = o.renderer.debug.onShaderError;
    // programs of this renderer other than the die's keep the handler they had
    o.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      if (!gl.getShaderSource(fs)?.includes("vPip")) return before?.(gl, program, vs, fs);
      markNextDieFailed(ref.name, gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || "link"); window.setTimeout(o.broken, 0);
    };
    return { geometry: dieGeometry(o.low ? "low" : "high"), material: d.material, tick: d.tick, dispose: () => { o.renderer.debug.onShaderError = before; d.dispose(); light.dispose(); } };
  } catch (e) { light.dispose(); markNextDieFailed(ref.name, e); return null; }
};

export const makeRevealSkin = (gameDice = false): RevealSkin => ({
  restraint: 0.22, boardFace, boardPlace,
  // portrait is the reference frame; a wide frame has less height, so the item is smaller and held higher and the camera looks lower: the whole plinth shows and the caption stays clear
  frame: (a) => (a < 0.95 ? { scale: 1, hover: 1.55, look: 0.8, far: 1.22, board: 2.1 } : a < 1.5 ? { scale: 0.8, hover: 1.1, look: 0.1, far: 1.3, board: 1.6 } : { scale: 0.75, hover: 0.95, look: -0.15, far: 1.55, board: 1.35 }),
  decorate: (scene, tint, rank, renderer, lights) => stage(scene, tint, rank, renderer, lights),
  die: gameDice ? dieOfGame : async (itemId, env) => {
    const name = itemId.replace(/^dice\./, ""); if (!itemId.startsWith("dice.") || !NEXT_DICE.includes(name)) return null;
    const d = await loadDieMaterial(name, env); return { geometry: dieGeometry("high"), material: d.material, tick: d.tick, dispose: d.dispose };
  },
});
