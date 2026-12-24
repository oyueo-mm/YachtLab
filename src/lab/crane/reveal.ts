/**
 * GACHA-CRANE reveal: the sealed capsule on its own stage. The player presses it, it opens, the real product
 * (a die with the match's own materials, or a board slab with its real art) appears and can be turned by hand.
 * Rarity changes the way the item is brought in (light, camera, environment, sound), not just how much glow there is.
 * Nothing here knows the odds or picks the item: it shows what the receipt names.
 */
import { mark } from "./perf";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { diceMaterialSpec } from "../../dice3d/dice-material";
import { buildDieMaterials } from "../../dice3d/die-materials";
import { CLASSIC_DICE } from "../../dice3d/stage";
import { lookAt, type ItemDef } from "../../economy/live/catalog";
import { boardFloorCanvas } from "../../play/board-art/bake";
import type { CapsuleKit } from "./parts";
import type { CraneAudio } from "./audio";

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const eo = (u: number) => 1 - Math.pow(1 - clamp(u), 3);
const eio = (u: number) => { const x = clamp(u); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };
const damp = (cur: number, target: number, k: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-k * dt));

export type RevealState = "sealed" | "opening" | "shown";
/** The board's own live scene over the whole result screen, opened out of the capsule. Drawn on its own canvas, right above the reveal's. */
export type BoardPlace = {
  /** its first frame is there */
  readonly ready: boolean;
  /** it cannot run here: the reveal shows the board as an object instead */
  readonly failed: boolean;
  /** 0 closed … 1 the whole screen, spreading from (x, y) in 0..1 of the frame */
  iris: (u: number, x: number, y: number) => void;
  /** the screen is its own now: it may move and answer the finger */
  enter: () => void;
  dispose: () => void;
};
/** GRAPHICS-METHOD-1 (admin lab): a candidate look for the same reveal. Staging, timing and input are untouched; without a skin nothing changes. */
export type RevealSkin = {
  /** A lit pedestal, light pools and the like, added to the scene once. `tint` is the item's colour. */
  decorate?: (scene: THREE.Scene, tint: THREE.Color, rank: number, renderer: THREE.WebGLRenderer, lights: { key: THREE.SpotLight; rim: THREE.DirectionalLight; hemi: THREE.HemisphereLight }) => { tick: (t: number, show: number) => void; dispose: () => void };
  /** 0..1: how much of the rank's glow, beam and flash is drawn (the plinth and the light already say the rank). Default 1. */
  restraint?: number;
  /** Per frame shape (width / height): the item's size factor, its hover height and what the camera looks at (defaults 1, 1.55, 1.35). */
  frame?: (aspect: number) => { scale: number; hover: number; look: number; far?: number; board?: number };
  /** shows a won board as the place itself instead of an object on the stage */
  boardPlace?: (canvas: HTMLCanvasElement, itemId: string, o: { low: boolean; reduced: boolean; rank: number }) => BoardPlace;
  /** the product's own picture for a board (its shop still), laid on the slab's face; null → the plain colour/floor as before */
  boardFace?: (itemId: string) => Promise<CanvasImageSource | null>;
  /** A replacement die (geometry + one material) for this item id, or null to keep the current one. */
  die?: (itemId: string, env: THREE.Texture, o: { renderer: THREE.WebGLRenderer; low: boolean; level: number; /** the device could not compile it: the current die takes over */ broken: () => void }) => Promise<{ geometry: THREE.BufferGeometry; material: THREE.Material; tick: (t: number) => void; dispose: () => void } | null>;
};
export type RevealOpts = {
  skin?: RevealSkin;
  renderer: THREE.WebGLRenderer; env: THREE.Texture; canvas: HTMLCanvasElement; kit: CapsuleKit; colorIndex: number;
  item: ItemDef; level?: number; rank: number; duplicate: boolean; refund: number;
  audio: CraneAudio | null; low: boolean; reduced: boolean; seed: number;
  /** Inspection of an item already won: starts open, no capsule sound or flash. */
  instant?: boolean;
  onState?: (s: RevealState) => void;
};

/** Per-rank staging. `appear`: when the item is fully there; the rest is read by `frame`. */
export const RANK_NAMES = ["일반", "고급", "영웅", "전설", "신화"] as const;
/** GACHA-CRANE-5: the item now rises slowly out of the open capsule instead of popping, so every rank takes about a second longer to be fully there. */
const APPEAR = [1.6, 1.9, 2.3, 2.9, 3.6]; const LAND = 0.8;
/** The board's place spreads over the screen in this long (grander ranks take their time); it starts just after the shells part. */
const SPREAD = [0.75, 0.85, 0.95, 1.1, 1.3], SPREAD_AT = 0.14, PLACE_WAIT = 1.6;
const TINT = [0xdfe6f2, 0x8fd0ff, 0xb99bff, 0xffc84a, 0xff6f8e];

type Env = { color: number; kind: "rise" | "fall" | "drift"; bg: [string, string] };
/** Mythic items bring their own place. Others fall back to a drift in the rarity colour. */
export function envOf(item: ItemDef, rank: number): Env {
  const t: Record<string, Env> = {
    "board.volcano": { color: 0xff7a2a, kind: "rise", bg: ["#1a0703", "#3a1006"] }, "dice.lava": { color: 0xff7a2a, kind: "rise", bg: ["#1a0703", "#3a1006"] },
    "board.sakura": { color: 0xffb7c8, kind: "fall", bg: ["#1f0f1b", "#3a1830"] }, "board.deep_sea": { color: 0x7fd8ff, kind: "rise", bg: ["#031322", "#05294a"] },
    "board.space": { color: 0xcfd6ff, kind: "drift", bg: ["#05060d", "#14122a"] }, "board.aurora": { color: 0x7affc6, kind: "drift", bg: ["#03110f", "#0a3a35"] },
    "board.storm": { color: 0xcfe0ff, kind: "drift", bg: ["#0a0e18", "#1b2640"] }, "board.gold_table": { color: 0xffd36b, kind: "drift", bg: ["#16100a", "#33230c"] },
  };
  return t[item.id] ?? { color: TINT[rank], kind: rank >= 3 ? "rise" : "drift", bg: ["#070a14", "#121a30"] };
}

function glowTex() {
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,.35)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function beamTex() {
  const W = 128, H = 256; const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d")!; const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1); const half = 0.2 + 0.28 * v; // narrow at the lamp, wide on the floor
    for (let x = 0; x < W; x++) {
      const u = (x / (W - 1) - 0.5) / half; const edge = Math.exp(-u * u * 2.2); const a = edge * Math.pow(1 - v * 0.15, 1) * Math.min(1, v * 6) * (0.5 + 0.5 * Math.pow(v, 0.6));
      const i = (y * W + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.round(255 * Math.min(1, a));
    }
  }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function backdrop(a: string, b: string) {
  const c = document.createElement("canvas"); c.width = 8; c.height = 256; const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, 8, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Where the reveal stage puts its camera, and the sealed capsule's pose: the approach flight in the machine's scene ends exactly there, so the cut to the stage is invisible. */
export const REVEAL_FOV = 32, SEALED_SCALE = 2.7, SEALED_Y = 1.45, LOOK_Y = 1.35;
export const SEALED_EULER = new THREE.Euler(0.18, 0.4, -0.3);
export function stageDistance(aspect: number, isBoard = false) { const need = isBoard ? 2.5 : 2.6; return Math.max(7.4, need / (Math.tan((REVEAL_FOV * Math.PI) / 360) * Math.min(aspect, 1.4))); }

export class RevealStage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(REVEAL_FOV, 1, 0.1, 80);
  state: RevealState = "sealed";
  /** 0..1 progress of the arrival (1 = ready: the DOM shows name, rarity and refund). */
  progress = 0;
  rendered = 0;
  private capsule: THREE.Group; private top: THREE.Object3D; private bottom: THREE.Object3D;
  private deco: { tick: (t: number, show: number) => void; dispose: () => void } | null = null; private dieTick: ((t: number) => void) | null = null;
  private hero: THREE.Object3D | null = null; private heroDispose: { dispose: () => void }[] = [];
  private own: { dispose: () => void }[] = [];
  private key = new THREE.SpotLight(0xfff1dc, 260, 40, 0.5, 0.8, 1.2); private rim = new THREE.DirectionalLight(0xbcd0ff, 1.2);
  private hemi = new THREE.HemisphereLight(0xb6c4ee, 0x120e0a, 0.45); private glowLight = new THREE.PointLight(0xffffff, 0, 12, 1.6);
  private glow: THREE.Sprite; private beam: THREE.Sprite; private dust: THREE.Points; private dustData: { x: number; y: number; z: number; v: number; ph: number }[] = [];
  private flash: THREE.Sprite;
  private envInfo: Env;
  private t = 0; private tOpen = -1; private tReady = -1; private pressed = 0; private pressT = 0; private jiggleT = 1.2;
  private yaw = 0.5; private pitch = 0.25; private vYaw = 0; private auto = true; private drag: { id: number; x: number; y: number; moved: number } | null = null;
  private halves = { top: { p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), s: 1 }, bottom: { p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), s: 1 } };
  private camBase = new THREE.Vector3(0, 2.15, 7.6); private camLook = new THREE.Vector3(0, 1.3, 0); private dist = 7.6;
  private heroH = 1.35; private disposed = false; private opened = false; private boardReady = true; private appearPlayed = false; private coinsPlayed = false; private ready = false;
  exposure = 1;
  /** The board's place covers the screen: the stage behind it is not drawn any more. */
  covered = false;
  private place: BoardPlace | null = null; private wantOpen = -1;

  constructor(private o: RevealOpts) {
    const { rank } = o; this.envInfo = envOf(o.item, rank);
    this.scene.environment = o.env; this.scene.environmentIntensity = 0.7;
    const bg = backdrop(this.envInfo.bg[0], this.envInfo.bg[1]); this.scene.background = bg; this.own.push(bg);
    this.scene.fog = new THREE.Fog(new THREE.Color(this.envInfo.bg[1]).getHex(), 14, 34);
    // the floor only catches the shadow: no pedestal, no table
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.5, color: 0x000000 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; this.scene.add(floor);
    this.own.push(floor.geometry, floor.material as THREE.Material);
    this.scene.add(this.hemi);
    this.key.position.set(-2.6, 8.4, 5.2); this.key.target.position.set(0, 1.2, 0); this.key.castShadow = true; this.key.shadow.mapSize.set(o.low ? 1024 : 2048, o.low ? 1024 : 2048); this.key.shadow.bias = -0.0005; this.key.shadow.normalBias = 0.02; this.key.shadow.radius = 5;
    this.scene.add(this.key, this.key.target);
    this.rim.position.set(5, 4, -6); this.scene.add(this.rim);
    this.glowLight.position.set(0, 1.6, 1.4); this.scene.add(this.glowLight);
    // the sealed capsule, big and a little tilted so the seam shows
    this.capsule = o.kit.make(o.colorIndex); this.capsule.scale.setScalar(SEALED_SCALE); this.capsule.position.set(0, SEALED_Y, 0); this.capsule.rotation.copy(SEALED_EULER); this.scene.add(this.capsule);
    const sp = o.kit.split(this.capsule); this.top = sp.top; this.bottom = sp.bottom;
    // glow / flash / beam / dust
    const gt = glowTex(); this.own.push(gt);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, color: TINT[rank], transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })); this.glow.scale.setScalar(5); this.glow.position.set(0, 1.4, -0.4); this.scene.add(this.glow);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })); this.flash.position.set(0, 1.4, 0.6); this.scene.add(this.flash);
    this.own.push(this.glow.material, this.flash.material);
    const bt = beamTex(); this.own.push(bt);
    this.beam = new THREE.Sprite(new THREE.SpriteMaterial({ map: bt, color: TINT[rank], transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    this.beam.scale.set(7, 10, 1); this.beam.center.set(0.5, 0); this.beam.position.set(0, -0.05, -0.3); this.beam.visible = false; this.scene.add(this.beam); this.own.push(this.beam.material);
    const n = Math.round((rank >= 4 ? 120 : rank >= 3 ? 80 : rank >= 1 ? 26 : 12) * (o.low ? 0.5 : 1) * (o.reduced ? 0.4 : 1));
    let s = o.seed * 2654435761 + 7; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    this.dustData = Array.from({ length: n }, () => ({ x: (r() - 0.5) * 7, y: r() * 6, z: (r() - 0.5) * 4 - 0.4, v: 0.25 + r() * 0.6, ph: r() * 6.28 }));
    const dg = new THREE.BufferGeometry(); dg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: rank >= 4 ? this.envInfo.color : TINT[rank], size: this.envInfo.kind === "fall" && rank >= 4 ? 0.16 : 0.09, map: gt, transparent: true, opacity: 0, depthWrite: false, blending: this.envInfo.kind === "fall" && rank >= 4 ? THREE.NormalBlending : THREE.AdditiveBlending, fog: false })); this.dust.frustumCulled = false; this.scene.add(this.dust);
    this.own.push(dg, this.dust.material as THREE.Material);
    const deco = o.skin?.decorate?.(this.scene, new THREE.Color(this.envInfo.color), rank, o.renderer, { key: this.key, rim: this.rim, hemi: this.hemi }); if (deco) { this.deco = deco; this.own.push(deco); }
    this.buildHero(); this.layout();
    const c = o.canvas;
    c.addEventListener("pointerdown", this.onDown); c.addEventListener("pointermove", this.onMove); c.addEventListener("pointerup", this.onUp); c.addEventListener("pointercancel", this.onCancel); c.addEventListener("keydown", this.onKey);
    if (o.instant) { this.open(); this.skip(); }
  }

  /* ----------------------------------------------------------------------------------------------------- item */
  private buildHero() {
    const { item } = this.o; const level = this.o.level ?? 1;
    if (item.category === "board" && this.o.skin?.boardPlace && !this.noPlace) { this.place = this.o.skin.boardPlace(this.o.canvas, item.id, { low: this.o.low, reduced: this.o.reduced, rank: this.o.rank }); return; }
    if (item.category === "board") {
      this.boardReady = false; this.heroH = 1.5;
      void (async () => {
        const photo = await this.o.skin?.boardFace?.(item.id).catch(() => null); const floor = photo ? null : await boardFloorCanvas(item.id); if (this.disposed) return;
        const W = 640, H = 400; const comp = document.createElement("canvas"); comp.width = W; comp.height = H; const g = comp.getContext("2d")!;
        const color = lookAt(item, level).board ?? "#24100a"; g.fillStyle = color; g.fillRect(0, 0, W, H); if (floor) g.drawImage(floor, 0, 0, W, H);
        if (photo) { const pw = (photo as { width?: number; naturalWidth?: number }).naturalWidth ?? (photo as { width?: number }).width ?? W, ph = (photo as { height?: number; naturalHeight?: number }).naturalHeight ?? (photo as { height?: number }).height ?? H; const k = Math.max(W / pw, H / ph); g.drawImage(photo, (W - pw * k) / 2, (H - ph * k) / 2, pw * k, ph * k); }
        const tex = new THREE.CanvasTexture(comp); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.o.low ? 2 : 8;
        const topM = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: photo ? 0xffffff : 0xe6e6e6 });
        const frameM = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.7), roughness: 0.4, metalness: 0.5, envMapIntensity: 0.9 });
        const slabGeo = photo ? new RoundedBoxGeometry(3.4, 0.3, 2.2, 5, 0.1) : new RoundedBoxGeometry(3.4, 0.2, 2.2, 3, 0.04), faceGeo = photo ? new THREE.PlaneGeometry(3.12, 1.92) : new THREE.PlaneGeometry(3.2, 2.0);
        const slab = new THREE.Mesh(slabGeo, frameM); slab.castShadow = slab.receiveShadow = true;
        const face = new THREE.Mesh(faceGeo, topM); face.rotation.x = -Math.PI / 2; face.position.y = photo ? 0.151 : 0.101; slab.add(face);
        slab.visible = false; this.hero = slab; this.heroDispose.push(slabGeo, faceGeo, topM, frameM, tex); this.scene.add(slab); this.boardReady = true;
      })();
    } else {
      if (this.o.skin?.die) {
        this.boardReady = false;
        void this.o.skin.die(item.id, this.o.env, { renderer: this.o.renderer, low: this.o.low, level: this.o.level ?? 1, broken: () => { if (this.disposed || !this.dieTick) return; if (this.hero) this.scene.remove(this.hero); this.hero = null; this.dieTick = null; this.buildCurrentDie(); } }).catch(() => null).then((d) => { // a die that fails to load falls back to the current one
          if (this.disposed) { d?.dispose(); return; }
          if (d) { const die = new THREE.Mesh(d.geometry, d.material); die.castShadow = die.receiveShadow = true; die.visible = false; this.hero = die; this.dieTick = d.tick; this.heroDispose.push(d, d.geometry); this.scene.add(die); this.boardReady = true; }
          else { this.buildCurrentDie(); this.boardReady = true; }
        });
        return;
      }
      this.buildCurrentDie();
    }
  }
  private buildCurrentDie() {
    const { item } = this.o; const level = this.o.level ?? 1;
    {
      const look = lookAt(item, level).dice ?? CLASSIC_DICE; const spec = diceMaterialSpec(look, item.id);
      const phys = !this.o.low && (spec.clearcoat > 0 || spec.iridescence > 0 || spec.sheen > 0);
      const built = buildDieMaterials(look, spec, { physical: phys, anisotropy: this.o.low ? 2 : 8, env: () => this.o.env, flat: false });
      const geo = new RoundedBoxGeometry(1, 1, 1, 4, 0.085);
      const die = new THREE.Mesh(geo, built.materials); die.castShadow = die.receiveShadow = true; die.visible = false;
      this.hero = die; this.heroDispose.push(geo, ...built.materials, ...built.textures); this.scene.add(die);
    }
  }
  private get isBoard() { return this.o.item.category === "board"; }

  /* ---------------------------------------------------------------------------------------------------- input */
  private hitCapsule(e: PointerEvent) {
    const r = this.o.canvas.getBoundingClientRect(); const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, this.camera); return rc.intersectObject(this.capsule, true).length > 0;
  }
  private onDown = (e: PointerEvent) => {
    this.o.audio?.unlock();
    if (this.state === "sealed") {
      if (this.hitCapsule(e)) { this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 }; this.pressed = 1; this.pressT = this.t; this.o.audio?.capsulePress(); try { navigator.vibrate?.(10); } catch { /* no haptics */ } this.o.canvas.setPointerCapture?.(e.pointerId); }
      return;
    }
    if (this.state === "opening") { this.skip(); return; }
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 }; this.auto = false; this.o.canvas.setPointerCapture?.(e.pointerId);
  };
  private onMove = (e: PointerEvent) => {
    const d = this.drag; if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy);
    if (this.state === "shown") { this.yaw += dx * 0.012; this.vYaw = dx * 0.012 * 60; this.pitch = clamp(this.pitch + dy * 0.008, -0.7, 1.1); }
  };
  private onUp = (e: PointerEvent) => {
    const d = this.drag; if (!d || d.id !== e.pointerId) return; this.drag = null;
    try { this.o.canvas.releasePointerCapture?.(e.pointerId); } catch { /* not captured */ }
    if (this.state === "sealed") { this.pressed = 0; if (d.moved < 14 && this.hitCapsule(e)) this.open(); }
  };
  private onCancel = (e: PointerEvent) => { if (this.drag?.id === e.pointerId) { this.drag = null; this.pressed = 0; } };
  private onKey = (e: KeyboardEvent) => {
    if ((e.key === "Enter" || e.key === " ") && this.state === "sealed") { e.preventDefault(); this.open(); }
    else if ((e.key === "Enter" || e.key === " ") && this.state === "opening") { e.preventDefault(); this.skip(); }
    else if (this.state === "shown" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { this.auto = false; this.yaw += (e.key === "ArrowLeft" ? -1 : 1) * 0.25; }
  };

  /** The capsule is opened (by a press, Enter/Space, or the screen-reader button). */
  open() {
    if (this.state !== "sealed") return;
    // a board's place that is still loading holds the capsule shut (it shakes) for a moment rather than opening on nothing
    if (this.place && !this.place.ready && !this.place.failed && (this.wantOpen < 0 || this.t - this.wantOpen < PLACE_WAIT)) { if (this.wantOpen < 0) this.wantOpen = this.t; return; }
    if (this.place && !this.place.ready) { this.place.dispose(); this.dropPlace(); }
    mark("reveal:open"); this.state = "opening"; this.tOpen = this.t; this.pressed = 0; this.o.onState?.("opening"); if (!this.o.instant) this.o.audio?.capsuleOpen();
    const h = this.halves; const a = this.capsule.rotation;
    h.top.p.set(0, 0, 0); h.top.v.set(0.9, 5.2, 0.6); h.top.w.set(2.2, 1.4, -3.4); h.top.r.set(0, 0, 0);
    h.bottom.p.set(0, 0, 0); h.bottom.v.set(-0.8, 1.6, 1.0); h.bottom.w.set(-1.6, 0.6, 2.2); h.bottom.r.set(0, 0, 0); void a; if (this.o.instant) this.skip();
  }
  /** No place for this board here: it comes as an object, as before. */
  private noPlace = false;
  private dropPlace() { this.place = null; this.noPlace = true; this.buildHero(); }
  /** Jump to the end of the arrival (tap while it plays, or reduced motion). */
  skip() {
    if (this.state !== "opening") return; this.tOpen = Math.min(this.tOpen, this.t - APPEAR[this.o.rank] - 0.2);
    if (this.appearPlayed && !this.ready) this.o.audio?.appear(this.o.rank, 0); // the build-up was playing: on to its chord, with the item
  }

  /* --------------------------------------------------------------------------------------------------- layout */
  layout() {
    const c = this.o.canvas; const w = c.clientWidth || 640, h = c.clientHeight || 480; const asp = w / h;
    this.camera.aspect = asp; this.camera.updateProjectionMatrix();
    // fit the item's half-width (a sealed capsule or a die is about 2 wide, a board 1.9 at its scale) with some air, whatever the frame's shape
    const need = this.isBoard ? 2.5 : 2.6; const half = Math.tan((this.camera.fov * Math.PI) / 360);
    this.dist = Math.max(7.4, need / (half * Math.min(asp, 1.4)));
    if (this.scene.fog) { (this.scene.fog as THREE.Fog).near = this.dist * 1.4; (this.scene.fog as THREE.Fog).far = Math.max(34, this.dist * 2.6); }
  }

  /* ---------------------------------------------------------------------------------------------------- frame */
  update(dtRaw: number) {
    if (this.disposed || this.covered) return; const dt = clamp(dtRaw, 0.001, 1 / 20); this.t += dt; const { rank } = this.o; if (this.wantOpen >= 0 && this.state === "sealed") this.open(); const to = this.state === "sealed" ? -1 : this.t - this.tOpen;
    const A = this.o.reduced ? 0.2 : this.place ? SPREAD_AT + SPREAD[rank] : APPEAR[rank];
    // ---- sealed: idle hint (a jiggle now and then), squash while pressed, a soft pulse
    if (this.state === "sealed") {
      this.jiggleT -= dt; if (this.jiggleT < -0.9) this.jiggleT = 2.4;
      const j = this.o.reduced ? 0 : this.wantOpen >= 0 ? Math.sin(this.t * 46) * 0.05 : this.jiggleT < 0 ? Math.sin(-this.jiggleT * 34) * Math.exp(this.jiggleT * 3.6) * 0.1 : 0;
      const sq = 1 - 0.07 * (this.pressed ? eo((this.t - this.pressT) * 9) : 0);
      this.capsule.rotation.set(0.18 + Math.sin(this.t * 0.7) * 0.03, 0.4 + Math.sin(this.t * 0.45) * 0.1 + j * 1.4, -0.3 + j);
      this.capsule.scale.set(2.7 / Math.sqrt(sq), 2.7 * sq, 2.7 / Math.sqrt(sq));
      this.capsule.position.y = 1.45 + Math.sin(this.t * 1.3) * 0.04 - 0.04 * (1 - sq) * 8;
      this.glow.material.opacity = damp(this.glow.material.opacity, 0.16 + 0.1 * Math.sin(this.t * 2.2) + (this.pressed ? 0.25 : 0), 8, dt);
      this.glow.position.set(0, 1.45, -0.6); this.glow.scale.setScalar(4.6);
      this.glowLight.intensity = damp(this.glowLight.intensity, 8 + (this.pressed ? 18 : 0), 8, dt);
    }
    // ---- opening and after
    let heroShow = 0, camPush = 0, sweep = 0, dim = 1, expo = 1, orbit = 0;
    if (this.state !== "sealed") {
      // the two shells fly apart, fall, bounce once on the floor, then shrink away
      for (const k of ["top", "bottom"] as const) {
        const h = this.halves[k]; const obj = k === "top" ? this.top : this.bottom;
        h.v.y -= 22 * dt; h.p.addScaledVector(h.v, dt); h.r.addScaledVector(h.w, dt);
        const floorY = -1.45 + (this.place ? 1.12 : 0.52); if (h.p.y < floorY && h.v.y < 0) { if (h.v.y < -2.5 && h.s > 0.3 && !this.o.instant && !this.ready) this.o.audio?.shell(-h.v.y, h.p.x); h.p.y = floorY; h.v.y *= -0.32; h.v.x *= 0.7; h.v.z *= 0.7; h.w.multiplyScalar(0.55); }
        const away = clamp((to - 1.4) / 0.6); h.s = 1 - eo(away) * (k === "top" ? 1 : 0.0) - (k === "bottom" ? eo(clamp((to - 0.8) / 0.5)) : 0); if (this.place) h.s = 1 - eio(clamp((to - 0.22) / 0.3));
        obj.position.copy(h.p).multiplyScalar(1 / 2.7); obj.rotation.set(h.r.x, h.r.y, h.r.z); obj.scale.setScalar(Math.max(0.001, h.s)); obj.visible = h.s > 0.01;
      }
      this.capsule.rotation.set(0.18, 0.4, -0.3); this.capsule.scale.setScalar(2.7); this.capsule.position.y = 1.45;
      const tShow = 0.34; const u = clamp((to - tShow) / Math.max(0.2, A - tShow)); heroShow = u;
      // flash at the pop
      this.flash.material.opacity = this.o.instant ? 0 : Math.max(0, 1 - to * 2.6) * (rank >= 2 ? 0.9 : 0.55); this.flash.scale.setScalar(2 + to * 7);
      if (to >= tShow && !this.appearPlayed) { this.appearPlayed = true; this.o.audio?.appear(rank, (A - to) * LAND); } // eased: at 80% of the way it already reads as arrived
      if (u >= 1 && !this.ready) { this.ready = true; this.tReady = this.t; this.state = "shown"; this.progress = 1; mark("reveal:shown"); this.o.onState?.("shown"); if (this.o.duplicate && !this.coinsPlayed) { this.coinsPlayed = true; setTimeout(() => this.o.audio?.coins(this.o.refund), 260); } }
      this.progress = clamp(u);
      // ---- rank-specific staging (different tools, not just more of the same)
      const L = this.glowLight, G = this.glow.material as THREE.SpriteMaterial; const settle = this.ready ? 1 : 0;
      if (rank === 0) { G.opacity = 0.12 * eo(u); L.intensity = 10 * eo(u); }
      else if (rank === 1) { G.opacity = (0.45 * Math.sin(Math.min(1, u) * Math.PI * 0.8) + 0.12) * (1 - 0.2 * settle); L.intensity = 38 * Math.sin(Math.min(1, u) * Math.PI) + 10; camPush = 0.05 * eo(u); }
      else if (rank === 2) { camPush = 0.22 * eio(Math.min(1, to / 1.1)); sweep = clamp((to - 0.4) / 1.1); expo = 1 + 0.35 * Math.sin(clamp((to - 0.3) / 1.0) * Math.PI); G.opacity = 0.35 * eo(u); L.intensity = 40 * eo(u) + 8; }
      else if (rank === 3) {
        const b = eo(clamp((to - 0.25) / 0.7)); dim = 1 - 0.55 * b * (1 - 0.35 * settle); this.beam.visible = true; (this.beam.material as THREE.SpriteMaterial).opacity = 0.5 * b * (0.85 + 0.15 * Math.sin(this.t * 3));
        this.beam.scale.set(7.5 * (1 + 0.04 * Math.sin(this.t * 1.7)), 10, 1); G.opacity = 0.5 * b; L.intensity = 70 * b + 8; camPush = 0.28 * eio(clamp(to / 1.8)); orbit = 0.1 * eio(clamp(to / 2));
        this.key.intensity = 260 + 140 * b;
      } else {
        const b = eo(clamp((to - 0.2) / 1.2)); dim = 1 - 0.3 * b; this.beam.visible = true; (this.beam.material as THREE.SpriteMaterial).opacity = 0.34 * b;
        G.opacity = 0.62 * b; this.glow.scale.setScalar(5 + 3 * b); L.intensity = 60 * b + 10; camPush = 0.3 * eio(clamp(to / 2.4)); orbit = 0.95 * eio(clamp(to / 3.2)); expo = 1 + 0.5 * Math.sin(clamp((to - 0.2) / 0.9) * Math.PI);
        const gc = new THREE.Color(this.envInfo.color); L.color.copy(gc); (this.glow.material as THREE.SpriteMaterial).color.copy(gc.clone().lerp(new THREE.Color(0xffffff), 0.35)); (this.beam.material as THREE.SpriteMaterial).color.copy(gc);
        this.scene.fog = new THREE.Fog(new THREE.Color(this.envInfo.bg[1]).getHex(), 10, 26);
      }
      if (rank <= 2) { L.color.setHex(TINT[rank]); }
      (this.dust.material as THREE.PointsMaterial).opacity = Math.min(1, heroShow * 1.4) * (rank >= 3 ? 0.9 : 0.6) * (rank === 0 ? 0.6 : 1);
    }
    // ---- the board's place spreads out of the open capsule; once it covers the screen this stage rests
    if (this.place && this.state !== "sealed") {
      const v = this.o.reduced ? clamp(to / 0.2) : clamp((to - SPREAD_AT) / SPREAD[rank]); const p = this.capsule.position.clone().project(this.camera);
      this.place.iris(v < 0.5 ? 2 * v * v : 1 - Math.pow(-2 * v + 2, 2) / 2, (p.x + 1) / 2, (1 - p.y) / 2);
      if (this.ready && v >= 1) { this.covered = true; this.place.enter(); return; }
    }
    // ---- hero placement
    const hero = this.hero;
    if (hero) {
      const shown = this.state !== "sealed" && heroShow > 0.001 && this.boardReady; hero.visible = shown;
      if (shown) {
        const fr = this.o.skin?.frame?.(this.camera.aspect); const sc0 = (this.isBoard ? 0.5 * (fr?.board ?? 1) : 1.45) * (fr?.scale ?? 1); const rise = eio(heroShow); const sc = sc0 * (0.72 + 0.28 * eo(heroShow));
        hero.scale.setScalar(sc);
        // GACHA-CRANE-5: it comes up from below the open shell, slowly at first, and settles into a hover (no pop, no overshoot)
        const hover = (fr?.hover ?? 1.55) + Math.sin(this.t * 1.4) * 0.05 * (this.ready ? 1 : 0);
        hero.position.set(0, -0.35 + (hover + 0.35) * rise + (this.isBoard ? 0.1 : 0), 0);
        if (this.auto && this.ready && !this.o.reduced) this.yaw += dt * (rank >= 3 ? 0.45 : 0.7);
        else if (!this.auto) { this.yaw += this.vYaw * dt; this.vYaw *= Math.exp(-3.2 * dt); }
        const spinIn = (1 - eio(heroShow)) * 3.2;
        if (this.isBoard && fr?.board) hero.rotation.set(1.12 + (this.pitch - 0.25) * 0.5, Math.sin(this.yaw * 0.8) * 0.16 + spinIn * 0.3, 0, "YXZ"); // the picture stays facing the viewer and only sways
        else if (this.isBoard) hero.rotation.set(0.85 + (this.pitch - 0.25) * 0.8, this.yaw * 0.35 + spinIn * 0.3, 0, "YXZ");
        else hero.rotation.set(0.5 + (this.pitch - 0.25), this.yaw + spinIn, 0.15, "YXZ");
      }
    }
    // ---- lights and exposure
    const rimAng = 0.8 + sweep * 4.2; this.rim.position.set(Math.cos(rimAng) * 6, 3.2, Math.sin(rimAng) * 6 - 1);
    this.rim.intensity = (1.0 + (rank === 2 ? 3.2 * Math.sin(sweep * Math.PI) : 0)) * dim; this.hemi.intensity = 0.45 * dim;
    if (rank < 3) this.key.intensity = 260 * dim;
    this.exposure = damp(this.exposure, 1.02 * expo * (rank >= 3 && this.state !== "sealed" ? 0.9 : 1), 10, dt);
    this.o.renderer.toneMappingExposure = this.exposure;
    // ---- dust (rises, falls or drifts, by the item's own place)
    if (this.state !== "sealed") {
      const pos = this.dust.geometry.attributes.position as THREE.BufferAttribute; const k = rank >= 4 ? this.envInfo.kind : rank === 3 ? "rise" : "drift";
      this.dustData.forEach((p, i) => { const tt = this.t * p.v + p.ph; const y = k === "fall" ? 6 - ((tt * 0.8) % 6.4) : (p.y + tt * (k === "rise" ? 0.6 : 0.25)) % 6.4; pos.setXYZ(i, p.x + Math.sin(tt * 1.3) * 0.3, y, p.z + Math.cos(tt) * 0.2); });
      pos.needsUpdate = true;
    }
    // ---- camera: orbits a little for the grand ones, pushes in for epic and above
    const dist = this.dist * (1 - camPush) * (this.o.skin?.frame?.(this.camera.aspect).far ?? 1); const az = orbit * (rank === 4 ? 1.1 : 0.4) + (this.state === "shown" ? 0 : 0);
    const camAz = rank >= 3 ? az : 0; const cy = this.state === "sealed" ? 2.15 : 2.15 - (rank >= 3 ? 0.9 * eo(clamp(to / 1.2)) * (1 - 0.7 * this.progress) : 0);
    this.camera.position.set(Math.sin(camAz) * dist, cy, Math.cos(camAz) * dist); this.camLook.set(0, this.o.skin?.frame?.(this.camera.aspect).look ?? 1.35, 0); this.camera.lookAt(this.camLook);
    this.deco?.tick(this.t, heroShow); this.dieTick?.(this.t);
    const rs = this.o.skin?.restraint ?? 1;
    if (rs < 1) {
      // draw the rank's glow quieter for this frame only; the staging keeps working on its own values
      const gm = this.glow.material as THREE.SpriteMaterial, bm = this.beam.material as THREE.SpriteMaterial, fm = this.flash.material as THREE.SpriteMaterial, gl = this.glowLight;
      const sv = [gm.opacity, bm.opacity, fm.opacity, gl.intensity]; gm.opacity *= rs; bm.opacity *= rs; fm.opacity *= rs; gl.intensity *= rs;
      this.o.renderer.render(this.scene, this.camera); [gm.opacity, bm.opacity, fm.opacity, gl.intensity] = sv;
    } else this.o.renderer.render(this.scene, this.camera);
    this.rendered++;
  }

  dispose() {
    this.disposed = true; const c = this.o.canvas;
    c.removeEventListener("pointerdown", this.onDown); c.removeEventListener("pointermove", this.onMove); c.removeEventListener("pointerup", this.onUp); c.removeEventListener("pointercancel", this.onCancel); c.removeEventListener("keydown", this.onKey);
    this.place?.dispose(); this.scene.remove(this.capsule);
    for (const d of this.heroDispose) d.dispose(); this.heroDispose = []; for (const d of this.own) d.dispose();
    this.key.shadow.map?.dispose();
  }
}
