import { startsLight } from "./start";
import { FULLSCREEN_VS, Pingpong, Prog, drawFullscreen, freeTarget, makeTarget, probeCaps, type GL, type Target } from "../../gl";
import type { NextScene, Rt } from "../../core";
import { MAX_SPLATS, Splats, gridSize, runPass } from "../../kit";
import { BigPulse } from "../big";
import { CreatureLayer } from "../../creatures/layer";
import { CREATURE_SETS } from "../../creatures/sets";
import { LiveLayer } from "../../creatures/live/layer";
import { LIGHT, TILT } from "../../creatures/live/shader";
import { VERTEX_BYTES, type Rgb } from "./build";
import type { Species } from "./plants";
import { Feast } from "./feast";
import { MARKED, MARK_FS, MARK_STEP_FS } from "./marks";
import { BEND_FS, BLUR_FS, DEPTH_FS, DEPTH_VS, GROUND_FS, LEAN_FS, MOTE_FS, MOTE_VS, PLANT_FS, PLANT_VS, REACH_FS, SEAT_FS, SEAT_VS, at } from "./shader";

/** One plant on the board: ground place in units (see unitFor, y up the ground), size, turn, tint. */
export type Plant = { sp: Species; x: number; y: number; z?: number; s: number; turn: number; seed: number; tint: Rgb; stiff?: number; /** 0 shut … 1 open */ open?: number };
export type World = {
  id: string; creatures?: keyof typeof CREATURE_SETS;
  plants: (w: number, h: number, density: number) => Plant[];
  ground: [Rgb, Rgb, Rgb]; sun: Rgb; sky: Rgb; bounce: Rgb; exposure: number; wind: number; /** how far colours are held back so that the dice lead, 0 … 1 */ calm?: number;
  /** 0 open field, 1 under trees, 2 deep water, 3 a clear lagoon, 4 beside lava, 5 on ice, 6 in sand, 7 a garden path, 9 on ice under the northern lights, 10 open space, 11 an ink painting, 12 a treasure hoard, 13 a laid table, 14 a knitted blanket at Christmas, 15 a quay in a storm, 16 felt and velvet, 17 wood, 18 leather, 19 marble, 20 gold, 21 silver, 22 bronze (see craft.ts), 23 a sea chart, 24 a circuit board, 25 a city at night, 26 a world of blocks, 27 raked sand (see worksglsl.ts) */
  place: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27; /** what grows on stone and bark */ grow: Rgb; motes: { n: number; c: Rgb; /** petals that turn as they fall, instead of points of light */ petals?: boolean };
};
/** Units (about 10 cm) per tray height: a wide, low tray shows a closer look, so that a flower keeps its size next to the dice. A strip (the still table of reduced motion) comes closer still, which keeps the number of plants level. */
export const unitFor = (A: number) => (6.4 - 1.2 * Math.max(0, Math.min(1, A - 1))) * Math.sqrt(Math.min(1, 3.2 / A));
/** Half a die's edge in tray heights, as the table draws it on a tray of this aspect. */
const halfDie = (A: number) => 0.065 + 0.0275 * Math.min(2.8, A);
const CT = Math.cos(TILT), ST = Math.sin(TILT);
/** The light the creatures have, on the ground plane (screen space with the viewer's lean taken out). */
const L: Rgb = [LIGHT[0], LIGHT[1] * CT - LIGHT[2] * ST, LIGHT[1] * ST + LIGHT[2] * CT];
/** Plants that would stand over one of the free spots, seen from the viewer's lean: a plant covers a strip from its foot upwards. */
export const outside = (p: Plant, unit: number, spots: [number, number, number][]) => {
  const x = p.x / unit, y = (p.y / unit) * CT, half = (0.38 * p.s) / unit, up = (0.45 * p.s) / unit;
  return spots.every(([sx, sy, r]) => Math.hypot(x - sx, sy - Math.max(y, Math.min(y + up, sy))) > r + half);
};
const TOP = 0.42, INST = 11;
type Batch = { sp: Species; vao: WebGLVertexArrayObject; vb: WebGLBuffer; ib: WebGLBuffer; inst: WebGLBuffer; data: Float32Array; n: number; idx: number; flowers: boolean; goal: Float32Array; tall: number };
/** For the lab's tools and tests: what is on the board, what it weighs, and which tier draws it. `force` holds a tier. */
export const worldStats = { force: "" as "" | "full" | "light", plants: 0, tris: 0, calls: 0, buildMs: 0, bytes: 0, light: false };

/**
 * NATURE-WORLD-1: a nature board as a place instead of a picture. Every blade, leaf and petal is geometry standing on the ground, seen from the same lean and lit
 * by the same sun as the creatures. Shadows and the shade inside the growth are worked out once per layout from the plants at rest and carried along by them as
 * they move, so a frame is a single pass over the plants.
 */
export class WorldScene implements NextScene {
  readonly id: string;
  private batches: Batch[] = [];
  private lean!: Pingpong;
  private up!: Prog; private pp!: Prog; private gp!: Prog; private dp!: Prog; private bp!: Prog; private rp!: Prog; private wp!: Prog; private mp!: Prog; private sp!: Prog; private seats = new Float32Array(24);
  /** What the dice leave on bare ground (see marks.ts); null where plants answer instead. */
  private mark: { field: Pingpong | null; step: Prog; draw: Prog; prints: Splats; live: number } | null = null;
  /** The light tier's picture and reach map; null while the plants themselves are drawn. */
  private flat: { pic: WebGLTexture; picFbo: WebGLFramebuffer; reach: Target } | null = null;
  private light = false; private slow = { last: 0, t: 0, n: 0, bad: 0 };
  private shadow: { tex: WebGLTexture; fbo: WebGLFramebuffer; size: [number, number] } | null = null;
  private sky: Target | null = null;
  private box: [number, number, number, number] = [0, 0, 1, 1];
  private key = ""; private lit = false;
  private kicks = new Splats(); private holds = new Splats(); private all = new Splats();
  private big = new BigPulse(); private gust = { x: -1, k: 0 };
  private feast!: Feast;
  private cr: CreatureLayer | null;
  constructor(private world: World) { this.id = world.id; this.cr = world.creatures ? new CreatureLayer(CREATURE_SETS[world.creatures], (seed) => new LiveLayer(seed)) : null; }

  init(rt: Rt) {
    const gl = rt.gl;
    this.up = new Prog(gl, FULLSCREEN_VS, LEAN_FS, "world.lean");
    this.pp = new Prog(gl, PLANT_VS, at(this.world.place, PLANT_FS), "world.plant");
    this.gp = new Prog(gl, FULLSCREEN_VS, at(this.world.place, GROUND_FS), "world.ground");
    this.dp = new Prog(gl, DEPTH_VS, DEPTH_FS, "world.depth");
    this.bp = new Prog(gl, FULLSCREEN_VS, BLUR_FS, "world.blur");
    this.rp = new Prog(gl, PLANT_VS, REACH_FS, "world.reach");
    this.wp = new Prog(gl, FULLSCREEN_VS, at(this.world.place, BEND_FS), "world.bend");
    this.mp = new Prog(gl, at(this.world.place, MOTE_VS), at(this.world.place, MOTE_FS), "world.mote");
    this.sp = new Prog(gl, SEAT_VS, SEAT_FS, "world.seat");
    if (MARKED.has(this.world.place)) this.mark = { field: null, step: new Prog(gl, FULLSCREEN_VS, MARK_STEP_FS, "world.markstep"), draw: new Prog(gl, FULLSCREEN_VS, at(this.world.place, MARK_FS), "world.mark"), prints: new Splats(), live: 0 };
    this.feast = new Feast(rt, FULLSCREEN_VS, this.world.id);
    this.cr?.init(rt);
  }

  resize(rt: Rt) {
    const { w, h } = gridSize(rt);
    this.lean?.dispose();
    this.lean = new Pingpong(rt.gl, w, h);
    if (this.mark) { this.mark.field?.dispose(); this.mark.field = new Pingpong(rt.gl, w, h); this.mark.field.clear(); this.mark.live = 0; }
    // a made thing (cloth, wood, metal) has nothing that bends: one careful picture of it is the whole of it, on every device
    this.light = worldStats.force ? worldStats.force === "light" : this.world.place >= 16 || this.light || rt.q.blades < 0.5 || startsLight() || probeCaps().software;
    this.unflat(rt.gl);
    // a tray that is still being laid out can be a few pixels high: a field for that shape would be a hundred thousand plants nobody sees
    if (rt.h < 24 || rt.w < 24) { this.cut(rt.gl); this.key = ""; return; }
    // a drawn picture costs the same however full the field is: a lower quality there keeps the plants that stand, so a throw never waits for a new field
    const key = this.light && this.key.startsWith(`${rt.A.toFixed(2)}|`) ? this.key : `${rt.A.toFixed(2)}|${this.density(rt)}`;
    if (key !== this.key) { this.key = key; this.grow(rt); }
    else for (const b of this.batches) this.rest(rt.gl, b);
  }

  /** The light tier draws the plants only once, so it can afford a full field. */
  private density(rt: Rt) { return Math.max(0.65, rt.q.blades); }
  /** Builds the meshes and stands the plants up. */
  private grow(rt: Rt) {
    const gl = rt.gl, t0 = performance.now();
    this.cut(gl);
    const q = this.density(rt), UNIT = unitFor(rt.A), spots = rt.clear?.(), all = this.world.plants(rt.A * UNIT, UNIT / CT, q), plants = spots?.length ? all.filter((p) => p.s < 0.1 || outside(p, UNIT, spots)) : all, detail = Math.max(0.45, q), groups = new Map<string, { sp: Species; form: number; list: Plant[] }>();
    for (const p of plants) { const form = Math.floor(p.seed * 97) % p.sp.forms, k = p.sp.id + form; const g = groups.get(k); if (g) g.list.push(p); else groups.set(k, { sp: p.sp, form, list: [p] }); }
    worldStats.plants = plants.length; worldStats.tris = 0; worldStats.bytes = 0;
    for (const { sp, form, list } of groups.values()) {
      const m = sp.make(form * 131 + sp.id.length * 17 + 5, detail), { data, idx } = m.pack();
      const inst = new Float32Array(list.length * INST), goal = new Float32Array(list.length);
      // near rows first: what they cover is never shaded
      list.sort((a, b) => a.y - b.y).forEach((p, i) => { inst.set([p.x / UNIT, (p.y / UNIT), (p.z ?? 0) / UNIT, p.s / UNIT, p.turn, p.open ?? 1, p.seed, p.stiff ?? 0, ...p.tint], i * INST); goal[i] = p.open ?? 1; });
      const vb = gl.createBuffer()!, ib = gl.createBuffer()!, ob = gl.createBuffer()!, vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VERTEX_BYTES, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, VERTEX_BYTES, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, VERTEX_BYTES, 16);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, VERTEX_BYTES, 20);
      gl.bindBuffer(gl.ARRAY_BUFFER, ob); gl.bufferData(gl.ARRAY_BUFFER, inst, gl.DYNAMIC_DRAW);
      [[4, 4, 0], [5, 4, 16], [6, 3, 32]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, INST * 4, o); gl.vertexAttribDivisor(l, 1); });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      this.batches.push({ sp, vao, vb, ib, inst: ob, data: inst, n: list.length, idx: idx.length, flowers: sp.head !== undefined, goal, tall: m.tall });
      worldStats.tris += (idx.length / 3) * list.length; worldStats.bytes += data.byteLength + idx.byteLength + inst.byteLength;
    }
    // tall plants in front of low ones: the turf behind a flower costs nothing
    this.batches.sort((a, b) => b.tall - a.tall);
    this.lit = false;
    worldStats.buildMs = performance.now() - t0;
  }
  private rest(gl: GL, b: Batch) {
    if (!b.flowers) return;
    for (let i = 0; i < b.n; i++) b.data[i * INST + 5] = b.goal[i];
    gl.bindBuffer(gl.ARRAY_BUFFER, b.inst); gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data);
  }
  private cut(gl: GL) { for (const b of this.batches) { gl.deleteVertexArray(b.vao); for (const x of [b.vb, b.ib, b.inst]) gl.deleteBuffer(x); } this.batches = []; }

  private each(P: Prog) {
    const gl = this.up && (P as unknown as { gl: GL }).gl;
    worldStats.calls = 0;
    for (const b of this.batches) { P.f("uHead", b.sp.head ?? 0).f("uTall", b.tall); gl.bindVertexArray(b.vao); gl.drawElementsInstanced(gl.TRIANGLES, b.idx, gl.UNSIGNED_SHORT, 0, b.n); worldStats.calls++; }
    gl.bindVertexArray(null);
  }

  /** The sun's shadows and the depth of the growth, from the plants at rest. */
  private sunrise(rt: Rt) {
    const gl = rt.gl, m = 0.35, W = rt.A + 2 * m, H = 1 / CT + 2 * m, px = rt.q.blades < 0.5 ? 900 : 1500;
    this.box = [-m, -m, W, H];
    const size: [number, number] = [Math.min(2048, Math.round(px * W / H)), px];
    if (this.shadow) { gl.deleteTexture(this.shadow.tex); gl.deleteFramebuffer(this.shadow.fbo); }
    const tex = gl.createTexture()!, fbo = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, size[0], size[1]);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    this.shadow = { tex, fbo, size };
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthFunc(gl.LESS); gl.clearDepth(1);
    const pass = (w: number, h: number, sx: number, sy: number) => { gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT); this.dp.use().v4("uBox", ...this.box).v2("uSun", sx, sy).f("uTopZ", TOP); this.each(this.dp); };
    pass(size[0], size[1], L[0] / L[2], L[1] / L[2]);
    // from above, small and blurred: how much growth stands over a point
    const sw = Math.round(160 * W / H), sh = 160, a = makeTarget(gl, sw, sh), b = makeTarget(gl, sw, sh), rb = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, a.fbo);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, sw, sh);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    pass(sw, sh, 0, 0);
    gl.disable(gl.DEPTH_TEST);
    this.bp.use().tex("uS", 0, a.tex).v2("uD", 1 / sw, 0); runPass(rt, b, this.bp);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null);
    this.bp.use().tex("uS", 0, b.tex).v2("uD", 0, 1 / sh); runPass(rt, a, this.bp);
    gl.bindFramebuffer(gl.FRAMEBUFFER, a.fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null);
    gl.deleteRenderbuffer(rb); freeTarget(gl, b); if (this.sky) freeTarget(gl, this.sky);
    this.sky = a; this.lit = true;
  }

  private gather(rt: Rt) {
    const input = rt.input;
    const print = this.mark?.prints;
    for (const im of input.takeImpacts()) { print?.add(im.x, im.y, 0.1 + 0.09 * im.s, Math.min(1, 0.45 + 0.6 * im.s)); this.kicks.add(im.x, im.y, 0.13 + 0.06 * im.s, (im.kind === "land" ? 1.7 : 1.1) * im.s, 1); this.wakeUp(im.x, im.y, 0.3, im.s); if (im.kind === "land") this.feast.land(im.x, im.y, im.s); }
    for (const d of input.dice.values()) {
      this.holds.add(d.x, d.y, 0.13, 0.95, 0);
      if (!d.resting && d.speed > 0.12) print?.add(d.x, d.y, 0.075, Math.min(0.75, 0.3 + d.speed * 0.3));
      if (!d.resting && d.speed > 0.12) this.kicks.add(d.x, d.y, 0.1, 0, 2, Math.max(-1.2, Math.min(1.2, d.vx * 0.2)), Math.max(-1.2, Math.min(1.2, d.vy * 0.2)));
    }
  }
  /** Flowers near a landing open. */
  private wakeUp(x: number, y: number, r: number, s: number) {
    for (const b of this.batches) if (b.flowers) for (let i = 0; i < b.n; i++) { const o = i * INST, d = Math.hypot(b.data[o] - x, b.data[o + 1] * CT - y + 0.08); if (d < r) b.goal[i] = Math.min(1, b.goal[i] + s * (1.2 - d / r)); }
  }

  update(rt: Rt, dt: number, n: number) {
    this.cr?.update(rt, dt);
    const bigs = rt.input.takeBigs();
    if (rt.level < 2) return;
    if (!this.light && !worldStats.force) this.watch();
    if (rt.level >= 3) {
      this.big.push(bigs);
      this.feast.hands(bigs);
      if (bigs.length) { this.gust = { x: -0.25, k: 1 }; if (bigs.some((b) => b === "yacht" || b === "win" || b === "full" || b === "bonus")) this.wakeUp(rt.A / 2, 0.5, 9, 1.2); }
      this.holds.clear(); this.gather(rt);
    } else { rt.input.clear(); this.holds.clear(); this.feast.clear(); }
    this.big.step(dt); this.feast.step(dt);
    if (this.gust.k > 0) { this.gust.x += (dt * (rt.A + 0.6)) / 1.8; if (this.gust.x > rt.A + 0.35) this.gust.k = 0; }
    for (let i = 0; i < n; i++) {
      this.all.clear();
      const take = (s: Splats) => { for (let k = 0; k < s.n && this.all.n < MAX_SPLATS; k++) { const o = k * 4; this.all.add(s.a[o], s.a[o + 1], s.a[o + 2], s.a[o + 3], s.b[o], s.b[o + 1], s.b[o + 2]); } };
      take(this.holds); if (i === 0) take(this.kicks);
      this.up.use().tex("uS", 0, this.lean.read.tex).v2("uTexel", 1 / this.lean.w, 1 / this.lean.h).f("uA", rt.A);
      this.all.upload(this.up);
      runPass(rt, this.lean.write, this.up);
      this.lean.swap();
    }
    if (n > 0) this.kicks.clear();
    const M = this.mark;
    if (M?.field && n > 0 && (M.prints.n || M.live > 0)) {        // nothing to do once the last mark has faded
      M.live = M.prints.n ? 14 : M.live - dt;
      M.step.use().tex("uS", 0, M.field.read.tex).v2("uTexel", 1 / M.field.w, 1 / M.field.h).f("uA", rt.A).f("uKeep", Math.pow(this.world.place === 4 ? 0.986 : 0.994, n));
      M.prints.upload(M.step); runPass(rt, M.field.write, M.step); M.field.swap(); M.prints.clear();
    }
    const k = 1 - Math.exp(-dt * 3.2), gl = rt.gl;
    for (const b of this.batches) if (b.flowers) {
      let moved = false;
      for (let i = 0; i < b.n; i++) { const o = i * INST + 5, d = b.goal[i] - b.data[o]; if (Math.abs(d) > 0.004) { b.data[o] += d * k; moved = true; } }
      if (moved) { gl.bindBuffer(gl.ARRAY_BUFFER, b.inst); gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data); }
    }
  }

  private cloud(rt: Rt) {
    // far lightning: two or three quick beats, seldom, and at once with the big moments
    const beat = (t: number) => (t < 0 || t > 0.9 ? 0 : Math.exp(-t * 9) + 0.7 * Math.exp(-Math.abs(t - 0.22) * 22)), far = this.world.place === 15 && rt.level > 1 ? 0.55 * beat((rt.t + 3) % 11.3) + 0.35 * beat((rt.t + 1) % 17.9) + 1.1 * this.big.k * beat(this.big.age) : 0;
    return far + 0.93 + 0.07 * Math.sin(rt.t * 0.23 + 1) + 0.18 * this.big.k * (this.big.kind > 2 ? 1 : 0); }
  private lights(P: Prog, rt: Rt, cloud: number, still: boolean) {
    const w = this.world;
    P.use().v3("uL", ...L).v3("uV", 0, -ST, CT).v3("uSunC", ...w.sun).v3("uSkyC", ...w.sky).v3("uGndC", ...w.bounce).v4("uBox", ...this.box).v2("uSun", L[0] / L[2], L[1] / L[2])
      .f("uTopZ", TOP).f("uSoft", rt.q.detail > 2 ? 1 : 0).f("uExp", w.exposure).f("uCalm", w.calm ?? 0).f("uA", rt.A).f("uCt", CT).f("uCloud", cloud).f("uT", rt.t).f("uStill", still ? 1 : 0).v3("uGrow", ...w.grow).tex("uShadow", 0, this.shadow!.tex).tex("uSky", 1, this.sky!.tex);
  }
  private wind(P: Prog, rt: Rt, k = 1) { return P.f("uSt", ST).f("uA", rt.A).f("uCt", CT).f("uT", rt.t).f("uWind", this.world.wind * k).f("uGx", this.gust.x).f("uGs", this.gust.k * k).tex("uLean", 2, this.lean.read.tex); }

  /** The whole place, plant by plant, into whatever is bound. `still` leaves the wind and the dice out. */
  private place(rt: Rt, still: boolean, cloud: number, W = rt.w, H = rt.h) {
    const gl = rt.gl, w = this.world;
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    this.lights(this.pp, rt, cloud, still);
    this.wind(this.pp, rt, still ? 0 : 1);
    this.each(this.pp);
    // the soil shows only where nothing grows: drawn last, behind everything
    gl.depthFunc(gl.LEQUAL); gl.depthRange(1, 1);
    this.lights(this.gp, rt, cloud, still);
    this.gp.v3("uG0", ...w.ground[0]).v3("uG1", ...w.ground[1]).v3("uG2", ...w.ground[2]);
    drawFullscreen(gl, rt.vao);
    gl.depthRange(0, 1); gl.depthFunc(gl.LESS); gl.disable(gl.DEPTH_TEST);
  }
  private unflat(gl: GL) { const f = this.flat; if (!f) return; gl.deleteTexture(f.pic); gl.deleteFramebuffer(f.picFbo); freeTarget(gl, f.reach); this.flat = null; }
  /** Draws the place once for the light tier. */
  private flatten(rt: Rt) {
    const gl = rt.gl, pic = gl.createTexture()!, picFbo = gl.createFramebuffer()!, fbo = gl.createFramebuffer()!, col = gl.createRenderbuffer()!, dep = gl.createRenderbuffer()!;
    // made things carry engraving finer than a pixel: their one picture is drawn at twice the size and averaged down, which costs nothing per frame
    const k = this.world.place >= 16 && rt.w * rt.h < 1.1e6 && rt.w < 2000 ? 2 : 1, W = rt.w * k, H = rt.h * k;
    gl.bindTexture(gl.TEXTURE_2D, pic); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, picFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pic, 0);
    const n = Math.min(k > 1 ? 2 : 4, gl.getParameter(gl.MAX_SAMPLES) as number);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.bindRenderbuffer(gl.RENDERBUFFER, col); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA8, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, col);
    gl.bindRenderbuffer(gl.RENDERBUFFER, dep); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dep);
    this.place(rt, true, 1, W, H);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, picFbo);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    // how far each point reaches: small and blurred, so that neighbours move together and nothing tears
    const h = 200, w = Math.round(h * rt.A), reach = makeTarget(gl, w, h), d2 = gl.createRenderbuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, reach.fbo);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d2); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d2);
    gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    this.wind(this.rp.use(), rt, 0); this.each(this.rp);
    gl.disable(gl.DEPTH_TEST);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null);
    const tmp = makeTarget(gl, w, h);
    this.bp.use().tex("uS", 0, reach.tex).v2("uD", 1 / w, 0); runPass(rt, tmp, this.bp);
    this.bp.use().tex("uS", 0, tmp.tex).v2("uD", 0, 1 / h); runPass(rt, reach, this.bp);
    freeTarget(gl, tmp);
    for (const b of [col, dep, d2]) gl.deleteRenderbuffer(b);
    gl.deleteFramebuffer(fbo);
    this.flat = { pic, picFbo, reach };
  }
  /**
   * Picks the tier by what the device really manages: a handful of very slow frames, or two poor seconds in a row (under about 36 frames a second), and the board
   * moves to the light tier for as long as it is open. Reads the page's own clock, because the frame time a scene is given is capped.
   */
  private watch() {
    const s = this.slow, now = performance.now(), d = now - s.last;
    s.last = now;
    if (d > 1500) { s.t = 0; s.n = 0; return; } // the tab was away
    s.t += d; s.n++;
    if (s.n >= 8 && s.t / s.n > 90) { this.light = true; return; }
    if (s.t < 2000) return;
    s.bad = s.t / s.n > 28 ? s.bad + 1 : 0; s.t = 0; s.n = 0;
    if (s.bad >= 2) this.light = true;
  }

  /** The dice darken the ground they touch; a die in flight hardly does. */
  private seat(rt: Rt) {
    if (rt.level < 2) return;
    const gl = rt.gl; let n = 0;
    for (const d of rt.input.dice.values()) { if (n >= 8) break; this.seats.set([d.x, d.y, d.resting ? 1 : Math.max(0.3, 0.9 - d.speed * 0.25)], n++ * 3); }
    if (!n) return;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
    this.sp.use().f("uFall", this.world.place === 25 ? 0.8 : this.world.place >= 5 || this.world.place === 3 ? 0.42 : 0.72).f("uSeat", this.world.place === 11 ? 0.52 : this.world.place === 25 ? 0.95 : 0.66).f("uRun", this.world.place === 11 ? 0.35 : 1.5).v3("uDark", ...(this.world.place === 4 || this.world.place === 6 ? [0.2, 0.12, 0.08] : this.world.place === 25 ? [0.03, 0.03, 0.06] : [0.1, 0.14, 0.2]) as Rgb).f("uA", rt.A).f("uR", rt.die ? rt.die / 2 : halfDie(rt.A)); gl.uniform3fv(this.sp.u("uDie"), this.seats);
    gl.bindVertexArray(rt.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }

  draw(rt: Rt) {
    const gl = rt.gl, cloud = this.cloud(rt);
    if (!this.batches.length) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0.03, 0.06, 0.04, 1); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    if (!this.lit) this.sunrise(rt);
    if (this.light && !this.flat) this.flatten(rt);
    worldStats.light = this.light;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (this.flat) { this.wind(this.wp.use(), rt).f("uCloud", cloud).f("uRefCloud", 1).f("uExp", this.world.exposure).f("uStill", 0).tex("uPic", 0, this.flat.pic).tex("uReach", 1, this.flat.reach.tex); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); runPass(rt, null, this.wp); }
    else this.place(rt, false, cloud);
    const M = this.mark;
    if (M?.field && M.live > 0) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.SRC_ALPHA);
      M.draw.use().tex("uS", 0, M.field.read.tex).v2("uTexel", 1 / M.field.w, 1 / M.field.h).f("uA", rt.A).f("uT", rt.t); drawFullscreen(gl, rt.vao);
      gl.disable(gl.BLEND);
    }
    this.feast.shine(rt, () => drawFullscreen(gl, rt.vao));
    this.seat(rt);
    this.cr?.draw(rt);
    const m = this.world.motes, count = this.world.place === 11 ? m.n : Math.round(m.n * rt.q.particles * Math.max(0.5, rt.A / 2));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, m.petals ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
    this.mp.use().f("uA", rt.A).f("uT", rt.t).f("uPx", rt.h / 520).v2("uRes", rt.w, rt.h).v3("uMote", ...m.c).tex("uLean", 0, this.lean.read.tex);
    gl.bindVertexArray(rt.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count); gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    if (rt.level >= 3) this.feast.draw(rt, halfDie(rt.A));
  }

  dispose() {
    this.feast?.dispose();
    this.cr?.dispose();
    this.lean?.dispose();
    for (const p of [this.up, this.pp, this.gp, this.dp, this.bp, this.rp, this.wp, this.mp, this.sp, this.mark?.step, this.mark?.draw]) p?.dispose();
    this.mark?.field?.dispose(); this.mark = null;
    const gl = this.up && (this.up as unknown as { gl: GL }).gl;
    if (!gl) return;
    this.cut(gl); this.unflat(gl);
    if (this.shadow) { gl.deleteTexture(this.shadow.tex); gl.deleteFramebuffer(this.shadow.fbo); this.shadow = null; }
    if (this.sky) { freeTarget(gl, this.sky); this.sky = null; }
  }
}
