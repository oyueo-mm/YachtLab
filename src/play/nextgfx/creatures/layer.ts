import { Prog, type GL } from "../gl";
import type { Rt } from "../core";
import { ActorSim, type DieNow, type Env } from "../artpack/actors";
import type { ActorDef } from "../artpack/manifest";
import * as V2 from "./paint";
import * as V1 from "./paint1";
import { creatureVariant, type CreatureVariant } from "./variant";

const SPECIES = V2.SPECIES;   // ids, sizes and frame counts are the same in both variants (v1 is the same set, painted the first way)

/**
 * NATURE-CREATURES-1: the living layer of a nature board. The board's own shader paints the world; this layer adds what lives in it: creatures with painted
 * bodies (./paint) that move along curved paths (the artpack ActorSim: arc-length parameterised cubic paths, speed that changes along the way, a heading that
 * turns smoothly, depth that sets size, opacity and speed, groups with their own spacing, hops, flutter), and plants that sway.
 * Lv.1: plants only, still. Lv.2: the creatures arrive and the plants sway. Lv.3: more of them, and the dice scare creatures away and push plants over.
 * Presentation only: no dice values, no physics, no scores.
 */
export type PlantDef = { id: string; image: string; /** Centre x and base y in tray uv. */ x: number; y: number; /** Width in tray uv. */ w: number; sway: number; speed: number; phase: number };
export type CreatureSet = {
  seed: string;
  /** Fog colour (0..1) and how much of it the farthest creatures take. */
  fog?: { color: [number, number, number]; amount: number };
  /** Multiplies the creatures' colours (the board's light). */
  tint?: [number, number, number];
  /** Multiplies the time between appearances (smaller = busier). */
  rate?: number;
  /** Uniform size factor for every creature of the set (BOARD-TUNING-1: ocean 0.82); relative sizes between species stay as they are. */
  scale?: number;
  actors: ActorDef[];
  plants?: PlantDef[];
};

const VS = `#version 300 es
precision highp float;
uniform vec2 uCenter, uSize, uPivot, uOff; uniform float uRot, uA; uniform vec4 uRect;
out vec2 vT; out vec2 vQ;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vQ = q;
  vec2 w = (q - uPivot) * uSize; w.x *= uA;
  float c = cos(uRot), s = sin(uRot);
  w = vec2(c * w.x - s * w.y, s * w.x + c * w.y);
  vec2 pos = uCenter + vec2(w.x / uA, w.y) + uOff;
  gl_Position = vec4(pos * 2. - 1., 0., 1.);
  vT = uRect.xy + q * uRect.zw;
}`;
const FS = `#version 300 es
precision highp float;
in vec2 vT; in vec2 vQ; out vec4 o;
uniform sampler2D uTex; uniform float uMode, uOpacity, uLod, uBendU, uBendPh, uFogAmt; uniform vec2 uPivot; uniform vec3 uFog, uTint;
void main(){
  float h = clamp((vQ.y - uPivot.y) / max(.05, 1. - uPivot.y), 0., 1.);
  vec2 uv = vec2(vT.x - uBendU * h * h * sin(uBendPh - h * 1.8), vT.y);
  if (uMode < .5) {
    vec4 t = texture(uTex, uv, uLod);
    t.rgb *= uTint;
    t.rgb = mix(t.rgb, uFog * t.a, uFogAmt);
    o = t * uOpacity;
  } else o = vec4(0., 0., 0., textureLod(uTex, uv, uLod + 1.2).a * uOpacity);
}`;

const sheets = new Map<string, HTMLCanvasElement>();
/** Paint timing of this page (ms and count), for the lab and the load check. */
export const paintStats = { ms: 0, sheets: 0, pixels: 0 };
export function sheetOf(id: string, v: CreatureVariant = creatureVariant()): HTMLCanvasElement | null {
  const key = v + ":" + id;
  let s = sheets.get(key);
  if (!s) {
    const lib = v === 1 ? V1 : V2, sp = lib.SPECIES[id];
    if (!sp || typeof document === "undefined") return null;
    const t0 = performance.now();
    s = lib.paintSheet(sp, (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; });
    paintStats.ms += performance.now() - t0; paintStats.sheets++; paintStats.pixels += s.width * s.height;
    sheets.set(key, s);
  }
  return s;
}
function upload(gl: GL, cv: HTMLCanvasElement): WebGLTexture {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

/**
 * The actors of a set that show at `level`, sized for a tray of aspect `A`: sizes in the sets are tray widths for a 2.4:1 tray (times a 1.55 boost: they read small on the board), so a creature keeps about the
 * same height on a squarer tray (a phone) instead of growing with it.
 */
/** The sets' `every` is for a calm board; the layer shows creatures this much more often (a board must never look empty). */
const EVERY = 0.7;

/** Creatures of `draws` that a player can see: inside the tray, at least 12 px wide, not faded out. */
export function visibleCount(draws: { x: number; y: number; w: number; opacity: number }[], A: number, trayPx = 800, minPx = 12): number {
  return draws.filter((a) => a.x > 0 && a.x < A && a.y > 0 && a.y < 1 && a.opacity > 0.35 && a.w * trayPx >= minPx).length;
}

/**
 * Lv.1 is a still picture that already has its creatures in it: the Lv.2 cast, run ahead until several are on the board, then frozen. The same seed and tray
 * give the same picture every time.
 */
export function buildStill(set: CreatureSet, A: number, aspect: (id: string) => number, has: (image: string) => boolean = () => true): ActorSim {
  const env: Env = { A, kx: 1, ky: 1, artAspect: A };
  const sim = new ActorSim(creatureDefs(set, 2, A, has), aspect, set.seed + "#still", 1);
  for (let t = 0; t < 300; t += 0.25) {
    sim.advance(0.25, env);
    if (t >= 12 && visibleCount(sim.draw(env), A, 800, 56) >= 4) break;
  }
  return sim;
}

export function creatureDefs(set: CreatureSet, level: number, A: number, has: (image: string) => boolean = () => true): ActorDef[] {
  const k = Math.max(0.6, Math.min(1.5, 2.4 / A)) * 1.55 * (set.scale ?? 1);
  return set.actors
    .filter((d) => (d.minLevel ?? 2) <= level && has(d.image) && SPECIES[d.image])
    .map((d) => { const sp = SPECIES[d.image]; return { ...d, size: d.size * k, scaleByDepth: d.scaleByDepth ?? [0.78, 1], opacityByDepth: d.opacityByDepth ?? [0.88, 1], every: [d.every[0] * EVERY * (set.rate ?? 1), d.every[1] * EVERY * (set.rate ?? 1)] as [number, number], delay: Math.min(d.delay ?? 2, 2), sheet: { cols: sp.frames, rows: 1, frames: sp.frames, fps: d.sheet?.fps ?? 10 } }; });
}

type Plant = { def: PlantDef; lean: number };

/**
 * NATURE-CREATURES-3: another way of drawing the living layer (./live: lit bodies instead of pictures). The lab registers it when it loads, so the game's own
 * bundle does not carry it; without it variant 3 falls back to the second pass.
 */
export interface LiveCreatures { init(rt: Rt): void; update(rt: Rt, dt: number): void; draw(rt: Rt): void; draws(A: number): { x: number; y: number; w: number; opacity: number }[]; dispose(): void }
let liveFactory: ((seed: string) => LiveCreatures) | null = null;
export const registerLiveCreatures = (f: typeof liveFactory) => { liveFactory = f; };

/** Build-time fallback floors (scripts/perf/build-dice-stills.mjs) are drawn without the living layer: the Canvas2D fallback paints its own creatures over them. */
export const creatureLayerSwitch = { off: false };

export class CreatureLayer {
  private prog: Prog | null = null;
  private tex = new Map<string, WebGLTexture>();
  private aspect = new Map<string, number>();
  private sim: ActorSim | null = null;
  private simLevel = 0;
  private plants: Plant[] = [];
  private clock = 0;
  private gl: GL | null = null;
  private live: LiveCreatures | null = null;
  /** The set in force when the board was built: sheets are painted later, and the lab can hold two boards with different sets at once. */
  private variant = creatureVariant();
  /** `bodies`: the scene brings the lit bodies itself (the 3D places); otherwise the variant in force decides. */
  constructor(private set: CreatureSet, private bodies: ((seed: string) => LiveCreatures) | null = null) {}

  init(rt: Rt) {
    const gl = rt.gl;
    this.gl = gl;
    const make = this.bodies ?? (this.variant === 3 ? liveFactory : null);
    if (make) { this.live = make(this.set.seed); this.live.init(rt); return; }
    this.prog = new Prog(gl, VS, FS, "creatures.sprite");
    // plants are on the board from Lv.1; each creature's sheet is painted and uploaded when its level is first shown (a Lv.1 board paints nothing else)
    for (const p of this.set.plants ?? []) this.ensure(p.image);
    this.plants = (this.set.plants ?? []).map((def) => ({ def, lean: 0 }));
  }

  private ensure(id: string): boolean {
    if (this.tex.has(id)) return true;
    const gl = this.gl, cv = gl && sheetOf(id, this.variant);
    if (!gl || !cv) return false;
    this.tex.set(id, upload(gl, cv));
    this.aspect.set(id, SPECIES[id].w / SPECIES[id].h);
    return true;
  }

  private env(rt: Rt): Env { return { A: rt.A, kx: 1, ky: 1, artAspect: rt.A }; }

  private defsFor(level: number, A: number): ActorDef[] {
    return creatureDefs(this.set, level, A, (id) => this.ensure(id));
  }

  private still: ActorSim | null = null;
  private stillA = 0;
  private track = { t: 0, vis: 0, gap: 0, maxGap: 0, now: 0 };

  update(rt: Rt, dt: number) {
    if (this.live) { this.live.update(rt, dt); this.publish(rt, this.live.draws(rt.A), rt.level < 2 ? 0 : dt); return; }
    if (!this.prog) return;
    if (rt.level < 2) {
      if (!this.still || Math.abs(this.stillA - rt.A) > 0.03) {
        this.stillA = rt.A;
        this.still = buildStill(this.set, rt.A, (id) => this.aspect.get(id) ?? 1, (id) => this.ensure(id));
      }
      this.publish(rt, this.still.draw(this.env(rt)));
      return;
    }
    dt = Math.min(0.1, Math.max(0, dt));
    this.clock += dt;
    if (!this.sim || this.simLevel !== rt.level) {
      this.sim = new ActorSim(this.defsFor(rt.level, rt.A), (id) => this.aspect.get(id) ?? 1, this.set.seed + "#" + rt.level, Math.min(1, Math.max(0.6, rt.q.particles)));
      this.simLevel = rt.level;
      this.sim.warmup(30, this.env(rt));
      // a board is never empty when it is first seen
      for (let extra = 0; extra < 120 && visibleCount(this.sim.draw(this.env(rt)), rt.A, 800, 40) < 3; extra += 0.5) this.sim.advance(0.1, this.env(rt));
      this.track = { t: 0, vis: 0, gap: 0, maxGap: 0, now: 0 };
    }
    const dice: DieNow[] = [];
    if (rt.level >= 3) for (const d of rt.input.dice.values()) dice.push({ x: d.x, y: d.y, vx: d.vx, vy: d.vy, resting: d.resting });
    this.sim.advance(dt, this.env(rt), dice, rt.level >= 3);
    this.publish(rt, this.sim.draw(this.env(rt)), dt);
    // plants lean away from dice (Lv.3) and spring back
    for (const p of this.plants) {
      let target = 0;
      if (rt.level >= 3) for (const d of dice) {
        const dx = p.def.x * rt.A - d.x, dy = p.def.y + p.def.w * 0.5 - d.y, dist = Math.hypot(dx, dy);
        if (dist < 0.38) target += Math.sign(dx || 1) * (1 - dist / 0.38) * (d.resting ? 0.6 : 1.4);
      }
      p.lean += (Math.max(-1.6, Math.min(1.6, target)) - p.lean) * Math.min(1, dt * 3.5);
    }
  }

  /** What a player can see right now, for the lab and for the live check (`window.__yachtlabCreatures`): visible count, share of time with at least one, longest stretch with none. */
  private publish(rt: Rt, draws: { x: number; y: number; w: number; opacity: number }[], dt = 0) {
    const n = visibleCount(draws, rt.A, rt.canvas.clientWidth || rt.w), k = this.track;
    k.now = n;
    if (dt > 0) { k.t += dt; if (n > 0) { k.vis += dt; k.gap = 0; } else { k.gap += dt; k.maxGap = Math.max(k.maxGap, k.gap); } }
    if (typeof window !== "undefined") (window as unknown as { __yachtlabCreatures?: unknown }).__yachtlabCreatures = { board: this.set.seed, level: rt.level, visibleNow: n, seconds: k.t, visibleRatio: k.t ? k.vis / k.t : n > 0 ? 1 : 0, maxAbsent: k.maxGap, canvasPx: rt.canvas.clientWidth };
  }

  draw(rt: Rt) {
    if (this.live) { if (!creatureLayerSwitch.off) this.live.draw(rt); return; }
    const P = this.prog;
    if (!P || creatureLayerSwitch.off) return;
    const gl = rt.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const fog = this.set.fog, tint = this.set.tint ?? [1, 1, 1];
    P.use().f("uA", rt.A).v3("uTint", tint[0], tint[1], tint[2]).v3("uFog", fog?.color[0] ?? 0, fog?.color[1] ?? 0, fog?.color[2] ?? 0).f("uFogAmt", 0)
      .v2("uOff", 0, 0).f("uBendU", 0).f("uBendPh", 0).f("uLod", 0);
    const quad = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const t = rt.level >= 2 ? this.clock : 0;
    // plants: static at Lv.1, swaying from Lv.2
    for (const p of this.plants) {
      const tex = this.tex.get(p.def.image);
      if (!tex) continue;
      const sp = SPECIES[p.def.image], h = (p.def.w * rt.A * sp.h) / sp.w;
      const sway = rt.level >= 2 ? p.def.sway * (Math.sin(t * p.def.speed + p.def.phase) * 0.75 + Math.sin(t * p.def.speed * 0.53 + p.def.phase * 2.1) * 0.35) : 0;
      P.v2("uCenter", p.def.x, p.def.y).v2("uSize", p.def.w, h).v2("uPivot", 0.5, 0).f("uRot", 0).v4("uRect", 0, 0, 1, 1)
        .f("uBendU", sway + p.lean * 0.1).f("uBendPh", 0.6).f("uMode", 0).f("uOpacity", 1).f("uFogAmt", fog ? fog.amount * 0.85 : 0).tex("uTex", 0, tex);
      quad();
    }
    const live = rt.level >= 2 ? this.sim : this.still;
    if (live) {
      P.f("uBendU", 0).f("uBendPh", 0).v2("uPivot", 0.5, 0.5).f("uRot", 0);
      for (const a of live.draw(this.env(rt))) {
        const tex = this.tex.get(a.def.image);
        if (!tex) continue;
        const frames = a.def.sheet!.frames;
        const rect: [number, number, number, number] = [a.frame / frames, 0, 1 / frames, 1];
        const lod = (1 - a.depth) * 0.9;
        P.v2("uCenter", a.x / rt.A, a.y).v2("uSize", a.w * a.flip, a.h).f("uRot", a.rot).v4("uRect", ...rect).f("uLod", lod);
        const sh = a.def.shadow;
        if (sh) {
          P.v2("uOff", sh.dx * a.w, -sh.dy * a.w * rt.A).f("uMode", 1).f("uOpacity", sh.opacity * a.opacity).tex("uTex", 0, tex);
          quad();
        }
        P.v2("uOff", 0, 0).f("uMode", 0).f("uOpacity", a.opacity).f("uFogAmt", fog ? fog.amount * (1 - a.depth) : 0).tex("uTex", 0, tex);
        quad();
      }
    }
    gl.disable(gl.BLEND);
  }

  stats() { return this.sim ? this.sim.stats() : null; }

  dispose() {
    const gl = this.gl;
    this.live?.dispose();
    this.live = null;
    this.prog?.dispose();
    this.prog = null;
    if (gl) for (const t of this.tex.values()) gl.deleteTexture(t);
    this.tex.clear();
    this.sim = null;
    this.still = null;
  }
}
