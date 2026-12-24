import { addFloorTable, floorTableMoved, type FloorTable } from "./floor-dice";
import { FxCanvas } from "./fx-canvas";
import { diceFx, type DiceFxProfile } from "./dice-fx";
import { emitFx } from "../fx-bus";
import { fxBudget } from "../settings";
import { addFxLoad, applyPendingFxTier, fxTierParams, reportThrowFrames } from "../fx-quality";
import { subscribeClock } from "../fx-clock";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { studioScene } from "./studio-env";
import { diceMaterialSpec, liteSpec, motionGlow, stepEnergy, type DiceMaterialSpec } from "./dice-material";
import { MATERIAL_ORDER, canonicalOrientation, finalValue, playRate, prepareThrow, throwKey, qAxisAngle, qDot, qMul, qSlerp, simulateThrow, topFace, type PreparedThrow, type Quat, type SimResult } from "./physics";
import { CLASSIC_DICE, blobTexture, type DiceColors, type Quality } from "./stage";
import type { BoardLight } from "./board-light";
import { GLOW_BASE, buildDieMaterials } from "./die-materials";
import { loadDieMaterial, type NextDie } from "./next/material";
import { dieGeometry } from "./next/geometry";
import { markNextDieFailed, nextDiceForced, nextDieOf, type NextDieRef } from "./next/rollout";

/**
 * Persistent 3D dice table: a roll tray and a hold shelf below it, drawn on one canvas.
 * Dice stay exactly where physics left them (no row alignment, no 2D swap). Rendering happens on
 * demand — the GPU is idle unless a die is moving.
 *
 * Look (FX-1, 2026-11-28): rounded-edge dice with a physical material per item (dice-material.ts):
 * engraved pips (bump), roughness / metalness maps, studio reflections only for materials that need them
 * (metal, glass, gems, lacquer; built once, lazily), clearcoat / iridescence / sheen on the high quality
 * only. The classic die stays matte plastic. Still no cast-shadow map — the only shadow is a small
 * contact shadow under each die that tightens as the die touches the floor.
 *
 * World units are die edges; x → right, z → down the screen. The tray is z ∈ [0, trayH],
 * the hold shelf is z ∈ [trayH, totalH]. The camera maps the top-face plane (y = 1) 1:1 to CSS pixels,
 * so DOM hit targets can be placed exactly over each die.
 */
export { simulateThrow, prepareThrow, throwKey, finalValue, canonicalOrientation, topFace, playRate };
export { prepareOffThread, offThreadPhysics } from "./physics-client";
export type { PreparedThrow };

/**
 * Canvas resolution policy (CSS px → canvas px). Before: phones used the "3d" tier at 1.25 px per
 * CSS px with 128 px face textures — on 2.6–3× screens the dice were drawn at under half resolution
 * and scaled up (blurry pips and edges).
 *  - "3d-high" (고화질; also 자동): up to 2× device pixels; MSAA only where it matters (screens
 *    below 1.5×) — at 2× the extra pixels already smooth edges and MSAA would cost far more.
 *  - "3d" (성능 우선): up to 1.5×, no MSAA.
 *  - adaptive level (자동 only): 0 → 2×, 1 → 1.5×, 2 → 1.25× after repeatedly slow throws.
 */
export function renderPolicy(quality: Quality, dpr: number, level = 0): { pixelRatio: number; antialias: boolean } {
  const cap = Math.min(quality === "3d-high" ? 2 : 1.5, [2, 1.5, 1.25][Math.max(0, Math.min(2, level))]);
  const pixelRatio = Math.max(1, Math.min(dpr, cap));
  return { pixelRatio, antialias: quality === "3d-high" && pixelRatio < 1.5 };
}
const LEVEL_KEY = "yachtlab.render.level";
export function adaptiveLevel(): number {
  try {
    const n = Number(sessionStorage.getItem(LEVEL_KEY));
    return Number.isInteger(n) && n >= 0 && n <= 2 ? n : 0;
  } catch {
    return 0;
  }
}
function setAdaptiveLevel(level: number) {
  try {
    sessionStorage.setItem(LEVEL_KEY, String(level));
  } catch {
    /* private mode */
  }
}
/**
 * Dice material tier (FX-1 performance pass). 0 = full (clearcoat / iridescence / sheen where the item has
 * them), 1 = standard shading with the same maps and reflections, 2 = flat: the pre-FX-1 shading cost (no
 * relief / surface / alpha maps, no reflections, no back light) — only the rounded shape remains. Starts at 2 on software GL (SwiftShader / llvmpipe: the CPU draws every pixel,
 * measured +1…+5 ms per frame at tier 0/1), 1 on "성능 우선", else 0; "자동" quality steps it down after slow throws *before* lowering resolution.
 * Remembered for the browser session. `sessionStorage["yachtlab.dice.material"]` also forces a tier (QA).
 */
const MATERIAL_KEY = "yachtlab.dice.material";
export function storedMaterialTier(): number {
  try {
    const v = sessionStorage.getItem(MATERIAL_KEY);
    const n = v === null ? NaN : Number(v);
    return Number.isInteger(n) && n >= 0 && n <= 2 ? n : -1;
  } catch {
    return -1;
  }
}
function setMaterialTier(n: number) {
  try {
    sessionStorage.setItem(MATERIAL_KEY, String(n));
  } catch {
    /* private mode */
  }
}
/** True on a CPU rasteriser (where per-pixel shading is the whole cost). */
export function softwareGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
    return /swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}
export type { Quat, SimResult };
/** The table's light: a warm, strong key over a darker ground, so a white die reads white on its top face and shaded on its sides, not evenly grey (DESIGN-REVIEW-1). */
const LIGHT = { fill: 1.2, ground: 0x7a747c, key: 1.75, keyColor: 0xfff3e2, rim: 0.4, shadow: 1, spread: 1.2 };
export type Pose = { x: number; y: number; z: number; quat: Quat };
const QUARTER = new Set([1, 4, 5]);

/** Upright orientation for `value`, turned about the vertical axis to the closest of its symmetric yaws. */
export function uprightNear(value: number, near: Quat): Quat {
  const base = canonicalOrientation(value);
  let best = base,
    dot = -1;
  for (const k of QUARTER.has(value) ? [0, 1, 2, 3] : [0, 2]) {
    const cand = qMul(qAxisAngle([0, 1, 0], (k * Math.PI) / 2), base);
    const d = Math.abs(qDot(cand, near));
    if (d > dot) {
      dot = d;
      best = cand;
    }
  }
  return best;
}

/** A die resting flat with `value` up, turned about the vertical axis by any yaw (a settled throw, not a tidy row). */
export function restingQuat(value: number, yaw: number): Quat {
  return qMul(qAxisAngle([0, 1, 0], yaw), canonicalOrientation(value));
}

const easeOutBack = (t: number) => {
  const c1 = 1.9,
    c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Hold / release carry (5th pass): picked up, carried in an arc that rises with the distance, tipped a
 * few degrees toward the direction of travel (≤ 7°, so the top face stays readable), then set down with a
 * short touchdown dip instead of gliding in at constant height. Ends exactly at `to`.
 */
export function carryPose(from: Pose, to: Pose, t: number): Pose {
  const dx = to.x - from.x, dz = to.z - from.z, dist = Math.hypot(dx, dz);
  // ease: quick pick-up, slower set-down
  const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2.2) / 2;
  const lift = Math.sin(Math.PI * Math.min(1, t / 0.92)) * Math.min(0.7, 0.22 + dist * 0.09);
  // touchdown: the last 8 % press 0.03 into the felt and come back (reads as weight)
  const dip = t > 0.92 ? -Math.sin(((t - 0.92) / 0.08) * Math.PI) * 0.03 : 0;
  const base = qSlerp(from.quat, to.quat, smooth(t));
  let quat = base;
  if (dist > 0.05) {
    const tilt = Math.sin(Math.PI * t) * Math.min(0.12, dist * 0.04);
    // axis = up × travel direction: the leading edge dips, as when a die is carried by its top
    quat = qMul(qAxisAngle([dz / dist, 0, -dx / dist], tilt), base);
  }
  if (t >= 1) return { ...to };
  return { x: from.x + dx * e, y: from.y + (to.y - from.y) * e + lift + dip, z: from.z + dz * e, quat };
}

export type CelebrateOptions = {
  /** Dice (ids) that make the combination. They come toward the camera; the rest stay down. */
  ids: number[];
  ms: number;
  /** Bigger rise and a brief second pulse (large straight, yacht). */
  grand?: boolean;
  /** Reduce the foreground scale on small screens while keeping the combo effect. */
  compact?: boolean;
  /** Called once when the highlighted dice reach the top of the motion (for the sound). */
  onPeak?: () => void;
  onDone: () => void;
};

/** Lv.3 landing accent sound of a dice item (null when it has none). */
export const landSoundOf = (id?: string) => diceFx(id)?.sound ?? null;

/** Emission level of glowing pips (they are masked, so this no longer tints the whole die). */
// GLOW_BASE: see die-materials.ts

/** Colour and strength (0..1) of the stage light of a draw result (GACHA-FUN-3). */
export type StageTone = { color: number; power: number };

/** How long dice may stay undrawn while their look loads: dice lying on the table, and an empty table before the first throw (the roll button waits, `whenDressed`). */
const VEIL_MS = 1500, VEIL_EMPTY_MS = 4000;

export class DiceTable {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
  /** Rounded cube (bevel radius 0.085 edge, close to the physics chamfer 0.1). */
  private geometry: THREE.BufferGeometry = new RoundedBoxGeometry(1, 1, 1, 3, 0.085);
  /** Geometry detail per material tier: 588 triangles (tiers 0–1) / 108 (flat tier, CPU-rasterised devices). */
  private geometryTier = 0;
  private setGeometryFor(tier: number) {
    const want = tier >= 2 ? 1 : 0;
    if (want === this.geometryTier) return;
    this.geometryTier = want;
    this.geometry.dispose();
    this.geometry = new RoundedBoxGeometry(1, 1, 1, want ? 1 : 3, 0.085);
    if (!this.next) for (const m of this.meshes.values()) m.geometry = this.geometry;
  }
  /** Six face materials of the current look (template); each die draws with its own clones (per-die glow). */
  private materials: THREE.MeshStandardMaterial[] = [];
  private dieMaterials = new Map<number, THREE.MeshStandardMaterial[]>();
  private textures: THREE.Texture[] = [];
  private spec: DiceMaterialSpec = diceMaterialSpec(null);
  private envTexture: THREE.Texture | null = null;
  /** Glow of a Lv.2+ die: ambient level (pulse / shimmer timer) × motion response per die. */
  private glowBase = 0;
  private ambientGlow = 0;
  private motionOn = false;
  private energy = new Map<number, number>();
  private glowStep: ((now: number) => boolean) | null = null;
  /** Highest motion-glow multiplier of the latest throw (diagnostics: data-glow-peak). */
  private glowPeak = 1;
  private meshes = new Map<number, THREE.Mesh>();
  private blobs = new Map<number, THREE.Mesh>();
  private light: THREE.DirectionalLight;
  private rim: THREE.DirectionalLight;
  private fill: THREE.HemisphereLight;
  /** GACHA-FUN-3: dice shown dimmed while others are emphasised (clones of the die's materials, scaled darker). */
  private dimmed = new Set<number>();
  private dimMaterials = new Map<number, THREE.MeshStandardMaterial[]>();
  private blob: THREE.CanvasTexture;
  private blobGeometry = new THREE.PlaneGeometry(1.5, 1.5);
  private blobMaterials: THREE.MeshBasicMaterial[] = [];
  private queued = 0;
  /** Upgrade effects overlay (Lv.2 / Lv.3), created on first use. */
  private fx: FxCanvas | null = null;
  private stopFx: (() => void) | undefined;
  private profile: DiceFxProfile | null = null;
  private fxLevel = 1;
  private effectPoint = new THREE.Vector3();
  /** One running animation per die: a new one for the same die replaces the old one. */
  private moves = new Map<number, () => void>();
  /** The ticker step of each running slide (see `movingFor`). */
  private slideSteps = new Map<number, (now: number) => boolean>();
  private disposed = false;
  private warmed = false;
  private warmTimer = 0;
  width = 1;
  height = 1;
  private cameraDistance = 16;
  /** Called whenever a die is drawn at a new place (DOM hit targets follow it). */
  onPose: ((id: number, pose: Pose) => void) | null = null;
  /** Frame-time samples (ms) of the most recent roll. */
  frameTimes: number[] = [];
  /**
   * DICE-RECOVERY: the WebGL context was lost and did not come back while the page was visible
   * (the caller switches to the 2.5D dice). Browsers drop GPU contexts of background tabs, mostly on
   * phones; a lost canvas draws nothing, so the dice looked gone after returning to the tab.
   */
  onContextFailure: (() => void) | null = null;
  /** Counts of context losses / restores (diagnostics and tests). */
  contextEvents = { lost: 0, restored: 0 };
  private contextLost = false;
  private lostTimer = 0;

  constructor(private host: HTMLElement, readonly quality: Quality, private readonly options: { adaptive?: boolean; /** false: the board draws the dice's shadows itself (a 3D space with a sky, where nothing may fall on the sky) */ floorShadow?: boolean } = {}) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "dice-table-canvas";
    this.canvas.setAttribute("aria-hidden", "true");
    const policy = renderPolicy(quality, window.devicePixelRatio || 1, options.adaptive ? adaptiveLevel() : 0);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: policy.antialias, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(policy.pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    // Faces are always 256 px (cheap: six small textures) with mipmaps and the GPU's anisotropic
    // filtering, so pips stay crisp; relief / roughness maps come from the same seeded painter.
    const stored = storedMaterialTier();
    this.software = softwareGL(this.renderer);
    this.matTier = stored >= 0 ? stored : this.software ? 2 : quality === "3d" ? 1 : 0;
    this.fill = new THREE.HemisphereLight(0xffffff, LIGHT.ground, LIGHT.fill);
    this.scene.add(this.fill);
    this.light = new THREE.DirectionalLight(LIGHT.keyColor, LIGHT.key);
    this.scene.add(this.light, this.light.target);
    // A weak back light from the far side: an edge highlight that separates polished dice from the board.
    this.rim = new THREE.DirectionalLight(0xdfe8ff, LIGHT.rim);
    this.scene.add(this.rim, this.rim.target);
    this.buildMaterials(CLASSIC_DICE);
    this.blob = blobTexture();
    host.appendChild(this.canvas);
    addEventListener("scroll", this.dropRect, { passive: true, capture: true });
    addEventListener("resize", this.dropRect, { passive: true });
    // three.js prevents the default on loss (so the browser may restore the context) and rebuilds its
    // own GL state on restore; these listeners are added after its own, so they run after it.
    this.canvas.addEventListener("webglcontextlost", this.onLost);
    this.canvas.addEventListener("webglcontextrestored", this.onRestored);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.floor = this.floorOf();
    this.offFloor = addFloorTable(this.floor);
  }

  private onLost = () => {
    this.contextLost = true;
    this.contextEvents.lost++;
    this.watchLost();
  };
  private onRestored = () => {
    this.contextLost = false;
    this.contextEvents.restored++;
    window.clearTimeout(this.lostTimer);
    this.lostTimer = 0;
    if (this.disposed) return;
    // GPU-side copies are gone: render targets (the PMREM studio reflections) come back empty, so the
    // look is rebuilt; face textures and programs are uploaded again on the next draw.
    this.envTexture = null;
    this.dropNext();
    this.buildMaterials(this.colors);
    this.warmed = false;
    this.requestRender();
  };
  /** A context still lost ~2.5 s after the page is visible is not coming back: fall back to 2.5D. */
  private watchLost() {
    window.clearTimeout(this.lostTimer);
    this.lostTimer = 0;
    if (!this.contextLost || this.disposed || document.visibilityState === "hidden") return;
    this.lostTimer = window.setTimeout(() => {
      this.lostTimer = 0;
      if (this.contextLost && !this.disposed && document.visibilityState !== "hidden") this.onContextFailure?.();
    }, 2500);
  }
  /** Back in the foreground: draw the current poses again (the compositor may have dropped the frame). */
  private onVisibility = () => {
    if (document.visibilityState === "hidden") return;
    this.watchLost();
    this.requestRender();
  };

  private mesh(id: number) {
    let m = this.meshes.get(id);
    if (!m) {
      m = new THREE.Mesh(this.next ? this.nextGeometry() : this.geometry, this.materialsFor(id));
      this.scene.add(m);
      this.meshes.set(id, m);
      const material = new THREE.MeshBasicMaterial({ map: this.blob, transparent: true, depthWrite: false });
      this.blobMaterials.push(material);
      const b = new THREE.Mesh(this.blobGeometry, material);
      b.rotation.x = -Math.PI / 2;
      b.renderOrder = -1;
      this.scene.add(b);
      this.blobs.set(id, b);
    }
    return m;
  }

  /** Effective canvas pixels per CSS pixel (diagnostics / tests). */
  get pixelRatio() {
    return this.renderer.getPixelRatio();
  }

  private cssSize = { w: 1, h: 1 };
  layout(widthPx: number, heightPx: number, size: number) {
    this.width = widthPx / size;
    this.height = heightPx / size;
    this.cssSize = { w: widthPx, h: heightPx };
    this.clientRect = null;
    this.fx?.layout(widthPx, heightPx);
    this.renderer.setSize(widthPx, heightPx, false);
    const distance = this.height / 2 / Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    this.cameraDistance = distance;
    this.camera.aspect = widthPx / heightPx;
    this.camera.position.set(this.width / 2, 1 + distance, this.height / 2);
    this.camera.up.set(0, 0, -1);
    this.camera.lookAt(this.width / 2, 0, this.height / 2);
    this.camera.near = Math.max(0.1, distance - 8);
    this.camera.far = distance + 4;
    this.camera.updateProjectionMatrix();
    this.light.position.set(this.width / 2 - 2.5, 9, this.height / 2 - 4);
    this.light.target.position.set(this.width / 2, 0, this.height / 2);
    this.rim.position.set(this.width / 2 + 3, 6, this.height / 2 + 6);
    this.rim.target.position.set(this.width / 2, 0, this.height / 2);
    this.scheduleWarmUp();
    this.requestRender();
  }

  /** Warm up soon after the first layout, when the main thread is idle (never later than ~0.6 s). */
  private scheduleWarmUp() {
    if (this.warmed || this.warmTimer) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const run = () => {
      this.warmTimer = 0;
      this.warmUp();
    };
    this.warmTimer = w.requestIdleCallback ? w.requestIdleCallback(run, { timeout: 600 }) : window.setTimeout(run, 120);
  }

  /**
   * Prepare the GPU before the first throw, in idle time after the table is laid out:
   * compile both programs (dice, contact shadows), upload the face/shadow textures with their mipmaps,
   * and issue one real draw with every die in view, then clear the canvas in the same task (nothing is
   * ever shown). GPU drivers (and Chrome's GPU process) finish linking a program and preparing a texture
   * only on the first draw that uses them, so `compile()` alone left that work for the first thrown frame.
   * Measured: the first throw's worst frame came from exactly this wait (docs/ui/PHASE-A-2026-11.md).
   */
  warmUp() {
    if (this.warmed || this.disposed) return;
    this.warmed = true;
    const ids = [0, 1, 2, 3, 4];
    const hidden = ids.filter((id) => !this.meshes.get(id)?.visible);
    hidden.forEach((id, k) => {
      const m = this.mesh(id);
      this.setVisible(id, m, true);
      m.position.set(this.width / 2 + (k - 2) * 1.2, 0.5, this.height / 2);
      const b = this.blobs.get(id)!;
      b.position.set(m.position.x, 0.002, m.position.z);
    });
    try {
      this.renderer.compile(this.scene, this.camera);
      for (const t of this.textures) this.renderer.initTexture(t);
      this.renderer.initTexture(this.blob);
      if (hidden.length) {
        this.draw();
        this.renderer.clear();
      }
    } catch {
      // an optimization only
    }
    for (const id of hidden) this.setVisible(id, this.meshes.get(id)!, false);
    this.requestRender();
  }

  /** Place dice statically; dice not listed are removed from view. Running slides are stopped. */
  setPoses(poses: Map<number, Pose>) {
    for (const [id, m] of this.meshes) if (!poses.has(id)) this.setVisible(id, m, false);
    for (const [id, p] of poses) {
      this.cancelMove(id);
      this.apply(id, p);
    }
    this.requestRender();
  }

  pose(id: number): Pose | null {
    const m = this.meshes.get(id);
    if (!m || !m.visible) return null;
    return { x: m.position.x, y: m.position.y, z: m.position.z, quat: [m.quaternion.x, m.quaternion.y, m.quaternion.z, m.quaternion.w] };
  }

  /** How deep the floor is on which a board draws the dice's shadows itself (src/dice3d/floor-dice.ts); null: every shadow is this table's. */
  private boardFloor: number | null = null;
  private ownShadow(z: number) { return this.options.floorShadow !== false && (this.boardFloor === null || z > this.boardFloor); }
  private floorOf = (): FloorTable => ({
    host: this.host,
    view: () => ({ size: this.cssSize.w / this.width, distance: this.cameraDistance, cx: this.width / 2, cz: this.height / 2 }),
    each: (f) => { if (!this.canvas.dataset.veil) for (const id of this.meshes.keys()) { const p = this.pose(id); if (p) f(id, p); } },
    setBoardFloor: (depth) => {
      if (depth === this.boardFloor) return;
      this.boardFloor = depth;
      for (const [id, m] of this.meshes) this.blobs.get(id)!.visible = m.visible && this.ownShadow(m.position.z);
      this.requestRender();
    },
  });
  private floor: FloorTable;
  private offFloor: () => void;

  private setVisible(id: number, m: THREE.Mesh, v: boolean) {
    m.visible = v;
    const b = this.blobs.get(id);
    if (b) b.visible = v && this.ownShadow(m.position.z);
    floorTableMoved(this.floor);
  }

  private apply(id: number, p: Pose, scale = 1) {
    const m = this.mesh(id);
    this.setVisible(id, m, true);
    m.position.set(p.x, p.y, p.z);
    m.quaternion.set(p.quat[0], p.quat[1], p.quat[2], p.quat[3]);
    m.scale.setScalar(scale);
    const b = this.blobs.get(id);
    if (b) {
      const h = Math.max(0, p.y - 0.5);
      // the key light is up-left: the shadow falls a little down-right and spreads as the die lifts (wider than the die so it shows on any board)
      b.position.set(p.x + 0.1 * (1 + h), 0.002, p.z + 0.16 * (1 + h));
      b.scale.setScalar((LIGHT.spread + h * 0.34) * scale);
      (b.material as THREE.MeshBasicMaterial).opacity = Math.max(0.1, LIGHT.shadow - h * 0.45);
      b.visible = this.ownShadow(p.z);
    }
    floorTableMoved(this.floor);
    this.onPose?.(id, p);
  }

  private colors: DiceColors = CLASSIC_DICE;
  /** The full look, also when the player turned effects down: the material of an enhanced die is what the item is, not an effect. */
  private skin: DiceColors = CLASSIC_DICE;
  /** False until the caller has said which dice these are, so the plain die is not downloaded on the way to another. */
  private dressed = false;
  /** Dice theme of the player whose turn it is (repaints the face textures; no physics change). */
  setColors(colors: DiceColors | null, skin: DiceColors | null = colors) {
    const next = colors ?? CLASSIC_DICE;
    if (this.dressed && JSON.stringify([next, skin ?? CLASSIC_DICE]) === JSON.stringify([this.colors, this.skin])) return;
    this.dressed = true;
    this.colors = next;
    this.skin = skin ?? CLASSIC_DICE;
    this.buildMaterials(next);
    this.profile = diceFx(next.fx);
    this.fxLevel = this.profile ? (next.fxLevel ?? 1) : 1;
    this.setAnimation(next.glow ? (next.anim ?? null) : null);
    // combined-equip budget (fx-quality.ts): particles at Lv.2 (1) / Lv.3 (2) plus the glow animation (1)
    this.offLoad?.();
    this.offLoad = null;
    const weight = (this.profile && this.fxLevel >= 2 ? (this.fxLevel >= 3 ? 2 : 1) : 0) + (this.anim ? 1 : 0);
    if (weight) this.offLoad = addFxLoad(weight);
    this.requestRender();
  }
  private offLoad: (() => void) | null = null;

  /** Physical layers (clearcoat, iridescence, sheen) only on the high quality and a non-degraded device. */
  private matTier = 0;
  private software = false;
  private get physical() {
    return this.matTier === 0 && this.quality === "3d-high" && (!this.options.adaptive || adaptiveLevel() < 2);
  }
  /** Studio reflections (built once per table, only when a material needs them). */
  private environment() {
    if (!this.envTexture) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const studio = studioScene();
      this.envTexture = pmrem.fromScene(studio.scene, 0.03).texture;
      studio.dispose();
      pmrem.dispose();
    }
    return this.envTexture;
  }

  /* ---- baked dice (next/): one material per look, loaded on demand ---- */
  private next: NextDie | null = null;
  private nextCache = new Map<string, NextDie>();
  private nextLoading = new Set<string>();
  private nextGeo: THREE.BufferGeometry | null = null;
  private nextGeometry() {
    return (this.nextGeo ??= dieGeometry("low"));
  }
  /** Moves only while something is drawn, so a die that glows or drifts goes on from where it was. */
  private nextClock = 0;
  private nextLast = 0;
  /** The baked die of the current look, or null on the flat tier (software GL, devices that stayed slow). */
  private nextRef(): NextDieRef | null {
    if (!this.dressed || (this.matTier >= 2 && !nextDiceForced())) return null;
    return nextDieOf(this.skin);
  }
  private dropNext() {
    this.next = null;
    for (const d of this.nextCache.values()) d.dispose();
    this.nextCache.clear();
  }
  /**
   * A player never sees one look turn into another: while the pictures of a baked die are on their way the dice are not drawn at all (their
   * place, their throw and the buttons on them are unchanged). If that takes too long (VEIL_MS, a slow connection) the painted look is shown,
   * and then it stays until these dice leave the table.
   */
  private veilTimer = 0;
  /** The look (key) that took too long and is painted for now. */
  private painted = "";
  private veil(on: boolean) {
    window.clearTimeout(this.veilTimer);
    this.veilTimer = on ? window.setTimeout(() => { this.painted = this.wantedKey(); this.veil(false); }, [...this.meshes.values()].some((m) => m.visible) ? VEIL_MS : VEIL_EMPTY_MS) : 0;
    this.canvas.style.visibility = on ? "hidden" : ""; // not opacity: fadeOut of the turn before writes and clears that
    this.canvas.dataset.veil = on ? "1" : "";
    floorTableMoved(this.floor); // boards that draw the shadows themselves follow
    if (on) return;
    this.requestRender();
    this.dressedCalls.splice(0).forEach((fn) => fn());
  }
  private dressedCalls: (() => void)[] = [];
  /** Calls back once the dice have the look they will be thrown with (at once when nothing is loading). */
  whenDressed(fn: () => void) {
    if (this.canvas.dataset.veil) this.dressedCalls.push(fn);
    else fn();
  }
  /** Looks that will be thrown later in this game (the opponents'): made ready between throws, so their first turn starts with them. */
  private upcoming: DiceColors[] = [];
  expect(looks: readonly (DiceColors | null)[]) {
    this.upcoming = looks.map((l) => l ?? CLASSIC_DICE);
    this.warmUpcoming();
  }
  private warmUpcoming() {
    if (this.disposed || !this.next || (this.matTier >= 2 && !nextDiceForced())) return; // the dice on the table come first
    for (const look of this.upcoming.slice(0, 2)) {
      const ref = nextDieOf(look), key = ref ? `${ref.name}-${ref.level}` : "";
      if (ref && !this.nextCache.has(key)) return void this.loadNext(ref, key).then(() => this.nextCache.has(key) && this.warmUpcoming());
    }
  }
  private async loadNext(ref: NextDieRef, key: string) {
    if (this.nextLoading.has(key)) return;
    this.nextLoading.add(key);
    const env = this.environment();
    try {
      const die = await loadDieMaterial(ref.name, env, ref.level);
      if (this.disposed || env !== this.envTexture) return die.dispose();
      // compile and upload before it is shown, so the change costs no frame of a throw
      const probe = new THREE.Mesh(this.nextGeometry(), die.material);
      let broken = "";
      this.renderer.debug.onShaderError = (gl, _program, vs, fs) => {
        broken = gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || "link";
        markNextDieFailed(ref.name, broken);
        window.setTimeout(() => {
          if (this.disposed) return;
          this.buildMaterials(this.colors);
          this.requestRender();
        }, 0);
      };
      if (this.renderer.getContext().getExtension("KHR_parallel_shader_compile")) await this.renderer.compileAsync(probe, this.camera, this.scene);
      else this.renderer.compile(probe, this.camera, this.scene);
      if (this.disposed || env !== this.envTexture || broken) return die.dispose();
      // a look for later never costs a frame of a throw that is on now
      while (this.moving && !this.disposed && !this.wants(key)) await new Promise((done) => window.setTimeout(done, 200));
      if (this.disposed || env !== this.envTexture) return die.dispose();
      for (const t of die.textures) this.renderer.initTexture(t);
      this.nextCache.set(key, die);
      this.showNext(key);
    } catch (e) {
      markNextDieFailed(ref.name, e);
      if (!this.disposed && this.wants("")) this.veil(false);
    } finally {
      this.nextLoading.delete(key);
      if (!this.disposed && env !== this.envTexture) this.buildMaterials(this.colors); // the context came back meanwhile
    }
  }
  private wantedKey() {
    const ref = this.nextRef();
    return ref ? `${ref.name}-${ref.level}` : "";
  }
  private wants(key: string) {
    return this.wantedKey() === key;
  }
  /** Never swaps the look of dice the player is looking at. */
  private showNext(key: string) {
    if (this.disposed || !this.nextCache.has(key) || !this.wants(key) || this.next === this.nextCache.get(key)) return;
    if (this.painted && (this.moving || [...this.meshes.values()].some((m) => m.visible))) return void window.setTimeout(() => this.showNext(key), 200);
    this.buildMaterials(this.colors);
    this.requestRender();
  }
  private draw() {
    if (this.next) {
      const now = performance.now();
      this.nextClock += Math.min(0.05, (now - this.nextLast) / 1000);
      this.nextLast = now;
      this.next.tick(this.nextClock);
    }
    this.renderer.render(this.scene, this.camera);
  }

  /** (Re)build the six face materials of a look and every die's clones. Textures of the old look are freed. */
  private buildMaterials(look: DiceColors) {
    const ref = this.nextRef();
    const key = ref ? `${ref.name}-${ref.level}` : "";
    const ready = this.nextCache.get(key) ?? null;
    if (ref && !ready) void this.loadNext(ref, key);
    this.next = ready;
    if (this.painted !== key) this.painted = "";
    if (ref && !ready && !this.painted) this.veil(true);
    else if (this.canvas.dataset.veil) this.veil(false);
    this.canvas.dataset.nextDie = ready ? key : "";
    if (ready) {
      this.nextCache.delete(key);
      this.nextCache.set(key, ready); // most recent last; two players and one to spare
      for (const [k, d] of this.nextCache) if (this.nextCache.size > 3 && k !== key) { d.dispose(); this.nextCache.delete(k); }
      // on "자동" a phone starts with the light version of clear dice: same colours and pips, fewer steps through the stone
      ready.lite(this.matTier >= 1 || (!!this.options.adaptive && matchMedia("(pointer: coarse)").matches));
      ready.power(1);
      this.warmUpcoming();
    }
    const geometry = ready ? this.nextGeometry() : this.geometry;
    for (const m of this.meshes.values()) m.geometry = geometry;
    const raw = diceMaterialSpec(look, look.fx);
    const usePhysical = this.physical && (raw.clearcoat > 0 || raw.iridescence > 0 || raw.sheen > 0);
    const lite = this.physical ? raw : liteSpec(raw);
    const flat = this.matTier >= 2;
    const s = flat ? { ...lite, relief: 0, pipDepth: 0, env: 0 } : lite;
    this.rim.visible = !flat; // the back light is a second per-pixel light: off on the flat tier
    this.setGeometryFor(this.matTier);
    this.spec = s;
    this.canvas.dataset.material = s.class; // diagnostics (tests, screenshots)
    this.canvas.dataset.physical = String(usePhysical);
    this.canvas.dataset.materialTier = String(this.matTier);
    const old = this.textures;
    const built = ready ? { materials: [], textures: [], glowBase: look.glow ? GLOW_BASE : 0 } : buildDieMaterials(look, s, {
      physical: usePhysical,
      anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy?.() ?? 4),
      env: () => this.environment(),
      flat,
    });
    this.textures = built.textures;
    this.glowBase = built.glowBase;
    this.ambientGlow = this.glowBase;
    // Motion response needs per-die materials: not on the flat tier (weakest devices keep the shared glow).
    this.motionOn = !flat && !!look.glow && (look.fxLevel ?? 1) >= 2 && s.motion !== "none";
    this.materials.forEach((m) => m.dispose());
    this.materials = built.materials;
    // Per-die clones only when dice glow (their light follows each die's motion); otherwise all dice share
    // the six materials (fewer program state changes per frame, as before FX-1).
    for (const mats of this.dieMaterials.values()) mats.forEach((m) => m.dispose());
    this.dieMaterials.clear();
    for (const mats of this.dimMaterials.values()) mats.forEach((m) => m.dispose());
    this.dimMaterials.clear();
    for (const [id, mesh] of this.meshes) mesh.material = this.materialsFor(id);
    old.forEach((t) => t.dispose());
    this.energy.clear();
  }
  private materialsFor(id: number): THREE.Material | THREE.Material[] {
    if (this.next) return this.dimmed.has(id) ? this.next.dimmed() : this.next.material;
    if (this.dimmed.has(id)) return this.dimmedFor(id);
    if (!this.motionOn) return this.materials;
    let mats = this.dieMaterials.get(id);
    if (!mats) {
      mats = this.materials.map((m) => m.clone());
      this.dieMaterials.set(id, mats);
    }
    return mats;
  }
  private dimmedFor(id: number) {
    let mats = this.dimMaterials.get(id);
    if (!mats) {
      mats = this.materials.map((m) => {
        const c = m.clone();
        c.color.setScalar(0.4);
        c.emissiveIntensity = 0;
        return c;
      });
      this.dimMaterials.set(id, mats);
    }
    return mats;
  }
  /**
   * GACHA-FUN-3: show these dice dimmed (the ones that did not make the hand) so the dice that did stand out.
   * Pure look: no pose, physics or face changes. `null` / empty restores every die.
   */
  setDimmed(ids: Iterable<number> | null) {
    this.dimmed = new Set(ids ?? []);
    for (const [id, mesh] of this.meshes) mesh.material = this.materialsFor(id);
    this.requestRender();
  }
  /** GACHA-FUN-3: tint the table's lights for the stage (a result's tier colour); `null` is the neutral table. */
  setTone(tone: StageTone | null) {
    this.tone = tone;
    this.applyLights();
  }
  /** Board light: a themed board's faint bounce / edge colour on the dice (null: plain table). */
  setBoardLight(l: BoardLight | null) {
    this.boardLight = l;
    this.applyLights();
  }
  private tone: StageTone | null = null;
  private boardLight: BoardLight | null = null;
  private applyLights() {
    const tone = this.tone;
    const color = tone ? tone.color : 0xffffff;
    const k = tone ? tone.power : 0;
    const b = this.boardLight, bc = b ? new THREE.Color(b.color) : null, bk = b ? b.power : 0;
    this.light.color.setHex(LIGHT.keyColor);
    if (bc) this.light.color.lerp(bc, 0.3 * bk);
    this.light.color.lerp(new THREE.Color(color), 0.55 * k);
    this.light.intensity = LIGHT.key + 0.3 * k + 0.25 * bk; // a coloured key loses some brightness: give it back
    // the board's colour bounces up from the table (ground colour of the sky/ground light) and edges the dice from behind
    this.fill.groundColor.setHex(LIGHT.ground);
    if (bc) this.fill.groundColor.lerp(bc, 1.0 * bk);
    this.rim.color.setHex(0xdfe8ff);
    if (bc) this.rim.color.lerp(bc, 0.9 * bk);
    this.rim.color.lerp(new THREE.Color(color), 0.8 * k);
    this.rim.intensity = LIGHT.rim + 0.55 * k + 0.3 * bk;
    this.fill.color.setHex(0xffffff);
    if (bc) this.fill.color.lerp(bc, 0.5 * bk);
    this.fill.color.lerp(new THREE.Color(color), 0.18 * k);
    this.requestRender();
  }
  /** Material class of the current look (diagnostics / tests). */
  get materialClass() {
    return this.spec.class;
  }

  /** Emission of every die = ambient level (timer) × its motion response. */
  private applyGlow(now: number) {
    if (!this.glowBase) return;
    if (this.next) {
      // the five dice share one material: they answer together, to the liveliest of them
      let k = 1;
      if (this.motionOn) for (const [id, e] of this.energy) k = Math.max(k, motionGlow(this.spec.motion, e, now / 1000 + id * 0.37));
      if (k > this.glowPeak) this.glowPeak = k;
      this.next.power(1 + 0.5 * (k - 1));
      return;
    }
    if (!this.motionOn) {
      for (const m of this.materials) m.emissiveIntensity = this.ambientGlow;
      return;
    }
    const t = now / 1000;
    for (const [id, mats] of this.dieMaterials) {
      const k = this.motionOn ? motionGlow(this.spec.motion, this.energy.get(id) ?? 0, t + id * 0.37) : 1;
      if (k > this.glowPeak) this.glowPeak = k;
      const level = this.ambientGlow * k;
      for (const m of mats) m.emissiveIntensity = level;
    }
  }
  /** Feed the motion response of one die (speed in die edges / s, hit strength). */
  private feedEnergy(id: number, dt: number, speed: number, hit: number) {
    if (!this.motionOn) return;
    this.energy.set(id, stepEnergy(this.spec.motion, this.energy.get(id) ?? 0, dt, speed, hit));
  }
  /** After a throw the dice's light lingers and fades by itself (not counted as "moving"). */
  private fadeGlow() {
    if (!this.motionOn || this.glowStep) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      let alive = false;
      for (const id of this.energy.keys()) {
        this.feedEnergy(id, dt, 0, 0);
        if ((this.energy.get(id) ?? 0) > 0.01) alive = true;
      }
      this.applyGlow(now);
      if (!alive) {
        this.energy.clear();
        this.applyGlow(now);
        this.glowStep = null;
      }
      return alive;
    };
    this.glowStep = step;
    this.loop(step);
  }

  /**
   * Lv.2/Lv.3 dice themes: a gentle glow animation while the table is on screen. Throttled to ~15 fps,
   * paused when the tab is hidden or the table is scrolled out of view, off for "효과 줄이기" (the
   * caller passes no animation then). Purely cosmetic: no physics, no result.
   */
  private animTimer = 0;
  private offClock: (() => void) | null = null;
  private anim: DiceColors["anim"] | null = null;
  private visible = true;
  private observer: IntersectionObserver | null = null;
  setAnimation(anim: DiceColors["anim"] | null) {
    this.anim = anim;
    if (anim && !this.observer && typeof IntersectionObserver !== "undefined") {
      this.observer = new IntersectionObserver((entries) => (this.visible = entries.some((e) => e.isIntersecting)));
      this.observer.observe(this.canvas);
    }
    if (anim && !this.animTimer) {
      // COSMETIC-PERF-1: driven by the shared decorative clock (every 4th frame ≈ 15 fps), so the glow redraw lands
      // in the same browser frame as the board canvas instead of a separate timer tick of its own
      const start = performance.now();
      this.animTimer = 1;
      this.offClock = subscribeClock({
        want: () => !!this.anim && !this.disposed && this.visible && document.visibilityState !== "hidden",
        every: () => 4,
        run: (now) => {
          const t = (now - start) / 1000;
          const base = GLOW_BASE;
          const level = this.anim === "pulse" ? base + 0.5 * (0.5 + 0.5 * Math.sin(t * 2.4)) : this.anim === "sparkle" ? base + 0.7 * Math.abs(Math.sin(t * 5.1) * Math.sin(t * 1.7)) : base + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.3));
          this.ambientGlow = level + (this.glowBase - GLOW_BASE);
          if (this.anim === "shimmer")
            for (const mats of this.motionOn ? this.dieMaterials.values() : [this.materials]) mats.forEach((m, i) => m.emissive.offsetHSL(0.004 * (i % 2 ? 1 : -1), 0, 0));
          this.applyGlow(performance.now());
          // a throw in progress draws every frame anyway
          if (!this.steps.size) this.renderFrameNow();
        },
      });
    }
    if (!anim && this.animTimer) {
      this.offClock?.();
      this.offClock = null;
      this.animTimer = 0;
    }
  }

  /** Diagnostics / tests: draws the scene as it is now, at once (a canvas is only readable in the task that drew it). */
  renderNow() {
    if (!this.disposed) this.draw();
  }

  /** Draws in the frame that is running now (called from the shared clock; drops a render queued for the next frame). */
  private renderFrameNow() {
    if (this.disposed) return;
    if (this.queued) {
      cancelAnimationFrame(this.queued);
      this.queued = 0;
    }
    this.draw();
  }

  requestRender() {
    if (this.queued || this.disposed) return;
    this.queued = requestAnimationFrame(() => {
      this.queued = 0;
      if (!this.disposed) this.draw();
    });
  }

  private cancelMove(id: number) {
    this.moves.get(id)?.();
    this.moves.delete(id);
    this.slideSteps.delete(id);
  }

  /**
   * One animation ticker for the whole table: every running animation (a throw, several dice sliding
   * to the shelf, a score effect) updates its dice, then the scene is drawn once for that frame.
   * (Previously each animation rendered the full scene itself, so five sliding dice drew it five times.)
   */
  private steps = new Set<(now: number) => boolean>();
  /** True while any animation is running on the table. */
  get animating() {
    return this.steps.size > 0;
  }
  private tickRaf = 0;
  private loop(step: (now: number) => boolean) {
    this.steps.add(step);
    if (!this.tickRaf && !this.disposed) this.tickRaf = requestAnimationFrame(this.tick);
    return () => {
      this.steps.delete(step);
    };
  }
  private tick = (now: number) => {
    this.tickRaf = 0;
    if (this.disposed) return;
    for (const step of [...this.steps]) if (!step(now)) this.steps.delete(step);
    if (this.queued) {
      cancelAnimationFrame(this.queued);
      this.queued = 0;
    }
    this.draw();
    if (this.steps.size && !this.tickRaf) this.tickRaf = requestAnimationFrame(this.tick);
  };

  /**
   * Adaptive quality ("자동"): after a throw whose frames were slow (p95 over ~22 ms, i.e. under
   * ~45 fps) twice in a row, render with fewer canvas pixels from then on (2 → 1.5 → 1.25 per CSS px).
   * Remembered for this browser session. Never changes what is shown, only how sharply.
   */
  private slowThrows = 0;
  private adapt(frameTimes: number[]) {
    if (!this.options.adaptive || frameTimes.length < 20) return;
    const sorted = [...frameTimes].slice(1).sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    this.slowThrows = p95 > 22 ? this.slowThrows + 1 : 0;
    if (this.slowThrows < 2) return;
    this.slowThrows = 0;
    // Shading first (what costs per pixel), resolution after: the dice stay sharp on most devices.
    if (this.matTier < 2) {
      this.matTier++;
      setMaterialTier(this.matTier);
      this.buildMaterials(this.colors);
      this.requestRender();
      return;
    }
    const level = Math.min(2, adaptiveLevel() + 1);
    if (level === adaptiveLevel()) return;
    setAdaptiveLevel(level);
    const policy = renderPolicy(this.quality, window.devicePixelRatio || 1, level);
    if (policy.pixelRatio >= this.renderer.getPixelRatio()) return;
    this.renderer.setPixelRatio(policy.pixelRatio);
    this.renderer.setSize(this.cssSize.w, this.cssSize.h, false);
    this.requestRender();
  }

  /** Screen position (CSS px inside the canvas) of a die. */
  private screen(id: number) {
    const mesh = this.meshes.get(id);
    if (!mesh) return null;
    const point = this.effectPoint.copy(mesh.position).project(this.camera);
    return { x: ((point.x + 1) * this.cssSize.w) / 2, y: ((1 - point.y) * this.cssSize.h) / 2 };
  }
  private clientRect: DOMRect | null = null;
  private clientRectAt = 0;
  private dropRect = () => {
    this.clientRect = null;
  };
  /** Same point in viewport coordinates (for the board's reactions). */
  private client(id: number) {
    const p = this.screen(id);
    if (!p) return null;
    // The canvas only moves with scrolling, resizing or a layout change: the rect is read once and kept
    // (invalidated by those), at most every 500 ms otherwise — never once per frame (A1.1 profile).
    const now = performance.now();
    if (!this.clientRect || now - this.clientRectAt > 500) {
      this.clientRect = this.canvas.getBoundingClientRect();
      this.clientRectAt = now;
    }
    const r = this.clientRect;
    return { x: r.left + p.x, y: r.top + p.y };
  }
  private ensureFx() {
    if (!this.profile || this.fxLevel < 2) return null;
    if (!this.fx) {
      this.fx = new FxCanvas(this.host);
      this.fx.layout(this.cssSize.w, this.cssSize.h);
    }
    const q = fxTierParams();
    this.fx.budget = fxBudget() * q.particles;
    this.fx.glow = q.glow;
    return this.fx.budget > 0 ? this.fx : null;
  }
  /** Keep drawing the overlay until its particles have faded. */
  private drainFx() {
    const fx = this.fx;
    if (!fx || !fx.busy) return;
    this.stopFx?.();
    const step = (stamp: number) => fx.frame(stamp);
    this.drainStep = step;
    this.stopFx = this.loop(step);
  }
  private drainStep: ((now: number) => boolean) | null = null;
  /** True while dice themselves move (a throw, a slide, a score effect) — not while particles fade. */
  get moving() {
    for (const s of this.steps) if (s !== this.drainStep && s !== this.glowStep) return true;
    return false;
  }
  /**
   * Like `moving`, but only for the dice in `ids`: a slide of any other die (a die just held, on its way to the
   * shelf) does not change where the dice in `ids` start from, so it does not count.
   */
  movingFor(ids: Iterable<number>) {
    const mine = new Set(ids);
    for (const s of this.steps) {
      if (s === this.drainStep || s === this.glowStep) continue;
      let otherSlide = false;
      for (const [id, step] of this.slideSteps) if (step === s && !mine.has(id)) otherSlide = true;
      if (!otherSlide) return true;
    }
    return false;
  }
  private trailAt(id: number, now: number, scale = 1) {
    const fx = this.fx, profile = this.profile;
    if (!fx || !profile) return;
    const p = this.screen(id);
    if (!p) return;
    for (const spec of profile.trail) fx.emit(spec, p.x, p.y, scale);
    if (profile.streak) fx.streak(id, profile.streak, p.x, p.y, now);
  }
  private burstAt(id: number, part: "impact" | "land") {
    const fx = this.fx, profile = this.profile;
    if (!fx || !profile || this.fxLevel < 3) return;
    const p = this.screen(id);
    if (!p) return;
    const spec = profile[part];
    for (const b of spec.burst) fx.emit(b, p.x, p.y);
    spec.ring?.forEach((r) => fx.ring(r, p.x, p.y + 6));
    spec.lines?.forEach((l) => fx.line(l, p.x, p.y + 6));
  }

  /** Play a pre-simulated throw for the dice in `result.tracks`; they stay at their final pose. */
  play(result: SimResult, opts: { rate?: number; rateAt?: (progress: number) => number; onFrame?: () => void; onRoll?: (level: number) => void; onImpact?: (i: { strength: number; kind: "floor" | "wall" | "die"; x: number }) => void; onDone: () => void }): () => void {
    this.warmUp();
    applyPendingFxTier(); // a quality change measured on earlier throws takes effect between animations
    const trailMs = fxTierParams().trailMs;
    for (const t of result.tracks) this.cancelMove(t.id);
    const rate = opts.rate ?? 1.2;
    const impacts = [...result.impacts].sort((a, b) => a.frame - b.frame);
    let next = 0;
    const started = performance.now();
    let last = started,
      lastRoll = started;
    // Optional slow motion (draw reveal): playback speed varies over the throw. The frames are the same
    // pre-simulated ones, so only timing changes — never where a die lands or which face is up.
    let clock = 0,
      played = 0;
    this.frameTimes = [];
    const q0 = new THREE.Quaternion(),
      q1 = new THREE.Quaternion();
    this.stopFx?.();
    this.fx?.clear();
    const fx = this.ensureFx();
    let lastTrail = started;
    let lastBurst = started;
    const lastBus = new Map<number, number>();
    let lastTrailBus = 0;
    const landStrength = new Map<number, number>();
    const hitsNow = new Map<number, number>();
    let lastGlow = started;
    emitFx({ type: "roll" });
    const stop = this.loop((now) => {
      this.frameTimes.push(now - last);
      last = now;
      // rAF timestamps can be a hair earlier than performance.now() at start: never go below frame 0.
      let f: number;
      if (opts.rateAt) {
        const elapsed = Math.max(0, now - started);
        const dt = Math.min(100, Math.max(0, elapsed - clock));
        clock = elapsed;
        played = Math.min(result.frameCount - 1, played + (dt / 1000) * result.fps * rate * Math.max(0.05, opts.rateAt(played / Math.max(1, result.frameCount - 1))));
        f = played;
      } else f = Math.max(0, Math.min(result.frameCount - 1, ((now - started) / 1000) * result.fps * rate));
      const i = Math.floor(f),
        a = f - i,
        j = Math.min(result.frameCount - 1, i + 1);
      for (const t of result.tracks) {
        const fr = t.frames,
          o = i * 7,
          p = j * 7;
        q0.set(fr[o + 3], fr[o + 4], fr[o + 5], fr[o + 6]);
        q1.set(fr[p + 3], fr[p + 4], fr[p + 5], fr[p + 6]);
        q0.slerp(q1, a);
        this.apply(t.id, { x: fr[o] + (fr[p] - fr[o]) * a, y: fr[o + 1] + (fr[p + 1] - fr[o + 1]) * a, z: fr[o + 2] + (fr[p + 2] - fr[o + 2]) * a, quat: [q0.x, q0.y, q0.z, q0.w] });
      }
      if (fx && now - lastTrail >= 38) {
        lastTrail = now;
        for (const { id } of result.tracks) this.trailAt(id, now);
      }
      while (next < impacts.length && impacts[next].frame <= f) {
        const hit = impacts[next++];
        if (hit.kind === "floor") landStrength.set(hit.id, hit.strength); // the last floor hit before rest
        hitsNow.set(hit.id, Math.max(hitsNow.get(hit.id) ?? 0, hit.strength));
        const m = this.meshes.get(hit.id);
        opts.onImpact?.({ strength: hit.strength, kind: hit.kind, x: m ? m.position.x / this.width : 0.5 });
        if (fx && hit.strength > 1.5 && now - lastBurst >= 110) {
          lastBurst = now;
          this.burstAt(hit.id, "impact");
        }
        // The board reacts where a die really hits the floor / rim, sized by the real impact speed
        // (each die at most every 90 ms; dice knocking each other do not touch the board).
        if (hit.strength > 1.6 && hit.kind !== "die" && now - (lastBus.get(hit.id) ?? 0) > 90) {
          lastBus.set(hit.id, now);
          const c = this.client(hit.id);
          if (c) emitFx({ type: "impact", x: c.x, y: c.y, strength: hit.strength, id: hit.id });
        }
      }
      // Rolling rumble: the fastest die that is on the floor right now.
      if (opts.onRoll && now - lastRoll > 110) {
        let level = 0;
        for (const t of result.tracks) {
          const fr = t.frames,
            o = i * 7,
            p = j * 7;
          if (fr[o + 1] < 0.62) level = Math.max(level, Math.hypot(fr[p] - fr[o], fr[p + 2] - fr[o + 2]) * result.fps);
        }
        if (level > 1.6) {
          lastRoll = now;
          opts.onRoll(Math.min(1, level / 9));
        }
      }
      // Synergy layers follow the dice paths across the board (~30 Hz, only dice near the floor).
      if (now - lastTrailBus > trailMs) {
        lastTrailBus = now;
        for (const t of result.tracks) {
          if (t.frames[i * 7 + 1] > 1.4) continue;
          const c = this.client(t.id);
          if (c) emitFx({ type: "trail", x: c.x, y: c.y, id: t.id });
        }
      }
      // Lv.2+ motion response: each die's own light follows its speed and its hits (dice-material.ts).
      if (this.motionOn) {
        const dt = Math.min(0.1, (now - lastGlow) / 1000);
        lastGlow = now;
        for (const t of result.tracks) {
          const fr = t.frames, o = i * 7, p = j * 7;
          const speed = Math.hypot(fr[p] - fr[o], fr[p + 1] - fr[o + 1], fr[p + 2] - fr[o + 2]) * result.fps;
          this.feedEnergy(t.id, dt, speed, hitsNow.get(t.id) ?? 0);
        }
        hitsNow.clear();
        this.applyGlow(now);
      }
      fx?.frame(now);
      opts.onFrame?.();
      if (f >= result.frameCount - 1) {
        if (fx) for (const { id } of result.tracks) this.burstAt(id, "land");
        for (const { id } of result.tracks) {
          const c = this.client(id);
          if (c) emitFx({ type: "land", x: c.x, y: c.y, strength: landStrength.get(id) ?? 6, id });
        }
        this.drainFx();
        this.canvas.dataset.glowPeak = this.glowPeak.toFixed(2);
        this.glowPeak = 1;
        this.fadeGlow();
        this.adapt(this.frameTimes);
        reportThrowFrames(this.frameTimes);
        opts.onDone();
        return false;
      }
      return true;
    });
    return () => { stop(); this.stopFx?.(); this.fx?.clear(); };
  }

  /**
   * Slide one die to `to` (from wherever it is drawn right now). A newer slide for the same die
   * replaces the older one, so quick hold → release → hold taps never fight over its position.
   * Only the yaw differs between poses used by the game, so the top face is unchanged.
   */
  moveTo(id: number, to: Pose, ms: number, onDone?: () => void): () => void {
    this.cancelMove(id);
    const from = this.pose(id) ?? to;
    const started = performance.now();
    const fx = this.ensureFx();
    let lastTrail = 0;
    const step = (now: number) => {
      if (fx && now - lastTrail > 45) {
        lastTrail = now;
        this.trailAt(id, now, 0.5);
      }
      fx?.frame(now);
      const t = Math.max(0, Math.min(1, (now - started) / ms));
      this.apply(id, carryPose(from, to, t));
      if (t >= 1) {
        this.moves.delete(id);
        this.slideSteps.delete(id);
        if (fx) this.drainFx();
        onDone?.();
        return false;
      }
      return true;
    };
    const stop = this.loop(step);
    this.moves.set(id, stop);
    this.slideSteps.set(id, step);
    return () => {
      if (this.moves.get(id) === stop) {
        this.moves.delete(id);
        this.slideSteps.delete(id);
      }
      stop();
    };
  }

  /**
   * Score celebration: the dice that make the combination spring toward the camera (rise, grow,
   * a small bob); the others stay down and recede slightly. Faces never change — only height,
   * scale and a few degrees of yaw. Ends by calling `onDone` (the caller clears the table).
   */
  celebrate(opts: CelebrateOptions): () => void {
    const lifted = new Set(opts.ids);
    const base = new Map<number, Pose>();
    for (const id of this.meshes.keys()) {
      this.cancelMove(id);
      const p = this.pose(id);
      if (p) base.set(id, { ...p, y: 0.5 });
    }
    const peak = opts.compact ? (opts.grand ? 2.0 : 1.5) : opts.grand ? 3.4 : 2.5;
    const grow = opts.compact ? 1.0 : opts.grand ? 1.22 : 1.14;
    // How much perspective magnifies things at the peak height (relative to the top-face plane).
    // (measured at the top face of the raised cube, the part that reaches furthest out).
    const persp = this.cameraDistance / (1 + this.cameraDistance - (peak + 0.5 * grow));
    const started = performance.now();
    let peaked = false;
    return this.loop((now) => {
      const t = Math.max(0, Math.min(1, (now - started) / opts.ms));
      // 0–0.2 spring up, 0.2–0.78 hold (with a gentle bob), 0.78–1 return
      const rise = t < 0.2 ? easeOutBack(t / 0.2) : t < 0.78 ? 1 : 1 - smooth((t - 0.78) / 0.22);
      const bob = t >= 0.2 && t < 0.78 ? Math.sin(((t - 0.2) / 0.58) * Math.PI * (opts.grand ? 4 : 2)) * 0.07 : 0;
      if (!peaked && t >= 0.12) {
        peaked = true;
        opts.onPeak?.();
      }
      for (const [id, p] of base) {
        if (lifted.has(id)) {
          const yaw = Math.sin(t * Math.PI * 2) * 0.1 * rise;
          // Dice near the edge drift inward while raised so perspective never pushes them out of view.
          // half-diagonal of the top face (the cube may be turned any way) must stay inside the view
          const maxX = this.width / 2 / persp - 0.85 * grow,
            maxZ = this.height / 2 / persp - 0.85 * grow;
          const cx = this.width / 2 + Math.min(Math.max(p.x - this.width / 2, -maxX), maxX),
            cz = this.height / 2 + Math.min(Math.max(p.z - this.height / 2, -maxZ), maxZ);
          this.apply(id, { x: p.x + (cx - p.x) * rise, y: p.y + (peak - 0.5) * rise + bob, z: p.z + (cz - p.z) * rise, quat: qMul(qAxisAngle([0, 1, 0], yaw), p.quat) }, 1 + (grow - 1) * rise);
        } else this.apply(id, p, 1 - 0.07 * rise);
      }
      if (t >= 1) {
        opts.onDone();
        return false;
      }
      return true;
    });
  }

  /** Quick fade of the whole canvas (used at the end of a score effect), then `then`. */
  fadeOut(ms: number, then: () => void): () => void {
    const started = performance.now();
    const stop = this.loop((now) => {
      const t = Math.max(0, Math.min(1, (now - started) / ms));
      this.canvas.style.opacity = String(1 - t);
      if (t >= 1) {
        then();
        this.canvas.style.opacity = "";
        return false;
      }
      return true;
    });
    return () => {
      stop();
      this.canvas.style.opacity = "";
    };
  }

  dispose() {
    this.disposed = true;
    this.offFloor();
    window.clearTimeout(this.lostTimer);
    window.clearTimeout(this.veilTimer);
    this.dressedCalls = [];
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    document.removeEventListener("visibilitychange", this.onVisibility);
    removeEventListener("scroll", this.dropRect, { capture: true });
    removeEventListener("resize", this.dropRect);
    this.moves.forEach((stop) => stop());
    this.moves.clear();
    if (this.tickRaf) cancelAnimationFrame(this.tickRaf);
    this.steps.clear();
    if (this.queued) cancelAnimationFrame(this.queued);
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.geometry.dispose();
    this.dropNext();
    this.nextGeo?.dispose();
    this.blobGeometry.dispose();
    this.materials.forEach((m) => m.dispose());
    for (const mats of this.dieMaterials.values()) mats.forEach((m) => m.dispose());
    this.dieMaterials.clear();
    this.textures.forEach((t) => t.dispose());
    this.textures = [];
    this.envTexture?.dispose();
    this.envTexture = null;
    this.offClock?.();
    this.offClock = null;
    this.offLoad?.();
    this.offLoad = null;
    this.animTimer = 0;
    this.observer?.disconnect();
    this.blobMaterials.forEach((m) => m.dispose());
    this.blob.dispose();
    this.fx?.dispose();
    this.canvas.remove();
  }
}
