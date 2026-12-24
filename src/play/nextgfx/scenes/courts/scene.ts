import { FULLSCREEN_VS, Prog, drawFullscreen, freeTarget, makeTarget, probeCaps, type GL, type Target } from "../../gl";
import type { NextScene, Rt } from "../../core";
import { runPass } from "../../kit";
import { BigPulse } from "../big";
import { affinity, onAffinity } from "../../../board-affinity";
import { claimFloor } from "../../../../dice3d/floor-dice";
import { PICTURES, loadPictures, type PictureSet } from "./pictures";
import { DOWN_FS, EMBER_FS, EMBER_VS, MAX_DICE, MAX_LANDINGS, compositeFs, plateFs, type Consts, type FloorLook, type Shape, type Theme } from "./shader";
import { flyFs, flyVs } from "./moments";
import { cropOf, makeView, project, shapeOf, type View } from "./view";

type Court = { view: View; consts: Consts; floor: FloorLook; embers?: boolean; wings?: { at: [number, number, number] }[] };
const GOLD = { glow: [1.2, 0.85, 0.45] as [number, number, number], spot: [1.5, 1.05, 0.5] as [number, number, number] }, FIRE = { glow: [1.4, 0.45, 0.12] as [number, number, number], spot: [3.4, 0.9, 0.25] as [number, number, number] };
/** Pale polished stone: a tight dark line where a die stands, its shadow close to its body. */
const MARBLE: FloorLook = { light: [0.27, 0.54], tint: [0.25, 0.21, 0.34], k: 0.66, line: [0.1, 0.065, 0.055], lineW: [0.02, 0.11], soft: [0.55, 0.47, 0.46], softW: [0.04, 0.34], ...GOLD, bloom: 0.16 };
const WARD: FloorLook = { light: [0.5, 0.52], tint: [0.1, 0.05, 0.06], k: 0.6, line: [0.05, 0.03, 0.03], lineW: [0.01, 0.13], soft: [1, 1, 1], softW: [0, 0.1], ...FIRE, bloom: 0.32 };
/** The altar's dark stone: the dice stand in a hard black line, with a soft shadow close round them and the long one away from the light. */
const ALTAR: FloorLook = { light: [0.42, 0.5], tint: [0.09, 0.07, 0.085], k: 0.86, line: [0.03, 0.02, 0.02], lineW: [0.015, 0.1], soft: [0.42, 0.38, 0.4], softW: [0.03, 0.36], ...FIRE, bloom: 0.32 };
const HEAVEN_LIGHT = { GAIN: 0.5, GATE: 0.85, SKY: 0.8, DEEP: -20 }, HELL_LIGHT = { GAIN: 1, GATE: 0.85, SKY: 1, HEAT: 1, DEEP: -8, AR: 6.95, AC: -4.9, HX: 5.7 };
/** Places on the pictures, in die edges, as in the Blender scenes. EZ, ER: middle and radius of the sun or the ring; CZ, RF: of the door's frame; FC: the frame as seen from a wing's root; LAP: where cloud covers the frame's lower edge; FLARE: how much of a big hand's red light the floor takes (the ward's is red already). */
const COURTS: Record<Theme, Record<Shape, Court>> = {
  heaven: {
    wide: { view: makeView(3.2, 300 / 52, 18), consts: { ...HEAVEN_LIGHT, EZ: -0.35, ER: 5.35, CZ: -0.35, RF: 5.9, FC: [-5.95, -0.2, 5.9], LAP: [0.5, 0.29, 15], LAP2: [0.44, 0.647] }, floor: MARBLE, wings: [{ at: [-5.95, 0, -0.15] }, { at: [5.95, 0, -0.15] }] },
    tall: { view: makeView(720 / 760, 380 / 58, 18), consts: { ...HEAVEN_LIGHT, EZ: -1.97, ER: 3.77, CZ: -2.9, RF: 5.12, LAP: [0.14, 0.42, 9.5], LAP2: [0.14, 0.42] }, floor: MARBLE },
  },
  hell: {
    wide: { view: makeView(3.2, 300 / 52, 23), consts: { ...HELL_LIGHT, EZ: -0.8, ER: 1.95, FLARE: 0.42 }, floor: WARD },
    tall: { view: makeView(720 / 760, 380 / 58, 23), consts: { ...HELL_LIGHT, EZ: -1.7, ER: 1.85, FLARE: 1 }, floor: ALTAR, embers: true },
  },
};
/** One shape of the board, ready to draw. */
type Look = { shape: Shape; plate: Prog; main: Prog; ember: Prog | null; pics: PictureSet | null };

/**
 * How much work the place may cost. 0: drawn anew for every frame. 1 and 2: thirty and twenty times a second, 2 with fewer pixels. 3: drawn once and kept.
 * The dice, their shadows and the board's answers to them run at the full rate in all of them.
 */
export type Step = 0 | 1 | 2 | 3;
/** Points kept for embers, landings and showers. */
const SPARKS = 150;
const EVERY = [0, 1 / 31, 1 / 21, Infinity], SHARP = [1, 1, 0.7, 0.85];
/** For the lab's tools and tests: which step draws the board, how often the place was drawn, what its pictures weigh. `force` holds a step. */
export const courtStats = { force: -1 as -1 | Step, step: 0 as Step, plates: 0, frames: 0, shape: "" as Shape | "", dice: 0, bytes: 0, targetBytes: 0 };

export class CourtScene implements NextScene {
  private look: Look | null = null;
  private coming: Look | null = null;
  private failed = "";
  private down!: Prog; private fly: Prog | null = null;
  private plate: Target | null = null;
  private bloom: Target[] = [];
  private stale = true; private wait = 0; private at = -1;
  private seeds: { vao: WebGLVertexArrayObject; buf: WebGLBuffer } | null = null;
  private slow = { last: 0, t: 0, n: 0, bad: 0 }; private floorStep: Step = 0;
  private energy = 0; private big = new BigPulse();
  private rip = new Float32Array(MAX_LANDINGS * 4).fill(99); private ripAt = 0; private spots = new Float32Array(MAX_LANDINGS * 4);
  private die = new Float32Array(MAX_DICE * 4); private axA = new Float32Array(MAX_DICE * 4); private axB = new Float32Array(MAX_DICE * 2); private n = 0;
  private claim: ReturnType<typeof claimFloor> | null = null;
  private offAff: (() => void) | null = null;
  private gone = false; private gl: GL | null = null;
  private offset = { x: 0, z: 0 }; private seen: unknown = null;
  /** `start` tells the first step this device may have (see index.ts). `floor`: where the board is shown for a moment instead of played on (a draw's result), its shadows may be set differently. */
  constructor(readonly id: string, private theme: Theme, private start: () => Step = () => 0, private floor?: Partial<FloorLook>) {}

  init(rt: Rt) {
    this.gl = rt.gl;
    const tray = rt.canvas.parentElement;
    this.down = new Prog(rt.gl, FULLSCREEN_VS, DOWN_FS, "court.down");
    // a warm-up has no tray yet: the shape is the one the window's own shape leads to
    const shape = rt.input ? shapeOf(rt.A) : typeof innerWidth === "number" && innerWidth < innerHeight ? "tall" : "wide";
    this.coming = this.make(rt.gl, shape);
    if (!rt.input) return;
    this.bring(rt, this.coming);
    if (tray) this.claim = claimFloor(tray, rt.invalidate);
    this.offAff = onAffinity(rt.invalidate);
  }
  private make(gl: GL, shape: Shape): Look {
    const c = COURTS[this.theme][shape];
    return { shape, pics: null, plate: new Prog(gl, FULLSCREEN_VS, plateFs(this.theme, shape, c.consts), `court.${this.theme}.${shape}`), main: new Prog(gl, FULLSCREEN_VS, compositeFs({ ...c.floor, ...this.floor }, this.theme, c.consts), `court.main.${this.theme}.${shape}${this.floor ? ".own" : ""}`), ember: c.embers ? new Prog(gl, EMBER_VS, EMBER_FS, "court.ember") : null };
  }
  private bring(rt: Rt, l: Look) {
    loadPictures(rt.gl, PICTURES[this.theme][l.shape], () => !this.gone && this.coming === l).then((p) => { if (p) { l.pics = p; rt.invalidate(); } }, (e) => { if (!this.gone && this.coming === l) { this.failed = `The board's pictures did not arrive: ${e instanceof Error ? e.message : e}`; rt.invalidate(); } });
  }
  private drop(l: Look | null) { if (!l) return; l.plate.dispose(); l.main.dispose(); l.ember?.dispose(); l.pics?.free(); }

  /** The first frame waits for the pictures; until then the tray keeps the floor it had. */
  picturesReady() { if (this.failed && !this.look) throw new Error(this.failed); return !!this.look || !!this.coming?.pics; }

  resize(rt: Rt) {
    // a tray that is still being laid out can be a few pixels high: nothing is decided from that
    if (rt.h >= 24 && rt.w >= 24) {
      const shape = shapeOf(rt.A), now = this.coming ?? this.look;
      if (now?.shape !== shape) {
        this.drop(this.coming); this.coming = null;
        if (this.look?.shape !== shape) { this.coming = this.make(rt.gl, shape); this.bring(rt, this.coming); }
      }
    }
    if (rt.level < 2) { this.energy = 0; this.rip.fill(99); this.big = new BigPulse(); }
    this.stale = true;
  }
  /** The step in force: the player's effect quality and the kind of device set the least, slow frames only ever add to it. */
  private step(rt: Rt): Step {
    const least = rt.q.detail >= 4 ? 0 : rt.q.detail === 3 ? 1 : 2, s = courtStats.force >= 0 ? courtStats.force : Math.max(least, this.start(), this.floorStep, probeCaps().software ? 3 : 0);
    return s as Step;
  }
  /** Moves one step down when the device cannot keep up: a handful of very slow frames, or two poor seconds in a row (under about 36 frames a second). Reads the page's own clock, because the frame time a scene is given is capped. */
  private watch() {
    const s = this.slow, now = performance.now(), d = now - s.last;
    s.last = now;
    if (d > 1500) { s.t = 0; s.n = 0; return; }   // the tab was away
    s.t += d; s.n++;
    const poor = s.n >= 8 && s.t / s.n > 90;
    if (!poor && s.t < 2000) return;
    s.bad = poor ? 2 : s.t / s.n > 28 ? s.bad + 1 : 0; s.t = 0; s.n = 0;
    if (s.bad >= 2 && this.floorStep < 3) { this.floorStep = (this.floorStep + 1) as Step; s.bad = 0; }
  }

  update(rt: Rt, dt: number) {
    const bigs = rt.input.takeBigs();
    if (rt.level < 2) { rt.input.clear(); return; }
    if (courtStats.force < 0) this.watch();
    this.wait += dt;
    for (let i = 0; i < MAX_LANDINGS; i++) if (this.rip[i * 4 + 2] < 90) this.rip[i * 4 + 2] += dt;
    this.energy = Math.max(0, this.energy - dt * 0.8);
    this.big.step(dt);
    if (rt.level < 3) { rt.input.clear(); return; }
    this.big.push(bigs);
    for (const im of rt.input.takeImpacts()) {
      this.energy = Math.min(1, this.energy + (im.kind === "land" ? 0.12 : 0.05) * im.s);
      if (im.kind !== "land") continue;
      const size = this.size(rt), o = 4 * this.ripAt; this.ripAt = (this.ripAt + 1) % MAX_LANDINGS;
      this.rip.set([im.x * size, (1 - im.y) * size, 0, Math.min(1, im.s)], o);
    }
  }
  /** The tray's height in die edges. Without a 3D table it is the height the dice row usually has. */
  private size(rt: Rt) { const t = this.claim?.table(), h = rt.canvas.clientHeight; return t && h > 1 ? h / Math.max(1, t.view().size) : 4.35; }

  private gather(rt: Rt, H: number) {
    const t = this.claim?.table(); this.n = 0;
    this.claim?.setDepth(H);
    if (!t) return;
    // the table looks straight down on the dice's upper faces: the floor lies one edge deeper and is seen a little smaller, about the point under the camera
    const v = t.view(), host = t.host, tray = rt.canvas.parentElement!, k = v.distance / (v.distance + 1);
    if (this.stale || t !== this.seen) { this.seen = t; const a = host.getBoundingClientRect(), b = tray.getBoundingClientRect(); this.offset = host === tray ? { x: 0, z: 0 } : { x: (b.left - a.left) / v.size, z: (b.top - a.top) / v.size }; }
    t.each((_, p) => {
      if (this.n >= MAX_DICE || p.z > this.offset.z + H + 0.2) return;
      const i = this.n++, [x, y, z, w] = p.quat, E = 0.46 * k;
      this.die.set([v.cx + (p.x - v.cx) * k - this.offset.x, v.cz + (p.z - v.cz) * k - this.offset.z, Math.max(0, p.y - 0.5), 1], i * 4);
      // the die's three half edges, turned with it and seen from above: its outline at any angle
      this.axA.set([E * (1 - 2 * (y * y + z * z)), E * 2 * (x * z - w * y), E * 2 * (x * y - w * z), E * 2 * (y * z + w * x)], i * 4);
      this.axB.set([E * 2 * (x * z + w * y), E * (1 - 2 * (x * x + y * y))], i * 2);
    });
  }

  private targets(rt: Rt, k: number) {
    const w = Math.max(8, Math.round(rt.w * k)), h = Math.max(8, Math.round(rt.h * k));
    if (this.plate && this.plate.w === w && this.plate.h === h) return;
    this.freeTargets(rt.gl);
    this.plate = makeTarget(rt.gl, w, h);
    this.bloom = [4, 8, 16].map((d) => makeTarget(rt.gl, Math.max(2, Math.floor(rt.w / d)), Math.max(2, Math.floor(rt.h / d))));
    courtStats.targetBytes = [this.plate, ...this.bloom].reduce((s, t) => s + t.w * t.h * 8, 0);
    this.stale = true;
  }
  private freeTargets(gl: GL) { if (this.plate) freeTarget(gl, this.plate); this.bloom.forEach((b) => freeTarget(gl, b)); this.plate = null; this.bloom = []; }

  /** Four random numbers for each spark. */
  private points(gl: GL) {
    if (!this.seeds) {
      const a = new Float32Array(SPARKS * 4), vao = gl.createVertexArray()!, buf = gl.createBuffer()!; let s = 7;
      for (let i = 0; i < a.length; i++) a[i] = (s = (s * 16807) % 2147483647) / 2147483647;
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
      this.seeds = { vao, buf };
    }
    return this.seeds.vao;
  }
  /** Lv.3: what flies off a landing, and the shower of a big hand. */
  private sparks(rt: Rt, H: number, c: Court, crop: readonly number[]) {
    const gl = rt.gl, b = this.big, q = Math.max(0.4, rt.q.particles), shower = b.active && b.kind > 2 && b.age < 4;
    if (!shower && !this.landed()) return;
    this.fly ??= new Prog(gl, flyVs(this.theme), flyFs(this.theme), `court.fly.${this.theme}`);
    const P = this.fly.use().v2("uSize", H * rt.A, H).f("uPx", rt.h / H);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.points(gl));
    for (let i = 0; i < MAX_LANDINGS; i++) {
      const [x, y, age, s] = this.rip.subarray(i * 4, i * 4 + 4);
      if (age > 1) continue;
      P.v2("uFrom", x, y).f("uAge", age).f("uKind", 0).f("uPow", 0.6 + 0.6 * s).f("uRing", 0.35); gl.drawArrays(gl.POINTS, i * 14, Math.round(14 * q));
    }
    if (shower) {
      const at = project(c.view, [0, 0, c.consts.EZ as number]), x = ((at[0] - crop[2]) / crop[0]) * H * rt.A, y = (1 - (at[1] - crop[3]) / crop[1]) * H;
      P.v2("uFrom", x, y).f("uAge", b.age).f("uKind", 1).f("uPow", b.kind > 4 ? 1.25 : 0.8).f("uRing", this.theme === "hell" ? 1.4 : 0.4); gl.drawArrays(gl.POINTS, 0, Math.round((b.kind > 4 ? SPARKS : SPARKS * 0.4) * q));
    }
    gl.bindVertexArray(null); gl.disable(gl.BLEND);
  }
  /** The landings as the shader wants them: place, age and what is left of the light (0 = nothing to draw). */
  private fading() {
    this.spots.set(this.rip);
    for (let i = 3; i < this.spots.length; i += 4) { const t = this.rip[i - 1]; this.spots[i] = t > 2.5 ? 0 : this.rip[i] * Math.min(1, t / 0.06) * Math.exp(-2.3 * t); }
    return this.spots;
  }
  private landed() { for (let i = 0; i < MAX_LANDINGS; i++) if (this.rip[i * 4 + 2] < 1) return true; return false; }

  /** Draws the place and its bloom. */
  private paint(rt: Rt, l: Look) {
    const gl = rt.gl, c = COURTS[this.theme][l.shape], v = c.view, crop = cropOf(rt.A, v), P = l.plate.use(), big = Math.min(1, this.big.age * 4) * Math.min(1, this.big.k * 2) * (this.big.kind > 2 ? 0.7 : 0.35), e = Math.min(1, this.energy + big);
    const camera = (p: Prog) => p.v4("uCrop", ...crop).v3("uCam", ...v.cam).v3("uRight", ...v.right).v3("uUp", ...v.up).v3("uFwdV", ...v.fwd).f("uT", rt.t).f("uE", e);
    let unit = 0;
    for (const [name, t] of l.pics!.tex) P.tex(name, unit++, t);
    camera(P).f("uBig", big);
    if (c.wings) {
      const at: number[] = [], fwd: number[] = [], inv: number[] = [];
      for (const { at: [x, y, z] } of c.wings) { const o = project(v, [x, y, z]), i = project(v, [x + 1, y, z]), j = project(v, [x, y, z + 1]), a = i[0] - o[0], b = i[1] - o[1], cc = j[0] - o[0], d = j[1] - o[1], q = a * d - b * cc; at.push(...o); fwd.push(a, b, cc, d); inv.push(d / q, -cc / q, -b / q, a / q); }
      gl.uniform2fv(P.u("uAt"), at); P.v4a("uFwd", new Float32Array(fwd)).v4a("uInv", new Float32Array(inv));
    }
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    runPass(rt, this.plate, P);
    if (l.ember) {
      camera(l.ember.use()).f("uPx", this.plate!.h / crop[1] / (v.depth * 50));
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(this.points(gl)); gl.drawArrays(gl.POINTS, 0, Math.round(70 * Math.max(0.5, rt.q.particles))); gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }
    let src = this.plate!;
    this.bloom.forEach((b, i) => { this.down.use().tex("uS", 0, src.tex).v2("uPx", 1.6 / src.w, 1.6 / src.h).f("uCut", i ? 0 : 2.2); runPass(rt, b, this.down); src = b; });
    this.at = rt.t; this.wait = 0; this.stale = false; courtStats.plates++;
  }

  draw(rt: Rt) {
    if (this.coming?.pics) { this.drop(this.look); this.look = this.coming; this.coming = null; this.stale = true; courtStats.bytes = this.look.pics!.bytes; }
    const l = this.look, gl = rt.gl;
    if (!l) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    const s = rt.level < 2 ? 3 : this.step(rt), H = this.size(rt);
    courtStats.step = s; courtStats.shape = l.shape; courtStats.frames++;
    this.gather(rt, H);
    courtStats.dice = this.n;
    this.targets(rt, rt.level < 2 ? 1 : SHARP[s]);
    if (this.stale || (rt.level > 1 && this.wait >= EVERY[s]) || (rt.level < 2 && this.at !== rt.t)) this.paint(rt, l);
    const c = COURTS[this.theme][l.shape], v = c.view, crop = cropOf(rt.A, v), lit = rt.level > 2 && this.big.active;
    const M = l.main.use(), aff = affinity.get();
    M.tex("uPlate", 0, this.plate!.tex).tex("uBloom", 1, this.bloom[2].tex).v2("uSize", H * rt.A, H).v4a("uDie", this.die).v4a("uAxA", this.axA).v4a("uRip", this.fading()).i("uN", this.n).f("uT", rt.t)
      .v3("uBigA", lit ? this.big.kind : 0, this.big.age, this.big.k).v4("uCrop", ...crop).v3("uCam", ...v.cam).v3("uRight", ...v.right).v3("uUp", ...v.up).v3("uFwdV", ...v.fwd)
      .f("uAff", rt.level > 2 ? aff : 0).f("uHeat", aff ? 0.3 : this.theme === "hell" ? 0.12 : 0).f("uLift", s === 3 ? 1 + this.energy * 0.5 + this.big.k * 0.4 : 1);
    gl.uniform2fv(M.u("uAxB"), this.axB);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, rt.w, rt.h); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    drawFullscreen(gl, rt.vao);
    if (rt.level > 2) this.sparks(rt, H, c, crop);
  }

  dispose() {
    this.gone = true;
    this.claim?.release(); this.offAff?.();
    this.drop(this.look); this.drop(this.coming); this.look = this.coming = null;
    this.down?.dispose(); this.fly?.dispose();
    if (this.gl) { this.freeTargets(this.gl); if (this.seeds) { this.gl.deleteVertexArray(this.seeds.vao); this.gl.deleteBuffer(this.seeds.buf); this.seeds = null; } }
  }
}
