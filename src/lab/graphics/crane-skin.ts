/**
 * GRAPHICS-METHOD-1: the claw machine rebuilt in Blender (scripts/art3d/scenes/crane*.py) for the existing engine. The dimensions, joints and the
 * claw's linkage are those of parts.ts, so physics and play are identical; only what is drawn changes.
 */
import * as THREE from "three";
import { DIM, DECK_TILT, deckY, type Cabinet, type CapsuleKit, type Claw, type Controls, type Gantry } from "../crane/parts";
import type { CraneSkin, CraneSkinParts } from "../crane/engine";
import type { Mats } from "../crane/materials";
import { makeRevealSkin } from "./reveal-skin";
import { loadPlaces } from "./board-place";
import { applyBakedLight, clearShell, loadGlb, loadMap, loadPanorama, specularOnlyEnv } from "./baked";
import bodyUrl from "./assets/crane/body.glb?url";
import partsUrl from "./assets/crane/parts.glb?url";
import pileUrl from "./assets/crane/pile.glb?url";
import heroUrl from "./assets/crane/hero.glb?url";
import lightUrl from "./assets/crane/light.webp?url";
import aoUrl from "./assets/crane/ao.webp?url";
import backdropUrl from "./assets/crane/backdrop.webp?url";
import envInUrl from "./assets/crane/env-in.webp?url";
import envOutUrl from "./assets/crane/env-out.webp?url";

/** `gameDice`: a won die is shown in the material the game itself gives it (the shop), not in the candidate material (the lab). */
export async function loadCraneSkin({ gameDice = false } = {}): Promise<CraneSkin> {
  const [body, parts, pile, hero, light, ao, panIn, panOut, backdrop] = await Promise.all([loadGlb(bodyUrl), loadGlb(partsUrl), loadGlb(pileUrl), loadGlb(heroUrl), loadMap(lightUrl, true, 1), loadMap(aoUrl, false, 1), loadPanorama(envInUrl), loadPanorama(envOutUrl), loadMap(backdropUrl, true)]);
  void loadPlaces().catch(() => {}); // the boards' scenes follow quietly, after the machine's own files; a reveal that needs one asks again
  return (renderer, pm, low) => build(renderer, pm, low, gameDice, { body: body.clone(true), parts: parts.clone(true), pile: pile.clone(true), hero: hero.clone(true), light, ao, panIn, panOut, backdrop });
}

type Files = { body: THREE.Group; parts: THREE.Group; pile: THREE.Group; hero: THREE.Group; light: THREE.Texture; ao: THREE.Texture; panIn: THREE.Texture; panOut: THREE.Texture; backdrop: THREE.Texture };
const FINGERS = 3, PIV_R = 0.34, PIV_Y = -0.4, LINK_LEN = 0.5, LINK_AT = 0.3;

function build(_r: THREE.WebGLRenderer, pm: THREE.PMREMGenerator, low: boolean, gameDice: boolean, f: Files): CraneSkinParts {
  const envIn = pm.fromEquirectangular(f.panIn).texture, envOut = pm.fromEquirectangular(f.panOut).texture;
  const own: { dispose: () => void }[] = [envIn, envOut]; const keep = <T extends { dispose: () => void }>(x: T) => (own.push(x), x);

  // ---- the still body: baked light, reflections only
  const still = new THREE.Scene(); const glassG = new THREE.Group();
  const bodyMesh = f.body.getObjectByName("body")!, glass = f.body.getObjectByName("glass")!;
  const inside = new Set(["velvet", "felt"]);
  bodyMesh.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = keep((m.material as THREE.Material).clone()); specularOnlyEnv(m.material as THREE.Material); } });
  applyBakedLight(bodyMesh, f.light, f.ao, (n) => (inside.has(n) ? { map: envIn, k: 0.35 } : { map: envOut, k: 1 }));
  still.add(bodyMesh);
  // a brushed plate is never a pure mirror: let part of the baked light through so it does not go black where nothing bright is reflected
  bodyMesh.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined; if (m?.name === "alu") { m.metalness = 0.55; m.roughness = 0.36; } });
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(40, 30)), keep(groundGlow())); ground.rotation.x = -Math.PI / 2; ground.position.set(0, -3.07, 2); ground.renderOrder = -1; still.add(ground);
  const bulbs = marqueeBulbs(bodyMesh, keep); still.add(bulbs.points);
  bodyMesh.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).name === "sign") m.material = keep(signGlow()); });
  const pane = keep(clearShell(envOut, { tint: 0xdfeeff, face: 0.012, edge: 0.22, power: 3, env: 0.8, side: THREE.DoubleSide }));
  glass.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = pane; m.renderOrder = 10; } });
  glassG.add(glass);

  // ---- moving parts: PBR with baked vertex occlusion, reflecting the inside of the cabinet
  const node = (n: string) => f.parts.getObjectByName(n)!; const cache = new Map<string, THREE.MeshPhysicalMaterial>();
  const dress = (root: THREE.Object3D, env: THREE.Texture, k = 1) => {
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0);
    root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; const src = m.material as THREE.MeshPhysicalMaterial; const key = src.name + (env === envIn ? "i" : "o");
      let c = cache.get(key); if (!c) { c = keep(src.clone()); c.envMap = env; c.envMapIntensity = k; c.vertexColors = true; if (low) c.clearcoat = 0; cache.set(key, c); }
      m.material = c; m.castShadow = m.receiveShadow = true;
    });
    return root;
  };
  const gBridge = new THREE.Group(); gBridge.position.y = DIM.railY; gBridge.add(dress(node("bridge"), envIn));
  const carriage = new THREE.Group(); carriage.add(dress(node("carriage"), envIn)); gBridge.add(carriage);
  const led = new THREE.Mesh(keep(new THREE.SphereGeometry(0.04, 12, 8)), keep(new THREE.MeshBasicMaterial({ color: 0x57f2a0, toneMapped: false }))); led.position.set(0.16, -0.22, 0.47); carriage.add(led);
  const anchor = new THREE.Object3D(); anchor.position.y = -0.6; carriage.add(anchor);
  const gg = new THREE.Group(); gg.add(gBridge);
  const gantry: Gantry = { group: gg, bridge: gBridge, carriage, anchor, led, dispose: () => {} };

  const claw = buildClaw(dress(node("claw_head"), envIn), dress(node("claw_collar"), envIn), dress(node("claw_link"), envIn), dress(node("claw_finger"), envIn));

  // ---- controls on the deck
  const cg = new THREE.Group(); cg.position.set(0, deckY(3.3) + 0.04, 3.3); cg.rotation.x = DECK_TILT;
  const stickRoot = new THREE.Group(); stickRoot.position.set(-1.35, 0, 0); stickRoot.add(dress(node("stick_base"), envOut));
  const stick = new THREE.Group(); stick.position.y = 0.2; stick.add(dress(node("stick"), envOut)); stickRoot.add(stick);
  const ball = new THREE.Mesh(keep(new THREE.SphereGeometry(0.26, 8, 6)), keep(new THREE.MeshBasicMaterial({ visible: false }))); ball.position.y = 0.98; stick.add(ball);
  const btnRoot = new THREE.Group(); btnRoot.position.set(1.25, 0, 0); btnRoot.add(dress(node("button_base"), envOut));
  const button = new THREE.Group(); const capNode = dress(node("button_cap"), envOut); button.add(capNode); btnRoot.add(button); cg.add(stickRoot, btnRoot);
  let cap: THREE.Mesh | null = null; capNode.traverse((o) => { if ((o as THREE.Mesh).isMesh) cap = o as THREE.Mesh; });
  const sw = new THREE.Vector3(), bw = new THREE.Vector3();
  const controls: Controls = { group: cg, stick, ball, button, cap: cap!, stickWorld: () => ball.getWorldPosition(sw), buttonWorld: () => cap!.getWorldPosition(bw), dispose: () => {} };

  // ---- the only moving-shadow receivers on the baked body: prize floor and back wall
  const sh = keep(new THREE.ShadowMaterial({ opacity: 0.5, color: 0x01100f }));
  const floorShape = new THREE.Shape([[-3.3, -2.5], [3.3, -2.5], [3.3, 2.5], [-3.3, 2.5]].map(([x, y]) => new THREE.Vector2(x, y)));
  const h = 0.98, hx = DIM.chuteX, hy = -DIM.chuteZ; floorShape.holes.push(new THREE.Path([[hx - h, hy - h], [hx - h, hy + h], [hx + h, hy + h], [hx + h, hy - h]].map(([x, y]) => new THREE.Vector2(x, y))));
  const fs = new THREE.Mesh(keep(new THREE.ShapeGeometry(floorShape)), sh); fs.rotation.x = -Math.PI / 2; fs.position.y = 0.012; fs.receiveShadow = true;
  const cab = new THREE.Group(); cab.add(glassG, fs);
  const flapGeo = keep(new THREE.PlaneGeometry(1.75, 0.9, 1, 4)); flapGeo.translate(0, -0.45, 0);
  const flap = new THREE.Mesh(flapGeo, keep(new THREE.MeshPhysicalMaterial({ color: 0x141722, roughness: 0.5, transparent: true, opacity: 0.86, side: THREE.DoubleSide, envMap: envOut })));
  flap.position.set(2.15, -0.94, 3.76); cab.add(flap);
  const key = new THREE.SpotLight(0xffeccf, 150, 0, 1.0, 0.9, 1.6); key.position.set(-0.7, DIM.topY - 0.2, 0.9); key.target.position.set(0, 0, 0.1);
  key.castShadow = true; key.shadow.mapSize.setScalar(low ? 1024 : 2048); key.shadow.bias = -0.0003; key.shadow.normalBias = 0.03; key.shadow.camera.near = 1; key.shadow.camera.far = 14; key.shadow.radius = 4;
  cab.add(key, key.target);
  const cabinet: Cabinet = { group: cab, chuteMouth: new THREE.Vector3(2.15, -1.6, DIM.deckFrontZ), trayFloorY: DIM.trayY, keyLight: key, flap, dispose: () => {} };

  const front = new THREE.DirectionalLight(0xffe9d2, 0.6); front.position.set(-9, 13, 14);

  return {
    env: envIn, mats: { buttonCap: (cap as unknown as THREE.Mesh).material, steel: cache.get("chromei")!, dispose: () => {} } as unknown as Mats,
    cabinet, gantry, claw, controls, kit: capsuleKit(f.pile, envIn, low, false, keep), hero: capsuleKit(f.hero, envOut, low, true, keep), reveal: makeRevealSkin(gameDice), trayLight: { lamps: 0.16, env: 0.28 }, still, background: f.backdrop, lights: [front], exposure: 1, fit: 6.95,
    update: (dt, phase, aspect) => {
      bulbs.step(dt, phase === "caught" ? 2 : phase === "idle" || phase === "intro" ? 0 : 1);
      // the backdrop is one wide picture: keep its proportions and crop, like CSS "cover"
      const k = aspect / 1.6; f.backdrop.repeat.set(Math.min(1, k), Math.min(1, 1 / k)); f.backdrop.offset.set((1 - f.backdrop.repeat.x) / 2, (1 - f.backdrop.repeat.y) / 2);
    },
    dispose: () => own.forEach((d) => d.dispose()),
  };
}

/** The lit sign: a warm lightbox, brightest in the middle, deeper amber toward the frame. */
function signGlow() {
  return new THREE.ShaderMaterial({
    vertexShader: "varying vec2 p; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); p = vec2(w.x / 3.0, (w.y - 7.55) / 0.62); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 p; void main(){ float d = clamp(length(p * vec2(0.92, 0.62)), 0.0, 1.0);
      vec3 c = mix(vec3(1.35, 0.86, 0.40), vec3(0.62, 0.17, 0.025), smoothstep(0.05, 1.0, d)); gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
}

/** The floor the cabinet stands on: a contact shadow under the body and the faint pool of light its front throws. Fades out into the backdrop. */
function groundGlow() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: "varying vec2 p; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); p = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `varying vec2 p; void main(){
      vec2 q = abs(p - vec2(0.0, 0.4)) - vec2(3.6, 3.2); float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      float pool = exp(-max(d, 0.0) * 0.42); float shade = exp(-max(d, 0.0) * 1.9);
      vec3 c = mix(vec3(0.030, 0.050, 0.130), vec3(0.150, 0.105, 0.085), pool * smoothstep(1.0, 5.0, p.y)) * (1.0 - 0.94 * shade);
      gl_FragColor = vec4(c, clamp(pool * 1.25, 0.0, 1.0));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
}

/** One soft halo per marquee bulb, drawn as points in a single call. They breathe while idle, chase while the claw works and all flash on a catch. */
function marqueeBulbs(body: THREE.Object3D, keep: <T extends { dispose: () => void }>(x: T) => T) {
  const at: THREE.Vector3[] = []; const v = new THREE.Vector3(); body.updateWorldMatrix(true, true);
  body.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || (m.material as THREE.Material).name !== "bulb") return; const p = m.geometry.getAttribute("position");
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const hit = at.find((q) => q.distanceToSquared(v) < 0.03); if (!hit) at.push(v.clone()); }
  });
  const mid = new THREE.Vector3(0, 7.55, 0); at.sort((a, b) => Math.atan2(a.y - mid.y, a.x) - Math.atan2(b.y - mid.y, b.x));
  const g = keep(new THREE.BufferGeometry()); g.setAttribute("position", new THREE.Float32BufferAttribute(at.flatMap((q) => [q.x, q.y, q.z + 0.12]), 3)); g.setAttribute("n", new THREE.Float32BufferAttribute(at.map((_, i) => i / at.length), 1));
  const u = { t: { value: 0 }, mode: { value: 0 }, px: { value: 600 } };
  const mat = keep(new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float n; uniform float t, mode, px; varying float k; void main(){
      float idle = 0.62 + 0.18 * sin(t * 1.6 + n * 12.566); float chase = 0.3 + 0.9 * smoothstep(0.55, 1.0, fract(n * 6.0 - t * 1.4)); float flash = 0.35 + 0.85 * step(0.5, fract(t * 3.0 + step(0.5, fract(n * ${(at.length / 2).toFixed(1)})) * 0.5));
      k = mix(mix(idle, chase, clamp(mode, 0.0, 1.0)), flash, clamp(mode - 1.0, 0.0, 1.0)); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = px * 0.62 / -p.z; }`,
    fragmentShader: "varying float k; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.6); gl_FragColor = vec4(vec3(1.0, 0.66, 0.30) * a * k, 1.0); }",
  }));
  const points = new THREE.Points(g, mat); points.frustumCulled = false; let mode = 0;
  points.onBeforeRender = (r, _s, cam) => { u.px.value = (r.domElement.height * (cam as THREE.PerspectiveCamera).projectionMatrix.elements[5]) / 2; };
  return { points, step: (dt: number, want: number) => { mode += (want - mode) * Math.min(1, dt * 5); u.t.value += dt; u.mode.value = mode; } };
}

/** parts.ts linkage with the modelled pieces: fingers turn on their pins, the collar slides to where the fixed-length links reach. */
function buildClaw(head: THREE.Object3D, collar: THREE.Object3D, link0: THREE.Object3D, finger0: THREE.Object3D): Claw {
  const group = new THREE.Group(); group.add(head, collar); const grip = new THREE.Object3D(); grip.position.y = -1.25; group.add(grip);
  const fingers = Array.from({ length: FINGERS }, (_, i) => {
    const angle = (i / FINGERS) * Math.PI * 2; const arm = new THREE.Group(); arm.rotation.y = angle; arm.position.y = PIV_Y; group.add(arm);
    const pivot = new THREE.Group(); pivot.position.x = PIV_R; arm.add(pivot); pivot.add(i ? finger0.clone(true) : finger0);
    const tip = new THREE.Object3D(); tip.position.set(0.11, -1.1, 0); pivot.add(tip); const link = i ? link0.clone(true) : link0; group.add(link);
    return { pivot, link, tip, angle };
  });
  const a = new THREE.Vector3(), c = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), eul = new THREE.Euler();
  const attach = (f: (typeof fingers)[number]) => { f.pivot.updateMatrix(); a.set(0.14, -LINK_AT, 0).applyMatrix4(f.pivot.matrix).applyEuler(eul.set(0, f.angle, 0)); a.y += PIV_Y; return a; };
  const setOpen = (open: number) => {
    const phi = THREE.MathUtils.lerp(-0.04, 0.46, Math.max(0, Math.min(1, open))); let y = 0;
    for (const f of fingers) { f.pivot.rotation.z = phi; attach(f); const r = Math.max(0, Math.hypot(a.x, a.z) - 0.1); y += a.y + Math.sqrt(Math.max(0.01, LINK_LEN * LINK_LEN - r * r)); }
    y /= FINGERS; collar.position.y = y;
    for (const f of fingers) { attach(f); c.set(0.1 * Math.cos(f.angle), y, -0.1 * Math.sin(f.angle)); a.sub(c); const len = a.length(); f.link.position.copy(c).addScaledVector(a, 0.5); f.link.scale.set(1, len, 1); f.link.quaternion.setFromUnitVectors(up, a.normalize()); }
  };
  setOpen(0.8);
  return { group, setOpen, fingerTips: () => fingers.map((f) => f.tip.getWorldPosition(new THREE.Vector3())), grip, headToCapsule: 1.25, dispose: () => {} };
}

/** The capsule colours as pigments: richer than the pastel UI swatches because the lamp and the clear coat lighten them. Same order. */
const TONES = [0xe8323a, 0xf39a1d, 0x14b07f, 0x2186e6, 0x7443e0, 0xe84c92, 0x86cc1c, 0xf0efe9];
/** Light inside a heap falls off with depth: ambient and reflections fade toward the prize floor, so the pile reads as one mass instead of floating balls. */
function pileShade(m: THREE.MeshPhysicalMaterial) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vPile;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPile = (modelMatrix * vec4(position, 1.0)).y;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vPile;")
      .replace("#include <aomap_fragment>", "float pileK = mix(0.22, 1.0, smoothstep(-0.1, 2.3, vPile)); reflectedLight.indirectDiffuse *= pileK * 0.45; reflectedLight.indirectSpecular *= mix(0.35, 1.0, pileK);\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect *= mix(0.35, 1.0, pileK);\n#endif");
  };
  m.customProgramCacheKey = () => "pile";
}

function capsuleKit(from: THREE.Group, env: THREE.Texture, low: boolean, hero: boolean, keep: <T extends { dispose: () => void }>(x: T) => T): CapsuleKit {
  const mats = new Map<string, THREE.MeshPhysicalMaterial>(); const node = (n: string) => from.getObjectByName(n)!; const shade = (m: THREE.MeshPhysicalMaterial) => { if (!hero) pileShade(m); };
  const plain = (n: string) => {
    const o = node(n); o.position.set(0, 0, 0);
    o.traverse((x) => { const m = x as THREE.Mesh; if (!m.isMesh) return; const s = m.material as THREE.MeshPhysicalMaterial; let c = mats.get(s.name); if (!c) { c = keep(s.clone()); c.envMap = env; c.envMapIntensity = 1; shade(c); if (hero && s.name !== "cap_b0") c.color.multiplyScalar(s.name === "cap_rim" ? 0.6 : 0.34); c.vertexColors = true; c.side = THREE.DoubleSide; if (low) c.clearcoat = 0; mats.set(s.name, c); } m.material = c; m.castShadow = m.receiveShadow = true; });
    return o;
  };
  const bottom0 = plain("cap_bottom"), rim0 = plain("cap_rim"), gift0 = plain("gift"), top0 = node("cap_top"); top0.position.set(0, 0, 0);
  const shell = keep(clearShell(env, { face: 0.06, edge: 0.62, power: 2.4, env: hero ? 0.9 : 1.25 }));
  top0.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) { m.material = shell; m.renderOrder = 5; m.castShadow = false; } });
  const base = mats.get("cap_b0")!; const colors = TONES.map((c) => { const m = keep(base.clone()); m.color.setHex(c); shade(m); return m; });
  const make = (ci: number) => {
    const g = new THREE.Group(), top = new THREE.Group(), bottom = new THREE.Group(); top.name = "top"; bottom.name = "bottom";
    const b = bottom0.clone(true); b.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) m.material = colors[ci % colors.length]; });
    bottom.add(b, gift0.clone(true)); top.add(top0.clone(true), rim0.clone(true)); g.add(bottom, top); return g;
  };
  return { make, split: (c) => ({ top: c.getObjectByName("top")!, bottom: c.getObjectByName("bottom")! }), dispose: () => {} };
}
