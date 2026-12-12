import { describe, expect, it } from "vitest";
import { ART_PACK_FORMAT, parseManifest, shownAt, type ActorDef } from "../src/play/nextgfx/artpack/manifest";
import { ActorSim, measureActors, type Env } from "../src/play/nextgfx/artpack/actors";

const ok = () => ({ format: ART_PACK_FORMAT, id: "deep_sea.t", theme: "deep_sea", name: "t", license: "owner-generated, tool terms checked 2026-12-12", credit: "x", images: { base: "base.png", fish: "fish.png", ray: "ray.png" }, base: "base" });
const fish = (o: Partial<ActorDef> = {}): ActorDef => ({ id: "fish", image: "fish", size: 0.08, every: [4, 8], speed: [0.05, 0.1], maxConcurrent: 2, delay: 1, ...o });
const env: Env = { A: 1.8, kx: 1, ky: 1.2, artAspect: 1.6 };
const asp = () => 2;

/** ART-NEXT-GENERATION-1: the creatures of an art pack follow the manifest and can be measured without a browser. */
describe("art pack creatures", () => {
  it("plays the same sequence for the same seed and a different one for another seed", () => {
    const run = (seed: string) => { const s = new ActorSim([fish()], asp, seed); const out: number[] = []; for (let i = 0; i < 600; i++) { s.advance(0.05, env); if (i % 50 === 0) out.push(...s.draw(env).flatMap((d) => [d.x, d.y])); } return out; };
    expect(run("a")).toEqual(run("a"));
    expect(run("a")).not.toEqual(run("b"));
  });

  it("enters from outside the board, crosses it on a curve and leaves (no pacing, no teleport)", () => {
    const s = new ActorSim([fish({ every: [100, 100], delay: 0.1, path: { from: "left", curve: 0.8 }, speed: [0.12, 0.12] })], asp, "path");
    let prev: { x: number; y: number } | null = null, first: { x: number; y: number } | null = null, maxJump = 0, ys = new Set<number>(), seenInside = false, xs: number[] = [];
    for (let i = 0; i < 1500; i++) {
      s.advance(0.02, env);
      for (const d of s.draw(env)) {
        first ??= { x: d.x, y: d.y };
        if (prev) maxJump = Math.max(maxJump, Math.hypot(d.x - prev.x, d.y - prev.y));
        prev = { x: d.x, y: d.y };
        xs.push(d.x); ys.add(Math.round(d.y * 50));
        if (d.x > 0 && d.x < env.A) seenInside = true;
      }
    }
    expect(first!.x).toBeLessThan(0);
    expect(seenInside).toBe(true);
    expect(Math.max(...xs)).toBeGreaterThan(env.A);
    expect(maxJump).toBeLessThan(0.05);   // a continuous path, never a jump
    expect(ys.size).toBeGreaterThan(3);   // it does not swim along one straight line
    // it goes one way: x never turns back by more than a small wobble
    let back = 0; for (let i = 1; i < xs.length; i++) back = Math.max(back, xs[i - 1] - xs[i]);
    expect(back).toBeLessThan(0.03);
  });

  it("appears as often as its schedule says, and stays for a measurable time", () => {
    const st = measureActors([fish({ every: [5, 7], speed: [0.1, 0.12], maxConcurrent: 5 })], asp, "freq", env, 600, { warmup: 10 });
    const f = st.actors.fish;
    expect(f.spawns).toBeGreaterThan(70);   // 600 s / 6 s ≈ 100, minus the ones skipped when two were already on
    expect(f.spawns).toBeLessThan(130);
    expect(f.dwellMean).toBeGreaterThan(5);
    expect(st.anyVisible).toBeGreaterThan(0.9);
    expect(st.longestEmpty).toBeLessThan(6);
  });

  it("a rare giant is rare and a group is several members following one path", () => {
    const giant = fish({ id: "giant", size: 0.3, every: [100, 140], speed: [0.05, 0.06], delay: 5, minLevel: 3 });
    const st = measureActors([giant], asp, "giant", env, 600);
    expect(st.actors.giant.spawns).toBeGreaterThanOrEqual(4);
    expect(st.actors.giant.spawns).toBeLessThanOrEqual(8);
    expect(st.anyVisible).toBeLessThan(0.5);
    const s = new ActorSim([fish({ id: "school", every: [100, 100], delay: 0.1, group: { count: [5, 5], spread: 0.05, gap: 0.04 } })], asp, "g");
    let max = 0; for (let i = 0; i < 400; i++) { s.advance(0.05, env); max = Math.max(max, s.draw(env).length); }
    expect(max).toBe(5);
  });

  it("depth sets size, opacity and draws far ones first", () => {
    const s = new ActorSim([fish({ every: [1, 1], delay: 0.1, maxConcurrent: 6, depth: [0, 1], scaleByDepth: [0.4, 1], opacityByDepth: [0.3, 1] })], asp, "depth");
    let list: ReturnType<ActorSim["draw"]> = [];
    for (let i = 0; i < 400 && list.length < 3; i++) { s.advance(0.05, env); list = s.draw(env); }
    expect(list.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < list.length; i++) expect(list[i].depth).toBeGreaterThanOrEqual(list[i - 1].depth);
    const far = list[0], near = list[list.length - 1];
    if (near.depth - far.depth > 0.1) { expect(near.w).toBeGreaterThan(far.w); expect(near.opacity).toBeGreaterThan(far.opacity); }
  });

  it("at Lv.3 the dice scare it away, without them it does not move aside", () => {
    const def = fish({ every: [100, 100], delay: 0.1, speed: [0.06, 0.06], speedVar: 0, path: { from: "left", curve: 0 }, avoid: { radius: 0.4, strength: 2 } });
    const run = (react: boolean) => {
      const s = new ActorSim([def], asp, "scare");
      let maxOff = 0;
      for (let i = 0; i < 1200; i++) {
        const d = s.draw(env)[0];
        const dice = d ? [{ x: d.x + 0.05, y: d.y + 0.02, vx: 0, vy: 0, resting: false }] : [];
        s.advance(0.02, env, dice, react);
        const m = s.draw(env)[0];
        if (m && d) maxOff = Math.max(maxOff, Math.abs(m.y - d.y));
      }
      return maxOff;
    };
    expect(run(true)).toBeGreaterThan(run(false));
  });

  it("a special moment brings an actor in at once, whatever its timer says", () => {
    const s = new ActorSim([fish({ id: "giant", every: [500, 600], delay: 400 })], asp, "force");
    for (let i = 0; i < 20; i++) s.advance(0.05, env);
    expect(s.draw(env).length).toBe(0);
    s.force("giant", env);
    for (let i = 0; i < 20; i++) s.advance(0.05, env);
    expect(s.draw(env).length).toBe(1);
  });

  it("steps through its sprite sheet", () => {
    const s = new ActorSim([fish({ every: [100, 100], delay: 0.1, sheet: { cols: 4, rows: 1, frames: 4, fps: 8 } })], asp, "sheet");
    const frames = new Set<number>();
    for (let i = 0; i < 200; i++) { s.advance(0.05, env); for (const d of s.draw(env)) frames.add(d.frame); }
    expect([...frames].sort()).toEqual([0, 1, 2, 3]);
  });
});

describe("insects: flutter, hop and layers", () => {
  const track = (d: ActorDef, seconds = 40) => {
    const s = new ActorSim([d], asp, "ins");
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < seconds / 0.02; i++) { s.advance(0.02, env); const a = s.draw(env)[0]; if (a) pts.push({ x: a.x, y: a.y }); }
    return pts;
  };
  it("a fluttering insect beats across its path, a plain one does not", () => {
    const base = fish({ every: [100, 100], delay: 0.1, speed: [0.06, 0.06], speedVar: 0, path: { from: "left", curve: 0 } });
    const wiggle = (pts: { y: number }[]) => { let flips = 0; for (let i = 2; i < pts.length; i++) if ((pts[i].y - pts[i - 1].y) * (pts[i - 1].y - pts[i - 2].y) < 0) flips++; return flips; };
    expect(wiggle(track({ ...base, flutter: { amp: 0.02, freq: 4 } }))).toBeGreaterThan(wiggle(track(base)) + 20);
  });
  it("a hopper moves in bursts with rests between, and rises during a hop", () => {
    const d = fish({ every: [100, 100], delay: 0.1, speed: [0.05, 0.05], speedVar: 0, path: { from: "left", curve: 0 }, hop: { height: 0.06, duration: 0.4, rest: [0.8, 1.2] } });
    const pts = track(d, 20);
    let still = 0, moving = 0;
    for (let i = 1; i < pts.length; i++) (Math.abs(pts[i].x - pts[i - 1].x) < 1e-5 ? still++ : moving++);
    expect(still).toBeGreaterThan(moving);
    expect(moving).toBeGreaterThan(20);
    const ys = pts.map((p) => p.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.04);
  });
  it("layer, flutter and hop are checked by the manifest", () => {
    const m = (a: object) => parseManifest({ ...ok(), actors: [{ id: "f", image: "fish", size: 0.1, every: [5, 9], speed: [0.05, 0.1], ...a }] });
    expect(m({ layer: "back", flutter: { amp: 0.01, freq: 5 }, hop: { height: 0.05, duration: 0.3, rest: [0.5, 1] } }).manifest).not.toBeNull();
    expect(m({ layer: "middle" }).manifest).toBeNull();
    expect(m({ hop: { height: 0.05, duration: 0.3, rest: [2, 1] } }).manifest).toBeNull();
  });
});

describe("levels and quality", () => {
  it("a level-1 object is in every level, a level-3 object only at Lv.3, and a high-quality one is dropped on low devices", () => {
    expect(shownAt({}, 1, 72)).toBe(true);
    expect(shownAt({ minLevel: 2 }, 1, 156)).toBe(false);
    expect(shownAt({ minLevel: 3 }, 2, 156)).toBe(false);
    expect(shownAt({ minLevel: 3 }, 3, 156)).toBe(true);
    expect(shownAt({ minQuality: "high" }, 3, 108)).toBe(false);
    expect(shownAt({ minQuality: "mid" }, 3, 108)).toBe(true);
    expect(shownAt({ minQuality: "mid" }, 3, 72)).toBe(false);
  });
});

describe("manifest: creatures, moments, flow, refraction, fog", () => {
  const withActor = (extra: object = {}, actor: object = {}) => ({ ...ok(), actors: [{ id: "f", image: "fish", size: 0.1, every: [5, 9], speed: [0.05, 0.1], ...actor }], ...extra });
  it("accepts a complete creature, moment and flow definition", () => {
    const r = parseManifest({ ...withActor({ moments: { yacht: { duration: 4, glow: 1, spawn: ["f"], overlay: "o" } }, overlays: [{ id: "o", image: "ray", blend: "add" }], images: { ...ok().images, flow: "flow.png" }, maps: { flow: "flow" }, flow: { strength: 0.04, cycle: 6 }, refraction: { amplitude: 0.005, speed: 0.4, scale: 6 }, fog: { color: [0.1, 0.2, 0.3], amount: 0.5 } }) });
    expect(r.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(r.manifest?.actors?.[0].id).toBe("f");
  });
  it("refuses an actor with a bad schedule, a missing picture, a sheet that does not fit, or too many on screen", () => {
    expect(parseManifest(withActor({}, { every: [0, 3] })).manifest).toBeNull();
    expect(parseManifest(withActor({}, { image: "nope" })).manifest).toBeNull();
    expect(parseManifest(withActor({}, { sheet: { cols: 2, rows: 1, frames: 5, fps: 6 } })).manifest).toBeNull();
    expect(parseManifest(withActor({}, { maxConcurrent: 4, group: { count: [10, 20], spread: 0.1, gap: 0.1 } })).manifest).toBeNull();
    expect(parseManifest(withActor({}, { minLevel: 1 })).manifest).toBeNull();
  });
  it("refuses a moment that names an actor or overlay the pack does not have", () => {
    expect(parseManifest(withActor({ moments: { yacht: { duration: 3, spawn: ["ghost"] } } })).manifest).toBeNull();
    expect(parseManifest(withActor({ moments: { yacht: { duration: 3, overlay: "none" } } })).manifest).toBeNull();
    expect(parseManifest(withActor({ moments: { jackpot: { duration: 3 } } })).manifest).toBeNull();
  });
  it("accepts a keep moment (the hold event) and still refuses unknown kinds", () => {
    expect(parseManifest({ ...ok(), moments: { keep: { duration: 1.5, glow: 0.4 } } }).manifest).not.toBeNull();
  });
  it("warns when a flow is set without a flow map", () => {
    const r = parseManifest({ ...ok(), flow: { strength: 0.03, cycle: 5 } });
    expect(r.manifest).not.toBeNull();
    expect(r.issues.some((i) => i.level === "warn" && /flow/.test(i.msg))).toBe(true);
  });
});
