import { onFx, type FxEvent } from "../../fx-bus";
import { rectCache } from "../rect-cache";

/**
 * What the dice do on the table, as the next-generation boards need it. Read from the cosmetic event bus only
 * (presentation: never dice values, physics, scores or the AI). Positions are in the board's world space:
 * x in [0, A] (A = tray width / height), y in [0, 1] with y UP (GL convention; the bus is y down).
 *
 * The 3D table reports every die near the floor about 30 times a second (`trail`), plus impacts and landings. The 2.5D table
 * reports impacts and landings only; scenes then react to those alone, which is how the legacy boards behave.
 */
export type Die = { id: number; x: number; y: number; vx: number; vy: number; speed: number; seen: number; resting: boolean };
export type Impact = { x: number; y: number; s: number; kind: "impact" | "land" };
export type Big = "straight" | "full" | "small" | "bonus" | "yacht" | "win";

const STALE_MS = 220;
/** How long the table counts as busy after the dice were last heard from: a die settling, and the longest big moment. */
const BUSY_MS = 2500, BIG_MS = 6000;
const strengthOf = (impact?: number) => Math.max(0.25, Math.min(1.3, (impact ?? 7) / 14));

export class DiceInput {
  readonly dice = new Map<number, Die>();
  private impacts: Impact[] = [];
  private bigs: Big[] = [];
  /** Dice kept (held) since last taken: a plain count, the event carries no position. Only the art pack answers it. */
  private keeps = 0;
  /** Counts "roll" events; scenes that keep a mark under resting dice release it when this changes. */
  rolls = 0;
  /** True once the 3D table has sent a die path (the tray then drives scenes with movement, not just hits). */
  hasTrails = false;
  A = 1;
  /** Until this time (performance.now) a throw or a combination moment may be on screen. */
  busyUntil = 0;
  private rect: ReturnType<typeof rectCache> | null = null;
  private off: (() => void) | null = null;

  constructor(private tray: HTMLElement | null, private wake: () => void) {
    if (tray) this.rect = rectCache(tray);
    this.off = onFx((e) => this.on(e));
  }
  setAspect(a: number) { this.A = a; }

  private world(e: FxEvent) {
    if (!this.rect || e.x === undefined || e.y === undefined) return null;
    const r = this.rect.get();
    if (r.width < 1 || r.height < 1) return null;
    const u = (e.x - r.left) / r.width, v = (e.y - r.top) / r.height;
    if (u < -0.05 || u > 1.05 || v < -0.05 || v > 1.05) return null;
    return { x: u * this.A, y: 1 - v };
  }

  private busy(ms: number) { this.busyUntil = Math.max(this.busyUntil, performance.now() + ms); }

  private on(e: FxEvent) {
    switch (e.type) {
      case "roll":
        this.rolls++;
        this.busy(BUSY_MS);
        this.dice.clear();
        break;
      case "trail": {
        const p = this.world(e);
        if (!p || e.id === undefined) return;
        this.hasTrails = true;
        this.busy(BUSY_MS);
        const now = performance.now();
        const d = this.dice.get(e.id);
        if (!d) this.dice.set(e.id, { id: e.id, x: p.x, y: p.y, vx: 0, vy: 0, speed: 0, seen: now, resting: false });
        else {
          const dt = Math.max(0.008, (now - d.seen) / 1000);
          d.vx += ((p.x - d.x) / dt - d.vx) * 0.5;
          d.vy += ((p.y - d.y) / dt - d.vy) * 0.5;
          d.speed = Math.hypot(d.vx, d.vy);
          d.x = p.x; d.y = p.y; d.seen = now; d.resting = false;
        }
        break;
      }
      case "impact":
      case "land": {
        const p = this.world(e);
        if (!p) return;
        this.busy(BUSY_MS);
        const s = e.type === "land" ? Math.max(0.55, strengthOf(e.strength)) : strengthOf(e.strength);
        this.impacts.push({ x: p.x, y: p.y, s, kind: e.type });
        if (e.type === "land" && e.id !== undefined) {
          const d = this.dice.get(e.id);
          if (d) { d.x = p.x; d.y = p.y; d.vx = d.vy = d.speed = 0; d.resting = true; d.seen = performance.now(); }
          else this.dice.set(e.id, { id: e.id, x: p.x, y: p.y, vx: 0, vy: 0, speed: 0, seen: performance.now(), resting: true });
        }
        break;
      }
      case "hold":
        this.keeps++;
        this.busy(BUSY_MS);
        break;
      case "straight": case "full": case "small": case "bonus": case "yacht": case "win":
        this.bigs.push(e.type);
        this.busy(BIG_MS);
        break;
      default:
        return;
    }
    this.wake();
  }

  /** Marks dice that stopped reporting as resting (the 3D table sends nothing for a die that lies still). */
  update(now: number) {
    for (const d of this.dice.values()) if (!d.resting && now - d.seen > STALE_MS) { d.resting = true; d.vx = d.vy = d.speed = 0; }
  }
  takeImpacts() { const a = this.impacts; this.impacts = []; return a; }
  /** The impacts and big moments waiting, without consuming them (a scene that shares the layer with another reads, the last one takes). */
  peekImpacts(): readonly Impact[] { return this.impacts; }
  peekBigs(): readonly Big[] { return this.bigs; }
  peekKeeps() { return this.keeps; }
  takeKeeps() { const n = this.keeps; this.keeps = 0; return n; }
  takeBigs() { const a = this.bigs; this.bigs = []; return a; }
  clear() { this.impacts = []; this.bigs = []; this.keeps = 0; }
  dispose() {
    this.off?.();
    this.rect?.dispose();
  }
}
