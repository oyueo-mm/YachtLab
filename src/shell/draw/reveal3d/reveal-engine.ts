/**
 * The 3D reveal stage (GACHA-ART-FINAL, D-1170): the real game renderer (PBR die materials, studio environment, ACES,
 * soft shadows) in a leather-and-brass room, driven by the pure plan in reveal-plan.ts. Dice are drawn with
 * `buildDieMaterials` (the match's own materials); a board is a slab whose top is the board-art bitmap with the live
 * scene (BOARD-ART-1) painted over it. Nothing here reads the odds or decides anything: it shows the item the receipt names.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { diceMaterialSpec } from "../../../dice3d/dice-material";
import { buildDieMaterials } from "../../../dice3d/die-materials";
import { studioScene } from "../../../dice3d/studio-env";
import { CLASSIC_DICE } from "../../../dice3d/stage";
import { lookAt, type ItemDef } from "../../../economy/live/catalog";
import { createScene, type Scene as BoardScene } from "../../../play/board-scene";
import { boardFloorCanvas } from "../../../play/board-art/bake";
import { FX_TIERS } from "../../../fx-quality";
import { APPEAR_S, STAGE_MS, backOut, eo, stageFrame } from "./reveal-plan";

const FACE_DIR: Record<number, THREE.Vector3> = { 2: new THREE.Vector3(1, 0, 0), 5: new THREE.Vector3(-1, 0, 0), 1: new THREE.Vector3(0, 1, 0), 6: new THREE.Vector3(0, -1, 0), 3: new THREE.Vector3(0, 0, 1), 4: new THREE.Vector3(0, 0, -1) };
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const TIER_COLORS = [0xffffff, 0x74c0fc, 0xb197fc, 0xffc233, 0xff6b81];

/** Per-item space: embers rise out of a volcano, petals fall on a cherry-blossom lane, a storm flashes. */
type Theme = { color: number; kind: "rise" | "fall" | "drift" | "none"; flash?: boolean; tint?: number };
function themeOf(item: ItemDef, rank: number): Theme {
  const id = item.id;
  const table: Record<string, Theme> = {
    "board.volcano": { color: 0xff7a2a, kind: "rise", tint: 0xff8a3a }, "dice.lava": { color: 0xff7a2a, kind: "rise", tint: 0xff8a3a },
    "board.sakura": { color: 0xffb7c8, kind: "fall", tint: 0xffd6e0 }, "board.deep_sea": { color: 0x7fd8ff, kind: "rise", tint: 0x7fd8ff },
    "board.space": { color: 0xcfd6ff, kind: "drift", tint: 0xb8c4ff }, "board.aurora": { color: 0x7affc6, kind: "drift", tint: 0x7affc6 },
    "board.storm": { color: 0xcfe0ff, kind: "drift", flash: true, tint: 0xbcd0ff }, "board.gold_table": { color: 0xffd36b, kind: "drift", tint: 0xffd36b },
  };
  const dice = item.category === "dice" ? lookAt(item, 1).dice : undefined;
  return table[id] ?? { color: dice?.accent ? new THREE.Color(dice.accent).getHex() : TIER_COLORS[rank], kind: rank >= 2 ? "drift" : "none", tint: TIER_COLORS[rank] };
}

function noiseTex(size: number, seed: number) {
  const c = document.createElement("canvas"); c.width = c.height = size; const g = c.getContext("2d")!;
  const d = g.createImageData(size, size); let s = seed;
  for (let i = 0; i < d.data.length; i += 4) { s = (s * 1664525 + 1013904223) >>> 0; const v = 128 + ((s >>> 8) % 90) - 45; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); return t;
}
const quatTop = (v: number, yaw: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(new THREE.Quaternion().setFromUnitVectors(FACE_DIR[v], new THREE.Vector3(0, 1, 0)));

export type EngineOpts = { canvas: HTMLCanvasElement; budget: number; low: boolean };
export type StartOpts = { rank: number; dice: readonly number[]; duplicate: boolean; seed: number };

export class RevealEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  private env: THREE.Texture;
  private pm: THREE.PMREMGenerator;
  private hemi = new THREE.HemisphereLight(0xcfd6ff, 0x1a1410, 0.35);
  private key = new THREE.DirectionalLight(0xfff0dc, 2.2);
  private rim = new THREE.DirectionalLight(0xbcd0ff, 1.1);
  private spot = new THREE.SpotLight(0xffffff, 0, 30, 0.42, 0.7, 1.2);
  private plinth = new THREE.Group();
  private plGlow!: THREE.MeshBasicMaterial;
  private ringFx: THREE.Mesh;
  private disposables: { dispose: () => void }[] = [];
  private tableDice: THREE.Mesh[] = [];
  private hero: THREE.Object3D | null = null;
  private heroDispose: { dispose: () => void }[] = [];
  private tableDispose: { dispose: () => void }[] = [];
  private points: THREE.Points | null = null;
  private pointsData: { x: number; y: number; z: number; v: number; ph: number }[] = [];
  private live: { scene: BoardScene; floor: HTMLCanvasElement; ov: HTMLCanvasElement; comp: HTMLCanvasElement; tex: THREE.CanvasTexture; base: string; last: number; hit1: boolean; hit2: boolean } | null = null;
  private item: ItemDef | null = null; private level = 1; private theme: Theme = { color: 0xffffff, kind: "none" };
  private rank = 0; private duplicate = false; private t0 = 0; private t = 0; private running = false; private raf = 0;
  private resting = 0; // seconds into the hold after the reveal
  private drag = { x: 0, y: 0, on: false, lx: 0, ly: 0 };
  private frames = 0; private slow = 0; private pixel: number; private lastDraw = 0; private disposed = false;
  private geo = new RoundedBoxGeometry(1, 1, 1, 4, 0.085);
  private baseBuilt: { materials: THREE.Material[]; textures: THREE.Texture[] } | null = null;
  private seq = 0;
  private degraded = 0;
  private isIdle = false;
  private boardMs = 33;
  /** Number of draw calls rendered (tests / diagnostics). */
  rendered = 0;

  constructor(private opts: EngineOpts) {
    const { canvas } = opts;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !opts.low, powerPreference: "high-performance", alpha: false });
    const weak = (navigator.hardwareConcurrency ?? 8) <= 4;
    this.pixel = Math.min(opts.low || weak ? 1 : 1.75, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(this.pixel);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    // a weak device (4 cores or fewer, or the 3D "standard" setting) starts at the cheap shadow type and 1024 maps; the governor still steps further down
    this.renderer.shadowMap.type = opts.low || weak ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.scene.background = spaceBackdrop();
    this.scene.fog = new THREE.Fog(0x0a0b14, 9, 22);
    this.pm = new THREE.PMREMGenerator(this.renderer);
    const studio = studioScene();
    this.env = this.pm.fromScene(studio.scene, 0.03).texture;
    studio.dispose();
    this.scene.environment = this.env; this.scene.environmentIntensity = 0.55;
    this.scene.add(this.hemi);
    this.key.position.set(-4, 8, 5); this.key.castShadow = true;
    const ms = opts.low || weak ? 1024 : 2048; this.key.shadow.mapSize.set(ms, ms);
    Object.assign(this.key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 24 });
    this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.02;
    this.scene.add(this.key);
    this.rim.position.set(5, 4, -6); this.scene.add(this.rim);
    this.spot.position.set(0, 9, 1.5); this.spot.castShadow = !opts.low && !weak; this.spot.shadow.mapSize.set(1024, 1024); this.spot.shadow.bias = -0.0005;
    this.spot.target.position.set(0, 0.4, 0); this.scene.add(this.spot, this.spot.target);
    this.buildRoom();
    this.ringFx = new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 8, 96), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, fog: false, toneMapped: false }));
    this.ringFx.rotation.x = Math.PI / 2; this.ringFx.position.y = 0.45; this.scene.add(this.ringFx);
    this.disposables.push(this.ringFx.geometry, this.ringFx.material as THREE.Material);
    canvas.addEventListener("pointerdown", this.onDown); window.addEventListener("pointermove", this.onMove); window.addEventListener("pointerup", this.onUp);
  }

  private buildRoom() {
    const leatherBump = noiseTex(512, 3);
    const leather = new THREE.MeshStandardMaterial({ color: 0x2b2733, roughness: 0.62, bumpMap: leatherBump, bumpScale: 1.6, envMapIntensity: 0.4 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: 0.28, envMapIntensity: 1.3 });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 0.4, 96), leather); top.position.y = -0.2; top.receiveShadow = true; this.scene.add(top);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.1, 24, 160), brass); ring.rotation.x = Math.PI / 2; ring.castShadow = true; this.scene.add(ring);
    const stitchM = new THREE.MeshStandardMaterial({ color: 0x8a8394, roughness: 0.9 });
    const stitch = new THREE.Mesh(new THREE.TorusGeometry(3.85, 0.012, 8, 200), stitchM); stitch.rotation.x = Math.PI / 2; stitch.position.y = 0.002; this.scene.add(stitch);
    const baseM = new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 0.8 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.2, 0.9, 96), baseM); base.position.y = -0.85; base.receiveShadow = true; this.scene.add(base);
    const floorM = new THREE.MeshStandardMaterial({ color: 0x0d0e12, roughness: 0.95 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), floorM); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.3; floor.receiveShadow = true; this.scene.add(floor);
    const plM = new THREE.MeshPhysicalMaterial({ color: 0x3a3646, roughness: 0.34, metalness: 0.75, clearcoat: 0.7, clearcoatRoughness: 0.18, envMapIntensity: 1.1 });
    const pl1 = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.4, 0.35, 64), plM); pl1.position.y = 0.17; pl1.castShadow = pl1.receiveShadow = true;
    const pl2 = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.05, 16, 96), brass); pl2.rotation.x = Math.PI / 2; pl2.position.y = 0.35;
    // upper step (brass-trimmed) and a tier-coloured inlay ring: the pedestal reads as a machined display base, not a flat cylinder
    const pl3 = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.12, 0.12, 64), brass); pl3.position.y = 0.41; pl3.castShadow = pl3.receiveShadow = true;
    this.plGlow = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, toneMapped: false });
    const pl4 = new THREE.Mesh(new THREE.TorusGeometry(1.33, 0.018, 8, 96), this.plGlow); pl4.rotation.x = Math.PI / 2; pl4.position.y = 0.2;
    this.plinth.add(pl1, pl2, pl3, pl4); this.plinth.position.y = -1.2; this.plinth.visible = false; this.scene.add(this.plinth);
    for (const o of [top, ring, stitch, base, floor, pl1, pl2, pl3, pl4]) this.disposables.push(o.geometry);
    this.disposables.push(leather, leatherBump, brass, stitchM, baseM, floorM, plM, this.plGlow);
  }

  private materialsFor(item: ItemDef, level: number) {
    const look = lookAt(item, level).dice ?? CLASSIC_DICE;
    const spec = diceMaterialSpec(look, item.id);
    const phys = !this.opts.low && (spec.clearcoat > 0 || spec.iridescence > 0 || spec.sheen > 0);
    return buildDieMaterials(look, spec, { physical: phys, anisotropy: this.opts.low ? 2 : 8, env: () => this.env, flat: false });
  }

  /** Sets (or changes the level of) the item on the plinth. Boards load their bitmap asynchronously. */
  setItem(item: ItemDef, level: number) {
    const ticket = ++this.seq;
    this.item = item; this.level = level; this.theme = themeOf(item, this.rank);
    this.clearHero();
    if (item.category === "board") {
      void (async () => {
        const floor = await boardFloorCanvas(item.id);
        if (this.disposed || ticket !== this.seq) return;
        this.buildBoard(item, level, floor);
      })();
    } else {
      const built = this.materialsFor(item, level);
      this.heroDispose.push(...built.materials, ...built.textures);
      const die = new THREE.Mesh(this.geo, built.materials); die.castShadow = die.receiveShadow = true; die.visible = false;
      this.hero = die; this.scene.add(die);
    }
    this.buildParticles();
  }

  private buildBoard(item: ItemDef, level: number, floor: HTMLCanvasElement | null) {
    const W = 640, H = 400;
    const comp = document.createElement("canvas"); comp.width = W; comp.height = H;
    const g = comp.getContext("2d")!;
    const color = lookAt(item, level).board ?? "#24100a";
    g.fillStyle = color; g.fillRect(0, 0, W, H); if (floor) g.drawImage(floor, 0, 0, W, H);
    const tex = new THREE.CanvasTexture(comp); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.opts.low ? 2 : 8;
    const topM = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xe0e0e0 });
    const frameM = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.7), roughness: 0.4, metalness: 0.5, envMapIntensity: 0.9 });
    const slabGeo = new RoundedBoxGeometry(3.4, 0.2, 2.2, 3, 0.04), faceGeo = new THREE.PlaneGeometry(3.2, 2.0);
    const slab = new THREE.Mesh(slabGeo, frameM); slab.castShadow = slab.receiveShadow = true;
    const face = new THREE.Mesh(faceGeo, topM); face.rotation.x = -Math.PI / 2; face.position.y = 0.101; slab.add(face);
    this.heroDispose.push(slabGeo, faceGeo, topM, frameM, tex);
    const sc = createScene(item.id, this.opts.low ? 0.5 : 1);
    if (sc) { sc.quality = FX_TIERS[this.opts.low ? 1 : 0] ?? FX_TIERS[0]; sc.level = level; sc.layout(W, H); }
    const ov = document.createElement("canvas"); ov.width = W; ov.height = H;
    this.live = sc && floor ? { scene: sc, floor, ov, comp, tex, base: color, last: 0, hit1: false, hit2: false } : null;
    slab.visible = false; this.hero = slab; this.scene.add(slab);
  }

  private clearHero() {
    if (this.hero) this.scene.remove(this.hero);
    this.hero = null; this.live = null;
    for (const d of this.heroDispose) d.dispose();
    this.heroDispose = [];
  }

  private buildParticles() {
    if (this.points) { this.scene.remove(this.points); this.points.geometry.dispose(); (this.points.material as THREE.Material).dispose(); this.points = null; }
    const th = this.theme; if (th.kind === "none" || this.rank < 2) return;
    const n = Math.round((this.rank === 4 ? 110 : this.rank === 3 ? 80 : 30) * Math.max(0.35, this.opts.budget) * (this.opts.low ? 0.5 : 1));
    let s = 12345 + this.rank; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    this.pointsData = Array.from({ length: n }, () => ({ x: (r() - 0.5) * 6, y: r() * 4, z: (r() - 0.5) * 4 - 0.5, v: 0.25 + r() * 0.6, ph: r() * 6.28 }));
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const c = document.createElement("canvas"); c.width = c.height = 32; const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16); grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
    const map = new THREE.CanvasTexture(c);
    const mat = new THREE.PointsMaterial({ color: th.color, size: th.kind === "fall" ? 0.16 : 0.1, map, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    if (th.kind === "fall") mat.blending = THREE.NormalBlending;
    this.points = new THREE.Points(geo, mat); this.points.frustumCulled = false; this.scene.add(this.points);
  }

  /** Begin the reveal. The five dice rest on the table (the values of the receipt) until the item appears. */
  start(o: StartOpts) {
    this.isIdle = false; this.rank = o.rank; this.duplicate = o.duplicate;
    if (this.item) { this.theme = themeOf(this.item, o.rank); this.buildParticles(); }
    this.tableDice.forEach((d) => this.scene.remove(d));
    this.tableDice = [];
    this.tableDispose.forEach((d) => d.dispose()); this.tableDispose = [];
    const base = this.materialsFor({ id: "dice.default", category: "dice", look: { dice: CLASSIC_DICE } } as unknown as ItemDef, 1);
    this.tableDispose.push(...base.textures, ...base.materials);
    o.dice.slice(0, 5).forEach((v, i) => {
      const mats = base.materials.map((m) => m.clone());
      const d = new THREE.Mesh(this.geo, mats); d.castShadow = d.receiveShadow = true;
      d.scale.setScalar(0.9); d.quaternion.copy(quatTop(v, ((i * 53) % 90) * Math.PI / 180 * (i % 2 ? 1 : -1) * 0.5));
      this.tableDice.push(d); this.scene.add(d); this.tableDispose.push(...mats);
    });
    this.t0 = performance.now(); this.t = 0; this.running = true; this.resting = 0;
    this.lastDraw = 0;
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  /** The waiting room: the empty table and plinth as one still frame (no loop — the cheapest screen of the draw). */
  idle() {
    this.running = false; this.rank = 2; this.isIdle = true;
    this.plinth.visible = true; this.plinth.position.y = 0;
    this.drawIdle();
  }
  private drawIdle() {
    const f = stageFrame(2, 0);
    this.camera.position.set(f.cam.x, f.cam.y - 1.6, f.cam.z + 0.2); this.camera.lookAt(0, 0.9, 0.3); this.camera.fov = 30;
    this.hemi.intensity = 0.35; this.key.intensity = 2.2; this.rim.intensity = 1.4; this.spot.intensity = 110; this.spot.color.set(0xfff0d8);
    this.renderer.toneMappingExposure = 1;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera); this.rendered++;
  }
  /** One frame right now (the reveal's first frame replaces the waiting room without a blank). */
  renderNow() { this.render(performance.now()); }

  resize() {
    const c = this.opts.canvas; const w = c.clientWidth || 320, h = c.clientHeight || 320;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.isIdle) this.drawIdle();
  }

  /** Jump to the end of the show (skip): the item stands on its plinth, the hold begins. */
  finishNow() { this.t0 = performance.now() - STAGE_MS[this.rank] * 1000; }

  private onDown = (e: PointerEvent) => { this.drag.on = true; this.drag.lx = e.clientX; this.drag.ly = e.clientY; };
  private onMove = (e: PointerEvent) => {
    if (!this.drag.on) return;
    this.drag.x += (e.clientX - this.drag.lx) * 0.012; this.drag.y = Math.max(-0.6, Math.min(0.6, this.drag.y + (e.clientY - this.drag.ly) * 0.008));
    this.drag.lx = e.clientX; this.drag.ly = e.clientY;
  };
  private onUp = () => { this.drag.on = false; };

  private frame = (now: number) => {
    this.raf = 0;
    if (this.disposed) return;
    if (this.isIdle) return;
    if (!document.hidden) this.render(now);
    this.raf = requestAnimationFrame(this.frame);
  };

  private render(now: number) {
    const dtMs = this.lastDraw ? now - this.lastDraw : 16;
    // resting item: 30 fps is enough (heat / battery); the reveal itself runs at the display's rate
    const hold = this.t > STAGE_MS[this.rank] / 1000 + 0.5;
    if (hold && dtMs < 30) return;
    this.lastDraw = now;
    this.t = (now - this.t0) / 1000;
    const rank = this.rank, f = stageFrame(rank, this.t);
    // frame governor (GACHA-ART-FINAL 2차): sustained slow frames step the stage down — resolution, then shadows and
    // the spot's shadow, then fewer embers and a slower board repaint. Each step happens once and never goes back up.
    if (++this.frames > 12 && dtMs > 36) this.slow++; else if (dtMs < 28) this.slow = Math.max(0, this.slow - 1);
    if (this.slow > 8 && this.degraded < 3) this.degrade();
    const th = this.theme;
    // camera + lights
    const cw = this.opts.canvas.clientWidth || 320, ch = this.opts.canvas.clientHeight || 320;
    // a tall (phone) frame is narrow: pull the camera back so the item and plinth keep their proportions instead of filling the width
    const portrait = cw < ch ? Math.min(1.9, Math.max(0, (ch / cw - 1) * 2.4)) + (rank >= 3 ? 1.6 : 0) : 0;
    this.camera.position.set(f.cam.x + f.shake.x, f.cam.y + f.shake.y, f.cam.z + portrait);
    this.camera.lookAt(0, f.cam.look, 0.3); this.camera.fov = f.cam.fov;
    // the result panel sits in the lower part: the item moves up into the free part of the frame as the camera settles
    this.camera.setViewOffset(cw, ch, 0, ch * (cw < ch ? (rank >= 3 ? 0.31 : 0.36) : 0.2) * eo(Math.min(1, f.pop)), cw, ch);
    this.camera.updateProjectionMatrix();
    let exposure = f.exposure;
    if (th.flash && this.t > APPEAR_S[rank]) { const a = this.t - APPEAR_S[rank]; exposure *= 1 + 0.7 * (Math.exp(-((a - 0.3) ** 2) / 0.003) + 0.7 * Math.exp(-((a - 0.95) ** 2) / 0.004)); }
    this.renderer.toneMappingExposure = exposure;
    this.hemi.intensity = 0.35 * f.hemi; this.key.intensity = 2.2 * f.key;
    this.rim.position.set(Math.cos(f.sweep) * 6, 3.5, Math.sin(f.sweep) * 6 - 1); this.rim.intensity = 1.1 * f.rim;
    this.spot.intensity = 150 * f.spot; this.spot.color.set(0xffffff).lerp(new THREE.Color(th.tint ?? 0xffffff), rank >= 3 ? 0.28 : 0.08);
    this.rim.color.set(0xbcd0ff).lerp(new THREE.Color(th.tint ?? 0xbcd0ff), rank >= 3 ? 0.5 : 0);
    // table dice rest, then are pushed to the edge as the plinth rises
    this.tableDice.forEach((d, i) => {
      const x = (i - 2) * 1.19, c = f.clear;
      d.position.set(x + (i - 2) * 1.4 * c, 0.45 - 0.9 * c * c, 0.6 + (i % 2) * 0.15 + 2.2 * c);
      d.scale.setScalar(0.9 * (1 - 0.4 * c)); d.visible = c < 0.98;
    });
    // plinth + hero
    const hero = this.hero;
    this.plinth.visible = rank >= 2 && f.shown; this.plinth.position.y = lerp(-1.2, 0, f.rise); this.plGlow.color.set(th.color);
    this.ringFx.visible = f.ring.a > 0.01; this.ringFx.scale.setScalar(4.2 * f.ring.s); (this.ringFx.material as THREE.MeshBasicMaterial).opacity = f.ring.a;
    (this.ringFx.material as THREE.MeshBasicMaterial).color.set(th.color);
    if (hero) {
      hero.visible = f.shown;
      if (f.shown) {
        const sc = lerp(0.35, rank === 0 ? 1.15 : 1.35, backOut(f.pop));
        const bounce = rank < 2 ? Math.max(0, Math.sin(Math.min(1, f.pop) * Math.PI * 3)) * 0.25 * (1 - f.pop) : 0;
        const dropIn = rank < 2 ? lerp(3.2, 0, eo(Math.min(1, f.pop * 1.4))) : 0;
        const isBoard = this.item?.category === "board";
        hero.scale.setScalar(isBoard ? sc * 0.44 : sc);
        hero.position.set(0, (rank >= 2 ? 0.35 + sc * 0.5 + 0.2 * f.rise + f.settle : sc * 0.5) + bounce + dropIn, 0.4);
        const turn = f.turn;
        if (isBoard) hero.rotation.set(0.95 + this.drag.y * 0.6, Math.sin(turn * 0.5) * 0.3 + this.drag.x * 0.5, 0, "YXZ");
        else hero.rotation.set(0.5 + this.drag.y + Math.sin(turn * 0.6) * 0.1, turn * (rank >= 3 ? 0.55 : 0.8) + 0.6 + this.drag.x, 0.15, "YXZ");
        this.paintBoard(now, f.turn);
      }
    }
    // embers / petals / stars
    if (this.points) {
      const pos = this.points.geometry.attributes.position as THREE.BufferAttribute, k = this.theme.kind;
      this.pointsData.forEach((p, i) => {
        const tt = this.t * p.v + p.ph;
        const y = k === "fall" ? 4 - ((tt * 0.8) % 4.2) : (p.y + tt * 0.5) % 4.2;
        pos.setXYZ(i, p.x + Math.sin(tt * 1.3) * 0.3, y, p.z + Math.cos(tt) * 0.2);
      });
      pos.needsUpdate = true; (this.points.material as THREE.PointsMaterial).opacity = Math.min(1, f.embers * 1.2) * (k === "drift" ? 0.7 : 0.9);
    }
    this.renderer.render(this.scene, this.camera); this.rendered++;
  }

  /** One step down in quality (see the governor in `render`). */
  private degrade() {
    this.degraded++; this.slow = 0;
    if (this.degraded === 1) { this.pixel = 1; this.renderer.setPixelRatio(1); this.resize(); }
    else if (this.degraded === 2) { this.spot.castShadow = false; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.scene.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => { x.needsUpdate = true; }); }); }
    else { this.boardMs = 66; if (this.points) this.points.geometry.setDrawRange(0, Math.ceil(this.pointsData.length / 2)); }
  }

  private paintBoard(now: number, turn: number) {
    const live = this.live; if (!live) return;
    if (now - live.last < this.boardMs) return;
    const dt = Math.min(0.1, (now - live.last) / 1000); live.last = now;
    const g = live.ov.getContext("2d")!; g.clearRect(0, 0, 640, 400);
    live.scene.clock = now; live.scene.ambient(g, this.t, dt);
    if (turn > 0.7 && !live.hit1) { live.hit1 = true; live.scene.hit(320, 200, 1.0, "impact"); }
    if (turn > 2.2 && !live.hit2) { live.hit2 = true; live.scene.hit(160, 120, 0.9, "impact"); live.scene.hit(480, 280, 0.9, "land"); }
    const cg = live.comp.getContext("2d")!; cg.fillStyle = live.base; cg.fillRect(0, 0, 640, 400); cg.drawImage(live.floor, 0, 0, 640, 400); cg.drawImage(live.ov, 0, 0); live.tex.needsUpdate = true;
  }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.raf = 0;
    this.opts.canvas.removeEventListener("pointerdown", this.onDown); window.removeEventListener("pointermove", this.onMove); window.removeEventListener("pointerup", this.onUp);
    this.clearHero();
    this.tableDice.forEach((d) => this.scene.remove(d)); this.tableDispose.forEach((d) => d.dispose());
    if (this.points) { this.points.geometry.dispose(); (this.points.material as THREE.PointsMaterial).map?.dispose(); (this.points.material as THREE.Material).dispose(); }
    this.disposables.forEach((d) => d.dispose()); this.geo.dispose(); this.env.dispose(); this.pm.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss();
  }
}


/** A static deep-space backdrop (vertical indigo falloff, a faint nebula wash, sparse stars): one small texture, no per-frame cost. */
function spaceBackdrop(): THREE.Texture {
  const w = 512, h = 512;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  const base = g.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, "#05060d"); base.addColorStop(0.55, "#0b0d1d"); base.addColorStop(1, "#14122a");
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  const neb = g.createRadialGradient(w * 0.68, h * 0.3, 10, w * 0.68, h * 0.3, w * 0.55);
  neb.addColorStop(0, "rgba(70,50,130,.28)"); neb.addColorStop(1, "rgba(70,50,130,0)");
  g.fillStyle = neb; g.fillRect(0, 0, w, h);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 90; i++) {
    const r = rnd() < 0.1 ? 1.4 : 0.7;
    g.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.5})`;
    g.beginPath(); g.arc(rnd() * w, rnd() * h * 0.8, r, 0, 6.283); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
