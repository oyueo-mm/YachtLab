/**
 * GACHA-CRANE materials: one coherent set (painted steel, anodised brass, brushed aluminium, chrome, rubber, glass,
 * translucent capsule plastic) lit by one arcade-room environment, so every part answers the same light.
 * The textures are small procedural maps (orange-peel paint, brushed streaks, felt) - no external assets, no licences.
 */
import * as THREE from "three";

const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

function canvasTex(size: number, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void, srgb = false, repeat = 1) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  paint(c.getContext("2d")!, size, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** Fine grey noise: paint orange-peel / felt grain (used as bump). */
function grain(size: number, seed: number, contrast = 40, blur = 0, repeat = 3) {
  return canvasTex(size, (g, w, h) => {
    const r = rng(seed); const d = g.createImageData(w, h);
    for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (r() - 0.5) * 2 * contrast; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
    if (blur) { g.filter = `blur(${blur}px)`; g.drawImage(g.canvas, 0, 0); g.filter = "none"; }
  }, false, repeat);
}
/** Brushed metal: long horizontal streaks, used as roughness variation. */
function brushed(size: number, seed: number) {
  return canvasTex(size, (g, w, h) => {
    const r = rng(seed); g.fillStyle = "#8a8a8a"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const y = r() * h, l = 40 + r() * 220, x = r() * w; g.fillStyle = `rgba(${r() < 0.5 ? 255 : 0},${r() < 0.5 ? 255 : 0},255,${0.03 + r() * 0.06})`; g.fillRect(x, y, l, 1); g.fillRect(x - w, y, l, 1); }
  }, false, 2);
}

/** The room the machine stands in, only ever seen in reflections: dim ceiling, soft strip lights, a warm floor bounce. */
export function arcadeEnvScene(): { scene: THREE.Scene; dispose: () => void } {
  const scene = new THREE.Scene(); const own: { dispose: () => void }[] = [];
  const sky = new THREE.SphereGeometry(30, 32, 16); const col: number[] = []; const p = sky.attributes.position; const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 30;
    const l = y < 0 ? 0.05 + 0.1 * (1 + y) : 0.07 + 0.14 * Math.pow(1 - y, 1.8);
    c.setRGB(l * 0.98, l * 1.02, l * 1.12); col.push(c.r, c.g, c.b);
  }
  sky.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const skyM = new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true });
  scene.add(new THREE.Mesh(sky, skyM)); own.push(sky, skyM);
  const quad = new THREE.PlaneGeometry(1, 1); own.push(quad);
  const add = (i: number, tint: number, w: number, h: number, az: number, el: number) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(i), side: THREE.DoubleSide }); own.push(m);
    const o = new THREE.Mesh(quad, m); const r = 18, e = (el * Math.PI) / 180, a = (az * Math.PI) / 180;
    o.position.set(Math.cos(e) * Math.sin(a) * r, Math.sin(e) * r, Math.cos(e) * Math.cos(a) * r); o.scale.set(w, h, 1); o.lookAt(0, 0, 0); scene.add(o);
  };
  add(4.5, 0xfff1de, 14, 3.2, -28, 52); // key softbox, upper left: the long highlight down every glossy edge
  add(2.6, 0xe4ecff, 3.5, 12, 128, 24); // cool tall strip, back right: rim on glass and chrome
  add(1.6, 0xffffff, 16, 1.6, 8, 62); // overhead strip: the highlight along the top of the glass
  add(1.1, 0xffd8b0, 10, 3, -80, 8); // warm low panel, left: bounce
  add(0.9, 0x7fb7ff, 5, 2, 60, 14); // faint blue accent
  add(0.5, 0xff8fb8, 4, 2, -140, 18); // faint magenta accent (the arcade next door)
  return { scene, dispose: () => own.forEach((d) => d.dispose()) };
}

export type Mats = ReturnType<typeof makeMaterials>;
export function makeMaterials(env: THREE.Texture, low: boolean) {
  const own: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (own.push(x), x);
  const peel = keep(grain(256, 11, 26, 0.4, 6));
  const streak = keep(brushed(256, 5));
  const feltBump = keep(grain(256, 23, 55, 0.6, 5));
  const E = env;
  const phys = (o: THREE.MeshPhysicalMaterialParameters) => keep(new THREE.MeshPhysicalMaterial({ envMap: E, ...o }));
  // paint: deep ink-blue satin with a clear coat - the same family as the app's own night-blue
  const paint = phys({ color: 0x1b2a4e, roughness: 0.42, metalness: 0.05, clearcoat: low ? 0 : 0.7, clearcoatRoughness: 0.22, bumpMap: peel, bumpScale: 0.25, envMapIntensity: 0.9 });
  const paintDark = phys({ color: 0x0d1424, roughness: 0.5, metalness: 0.05, clearcoat: low ? 0 : 0.5, clearcoatRoughness: 0.3, bumpMap: peel, bumpScale: 0.2, envMapIntensity: 0.7 });
  const brass = phys({ color: 0xd8b062, roughness: 0.3, metalness: 1, envMapIntensity: 1.35 });
  const aluminum = phys({ color: 0x4a5260, roughness: 0.46, metalness: 1, roughnessMap: streak, anisotropy: low ? 0 : 0.55, envMapIntensity: 0.8 });
  const steel = phys({ color: 0x8e96a3, roughness: 0.38, metalness: 1, roughnessMap: streak, envMapIntensity: 1.1 });
  const chrome = phys({ color: 0xf3f5fa, roughness: 0.07, metalness: 1, envMapIntensity: 1.5 });
  const rubber = phys({ color: 0x101114, roughness: 0.82, metalness: 0, envMapIntensity: 0.35 });
  const felt = phys({ color: 0x143a44, roughness: 0.95, metalness: 0, bumpMap: feltBump, bumpScale: 1.1, envMapIntensity: 0.25 });
  const glass = keep(new THREE.MeshPhysicalMaterial({
    color: 0xdfeaf5, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.1, envMap: E, envMapIntensity: 2.2, clearcoat: low ? 0 : 1, clearcoatRoughness: 0.02,
    side: THREE.DoubleSide, depthWrite: false, ior: 1.5, specularIntensity: 1,
  }));
  const ledWarm = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc980).multiplyScalar(0.95), toneMapped: false }));
  const ledGreen = keep(new THREE.MeshBasicMaterial({ color: 0x57f2a0, toneMapped: false }));
  const darkVoid = keep(new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 1 }));
  const flap = phys({ color: 0x1a1c22, roughness: 0.6, transparent: true, opacity: 0.88, side: THREE.DoubleSide });
  // the button: translucent red cap that glows from inside (emissive is animated by the engine)
  const buttonCap = phys({ color: 0xd6162b, roughness: 0.22, clearcoat: low ? 0 : 1, clearcoatRoughness: 0.08, emissive: 0xff2a3d, emissiveIntensity: 0.12, envMapIntensity: 1.1 });
  const stickBall = phys({ color: 0xc8141f, roughness: 0.16, clearcoat: low ? 0 : 1, clearcoatRoughness: 0.05, envMapIntensity: 1.3 });
  return { paint, paintDark, brass, aluminum, steel, chrome, rubber, felt, glass, ledWarm, ledGreen, darkVoid, flap, buttonCap, stickBall, dispose: () => own.forEach((d) => d.dispose()) };
}

/** A back-panel texture: a quiet field of die pips in brass on deep teal, the only decoration that carries the brand. */
export function backPanelTexture(): THREE.Texture {
  return canvasTex(512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#14303a"); gr.addColorStop(1, "#0a1a24"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const cell = 64;
    for (let y = 0; y < h; y += cell) for (let x = 0; x < w; x += cell) {
      g.fillStyle = "rgba(216,176,98,0.10)"; g.strokeStyle = "rgba(216,176,98,0.22)"; g.lineWidth = 1.5;
      const pad = 12; g.beginPath(); g.roundRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2, 8); g.stroke();
      const pips = ((x / cell + y / cell * 3) % 6) + 1; const cx = x + cell / 2, cy = y + cell / 2, d = 9;
      const spots: [number, number][] = pips === 1 ? [[0, 0]] : pips === 2 ? [[-1, -1], [1, 1]] : pips === 3 ? [[-1, -1], [0, 0], [1, 1]] : pips === 4 ? [[-1, -1], [1, -1], [-1, 1], [1, 1]] : pips === 5 ? [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]] : [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]];
      for (const [a, b] of spots) { g.beginPath(); g.arc(cx + a * d, cy + b * d, 2.6, 0, 6.283); g.fill(); }
    }
  }, true, 1);
}

/** Marquee: warm light box, brighter in the middle, a thin brass keyline. No text. */
export function marqueeTexture(): THREE.Texture {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 192;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  ((g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, "#c98f43"); gr.addColorStop(0.5, "#ffe7bd"); gr.addColorStop(1, "#c98f43"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(20,30,60,0.88)"; g.fillRect(14, 14, w - 28, h - 28);
    // five dice pips as a quiet emblem
    g.fillStyle = "#ffe7bd"; const cx = w / 2, cy = h / 2;
    for (const [a, b] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]] as const) { g.beginPath(); g.arc(cx + a * 38, cy + b * 30, 11, 0, 6.283); g.fill(); }
    g.strokeStyle = "rgba(255,231,189,0.55)"; g.lineWidth = 3; g.beginPath(); g.roundRect(cx - 80, cy - 62, 160, 124, 22); g.stroke();
  })(c.getContext("2d")!, 1024, 192);
  return t;
}
