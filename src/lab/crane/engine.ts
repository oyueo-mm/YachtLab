/**
 * GACHA-CRANE machine engine. One WebGL renderer, one scene: the real PBR pipeline (studio-style environment, ACES, soft
 * shadows) with the machine from parts.ts, capsule physics from physics.ts, the joystick / button input and the claw's
 * sequence. Nothing here decides a result: the prize is a made-up receipt in the lab, and in the real game the server's
 * answer exists before the claw moves. The claw always catches (a gentle assist steers it to the nearest capsule), so
 * the way the player plays cannot change what they get.
 */
import * as THREE from "three";
import { arcadeEnvScene, makeMaterials, type Mats } from "./materials";
import { mark } from "./perf";
import { PILES } from "./pile-data";
import { CAPSULE_COLORS, DIM, buildCabinet, buildClaw, buildControls, buildGantry, makeCapsuleKit, type Cabinet, type CapsuleKit, type Claw, type Controls, type Gantry } from "./parts";
import { CranePhysics, type Capsule } from "./physics";
import type { CraneAudio } from "./audio";
import { LOOK_Y, REVEAL_FOV, RevealStage, type RevealSkin, SEALED_EULER, SEALED_SCALE, SEALED_Y, backdrop, envOf, stageDistance, type RevealState } from "./reveal";
import type { ItemDef } from "../../economy/live/catalog";

export type Phase = "intro" | "idle" | "press" | "descend" | "grip" | "lift" | "travel" | "release" | "drop" | "caught";
/** GRAPHICS-METHOD-1 (admin lab): a replacement look for the same machine. Physics, input, sequence and timing are untouched; without a skin nothing changes. */
export type CraneSkinParts = {
  env: THREE.Texture; mats: Mats; cabinet: Cabinet; gantry: Gantry; claw: Claw; controls: Controls; kit: CapsuleKit;
  /** The same capsule, smoother, for the close-up after the catch. */
  hero: CapsuleKit;
  /** How much of the ten-pull tray's lights these capsules take (see TenOpts.light). */
  trayLight?: { lamps: number; env: number };
  /** The reveal's candidate look (pedestal light, candidate dice). */
  reveal?: RevealSkin;
  /** Everything that never moves, drawn first in its own pass without lights (its light is baked). */
  still: THREE.Scene; background: THREE.Texture; lights: THREE.Object3D[]; exposure: number; dispose: () => void;
  /** Half height the play camera must fit (6.4 for the current cabinet). */
  fit: number;
  /** Decorative life (sign bulbs, backdrop framing); called once per drawn frame. */
  update: (dt: number, phase: Phase, aspect: number) => void;
};
export type CraneSkin = (renderer: THREE.WebGLRenderer, pm: THREE.PMREMGenerator, low: boolean) => CraneSkinParts;
export type EngineOpts = { skin?: CraneSkin; canvas: HTMLCanvasElement; low: boolean; reduced: boolean; audio: CraneAudio | null; seed: number; capsuleCount?: number; /** Upper bound of the render scale (high 2, standard 1.25, low 1). */ pixelCap?: number; onPhase?: (p: Phase) => void; onFail?: (e?: unknown) => void; onReveal?: (s: RevealState) => void;
  /** Test / capture mode: no animation-frame loop; the caller advances time with `tick(dt)`. */
  manual?: boolean };
export type RevealRequest = { item: ItemDef; level?: number; rank: number; duplicate: boolean; refund: number; colorIndex?: number };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (u: number) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };
const damp = (cur: number, target: number, k: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-k * dt));

/** Camera presets: position and look-at, in machine units. */
const CAMS = {
  play: { pos: new THREE.Vector3(0, 8.6, 19.6), look: new THREE.Vector3(0, 2.5, 0.9), fov: 34 },
  chute: { pos: new THREE.Vector3(2.3, 5.6, 12.6), look: new THREE.Vector3(2.1, -0.6, 3.0), fov: 34 },
  tray: { pos: new THREE.Vector3(2.5, 0.9, 11.2), look: new THREE.Vector3(2.15, -1.55, 4.5), fov: 32 },
};

export class CraneEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);
  readonly env: THREE.Texture;
  private pm: THREE.PMREMGenerator;
  private mats: Mats;
  private cabinet: Cabinet; private gantry: Gantry; private claw: Claw; private controls: Controls; private kit: CapsuleKit;
  private physics: CranePhysics;
  private capsuleMeshes = new Map<number, THREE.Group>();
  private marker: THREE.Mesh; private skin: CraneSkinParts | null = null;
  private disposables: { dispose: () => void }[] = [];
  private raf = 0; private last = 0; private disposed = false; private lost = false;
  phase: Phase = "intro";
  private phaseT = 0; private totalT = 0;
  // gantry state (carriage x, bridge z) with velocity
  private gx = -0.6; private gz = 0.4; private vx = 0; private vz = 0;
  private pax = 0; private paz = 0; // carriage accelerations (feed the pendulum)
  // claw: ring height and cable swing
  private ringY = 4.9; private swayX = 0; private swayZ = 0; private swayVX = 0; private swayVZ = 0;
  private open = 0.85; private openTarget = 0.85;
  private held: Capsule | null = null; private heldLag = new THREE.Vector3(); private heldLagV = new THREE.Vector3();
  private target: Capsule | null = null;
  // input
  private stick = { x: 0, y: 0 }; private stickVis = { x: 0, y: 0, vx: 0, vy: 0 }; private keys = new Set<string>(); private pointerStick = { x: 0, y: 0 };
  private drag: { id: number; ox: number; oy: number; r: number } | null = null; private btnDown = false; private btnPressed = 0; private btnPointer: number | null = null;
  private touched = false; private octant = -1; private stickHeld = false;
  private lastSpeed = 0;
  // camera rig
  private camPos = CAMS.play.pos.clone(); private camLook = CAMS.play.look.clone(); private camFov = CAMS.play.fov; private camMode: keyof typeof CAMS = "play";
  private dropT = 0;
  caught: { colorIndex: number; color: number } | null = null;
  /** Inspection view (lab): a fixed camera instead of the follow rig. */
  view: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  /** The sealed-capsule / reveal screen, while it is up (the machine is paused behind it). */
  stage: RevealStage | null = null;
  /** diagnostics for tests */
  frames = 0;
  private quality = 0; private slow = 0; private stageFrame = false;

  constructor(private opts: EngineOpts) {
    const { canvas } = opts; mark("engine:ctor-start");
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !opts.low, powerPreference: "high-performance", alpha: false });
    } catch (e) { opts.onFail?.(); throw e; }
    try {
    mark("engine:renderer");
    const weak = (navigator.hardwareConcurrency ?? 8) <= 4;
    this.renderer.setPixelRatio(Math.min(opts.low || weak ? 1 : opts.pixelCap ?? 2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = opts.low || weak ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; if (!this.disposed) opts.onFail?.(); });
    this.pm = new THREE.PMREMGenerator(this.renderer);
    this.skin = opts.skin?.(this.renderer, this.pm, opts.low) ?? null; const sk = this.skin;
    if (sk) { this.env = sk.env; this.renderer.toneMappingExposure = sk.exposure; }
    else { const room = arcadeEnvScene(); this.env = this.pm.fromScene(room.scene, 0.03).texture; room.dispose(); }
    mark("engine:pmrem"); this.scene.environment = this.env; this.scene.environmentIntensity = 0.7;
    if (sk) sk.still.background = sk.background; else this.scene.background = roomBackdrop();
    this.scene.fog = new THREE.Fog(0x070a14, 26, 60);
    this.mats = sk?.mats ?? makeMaterials(this.env, opts.low);
    this.cabinet = sk?.cabinet ?? buildCabinet(this.mats, opts.low); this.scene.add(this.cabinet.group);
    this.gantry = sk?.gantry ?? buildGantry(this.mats); this.scene.add(this.gantry.group);
    this.claw = sk?.claw ?? buildClaw(this.mats); this.scene.add(this.claw.group);
    this.controls = sk?.controls ?? buildControls(this.mats); this.scene.add(this.controls.group);
    mark("engine:parts"); this.kit = sk?.kit ?? makeCapsuleKit(this.env, DIM.capsuleR, opts.low);
    this.physics = new CranePhysics(opts.seed, opts.capsuleCount ?? 40, (i) => i % CAPSULE_COLORS.length, opts.capsuleCount === undefined ? PILES[((opts.seed % PILES.length) + PILES.length) % PILES.length] : undefined);
    for (const c of this.physics.capsules) { const m = this.kit.make(c.color); this.capsuleMeshes.set(c.id, m); this.scene.add(m); }
    mark("engine:physics+capsules");
    // lights: the key is the cabinet's own spot; a soft front fill reads the deck and the glass, a low hemisphere keeps the room from going black
    if (sk) this.scene.add(...sk.lights); else {
    this.scene.add(new THREE.HemisphereLight(0x9bb2e6, 0x2a1d12, 0.35));
    const fill = new THREE.DirectionalLight(0xe6eeff, 1.5); fill.position.set(-6, 9, 14); this.scene.add(fill);
    const warm = new THREE.PointLight(0xffe2b8, 40, 14, 1.6); warm.position.set(0, 3.6, 3.2); this.scene.add(warm);
    }
    // a soft contact shadow so the machine sits on the floor
    this.scene.add(floorShadow());
    this.marker = aimMarker(); this.scene.add(this.marker);
    if (sk) this.disposables.push(sk);
    this.disposables.push(this.mats, this.cabinet, this.gantry, this.claw, this.controls, this.kit, this.pm, this.env);
    canvas.tabIndex = 0; canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", this.onDown); canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp); canvas.addEventListener("pointercancel", this.onUp); canvas.addEventListener("lostpointercapture", this.onUp);
    canvas.addEventListener("keydown", this.onKey); canvas.addEventListener("keyup", this.onKeyUp); canvas.addEventListener("blur", this.releaseAll);
    window.addEventListener("blur", this.releaseAll); document.addEventListener("visibilitychange", this.onVisibility);
    this.layoutCamera(true); this.syncMeshes(); this.setPhase("intro"); mark("engine:ctor-end");
    if (!opts.manual) this.raf = requestAnimationFrame(this.frame);
    } catch (e) {
      // a half-built machine must not leak its WebGL context: the lab offers a retry
      this.disposed = true; try { this.renderer.dispose(); this.renderer.forceContextLoss(); } catch { /* ignore */ }
      opts.onFail?.(e); throw e;
    }
  }

  get state() {
    return { phase: this.phase, gx: this.gx, gz: this.gz, ringY: this.ringY, stick: { ...this.stick }, held: !!this.held, frames: this.frames, caught: this.caught, touched: this.touched, vx: this.vx, vz: this.vz, open: this.open, camMode: this.camMode };
  }
  private setPhase(p: Phase) { this.phase = p; this.phaseT = 0; this.opts.onPhase?.(p); }

  /** Standby: the machine is on show but not playable; it draws a few frames a second and ignores the stick, until `arm()`. */
  standby = false;
  /** Paused: another view (the ten-capsule tray) borrows the renderer and canvas, so this machine draws nothing. */
  paused = false;
  setStandby(on: boolean) {
    this.standby = on; this.last = 0;
    if (on) { this.releaseAll(); this.opts.audio?.silence(); if (this.phase !== "intro") this.resetClaw(); } else { this.touched = false; this.opts.audio?.power(); }
  }
  /** Lend the renderer, environment, capsule kit and canvas to the ten-capsule tray (no second WebGL context, no second environment map). */
  lend() { this.renderer.toneMappingExposure = 1; this.paused = true; this.releaseAll(); this.opts.audio?.silence(); return { renderer: this.renderer, env: this.env, kit: this.skin?.hero ?? this.kit, reveal: this.skin?.reveal, light: this.skin?.trayLight, canvas: this.opts.canvas }; }
  get canvasEl() { return this.opts.canvas; }
  reclaim() { this.renderer.toneMappingExposure = this.skin?.exposure ?? 1.05; this.paused = false; this.last = 0; this.resize(); this.resetClaw(); }
  /** Power on, then wait for the player. */
  start() { if (this.phase === "intro") { this.opts.audio?.power(); } }
  /** Back to a fresh machine state (another try): a new capsule is not needed in the lab, the pile is the same. */
  resetClaw() {
    if (this.approach) this.endApproach(true); if (this.pendingRestore) { this.scene.add(this.pendingRestore); this.pendingRestore = null; }
    this.releaseAll(); this.held = null; this.target = null; this.caught = null; this.physics.delivering = null; this.openTarget = 0.85; this.camMode = "play"; this.setPhase("idle");
  }
  /** Switch to the sealed-capsule screen for the capsule just caught. The item comes from the (server-decided) receipt; nothing here picks it. */
  beginReveal(r: RevealRequest) {
    if (this.stage) return this.stage;
    this.releaseAll(); this.opts.audio?.silence();
    const o = this.opts; mark("reveal:begin");
    this.stage = new RevealStage({
      skin: this.skin?.reveal, renderer: this.renderer, env: this.env, canvas: o.canvas, kit: this.skin?.hero ?? this.kit, colorIndex: r.colorIndex ?? this.caught?.colorIndex ?? 0, item: r.item, level: r.level, rank: r.rank, duplicate: r.duplicate, refund: r.refund,
      audio: o.audio, low: o.low, reduced: o.reduced, seed: o.seed, onState: (st) => o.onReveal?.(st),
    });
    this.stage.layout(); mark("reveal:constructed"); o.onReveal?.("sealed"); return this.stage;
  }
  /**
   * GACHA-CRANE-6: the delivered capsule flies out of the tray to the middle of the screen while the machine fades into the reveal's own backdrop, then `done`
   * starts the reveal on the very same capsule (same colour, pose and screen size), so there is no cut. Nothing here decides anything: it only moves the capsule
   * the claw delivered. Returns false (and does nothing) when there is no delivered capsule to fly or the player asked for reduced motion.
   */
  approach: { t: number; dur: number; mesh: THREE.Group; overlay: THREE.Scene; dim: THREE.Mesh; from: { p: THREE.Vector3; q: THREE.Quaternion }; done: () => void; env: ReturnType<typeof envOf> } | null = null;
  beginApproach(r: RevealRequest, done: () => void): boolean {
    const c = this.physics.delivering; const mesh = c ? this.capsuleMeshes.get(c.id) : null;
    if (this.approach || this.stage || !c || !mesh || this.opts.reduced) return false;
    const env = envOf(r.item, r.rank);
    const overlay = new THREE.Scene(); overlay.environment = this.env; overlay.environmentIntensity = 0.7;
    overlay.add(new THREE.HemisphereLight(0xb6c4ee, 0x120e0a, 0.45)); const key = new THREE.DirectionalLight(0xfff1dc, 2.4); key.position.set(-2.6, 8.4, 5.2); overlay.add(key);
    const tex = backdrop(env.bg[0], env.bg[1]);
    const dim = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    dim.renderOrder = 1000; dim.frustumCulled = false; dim.position.z = -1; this.camera.add(dim); if (!this.camera.parent) this.scene.add(this.camera);
    this.scene.remove(mesh); overlay.add(mesh);
    this.approach = { t: 0, dur: 1.15, mesh, overlay, dim, from: { p: mesh.position.clone(), q: mesh.quaternion.clone() }, done, env };
    this.disposables.push(tex, dim.geometry, dim.material as THREE.Material);
    this.opts.audio?.approach();
    return true;
  }
  /** Land the flight now (the "skip" button or the end of the flight): hands over to the reveal. */
  finishApproach() { const a = this.approach; if (!a) return; a.t = a.dur; this.stepApproach(0); }
  private stepApproach(dt: number) {
    const a = this.approach; if (!a) return;
    a.t = Math.min(a.dur, a.t + dt); const u = a.t / a.dur;
    const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; // ease in-out: the capsule gathers speed, "솨아악", then settles
    const cam = this.camera; const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd); const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    // the sealed capsule's screen size and place in the reveal, mapped to a point 4 units in front of this camera
    const asp = cam.aspect, dist = stageDistance(asp); const tanR = Math.tan((REVEAL_FOV * Math.PI) / 360), tanM = Math.tan((cam.fov * Math.PI) / 360);
    const fracR = (SEALED_SCALE * 0.5) / (dist * tanR); const D = 4;
    const scale = (fracR * D * tanM) / 0.5; const lift = ((SEALED_Y - LOOK_Y) / (dist * tanR)) * D * tanM;
    const target = cam.position.clone().addScaledVector(fwd, D).addScaledVector(upv, lift);
    const tq = new THREE.Quaternion().setFromEuler(SEALED_EULER);
    // the flight path bows a little toward the camera's right-hand side so it reads as a throw, not a slide
    const side = new THREE.Vector3().crossVectors(fwd, upv).multiplyScalar(Math.sin(e * Math.PI) * 0.9);
    a.mesh.position.lerpVectors(a.from.p, target, e).add(side).addScaledVector(upv, Math.sin(e * Math.PI) * 0.5);
    a.mesh.quaternion.copy(a.from.q).slerp(tq, e); a.mesh.scale.setScalar(1 + (scale - 1) * e);
    // the backdrop fades in over the machine; the plane fills the view at distance 1
    const h = 2 * tanM, w = h * asp; a.dim.scale.set(w * 1.05, h * 1.05, 1); (a.dim.material as THREE.MeshBasicMaterial).opacity = smooth((u - 0.12) / 0.8);
    if (a.t >= a.dur) { const { done } = a; this.endApproach(false); done(); }
  }
  private endApproach(restore = true) {
    const a = this.approach; if (!a) return; this.approach = null;
    a.overlay.remove(a.mesh); this.camera.remove(a.dim); a.mesh.scale.setScalar(1);
    if (restore) this.scene.add(a.mesh); else this.pendingRestore = a.mesh;
  }
  private pendingRestore: THREE.Group | null = null;
  /** Back to the machine (another try). */
  endReveal() {
    if (!this.stage) return;
    this.stageFrame = false; this.opts.audio?.silence(); this.stage.dispose(); this.stage = null; this.renderer.toneMappingExposure = this.skin?.exposure ?? 1.05; this.scene.fog = this.scene.fog; this.resetClaw();
  }
  setStick(x: number, y: number) { this.pointerStick.x = x; this.pointerStick.y = y; }
  pressButton(down: boolean) { this.btnDown = down; if (down) this.pressDown(); else this.pressUp(); }

  // ---- input ----------------------------------------------------------------------------------------------------
  private canvasRect() { return this.opts.canvas.getBoundingClientRect(); }
  private project(v: THREE.Vector3) { const r = this.canvasRect(); const p = v.clone().project(this.camera); return { x: (p.x * 0.5 + 0.5) * r.width, y: (-p.y * 0.5 + 0.5) * r.height, r }; }
  private onDown = (e: PointerEvent) => {
    if (this.stage || this.standby || this.paused) return;
    this.opts.canvas.focus({ preventScroll: true });
    this.opts.audio?.unlock();
    const rect = this.canvasRect(); const px = e.clientX - rect.left, py = e.clientY - rect.top;
    const reach = Math.max(46, rect.height * 0.075);
    const s = this.project(this.controls.stickWorld()), b = this.project(this.controls.buttonWorld());
    const ds = Math.hypot(px - s.x, py - s.y), db = Math.hypot(px - b.x, py - b.y);
    if (db < reach * 1.05 && db <= ds) { this.btnPointer = e.pointerId; this.opts.canvas.setPointerCapture(e.pointerId); this.btnDown = true; this.pressDown(); e.preventDefault(); return; }
    if (ds < reach * 1.15) {
      this.drag = { id: e.pointerId, ox: px, oy: py, r: clamp(rect.height * 0.085, 42, 78) }; this.opts.canvas.setPointerCapture(e.pointerId);
      this.stickHeld = true; this.touched = true; e.preventDefault();
    }
  };
  private onMove = (e: PointerEvent) => {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    const rect = this.canvasRect(); const dx = (e.clientX - rect.left - this.drag.ox) / this.drag.r, dy = (e.clientY - rect.top - this.drag.oy) / this.drag.r;
    const m = Math.hypot(dx, dy); const k = m > 1 ? 1 / m : 1; this.pointerStick.x = dx * k; this.pointerStick.y = dy * k;
  };
  private onUp = (e: Event) => {
    const id = (e as PointerEvent).pointerId;
    if (this.drag && (id === undefined || id === this.drag.id)) { this.drag = null; this.pointerStick.x = this.pointerStick.y = 0; this.stickHeld = false; }
    if (this.btnPointer !== null && (id === undefined || id === this.btnPointer)) { this.btnPointer = null; this.btnDown = false; this.pressUp(); }
  };
  private releaseAll = () => { this.drag = null; this.keys.clear(); this.pointerStick.x = this.pointerStick.y = 0; this.stickHeld = false; if (this.btnDown) { this.btnDown = false; this.pressUp(); } this.btnPointer = null; };
  private onVisibility = () => { if (document.hidden) { this.releaseAll(); this.opts.audio?.silence(); } };
  private static readonly KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1], A: [-1, 0], D: [1, 0], W: [0, -1], S: [0, 1] };
  private onKey = (e: KeyboardEvent) => {
    if (this.stage || this.standby || this.paused) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat && !this.btnDown) { this.btnDown = true; this.pressDown(); } return; }
    if (CraneEngine.KEYS[e.key]) { e.preventDefault(); this.keys.add(e.key); this.touched = true; }
  };
  private onKeyUp = (e: KeyboardEvent) => {
    if (this.stage) { this.keys.clear(); return; }
    if (e.key === " " || e.key === "Enter") { if (this.btnDown) { this.btnDown = false; this.pressUp(); } return; }
    this.keys.delete(e.key);
  };
  private inputVec() {
    let x = this.pointerStick.x, y = this.pointerStick.y;
    for (const k of this.keys) { const v = CraneEngine.KEYS[k]; if (v) { x += v[0]; y += v[1]; } }
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    return { x, y };
  }
  private pressDown() {
    this.opts.audio?.unlock();
    this.btnPressed = 1; this.opts.audio?.button(true); try { navigator.vibrate?.(14); } catch { /* no haptics */ }
    if (this.phase === "idle" && !this.held) this.begin();
  }
  private pressUp() { this.opts.audio?.button(false); }

  // ---- the sequence ---------------------------------------------------------------------------------------------
  private begin() {
    this.target = this.physics.pickTarget(this.gx, this.gz);
    this.openTarget = 1; this.opts.audio?.clawOpen(); this.setPhase("press");
  }
  private ringTargetFor(c: Capsule) { return Math.max(2.15, c.body.position.y + this.claw.headToCapsule + 0.04); }

  private seek(pos: number, vel: number, goal: number, vmax: number, accel: number, dt: number) {
    const d = goal - pos; const vDes = Math.sign(d) * Math.min(vmax, Math.sqrt(2 * accel * 0.85 * Math.abs(d)));
    const dv = vDes - vel; const a = accel * dt;
    return vel + clamp(dv, -a, a);
  }

  private update(dt: number) {
    this.totalT += dt; this.phaseT += dt;
    const A = this.opts.audio;
    // joystick (the player's hand) -> carriage motion, only while the machine waits for the player
    const inp = this.inputVec(); this.stick.x = inp.x; this.stick.y = inp.y;
    const live = this.phase === "idle";
    const mag = Math.hypot(inp.x, inp.y);
    if (live && mag > 0.02) this.touched = true;
    const curve = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 1.35);
    const prevVx = this.vx, prevVz = this.vz;
    if (live) {
      const dead = mag < 0.06 ? 0 : 1;
      const tx = curve(inp.x) * 3.3 * dead, tz = curve(inp.y) * 2.6 * dead;
      this.vx += clamp(tx - this.vx, -(Math.abs(tx) > Math.abs(this.vx) ? 7 : 11) * dt, (Math.abs(tx) > Math.abs(this.vx) ? 7 : 11) * dt);
      this.vz += clamp(tz - this.vz, -(Math.abs(tz) > Math.abs(this.vz) ? 6 : 10) * dt, (Math.abs(tz) > Math.abs(this.vz) ? 6 : 10) * dt);
    } else if (this.phase === "press") {
      const t = this.target?.body.position; const gx = t ? clamp(t.x, -DIM.limX, DIM.limX) : this.gx, gz = t ? clamp(t.z, -DIM.limZ, DIM.limZ) : this.gz;
      this.vx = this.seek(this.gx, this.vx, gx, 3.0, 8, dt); this.vz = this.seek(this.gz, this.vz, gz, 2.4, 7, dt);
    } else if (this.phase === "travel") {
      this.vx = this.seek(this.gx, this.vx, DIM.chuteX, 2.9, 5.5, dt); this.vz = this.seek(this.gz, this.vz, DIM.chuteZ, 2.4, 5, dt);
    } else if (this.phase === "drop" || this.phase === "caught") {
      this.vx = this.seek(this.gx, this.vx, 0, 2.6, 5, dt); this.vz = this.seek(this.gz, this.vz, 0.2, 2.2, 5, dt);
    } else { this.vx = damp(this.vx, 0, 8, dt); this.vz = damp(this.vz, 0, 8, dt); }
    const ox = this.gx, oz = this.gz;
    this.gx = this.gx + this.vx * dt; this.gz = this.gz + this.vz * dt;
    // travel limits: stop dead at the end stop (no bounce, no jitter), soft ease-in near the edge
    const lx = DIM.limX, lz = DIM.limZ; let hitStop = false;
    if (this.gx > lx) { this.gx = lx; if (this.vx > 0.4) hitStop = true; this.vx = 0; } else if (this.gx < -lx) { this.gx = -lx; if (this.vx < -0.4) hitStop = true; this.vx = 0; }
    if (this.gz > lz) { this.gz = lz; if (this.vz > 0.4) hitStop = true; this.vz = 0; } else if (this.gz < -lz) { this.gz = -lz; if (this.vz < -0.4) hitStop = true; this.vz = 0; }
    void ox; void oz;
    this.pax = (this.vx - prevVx) / Math.max(dt, 1e-3); this.paz = (this.vz - prevVz) / Math.max(dt, 1e-3);
    const speedX = Math.abs(this.vx) / 3.3, speedZ = Math.abs(this.vz) / 2.6;
    const sp = Math.hypot(speedX, speedZ);
    A?.gantry(speedX, speedZ);
    if (hitStop) A?.endStop();
    if (this.lastSpeed > 0.25 && sp < 0.05 && !hitStop) A?.motorStop(this.lastSpeed);
    this.lastSpeed = sp > 0.05 ? Math.max(sp, this.lastSpeed * 0.98) : sp;

    // joystick gate click: eight directions, like the microswitches of a real stick
    if (live) {
      if (mag > 0.42) { const oc = Math.round(((Math.atan2(inp.y, inp.x) + Math.PI) / (Math.PI / 4))) % 8; if (oc !== this.octant) { this.octant = oc; A?.stickClick(Math.min(1, mag)); } }
      else if (mag < 0.2 && this.octant !== -1) { this.octant = -1; A?.stickClick(0.4, true); }
    } else this.octant = -1;

    // stick visual: a spring that overshoots a little when let go
    const tgtX = live ? inp.x : 0, tgtY = live ? inp.y : 0;
    let hx = tgtX, hy = tgtY;
    if (!this.touched && this.phase === "idle" && !this.opts.reduced) { hx = Math.sin(this.totalT * 1.7) * 0.5; hy = Math.sin(this.totalT * 1.1 + 1) * 0.28; } // hint: the stick stirs until the player takes it
    const k = 420, c = 24;
    const sv = this.stickVis; sv.vx += ((hx - sv.x) * k - sv.vx * c) * dt; sv.vy += ((hy - sv.y) * k - sv.vy * c) * dt; sv.x += sv.vx * dt; sv.y += sv.vy * dt;
    this.controls.stick.rotation.z = -sv.x * 0.46; this.controls.stick.rotation.x = sv.y * 0.46;
    // button: a travel of 0.16, snaps back with a little overshoot
    this.btnPressed = damp(this.btnPressed, this.btnDown ? 1 : 0, this.btnDown ? 60 : 22, dt);
    this.controls.button.position.y = -this.btnPressed * 0.16;
    const idleGlow = this.phase === "idle" ? 0.35 + 0.22 * Math.sin(this.totalT * 2.4) : 0.04;
    (this.mats.buttonCap as THREE.MeshPhysicalMaterial).emissiveIntensity = idleGlow + this.btnPressed * 0.7;

    // pendulum: the claw hangs on a cable whose swing follows the carriage's acceleration and the cable's length
    const L = Math.max(0.5, this.anchorY() - this.ringY); const g = 38;
    const accelScale = this.held ? 0.85 : 1;
    const dampC = 0.9;
    this.swayVX += (-(g / L) * Math.sin(this.swayX) - (this.pax * accelScale) / L - dampC * this.swayVX) * dt; this.swayX = clamp(this.swayX + this.swayVX * dt, -0.5, 0.5);
    this.swayVZ += (-(g / L) * Math.sin(this.swayZ) - (this.paz * accelScale) / L - dampC * this.swayVZ) * dt; this.swayZ = clamp(this.swayZ + this.swayVZ * dt, -0.5, 0.5);

    this.runSequence(dt);
    this.open = damp(this.open, this.openTarget, this.phase === "grip" ? 5 : 8, dt);
    this.claw.setOpen(this.open);
  }
  private anchorY() { return DIM.railY - 0.6; }

  private runSequence(dt: number) {
    const A = this.opts.audio; const t = this.phaseT;
    switch (this.phase) {
      case "intro":
        this.ringY = damp(this.ringY, 4.9, 3, dt);
        if (t > 0.9) this.setPhase("idle");
        break;
      case "idle": this.ringY = damp(this.ringY, 4.9, 4, dt); break;
      case "press": {
        const t0 = this.target?.body.position; const done = t0 && Math.hypot(this.gx - clamp(t0.x, -DIM.limX, DIM.limX), this.gz - clamp(t0.z, -DIM.limZ, DIM.limZ)) < 0.06 && Math.hypot(this.vx, this.vz) < 0.2;
        if ((done && t > 0.5) || t > 3.2) this.setPhase("descend");
        break;
      }
      case "descend": {
        const goal = this.target ? this.ringTargetFor(this.target) : 2.6;
        const v = this.sweep(this.ringY, goal, 2.7, 5.5, dt); this.ringY += v * dt; A?.winch(Math.abs(v) / 2.7, -1);
        if (Math.abs(this.ringY - goal) < 0.03 && Math.abs(v) < 0.2) { this.winchV = 0; A?.winch(0, 0); this.setPhase("grip"); }
        break;
      }
      case "grip": {
        if (t < 0.25) break;
        this.openTarget = 0.1;
        if (t > 0.55 && !this.held && this.target) { this.held = this.target; this.physics.hold(this.held); this.heldLag.set(0, 0, 0); this.heldLagV.set(0, 0, 0); A?.clawClamp(); }
        if (t > 0.9) this.setPhase("lift");
        break;
      }
      case "lift": {
        const v = this.sweep(this.ringY, 4.9, 2.0, 3.2, dt); this.ringY += v * dt; A?.winch(Math.abs(v) / 2.0, 1, true);
        if (Math.abs(this.ringY - 4.9) < 0.03 && Math.abs(v) < 0.15) { this.winchV = 0; A?.winch(0, 0); this.setPhase("travel"); }
        break;
      }
      case "travel": {
        if (Math.hypot(this.gx - DIM.chuteX, this.gz - DIM.chuteZ) < 0.05 && Math.hypot(this.vx, this.vz) < 0.15 && Math.abs(this.swayX) + Math.abs(this.swayZ) < 0.05 && t > 0.8) this.setPhase("release");
        if (t > 9) this.setPhase("release");
        break;
      }
      case "release": {
        if (t < 0.45) { this.openTarget = 1; if (t < 0.05) A?.clawOpen(); }
        if (t > 0.35 && this.held && this.open > 0.92) {
          const h = this.held; const p = h.body.position; this.physics.release(h); this.physics.place(h, p.x, p.y, p.z, clamp((DIM.chuteX - p.x) * 3, -1.2, 1.2), -0.5, clamp((DIM.chuteZ - p.z) * 3, -1.2, 1.2));
          this.held = null; this.dropT = 0; this.camMode = "chute"; this.setPhase("drop");
        }
        break;
      }
      case "drop": {
        this.dropT += dt;
        const c = this.dropCapsule();
        if (c) {
          // the camera follows the capsule down the chute to the tray
          if (c.body.position.z > 3.0) this.camMode = "tray";
          if (this.dropT > 0.8 && this.physics.inTray(c)) {
            this.caught = { colorIndex: c.color, color: CAPSULE_COLORS[c.color % CAPSULE_COLORS.length] };
            this.dropT = 0; this.setPhase("caught");
          }
        }
        if (this.dropT > 9) { const cc = this.physics.delivering ?? this.dropCapsule(); this.caught = { colorIndex: cc?.color ?? 0, color: CAPSULE_COLORS[(cc?.color ?? 0) % CAPSULE_COLORS.length] }; this.setPhase("caught"); }
        this.openTarget = 0.85; this.ringY = damp(this.ringY, 4.9, 4, dt);
        break;
      }
      case "caught": this.openTarget = 0.85; this.ringY = damp(this.ringY, 4.9, 4, dt); break;
    }
  }
  private winchV = 0;
  /** Trapezoid-ish speed profile toward `goal` (smooth start and stop), returns the signed speed. */
  private sweep(cur: number, goal: number, vmax: number, accel: number, dt: number) {
    const d = goal - cur; const vDes = Math.sign(d) * Math.min(vmax, Math.sqrt(2 * accel * 0.8 * Math.abs(d)) + 0.05 * Math.sign(d) * Math.sign(d));
    const dv = vDes - this.winchV; this.winchV += clamp(dv, -accel * dt, accel * dt); return this.winchV;
  }
  private dropCapsule(): Capsule | null { const d = this.physics.delivering; if (d) return d.body.position.z > 0.9 && d.body.position.x > DIM.chuteX - 1.2 && d.body.position.y < 0.2 ? d : null; let best: Capsule | null = null; for (const c of this.physics.capsules) if (!c.held && c.body.position.z > 0.9 && c.body.position.x > DIM.chuteX - 1.2 && c.body.position.y < 0.2) if (!best || c.body.position.z > best.body.position.z) best = c; return best; }

  // ---- drawing --------------------------------------------------------------------------------------------------
  private tmpV = new THREE.Vector3(); private tmpQ = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0);
  /** Gantry, cable and claw follow the carriage and the swing. */
  private positionClaw() {
    this.gantry.bridge.position.z = this.gz; this.gantry.carriage.position.x = this.gx;
    const ax = this.gx, az = this.gz, ay = this.anchorY();
    const L = Math.max(0.3, ay - this.ringY);
    const cx = ax + L * Math.sin(this.swayX), cz = az + L * Math.sin(this.swayZ), cy = ay - L * Math.cos(this.swayX) * Math.cos(this.swayZ);
    this.claw.group.position.set(cx, cy, cz);
    this.tmpV.set(ax - cx, ay - cy, az - cz).normalize(); this.claw.group.quaternion.setFromUnitVectors(this.up, this.tmpV);
    this.updateCable(ax, ay, az, cx, cy, cz);
    this.claw.group.updateMatrixWorld(true);
  }
  private syncMeshes() {
    this.positionClaw();
    // capsules
    for (const c of this.physics.capsules) {
      const m = this.capsuleMeshes.get(c.id)!;
      if (this.approach?.mesh === m || this.pendingRestore === m) continue; // the delivered capsule is flying to the screen (or is the reveal's)
      if (c === this.held) {
        const g = this.claw.grip.getWorldPosition(this.tmpV);
        this.heldLagV.x += ((0 - this.heldLag.x) * 160 - this.heldLagV.x * 9) * (1 / 60); this.heldLagV.z += ((0 - this.heldLag.z) * 160 - this.heldLagV.z * 9) * (1 / 60); this.heldLagV.y += ((0 - this.heldLag.y) * 220 - this.heldLagV.y * 12) * (1 / 60);
        this.heldLagV.x -= this.pax * 0.004; this.heldLagV.z -= this.paz * 0.004; this.heldLagV.y -= this.winchV * 0.004;
        this.heldLag.addScaledVector(this.heldLagV, 1 / 60);
        c.body.position.set(g.x + this.heldLag.x, g.y + this.heldLag.y, g.z + this.heldLag.z);
        m.position.copy(c.body.position as unknown as THREE.Vector3);
        // the held capsule turns with the claw's sway
        this.tmpQ.setFromEuler(new THREE.Euler(this.swayZ * 0.8 + 0.25, 0.3, -this.swayX * 0.8)); m.quaternion.copy(this.tmpQ);
        c.body.quaternion.set(m.quaternion.x, m.quaternion.y, m.quaternion.z, m.quaternion.w);
      } else { m.position.set(c.body.position.x, c.body.position.y, c.body.position.z); m.quaternion.set(c.body.quaternion.x, c.body.quaternion.y, c.body.quaternion.z, c.body.quaternion.w); }
    }
    // aim marker follows the carriage on the floor
    this.marker.visible = this.phase === "idle" || this.phase === "intro" || this.phase === "press";
    this.marker.position.set(this.gx, 0.03, this.gz);
    const mm = this.marker.material as THREE.MeshBasicMaterial; mm.opacity = (this.phase === "press" ? 0.5 : 0.34) * (this.btnPressed > 0.3 ? 1.4 : 1);
    // flap swing: a capsule passing the opening pushes it
    let push = 0; for (const c of this.physics.capsules) { const p = c.body.position; if (p.z > 3.4 && p.z < 4.6 && p.y < -1.2 && p.x > DIM.chuteX - 1) push = Math.max(push, 1 - Math.abs(p.z - 3.9) / 0.9); }
    this.cabinet.flap.rotation.x = damp(this.cabinet.flap.rotation.x, -push * 0.9, 14, 1 / 60);
    (this.gantry.led.material as THREE.MeshBasicMaterial).color.setHex(this.phase === "idle" ? 0x57f2a0 : 0xffc24a);
  }
  private cableMesh: THREE.Mesh | null = null;
  private updateCable(ax: number, ay: number, az: number, cx: number, cy: number, cz: number) {
    if (!this.cableMesh) {
      const geo = new THREE.CylinderGeometry(0.022, 0.022, 1, 8); geo.translate(0, 0.5, 0);
      this.cableMesh = new THREE.Mesh(geo, this.mats.steel); this.cableMesh.castShadow = true; this.scene.add(this.cableMesh); this.disposables.push(geo);
    }
    const a = this.tmpV.set(ax, ay, az); const top = new THREE.Vector3(cx, cy, cz); const d = a.clone().sub(top); const len = d.length();
    this.cableMesh.position.copy(top); this.cableMesh.scale.set(1, len, 1); this.cableMesh.quaternion.setFromUnitVectors(this.up, d.normalize());
  }

  resize() {
    const c = this.opts.canvas; const w = c.clientWidth || 640, h = c.clientHeight || 480;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.layoutCamera(true); this.stage?.layout();
  }
  /** The camera backs off on a narrow frame so the whole machine always fits. */
  private layoutCamera(snap: boolean) {
    const cfg = CAMS[this.camMode]; const asp = this.camera.aspect || 1.33;
    const dir = cfg.pos.clone().sub(cfg.look); let dist = dir.length();
    if (this.camMode === "play") { const half = Math.tan((cfg.fov * Math.PI) / 360); dist = Math.max(dist, 4.6 / (half * asp), (this.skin?.fit ?? 6.4) / half); }
    else if (asp < 1) dist *= 1 + (1 - asp) * 0.9;
    const pos = cfg.look.clone().add(dir.normalize().multiplyScalar(dist));
    // a tall frame: look a little higher so the controls and the tray stay in view
    const look = cfg.look.clone();
    if (asp < 0.9 && this.camMode === "play") look.y += (0.9 - asp) * 1.6;
    if (snap) { this.camPos.copy(pos); this.camLook.copy(look); this.camFov = cfg.fov; }
    return { pos, look, fov: cfg.fov };
  }

  private frame = (now: number) => {
    this.raf = 0; if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    if (this.lost || document.hidden || this.paused) { this.last = now; return; }
    // standby: a slow idle redraw (the machine only needs to look alive), not 60 frames a second
    if (this.standby && !this.stage && this.last && now - this.last < 125) return;
    const dtRaw = this.last ? (now - this.last) / 1000 : 1 / 60; this.last = now;
    try { this.step(dtRaw); } catch (e) {
      // a frame that throws (shader, buffer, lost device) stops the machine and reports it; it must never reach the page as an uncaught error
      this.lost = true; cancelAnimationFrame(this.raf); this.raf = 0; this.opts.onFail?.(e);
    }
  };
  /** Advance by a fixed time and draw (manual mode). */
  tick(dt: number) { if (!this.disposed && !this.lost) this.step(dt, true); }
  private step(dtRaw: number, fixed = false) {
    const dt = clamp(dtRaw, 0.001, 1 / 20);
    // a sustained slow frame rate steps the quality down once (resolution first)
    if (!fixed && !this.standby) {
      if (this.frames > 20 && dtRaw > 0.036) this.slow++; else if (dtRaw < 0.028) this.slow = Math.max(0, this.slow - 1);
      if (this.slow > 20 && this.quality < 2) { this.quality++; this.slow = 0; this.renderer.setPixelRatio(this.quality === 1 ? 1 : 0.75); this.resize(); if (this.quality === 2) this.cabinet.keyLight.castShadow = false; }
    }
    if (this.stage) { this.stage.update(dt); this.frames++; if (!this.stageFrame) { this.stageFrame = true; mark("reveal:frame1"); } return; }
    this.update(dt);
    // physics: the claw's head and fingertips push the pile
    this.positionClaw();
    const gp = this.claw.group.position; const tips = this.claw.fingerTips();
    const away = this.phase === "release" || this.phase === "drop" || this.phase === "caught";
    this.physics.step(dt, { x: gp.x, y: gp.y + (away ? 40 : 0), z: gp.z }, tips.map((t) => ({ x: t.x, y: t.y + (away ? 40 : 0), z: t.z })));
    this.handleHits();
    this.syncMeshes();
    // camera
    const want = this.view ?? this.layoutCamera(false); const k = this.view ? 30 : this.camMode === "play" ? 2.6 : this.camMode === "chute" ? 3.4 : 2.8;
    this.camPos.x = damp(this.camPos.x, want.pos.x, k, dt); this.camPos.y = damp(this.camPos.y, want.pos.y, k, dt); this.camPos.z = damp(this.camPos.z, want.pos.z, k, dt);
    this.camLook.x = damp(this.camLook.x, want.look.x, k, dt); this.camLook.y = damp(this.camLook.y, want.look.y, k, dt); this.camLook.z = damp(this.camLook.z, want.look.z, k, dt);
    this.camFov = damp(this.camFov, want.fov, k, dt);
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook); if (Math.abs(this.camera.fov - this.camFov) > 0.01) { this.camera.fov = this.camFov; this.camera.updateProjectionMatrix(); }
    const flying = !!this.approach; this.stepApproach(dt);
    // the flight just landed and the reveal took over: draw its first frame right now, so the machine never shows for even one frame in between
    const st = this.stage as RevealStage | null; if (flying && !this.approach && st) { st.update(0.001); this.frames++; return; }
    if (this.skin) { const r = this.renderer; this.skin.update(dt, this.phase, this.camera.aspect); r.autoClear = true; r.render(this.skin.still, this.camera); r.autoClear = false; r.render(this.scene, this.camera); r.autoClear = true; }
    else this.renderer.render(this.scene, this.camera);
    if (this.approach) { const r = this.renderer; r.autoClear = false; r.clearDepth(); r.render(this.approach.overlay, this.camera); r.autoClear = true; }
    this.frames++; if (this.frames <= 2) mark("engine:frame" + this.frames);
  }

  private handleHits() {
    const A = this.opts.audio; const hits = this.physics.hits; this.physics.hits = [];
    if (!A) return;
    let n = 0;
    for (const h of hits.sort((a, b) => b.speed - a.speed)) { if (n++ > 2) break; A.capsuleHit(h.kind, h.speed, h.x); }
  }

  dispose() {
    this.stage?.dispose(); this.stage = null;
    this.disposed = true; cancelAnimationFrame(this.raf); this.raf = 0;
    const c = this.opts.canvas;
    c.removeEventListener("pointerdown", this.onDown); c.removeEventListener("pointermove", this.onMove); c.removeEventListener("pointerup", this.onUp); c.removeEventListener("pointercancel", this.onUp); c.removeEventListener("lostpointercapture", this.onUp);
    c.removeEventListener("keydown", this.onKey); c.removeEventListener("keyup", this.onKeyUp); c.removeEventListener("blur", this.releaseAll);
    window.removeEventListener("blur", this.releaseAll); document.removeEventListener("visibilitychange", this.onVisibility);
    this.opts.audio?.silence();
    this.physics.dispose();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry?.dispose(); } });
    this.disposables.forEach((d) => { try { d.dispose(); } catch { /* already disposed */ } });
    this.renderer.dispose(); this.renderer.forceContextLoss();
  }
}

/** Dark indigo room, lighter behind the machine. One small texture. */
function roomBackdrop(): THREE.Texture {
  const c = document.createElement("canvas"); c.width = 16; c.height = 256; const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, "#0b1226"); gr.addColorStop(0.55, "#101a36"); gr.addColorStop(1, "#05070f"); g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function floorShadow(): THREE.Mesh {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(128, 128, 20, 128, 128, 128); gr.addColorStop(0, "rgba(0,0,0,0.85)"); gr.addColorStop(0.6, "rgba(0,0,0,0.45)"); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(13, 11), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, -2.88, 0.8); m.renderOrder = -1; return m;
}
function aimMarker(): THREE.Mesh {
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(64, 64, 10, 64, 64, 62); gr.addColorStop(0, "rgba(255,255,255,0.0)"); gr.addColorStop(0.7, "rgba(255,255,255,0.0)"); gr.addColorStop(0.84, "rgba(255,244,214,0.9)"); gr.addColorStop(0.9, "rgba(255,244,214,0.18)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.34, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 3; return m;
}
