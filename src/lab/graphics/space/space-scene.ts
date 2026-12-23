import * as THREE from "three";
import type { NextScene, Rt } from "../../../play/nextgfx/core";
import { affinity } from "../../../play/board-affinity";
import { Composite, MAX_DICE } from "./composite";
import { CEILING, Governor, STEPS } from "./quality";

/** What a theme brings: a three.js world and its camera. It never sees the renderer, the dice bus or the floor pass. */
export interface SpaceWorld {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** GLSL with `vec3 shadeFloor(vec2 p)`: the play floor over the world (composite.ts). */
  readonly floor: string;
  readonly exposure: number;
  frame(aspect: number, px: number): void;
  detail(puffs: number, life: number): void;
  /** t: scene seconds (still at Lv.1), energy: 0..1 how stirred up the dice have the place, moment: 0..1 a big combination fading out. */
  update(t: number, energy: number, moment: number): void;
  dispose(): void;
}
/** Settings the lab reads back and overrides; the last mounted scene reports here. */
export const spaceState = { step: 0, auto: true, renders: 0, frames: 0, calls: 0, triangles: 0, textures: 0, geometries: 0, loadMs: 0, targetMB: 0, energy: 0, moment: 0 };

/** Same rule as the dice table (src/PhysicalDice.tsx): the edge of a die in CSS pixels for a tray of this size. */
export function dieEdge(w: number, h: number) {
  const min = Math.min(34, Math.max(22, Math.floor(h / 3)));
  return Math.floor(Math.max(min, Math.min(112, w / 6.2, h / (w <= 520 ? 3.9 : 4.3))));
}

/**
 * Runs a three.js world inside the game's board runtime (src/play/nextgfx/core.ts): the runtime keeps its context pool, visibility pauses, level rules and
 * dice input; three.js draws with that context. The world is drawn into its own target at the governor's rate and size; the floor pass runs every frame.
 */
export class SpaceScene implements NextScene {
  private r: THREE.WebGLRenderer | null = null;
  private world: SpaceWorld | null = null;
  private comp: Composite | null = null;
  private gov = new Governor(0);
  private dead = false;
  private n = 0;
  private rips = 0;
  private energy = 0;
  private moment = 0;
  private rolls = 0;
  private size = { w: 0, h: 0 };
  private last = 0;
  private hush = false;
  constructor(readonly id: string, private load: () => Promise<SpaceWorld>) {}

  init(rt: Rt) {
    const t0 = performance.now();
    spaceState.calls = spaceState.renders = spaceState.loadMs = 0; // nothing of this scene is drawn yet: the numbers of the one before it must not pass for it
    this.gov = new Governor(CEILING[qualityOf(rt)], spaceState.auto);
    this.r = new THREE.WebGLRenderer({ canvas: rt.canvas, context: rt.gl as WebGL2RenderingContext, antialias: false });
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.r.autoClear = true;
    this.r.info.autoReset = false;
    this.load().then((w) => {
      if (this.dead) return w.dispose();
      this.world = w;
      this.build(rt);
      spaceState.loadMs = performance.now() - t0;
      rt.invalidate();
    }).catch((e) => { this.failed = e; rt.invalidate(); });
  }
  private failed: unknown = null;

  private build(rt: Rt) {
    const w = this.world!, s = STEPS[this.gov.step];
    this.comp?.dispose();
    this.comp = new Composite(w.floor, s.bloom, s.samples);
    this.comp.u.uExp.value = w.exposure;
    w.detail(s.puffs, s.life);
    this.fit(rt);
    this.n = 0;
    spaceState.step = this.gov.step;
  }
  private fit(rt: Rt) {
    if (!this.world || !this.comp) return;
    const cw = rt.canvas.clientWidth || rt.w, ch = rt.canvas.clientHeight || rt.h, e = dieEdge(cw, ch), s = STEPS[this.gov.step].scale;
    this.size = { w: cw / e, h: ch / e };
    this.r!.setViewport(0, 0, rt.w, rt.h);
    this.comp.resize(Math.max(2, Math.round(rt.w * s)), Math.max(2, Math.round(rt.h * s)), this.size.w, this.size.h);
    this.world.frame(rt.A, rt.h * s);
    spaceState.targetMB = (rt.w * rt.h * s * s * (8 + (STEPS[this.gov.step].samples ? STEPS[this.gov.step].samples * 12 : 4))) / 1048576;
  }
  resize(rt: Rt) {
    if (!this.r) return;
    this.r.setSize(rt.w, rt.h, false);
    const c = CEILING[qualityOf(rt)];
    if (this.ceil !== c) { this.ceil = c; this.gov = new Governor(c, spaceState.auto); if (this.world) this.build(rt); return; }
    this.fit(rt);
    this.n = 0;
    if (rt.level === 1) { this.energy = this.moment = 0; for (const q of this.comp?.u.uRip.value ?? []) q.z = 99; }
  }
  private ceil = -1;

  update(rt: Rt, dt: number) {
    if (this.failed) throw this.failed;
    const c = this.comp;
    if (!c) return;
    const now = performance.now(), live = rt.level === 3, aff = affinity.get() ? 1 : 0, u = c.u;
    if (rt.level >= 2 && this.last && this.gov.push(now - this.last)) this.build(rt);
    this.last = rt.level >= 2 ? now : 0;
    const { w: W, h: H } = this.size;
    for (const q of u.uRip.value) q.z += dt;
    if (live) {
      if (rt.input.rolls !== this.rolls) { this.rolls = rt.input.rolls; this.hush = false; }
      // a kept die slides away without reporting where to: let the marks under resting dice go instead of leaving one behind
      if (rt.input.takeKeeps()) this.hush = true;
      for (const i of rt.input.takeImpacts()) {
        const land = i.kind === "land";
        if (land || i.s > 0.45) { u.uRip.value[this.rips++ % 4].set((i.x / rt.A) * W, (1 - i.y) * H, 0, Math.min(1.2, i.s) * (land ? 1 : 0.55)); }
        this.energy = Math.min(1, this.energy + i.s * 0.22);
      }
      for (const b of rt.input.takeBigs()) this.moment = Math.max(this.moment, b === "yacht" || b === "win" ? 1 : 0.6);
    }
    this.energy *= Math.exp(-dt * 0.9);
    this.moment = Math.max(0, this.moment - dt / 3.2);
    let k = 0;
    if (live) for (const d of rt.input.dice.values()) {
      if (k >= MAX_DICE) break;
      const v = u.uDice.value[k++], want = this.hush && d.resting ? 0 : (d.resting ? 0.05 : 0.16 + Math.min(0.3, d.speed * 0.12)) * (1 + aff * 1.4);
      v.set((d.x / rt.A) * W, (1 - d.y) * H, d.resting ? (this.hush ? 9 : 0) : 0.5, v.w + (want - v.w) * Math.min(1, dt * 6));
    }
    for (; k < MAX_DICE; k++) u.uDice.value[k].set(0, 0, 9, 0);
    u.uT.value = rt.t;
    spaceState.energy = this.energy; spaceState.moment = this.moment;
    this.world!.update(rt.t, this.energy, this.moment);
  }

  draw(rt: Rt) {
    const r = this.r, w = this.world, c = this.comp;
    if (!r || !w || !c) { rt.gl.bindFramebuffer(rt.gl.FRAMEBUFFER, null); rt.gl.clearColor(0.78, 0.72, 0.76, 1); rt.gl.clear(rt.gl.COLOR_BUFFER_BIT); return; }
    r.info.reset();
    const fresh = this.n++ % STEPS[this.gov.step].every === 0 || rt.level === 1;
    if (fresh) c.drawWorld(r, w.scene, w.camera);
    c.drawFloor(r);
    spaceState.frames++;
    if (fresh) { spaceState.renders++; spaceState.calls = r.info.render.calls; spaceState.triangles = r.info.render.triangles; spaceState.textures = r.info.memory.textures; spaceState.geometries = r.info.memory.geometries; }
  }
  dispose() {
    this.dead = true;
    this.comp?.dispose();
    this.world?.dispose();
    this.r?.dispose();
  }
}

function qualityOf(rt: Rt) { return rt.q.detail >= 4 ? "high" : rt.q.detail === 3 ? "mid" : "low"; }
