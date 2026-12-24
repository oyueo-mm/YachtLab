/** GRAPHICS-METHOD-1: the current die and the candidate under the same lamp, side by side in one canvas (one WebGL context). */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { diceMaterialSpec } from "../../dice3d/dice-material";
import { buildDieMaterials } from "../../dice3d/die-materials";
import { studioScene } from "../../dice3d/studio-env";
import type { DiceColors } from "../../dice3d/stage";
import { dieGeometry } from "../../dice3d/next/geometry";
import { loadDieMaterial } from "../../dice3d/next/material";
import { diceFx } from "../../dice3d/dice-fx";
import { FxCanvas } from "../../dice3d/fx-canvas";
import { loadFlipbook } from "./flipbook";
import { LANDING } from "./landing";

export type DiceView = "close" | "play" | "land";
/** The drop: free fall, contact (effects start here), one low hop, rest. Heights in die widths. */
const DROP = { fall: 0.36, hop: 0.2, from: 5, every: 2.4 };
function dropPose(t: number) { if (t < DROP.fall) { const k = t / DROP.fall; return { y: DROP.from * (1 - k * k), spin: (1 - k) * 2.6 }; } const h = (t - DROP.fall) / DROP.hop; return { y: h < 1 ? 0.42 * 4 * h * (1 - h) : 0, spin: h < 1 ? -0.16 * Math.sin(h * Math.PI) : 0 }; }
/** Orientation that shows each value on top (+y), as physics would leave it. */
const UP: Record<number, [number, number, number]> = { 1: [0, 0, 0], 2: [0, 0, Math.PI / 2], 3: [-Math.PI / 2, 0, 0], 4: [Math.PI / 2, 0, 0], 5: [0, 0, -Math.PI / 2], 6: [Math.PI, 0, 0] };

export class DiceStage {
  private r: THREE.WebGLRenderer; private env: THREE.Texture; private sides: { scene: THREE.Scene; hero: THREE.Group; row: THREE.Group; one: THREE.Mesh; free: () => void }[] = [];
  private cam = new THREE.PerspectiveCamera(24, 1, 0.1, 40); private raf = 0; private t = 0; private last = 0; private gen = 0; private tick: (t: number) => void = () => {}; private setLite: (on: boolean) => void = () => {}; private slow = 0; private seen = 0;
  /** Simpler insides for clear dice; the stage turns it on by itself when frames keep coming late. */
  lite = false;
  view: DiceView = "close"; /** draw one side alone */ only: 0 | 1 | null = null; spin = new THREE.Euler(0.62, -0.72, 0.18); auto = true; disposed = false;
  private flip: Awaited<ReturnType<typeof loadFlipbook>> | null = null; private fx = new FxCanvas(null); private id = ""; private dropT = 0; private hit = false;
  /** The current landing effect is a 2D overlay; it is drawn here, over the left picture. */
  overlay: HTMLCanvasElement | null = null;
  constructor(private canvas: HTMLCanvasElement, private manual = false) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: manual }); this.r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap; this.r.autoClear = false;
    const pm = new THREE.PMREMGenerator(this.r), st = studioScene(); this.env = pm.fromScene(st.scene, 0.03).texture; st.dispose(); pm.dispose();
    if (!manual) this.raf = requestAnimationFrame(this.frame);
  }
  private side(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], free: () => void, small = geo) {
    const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xffffff, 0xa8a8a8, 1.45));
    const key = new THREE.DirectionalLight(0xffffff, 0.95); key.position.set(-2.5, 6, 3); key.castShadow = true; key.shadow.mapSize.setScalar(1024); key.shadow.radius = 5; Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 14 }); key.shadow.normalBias = 0.02;
    const rim = new THREE.DirectionalLight(0xdfe8ff, 0.32); rim.position.set(3, 4, -4); scene.add(key, rim);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x1f4a45, roughness: 0.95 }), floorGeo = new THREE.PlaneGeometry(30, 30); const floor = new THREE.Mesh(floorGeo, floorMat); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.5; floor.receiveShadow = true; scene.add(floor);
    const mk = (g = small) => { const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m; };
    const hero = new THREE.Group(); hero.add(mk(geo)); hero.position.y = 0.45; const row = new THREE.Group();
    [3, 1, 6, 2, 5].forEach((v, i) => { const m = mk(); m.position.set([-1.35, 0.05, 1.4, -0.75, 0.85][i], 0, [-0.62, -0.75, -0.55, 0.72, 0.68][i]); m.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), [0.32, -0.5, 0.14, -0.22, 0.6][i]).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...UP[v]))); row.add(m); });
    const one = mk(); scene.add(hero, row, one); return { scene, hero, row, one, free: () => { free(); key.dispose(); floorGeo.dispose(); floorMat.dispose(); } };
  }
  async show(id: string, look: DiceColors, level = 1) {
    const g = ++this.gen; const spec = diceMaterialSpec(look, look.fx);
    const [next, flip] = await Promise.all([loadDieMaterial(id, this.env, level), LANDING[id] ? loadFlipbook(LANDING[id]) : null]); if (this.disposed || g !== this.gen) { next.dispose(); flip?.dispose(); return; }
    const old = buildDieMaterials(look, spec, { physical: spec.clearcoat > 0 || spec.iridescence > 0 || spec.sheen > 0, anisotropy: 8, env: () => this.env }); const og = new RoundedBoxGeometry(1, 1, 1, 3, 0.085), ng = dieGeometry("high"), nl = dieGeometry("low"); // the close-up mesh is never drawn at table size
    this.sides.forEach((s) => s.free()); this.tick = next.tick; this.setLite = next.lite; next.lite(this.lite); this.flip?.dispose(); this.flip = flip; this.id = "dice." + id; this.replay();
    this.sides = [this.side(og, old.materials, () => { og.dispose(); old.materials.forEach((m) => m.dispose()); old.textures.forEach((t) => t.dispose()); }), this.side(ng, next.material, () => { ng.dispose(); nl.dispose(); next.dispose(); }, nl)];
    if (flip) { flip.mesh.position.y = -0.485; flip.mesh.scale.setScalar(4.3); this.sides[1].scene.add(flip.mesh); }
  }
  replay() { this.dropT = 0; this.hit = false; this.fx.clear(); }
  private frame = (now: number) => { if (this.disposed) return; this.raf = requestAnimationFrame(this.frame); if (document.hidden) { this.last = now; return; } const gap = now - (this.last || now), dt = Math.min(0.05, gap / 1000); this.last = now; this.pace(gap); this.draw(dt); };
  /** 60 frames with a third of them over 24 ms: the device is behind, and stays on the simpler insides (going back and forth would show). */
  private pace(gap: number) { if (this.lite || !this.sides.length || gap > 400) return; this.seen++; if (gap > 24) this.slow++; if (this.seen < 60) return; if (this.slow > 20) { this.lite = true; this.setLite(true); } this.seen = this.slow = 0; }
  draw(dt: number) {
    const c = this.canvas, w = c.clientWidth || 640, h = c.clientHeight || 360; const size = this.r.getSize(new THREE.Vector2()); if (size.x !== w || size.y !== h) this.r.setSize(w, h, false);
    this.t += dt; this.tick(this.t); if (this.auto && this.view === "close") this.spin.y += dt * 0.5;
    const wide = w > h * 1.05; const solo = this.only !== null; const vw = wide && !solo ? w / 2 : w, vh = wide || solo ? h : h / 2; this.cam.aspect = vw / vh;
    const land0 = this.view === "land"; const fit = Math.max(1, (this.view === "play" ? 1.55 : 1.0) / this.cam.aspect);
    if (this.view === "close") { this.cam.position.set(0, 2.3 * fit, 4.1 * fit); this.cam.lookAt(0, 0.35, 0); } else { this.cam.position.set(0, (land0 ? 9.4 : 7.2) * fit, 0.001); this.cam.lookAt(0, 0, 0); } this.cam.updateProjectionMatrix();
    const land = this.view === "land"; const ow = wide ? vw : w, oh = vh;
    if (land) {
      this.dropT += dt; if (this.dropT > DROP.every) this.replay(); const p = dropPose(this.dropT); const unit = oh / (2 * Math.tan((this.cam.fov * Math.PI) / 360) * this.cam.position.y);
      this.sides.forEach((s) => { s.one.position.y = p.y; s.one.rotation.set(-0.3 + p.spin * 0.8, 0.35 + p.spin * 0.4, p.spin); if (this.dropT >= DROP.fall + DROP.hop) s.one.rotation.set(0, 0.35, 0); else s.one.rotation.x += 0.3; });
      this.flip?.at(this.dropT - DROP.fall);
      const f = this.fx, prof = diceFx(this.id)?.land; const now = this.t * 1000; if (this.overlay) { if (this.overlay.width !== Math.round(ow * 1.5) || this.overlay.height !== Math.round(oh * 1.5)) { this.overlay.width = Math.round(ow * 1.5); this.overlay.height = Math.round(oh * 1.5); } }
      const S = 66; // the size a die has on a phone table: the current effect is tuned in those pixels
      if (!this.hit && this.dropT >= DROP.fall) { this.hit = true; f.frame(now); if (prof) { const z = (S / unit) as number, cx = (ow / 2) * z, cy = (oh / 2) * z; f.layout(ow * z, oh * z); prof.burst.forEach((e) => f.emit(e, cx, cy)); prof.ring?.forEach((q) => f.ring(q, cx, cy)); prof.lines?.forEach((q) => f.line(q, cx, cy)); } }
      const g2 = this.overlay?.getContext("2d"); if (g2) { g2.setTransform(1, 0, 0, 1, 0, 0); g2.clearRect(0, 0, g2.canvas.width, g2.canvas.height); const k = (1.5 * unit) / S; g2.setTransform(k, 0, 0, k, 0, 0); f.drawInto(g2, now); }
    } else { this.flip?.at(-1); const g2 = this.overlay?.getContext("2d"); if (g2) { g2.setTransform(1, 0, 0, 1, 0, 0); g2.clearRect(0, 0, g2.canvas.width, g2.canvas.height); } }
    this.r.setScissorTest(true); this.sides.forEach((s, i) => { if (solo && i !== this.only) return; s.hero.visible = this.view === "close"; s.row.visible = this.view === "play"; s.one.visible = land; s.hero.rotation.copy(this.spin); const x = wide && !solo ? i * vw : 0, y = wide || solo ? 0 : (1 - i) * vh; this.r.setViewport(x, y, vw, vh); this.r.setScissor(x, y, vw, vh); this.r.clear(); this.r.render(s.scene, this.cam); }); this.r.setScissorTest(false);
  }
  dispose() { this.disposed = true; this.flip?.dispose(); this.fx.dispose(); cancelAnimationFrame(this.raf); this.sides.forEach((s) => s.free()); this.env.dispose(); this.r.dispose(); this.r.forceContextLoss(); }
}
