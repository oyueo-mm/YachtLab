import { ActorSim, type Env } from "../artpack/actors";
import { SPECIES } from "./paint";
import { buildStill, creatureDefs, sheetOf, type CreatureSet } from "./layer";
import { CREATURE_SETS } from "./sets";

/**
 * NATURE-CREATURES-1: the same creatures on a Canvas2D tray, for the devices that cannot run the WebGL2 board (a software renderer, no WebGL2, a shader error, a
 * lost context): the board's Canvas2D scene keeps drawing the world and this adds the creatures on top, from the same sets, painted sheets and simulation.
 * Lv.1 is the same still picture, Lv.2 and Lv.3 move. No dice avoidance here (the Canvas2D scene does not see the dice).
 */
export class CanvasCreatures {
  private sim: ActorSim | null = null;
  private simLevel = 0;
  private still: ActorSim | null = null;
  private w = 1;
  private h = 1;
  private A = 1.6;
  private clock = 0;
  private set: CreatureSet;
  constructor(key: string) { this.set = CREATURE_SETS[key]; }

  layout(w: number, h: number) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    const A = this.w / this.h;
    if (Math.abs(A - this.A) > 0.03) { this.A = A; this.sim = null; this.still = null; }
  }
  private env(): Env { return { A: this.A, kx: 1, ky: 1, artAspect: this.A }; }
  private aspect = (id: string) => (SPECIES[id] ? SPECIES[id].w / SPECIES[id].h : 1);

  /** Draws the plants and creatures of `level` into `g` (tray px, y down). `dt` in seconds. */
  paint(g: CanvasRenderingContext2D, dt: number, level: number, particles = 1) {
    dt = Math.min(0.1, Math.max(0, dt));
    this.clock += dt;
    let sim: ActorSim;
    if (level < 2) {
      this.still ??= buildStill(this.set, this.A, this.aspect, (id) => !!sheetOf(id));
      sim = this.still;
    } else {
      if (!this.sim || this.simLevel !== level) {
        this.sim = new ActorSim(creatureDefs(this.set, level, this.A, (id) => !!sheetOf(id)), this.aspect, this.set.seed + "#" + level, Math.min(1, Math.max(0.6, particles)));
        this.simLevel = level;
        this.sim.warmup(30, this.env());
      }
      sim = this.sim;
      sim.advance(dt, this.env());
    }
    const { w, h, A } = this;
    // plants: still at Lv.1, swaying from Lv.2 (the lean is a shear of the upper part, like the GL version's bend)
    for (const p of this.set.plants ?? []) {
      const sp = SPECIES[p.image], cv = sheetOf(p.image);
      if (!sp || !cv) continue;
      const pw = p.w * w, ph = pw * sp.h / sp.w;
      const sway = level >= 2 ? p.sway * (Math.sin(this.clock * p.speed + p.phase) * 0.75 + Math.sin(this.clock * p.speed * 0.53 + p.phase * 2.1) * 0.35) : 0;
      g.save();
      g.translate(p.x * w, (1 - p.y) * h);
      g.transform(1, 0, sway * 2.2, 1, 0, 0);
      g.drawImage(cv, 0, 0, cv.width, cv.height, -pw / 2, -ph, pw, ph);
      g.restore();
    }
    for (const a of sim.draw(this.env())) {
      const sp = SPECIES[a.def.image], cv = sheetOf(a.def.image);
      if (!sp || !cv) continue;
      const cx = (a.x / A) * w, cy = (1 - a.y) * h, dw = a.w * w, dh = a.h * h;
      if (cx < -dw || cx > w + dw || cy < -dh || cy > h + dh) continue;
      g.save();
      g.globalAlpha = a.opacity;
      g.translate(cx, cy);
      g.rotate(-a.rot);
      g.scale(a.flip, 1);
      const fw = cv.width / sp.frames;
      g.drawImage(cv, a.frame * fw, 0, fw, cv.height, -dw / 2, -dh / 2, dw, dh);
      g.restore();
    }
    g.globalAlpha = 1;
  }
}
