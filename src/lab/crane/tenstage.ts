/**
 * GACHA-CRANE 10-pull prototypes (A / B / C). One scripted 3D scene with three ways of getting ten capsules to the player:
 *  A: one big capsule; opening it releases all ten items.
 *  B: after one operation the machine dispenses ten capsules into the tray, one after another.
 *  C: ten capsules are already in the tray.
 * In every variant the items are shown in a result grid (outside this file); the 3D scene only hosts the capsules and the opening.
 * The ten results are given (server-decided in the real game); how they are staged never changes them.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { CapsuleKit } from "./parts";
import type { CraneAudio } from "./audio";
import type { ItemDef } from "../../economy/live/catalog";
import type { DrawTier } from "../../economy/live/draw";

export type TenResult = { item: ItemDef; tier: DrawTier; rank: number; dup: boolean; refund: number; colorIndex: number };
export type TenVariant = "A" | "B" | "C";
export type TenOpts = {
  renderer: THREE.WebGLRenderer; env: THREE.Texture; canvas: HTMLCanvasElement; kit: CapsuleKit; variant: TenVariant; results: TenResult[];
  audio: CraneAudio | null; low: boolean; reduced: boolean;
  onOpened?: (index: number) => void; /** C: the player pressed a capsule in the tray; the host plays that one item's full reveal (the tray capsule leaves). */ onPick?: (index: number) => void; onPhase?: (p: "wait" | "dispensing" | "ready" | "done") => void;
  /** The skin's capsules are painted for softer light than the current ones: how much of the tray's own lights and of the surroundings is used. Default 1 and 0.7. */
  light?: { lamps: number; env: number };
};

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const eo = (u: number) => 1 - Math.pow(1 - clamp(u), 3);
const TINT = [0xdfe6f2, 0x8fd0ff, 0xb99bff, 0xffc84a, 0xff6f8e];

type Cap = { i: number; g: THREE.Group; top: THREE.Object3D; bottom: THREE.Object3D; slot: THREE.Vector3; scale: number; state: "hidden" | "flying" | "rest" | "popping" | "gone"; t: number; from: THREE.Vector3; fly: number;
  pv: { p: THREE.Vector3; v: THREE.Vector3; w: THREE.Vector3; r: THREE.Vector3 }; bv: { p: THREE.Vector3; v: THREE.Vector3; w: THREE.Vector3; r: THREE.Vector3 }; flash: THREE.Sprite; lastBounce: number };

export class TenStage {
  readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
  phase: "wait" | "dispensing" | "ready" | "done" = "wait";
  opened = new Set<number>();
  private caps: Cap[] = []; private t = 0; private disposed = false; private own: { dispose: () => void }[] = [];
  private dispenseT = -1; private dist = 12; private hoverT = 0; private cascade: { at: number; i: number }[] = [];
  private raycaster = new THREE.Raycaster(); private glowTex: THREE.Texture; private pointer: { x: number; y: number; id: number } | null = null;
  rendered = 0;
  /** Set while a single-item reveal covers the tray: the tray ignores pointers so a press can't reach a capsule behind it. */
  frozen = false;
  /** A tall frame lays the ten capsules out in two columns (decided when the stage is built). */
  private portrait = false;

  constructor(private o: TenOpts) {
    this.portrait = o.variant !== "A" && (o.canvas.clientWidth || 640) / (o.canvas.clientHeight || 480) < 0.9;
    const bgc = document.createElement("canvas"); bgc.width = 8; bgc.height = 256; const g = bgc.getContext("2d")!; const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, "#0b1226"); gr.addColorStop(0.6, "#121c3a"); gr.addColorStop(1, "#05070f"); g.fillStyle = gr; g.fillRect(0, 0, 8, 256);
    const bg = new THREE.CanvasTexture(bgc); bg.colorSpace = THREE.SRGBColorSpace; this.scene.background = bg; this.own.push(bg);
    this.scene.environment = o.env; this.scene.environmentIntensity = 0.7; this.scene.fog = new THREE.Fog(0x070a14, 16, 34);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.5 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; this.scene.add(floor); this.own.push(floor.geometry, floor.material as THREE.Material);
    const lit = o.light?.lamps ?? 1; if (o.light) this.scene.environmentIntensity = o.light.env;
    this.scene.add(new THREE.HemisphereLight(0xb6c4ee, 0x120e0a, 0.5 * lit));
    const key = new THREE.SpotLight(0xfff1dc, 300 * lit, 40, 0.55, 0.8, 1.2); key.position.set(-3, 9.5, 6); key.target.position.set(0, 0.5, 0); key.castShadow = true; key.shadow.mapSize.set(o.low ? 1024 : 2048, o.low ? 1024 : 2048); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02; key.shadow.radius = 5; this.scene.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xbcd0ff, 1.1 * lit); rim.position.set(5, 4, -6); this.scene.add(rim);
    const gc = document.createElement("canvas"); gc.width = gc.height = 128; const gg = gc.getContext("2d")!; const rg = gg.createRadialGradient(64, 64, 0, 64, 64, 64); rg.addColorStop(0, "rgba(255,255,255,1)"); rg.addColorStop(0.35, "rgba(255,255,255,.35)"); rg.addColorStop(1, "rgba(255,255,255,0)"); gg.fillStyle = rg; gg.fillRect(0, 0, 128, 128);
    this.glowTex = new THREE.CanvasTexture(gc); this.own.push(this.glowTex);
    if (o.variant !== "A") this.buildTray();
    this.buildCapsules();
    this.layout();
    o.canvas.addEventListener("pointerdown", this.onDown); o.canvas.addEventListener("pointerup", this.onUp); o.canvas.addEventListener("pointercancel", this.onCancel);
    if (o.variant === "C") this.settle(); else if (o.variant === "A") this.setPhase("ready"); else this.setPhase("wait");
  }
  /** Best rank opened by the running cascade (-1: none waiting for its music). */
  private batchBest = -1;
  private setPhase(p: TenStage["phase"]) { this.phase = p; this.o.onPhase?.(p); }

  private buildTray() {
    const m = new THREE.MeshPhysicalMaterial({ color: 0x1b202b, metalness: 0.9, roughness: 0.3, clearcoat: this.o.low ? 0 : 0.6, clearcoatRoughness: 0.2, envMapIntensity: 1.2 });
    const felt = new THREE.MeshStandardMaterial({ color: 0x0e1424, roughness: 0.9, metalness: 0.1 }); const chrome = new THREE.MeshStandardMaterial({ color: 0xc9d3e0, metalness: 1, roughness: 0.18, envMapIntensity: 1.4 });
    const P = this.portrait; const base = P ? new RoundedBoxGeometry(4.3, 0.5, 8.4, 4, 0.16) : new RoundedBoxGeometry(8.1, 0.5, 4.2, 4, 0.16); const inner = P ? new RoundedBoxGeometry(3.7, 0.1, 7.8, 3, 0.04) : new RoundedBoxGeometry(7.5, 0.1, 3.6, 3, 0.04); const rim = P ? new RoundedBoxGeometry(4.4, 0.12, 8.5, 3, 0.05) : new RoundedBoxGeometry(8.2, 0.12, 4.3, 3, 0.05);
    const a = new THREE.Mesh(base, m); a.position.y = -0.25; a.castShadow = a.receiveShadow = true; const b = new THREE.Mesh(inner, felt); b.position.y = 0.0; b.receiveShadow = true; const c = new THREE.Mesh(rim, chrome); c.position.y = -0.02; c.castShadow = true;
    // a thin lit strip along the front edge, so the tray reads as a lit part of the machine
    const stripM = new THREE.MeshBasicMaterial({ color: 0x57f2d0, toneMapped: false }); const stripG = P ? new RoundedBoxGeometry(3.6, 0.05, 0.05, 2, 0.02) : new RoundedBoxGeometry(7.0, 0.05, 0.05, 2, 0.02); const strip = new THREE.Mesh(stripG, stripM); strip.position.set(0, -0.12, P ? 4.22 : 2.12);
    this.scene.add(a, b, c, strip); this.own.push(m, felt, chrome, base, inner, rim, stripM, stripG);
  }

  private buildCapsules() {
    const { variant, results, kit } = this.o; const n = variant === "A" ? 1 : results.length;
    for (let i = 0; i < n; i++) {
      const colorIndex = variant === "A" ? results[0].colorIndex : results[i].colorIndex; const g = kit.make(colorIndex); const sp = kit.split(g);
      const scale = variant === "A" ? 3.4 : 1.32; g.scale.setScalar(scale);
      const col = this.portrait ? i % 2 : i % 5, row = this.portrait ? Math.floor(i / 2) : Math.floor(i / 5);
      const slot = variant === "A" ? new THREE.Vector3(0, 1.9, 0) : this.portrait ? new THREE.Vector3((col - 0.5) * 1.9, 0.05 + 0.5 * scale, (row - 2) * 1.62) : new THREE.Vector3((col - 2) * 1.52, 0.05 + 0.5 * scale, (row - 0.5) * 1.55 + 0.1);
      g.position.copy(slot); g.rotation.set(0.2 + (i % 3) * 0.3, i * 1.7, (i % 4) * 0.5 - 0.7); g.visible = variant !== "B";
      this.scene.add(g);
      const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: TINT[results[i]?.rank ?? 0], transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })); fl.visible = false; this.scene.add(fl); this.own.push(fl.material);
      const mk = () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), w: new THREE.Vector3(), r: new THREE.Vector3() });
      this.caps.push({ i, g, top: sp.top, bottom: sp.bottom, slot, scale, state: variant === "B" ? "hidden" : "rest", t: 0, from: new THREE.Vector3(), fly: 0.8, pv: mk(), bv: mk(), flash: fl, lastBounce: 0 });
    }
  }
  private settle() { this.setPhase("ready"); }

  /** B: the machine's one operation is done; ten capsules come down the chute. */
  dispense() {
    if (this.o.variant !== "B" || this.phase !== "wait") return;
    this.setPhase("dispensing"); this.dispenseT = 0;
  }
  private launch(c: Cap) {
    c.state = "flying"; c.t = 0; c.g.visible = true; c.fly = 0.7 + (c.i % 3) * 0.04; c.lastBounce = 0;
    c.from.set(c.slot.x * 0.35 + ((c.i * 37) % 7 - 3) * 0.08, 8.5, c.slot.z - 1.6);
    c.g.position.copy(c.from);
  }

  skip() {
    if (this.phase === "dispensing") { for (const c of this.caps) { if (c.state === "hidden" || c.state === "flying") { c.state = "rest"; c.g.visible = true; c.g.position.copy(c.slot); } } this.dispenseT = -1; this.setPhase("ready"); }
    this.cascade = this.cascade.map((x, k) => ({ ...x, at: this.t + 0.02 * k }));
  }
  /** Open one (tap / key / grid button). */
  open(i: number) {
    const c = this.caps[this.o.variant === "A" ? 0 : i]; if (!c || c.state === "popping" || c.state === "gone" || this.phase === "wait" || this.phase === "dispensing" && c.state !== "rest") return;
    if (this.o.variant === "C" && this.o.onPick) { this.pick(c, i); return; }
    this.pop(c, i);
  }
  private pick(c: Cap, i: number) {
    c.state = "gone"; c.g.visible = false; c.flash.visible = false; this.opened.add(i);
    if (!this.caps.some((x) => x.state === "rest" || x.state === "hidden")) this.setPhase("done");
    this.o.onOpened?.(i); this.o.onPick?.(i);
  }
  /** Open all, one after another (a quick cascade); A opens its one capsule. */
  openAll() {
    if (this.o.variant === "A") { this.open(0); return; }
    let k = 0; for (const c of this.caps) if (c.state === "rest") this.cascade.push({ at: this.t + 0.01 + (k++) * (this.o.reduced ? 0.01 : 0.13), i: c.i });
  }
  /** `lone`: this capsule was opened by itself. In a cascade ten arrivals would pile into noise, so only the best item of the batch gets its music, on the last capsule. */
  private pop(c: Cap, i: number, lone = true) {
    c.state = "popping"; c.t = 0; const r = this.o.results[i]; const A = this.o.audio;
    const dir = c.slot.x >= 0 ? 1 : -1; const sc = c.scale;
    c.pv.p.set(0, 0, 0); c.pv.v.set(dir * 1.1, 5.6 * Math.sqrt(sc), 0.8); c.pv.w.set(2.4, 1.2, -3.4); c.pv.r.set(0, 0, 0);
    c.bv.p.set(0, 0, 0); c.bv.v.set(-dir * 0.7, 1.4, 0.6); c.bv.w.set(-1.4, 0.5, 2.0); c.bv.r.set(0, 0, 0);
    c.flash.visible = true; c.flash.position.copy(c.g.position); A?.capsuleOpen(lone ? 1 : 0.6); if (this.o.variant === "A") A?.appear(Math.max(...this.o.results.map((x) => x.rank)));
    else if (lone) A?.appear(r.rank, 0.25);
    else this.batchBest = Math.max(this.batchBest, r.rank);
    this.opened.add(i); this.o.onOpened?.(this.o.variant === "A" ? -1 : i);
    if (!this.caps.some((x) => x.state === "rest" || x.state === "hidden") && this.o.variant !== "A") this.setPhase("done");
    if (this.o.variant === "A") this.setPhase("done");
  }

  private hit(e: PointerEvent) {
    const r = this.o.canvas.getBoundingClientRect(); const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    let best: Cap | null = null; let bd = 1e9;
    for (const c of this.caps) { if (c.state !== "rest") continue; const h = this.raycaster.intersectObject(c.g, true)[0]; if (h && h.distance < bd) { bd = h.distance; best = c; } }
    return best;
  }
  private onDown = (e: PointerEvent) => { if (this.frozen) return; this.o.audio?.unlock(); if (this.phase === "dispensing") { this.skip(); return; } const c = this.hit(e); if (c) { this.pointer = { x: e.clientX, y: e.clientY, id: c.i }; this.o.audio?.capsulePress(); try { navigator.vibrate?.(10); } catch { /* no haptics */ } } };
  private onUp = (e: PointerEvent) => { if (this.frozen) { this.pointer = null; return; } const p = this.pointer; this.pointer = null; if (!p) return; const c = this.hit(e); if (c && c.i === p.id) this.open(c.i); };
  private onCancel = () => { this.pointer = null; };

  layout() {
    const cv = this.o.canvas; const w = cv.clientWidth || 640, h = cv.clientHeight || 480; const asp = w / h;
    this.camera.aspect = asp; this.camera.updateProjectionMatrix();
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    // half-width (or, in the tall layout, half-height along the view) that has to fit
    const need = this.o.variant === "A" ? 2.2 : this.portrait ? 3.4 : 4.9;
    this.dist = Math.max(this.o.variant === "A" ? 9 : 9.5, this.portrait ? Math.max(2.5 / (half * asp), need / half) : need / (half * Math.min(asp, 1.7)));
    if (this.scene.fog) { (this.scene.fog as THREE.Fog).near = this.dist * 1.5; (this.scene.fog as THREE.Fog).far = Math.max(34, this.dist * 2.8); }
  }

  update(dtRaw: number) {
    if (this.disposed) return; const dt = clamp(dtRaw, 0.001, 1 / 20); this.t += dt; this.hoverT += dt;
    // dispensing: one capsule every 0.42 s
    if (this.dispenseT >= 0) {
      this.dispenseT += dt; const k = Math.floor(this.dispenseT / (this.o.reduced ? 0.08 : 0.42));
      for (const c of this.caps) if (c.state === "hidden" && c.i <= k) this.launch(c);
    }
    for (let q = this.cascade.length - 1; q >= 0; q--) if (this.t >= this.cascade[q].at) { const c = this.caps[this.cascade[q].i]; if (c.state === "rest") this.pop(c, c.i, false); this.cascade.splice(q, 1); }
    if (this.batchBest >= 0 && !this.cascade.length) { this.o.audio?.appear(this.batchBest, 0.25); this.batchBest = -1; }
    let flying = 0;
    for (const c of this.caps) {
      if (c.state === "flying") {
        flying++; c.t += dt; const u = clamp(c.t / c.fly); const T = c.fly;
        // ballistic arc to the slot, then one small bounce
        const x = c.from.x + (c.slot.x - c.from.x) * u, z = c.from.z + (c.slot.z - c.from.z) * u; const g = 30; const y0 = c.from.y, y1 = c.slot.y; const vy = (y1 - y0 + 0.5 * g * T * T) / T; const y = y0 + vy * c.t - 0.5 * g * c.t * c.t;
        c.g.position.set(x, Math.max(y, y1), z); c.g.rotation.x += dt * 5; c.g.rotation.z += dt * 3;
        if (u >= 1) { c.state = "rest"; c.t = 0; c.lastBounce = this.t; this.o.audio?.capsuleHit("tray", 3.4, c.slot.x); }
      } else if (c.state === "rest") {
        // a tiny settle bounce after landing
        const b = this.t - c.lastBounce; const hop = c.lastBounce && b < 0.5 ? Math.abs(Math.sin(b * 13)) * Math.exp(-b * 7) * 0.22 : 0;
        c.g.position.set(c.slot.x, c.slot.y + hop, c.slot.z); c.flash.visible = false;
        if (this.o.variant === "A") { c.g.position.y = c.slot.y + Math.sin(this.hoverT * 1.3) * 0.05; c.g.rotation.y += dt * 0.35; c.g.rotation.z = -0.3 + Math.sin(this.hoverT * 0.5) * 0.04; }
        else if (hop > 0.08 && b < 0.08) this.o.audio?.capsuleHit("capsule", 2, c.slot.x);
      } else if (c.state === "popping") {
        c.t += dt; const s = c.scale;
        for (const k of ["pv", "bv"] as const) {
          const h = c[k]; h.v.y -= 24 * dt; h.p.addScaledVector(h.v, dt); h.r.addScaledVector(h.w, dt);
          const fl = -(c.slot.y - 0.02) / s + 0.2; if (h.p.y * s < -c.slot.y + 0.35 && h.v.y < 0) { h.p.y = (-c.slot.y + 0.35) / s; h.v.y *= -0.3; h.v.x *= 0.7; h.w.multiplyScalar(0.5); } void fl;
          const obj = k === "pv" ? c.top : c.bottom; obj.position.copy(h.p); obj.rotation.set(h.r.x, h.r.y, h.r.z);
          const sh = 1 - eo((c.t - (k === "pv" ? 0.9 : 0.5)) / 0.35); obj.scale.setScalar(Math.max(0.001, sh)); obj.visible = sh > 0.01;
        }
        c.flash.material.opacity = Math.max(0, 1 - c.t * 3.2) * 0.9; c.flash.scale.setScalar(c.scale * (1.6 + c.t * 6)); c.flash.position.copy(c.g.position);
        if (c.t > 1.4) { c.state = "gone"; c.g.visible = false; c.flash.visible = false; }
      }
    }
    if (this.phase === "dispensing" && flying === 0 && this.caps.every((c) => c.state !== "hidden")) { this.dispenseT = -1; this.setPhase("ready"); }
    // camera
    if (this.o.variant === "A") this.camera.position.set(0, 2.6, this.dist); else if (this.portrait) this.camera.position.set(0, this.dist * 0.66, this.dist * 0.75); else this.camera.position.set(0, this.dist * 0.5, this.dist * 0.9);
    this.camera.lookAt(0, this.o.variant === "A" ? 1.8 : this.portrait ? 0.3 : 0.9, this.portrait ? 1.7 : 0);
    this.o.renderer.toneMappingExposure = 1.02; this.o.renderer.render(this.scene, this.camera); this.rendered++;
  }

  dispose() {
    this.disposed = true; const c = this.o.canvas; c.removeEventListener("pointerdown", this.onDown); c.removeEventListener("pointerup", this.onUp); c.removeEventListener("pointercancel", this.onCancel);
    for (const x of this.caps) this.scene.remove(x.g); for (const d of this.own) d.dispose();
  }
}
