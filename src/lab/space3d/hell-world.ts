import * as THREE from "three";
import { DICE_GLSL } from "./base/composite";
import { createHellZone, type HellZone } from "./hell-zone";
import { HELL_FLOOR_BODY } from "./hell-floor";

/**
 * The hell zone as a board space of the common base (same members as its `SpaceWorld`): a three.js scene, its camera, the floor shader and a few knobs.
 * It never sees the renderer, the dice bus or the floor pass. World units: one die edge = 1, x right, y up, z toward the player, the tray centred on the origin.
 * Until the base lands in the repository this file only relies on the structural shape, so it can be dropped into `SpaceScene` as is.
 */
const K = 0.14;               // zone units (the plaza is 140 wide) to die edges
const ROOT_Y = -2.9;          // the zone's ground sits below the glass floor, so the floor reads as a window onto it

export class HellWorld {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(54, 1, 0.1, 400);
  readonly floor = DICE_GLSL + HELL_FLOOR_BODY;
  readonly exposure = 0.45;
  private zone: HellZone;
  private home = new THREE.Vector3(0, 2.4, 9);
  private look = new THREE.Vector3(0, 8.4, -14);
  private camLocal = new THREE.Vector3();
  private last = 3.2;
  private lastEnergy = 0;
  private seed = 1;
  constructor() {
    this.zone = createHellZone();
    this.zone.scene.scale.setScalar(K);
    this.zone.scene.position.set(0, ROOT_Y, 9);
    this.scene.add(this.zone.scene);
  }
  static async load() { return new HellWorld(); }
  /** Wide trays (the PC strip) see the whole ring above the castle; tall ones look up a little less. */
  frame(aspect: number, _px: number) {
    const k = Math.min(1, Math.max(0, (aspect - 0.95) / 0.9)), c = this.camera;
    c.aspect = aspect;
    c.fov = 64 - 10 * k;
    this.home.set(0, 2.4, 9 + 2 * (1 - k));
    this.look.set(0, -0.4 + 0.4 * k, -14);
    c.position.copy(this.home);
    c.lookAt(this.look);
    c.updateProjectionMatrix();
    this.zone.scene.position.z = this.home.z;
  }
  detail(puffs: number, life: number) { this.zone.detail(puffs, life); }
  /** t is still at Lv.1 (the world is a picture then); energy 0..1 is how stirred up the dice have the place, moment 0..1 a big combination fading out. */
  update(t: number, energy: number, moment: number) {
    const moving = Math.abs(t - this.last) > 1e-5, dt = moving ? Math.min(0.1, Math.max(0.001, t - this.last)) : 0;
    this.last = t;
    // a rise in energy is a landing: a heat ring runs out of a spot on the plaza (Lv.3 only; the zone ignores it below)
    if (energy - this.lastEnergy > 0.12) { this.seed = (this.seed * 16807) % 2147483647; const u = this.seed / 2147483647, v = ((this.seed * 7) % 1000) / 1000; this.zone.impact((u - 0.5) * 60, -18 + v * 30, 4 + 12 * energy + 8 * moment); }
    this.lastEnergy = energy;
    this.camLocal.copy(this.camera.position).sub(this.zone.scene.position).divideScalar(K);
    this.zone.update(t, dt, moving ? (energy > 0.02 || moment > 0.02 ? 3 : 2) : 1, this.camLocal);
    // a slow sway gives parallax; hits push the view down a hair
    this.camera.position.set(this.home.x + 0.2 * Math.sin(t * 0.11), this.home.y + 0.08 * Math.sin(t * 0.17) - 0.03 * energy, this.home.z);
    this.camera.lookAt(this.look);
  }
  dispose() { this.zone.dispose(); }
}
