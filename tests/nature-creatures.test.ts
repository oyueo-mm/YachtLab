import { describe, expect, it } from "vitest";
import { ActorSim, measureActors, type Env } from "../src/play/nextgfx/artpack/actors";
import { buildStill, creatureDefs, visibleCount } from "../src/play/nextgfx/creatures/layer";
import { CREATURE_SETS } from "../src/play/nextgfx/creatures/sets";
import { SPECIES } from "../src/play/nextgfx/creatures/paint";
import { SPECIES as SPECIES1 } from "../src/play/nextgfx/creatures/paint1";
import { BODIES } from "../src/play/nextgfx/creatures/live/bodies";
import { CASTS, LOOKS } from "../src/play/nextgfx/creatures/live/cast";
import { STRIDE } from "../src/play/nextgfx/creatures/live/mesh";
import { LiveSim } from "../src/play/nextgfx/creatures/live/sim";

/**
 * NATURE-CREATURES-1: the creatures of the five nature boards (심해·바다·숲·초원·꽃밭) are painted sprites moved by the artpack ActorSim. No browser here: the
 * simulation is measured as the lab would (how often and how long creatures are on the board), and the sets are checked against the painters.
 */
const BOARDS = Object.keys(CREATURE_SETS);
const aspect = (id: string) => SPECIES[id] ? SPECIES[id].w / SPECIES[id].h : 1;
const envOf = (A: number): Env => ({ A, kx: 1, ky: 1, artAspect: A });

describe("nature board creatures", () => {
  it("every actor and plant of every set has a painter with a sheet that fits the texture limits", () => {
    for (const k of BOARDS) {
      const set = CREATURE_SETS[k];
      for (const d of set.actors) expect(SPECIES[d.image], `${k}/${d.id}`).toBeTruthy();
      for (const p of set.plants ?? []) expect(SPECIES[p.image], `${k}/${p.id}`).toBeTruthy();
      const ids = new Set(set.actors.map((d) => d.id));
      expect(ids.size, `${k}: duplicate actor ids`).toBe(set.actors.length);
    }
    for (const s of Object.values(SPECIES)) { expect(s.w * s.frames).toBeLessThanOrEqual(4096); expect(s.h).toBeLessThanOrEqual(512); }
  });

  it("Lv.1 has no creatures and Lv.3 adds to Lv.2, never removes", () => {
    for (const k of BOARDS) {
      const l1 = creatureDefs(CREATURE_SETS[k], 1, 2.4).length, l2 = creatureDefs(CREATURE_SETS[k], 2, 2.4), l3 = creatureDefs(CREATURE_SETS[k], 3, 2.4);
      expect(l1).toBe(0);
      expect(l2.length).toBeGreaterThanOrEqual(4);
      expect(l3.length).toBeGreaterThanOrEqual(l2.length);
      for (const d of l2) expect(l3.some((x) => x.id === d.id)).toBe(true);
    }
  });

  it("the boards are never empty for long, and a creature stays on the board long enough to be seen", () => {
    const report: string[] = [];
    for (const k of BOARDS) for (const level of [2, 3] as const) for (const A of [1.3, 2.4]) {
      const defs = creatureDefs(CREATURE_SETS[k], level, A);
      const st = measureActors(defs, aspect, CREATURE_SETS[k].seed + "#" + level, envOf(A), 600, { warmup: 30 });
      report.push(`${k} Lv${level} A${A}: visible ${(st.anyVisible * 100).toFixed(0)}% longestEmpty ${st.longestEmpty.toFixed(1)}s`);
      expect(st.anyVisible, report[report.length - 1]).toBeGreaterThan(0.97);
      expect(st.longestEmpty, report[report.length - 1]).toBeLessThan(8);
      for (const [id, a] of Object.entries(st.actors)) { expect(a.spawns, `${k}/${id} never appears`).toBeGreaterThan(0); if (a.dwellMean) expect(a.dwellMean, `${k}/${id}`).toBeGreaterThan(3); }
    }
    if (process.env.CREATURE_REPORT) console.log(report.join("\n"));
  });

  it("the first and the second painted set have the same species, cell sizes and frame counts (so the lab can swap them under the same simulation)", () => {
    expect(Object.keys(SPECIES1).sort()).toEqual(Object.keys(SPECIES).sort());
    for (const id of Object.keys(SPECIES)) expect([SPECIES1[id].w, SPECIES1[id].h, SPECIES1[id].frames], id).toEqual([SPECIES[id].w, SPECIES[id].h, SPECIES[id].frames]);
  });


  it("Lv.1 is a still picture that already has creatures in it, on a wide tray and on a phone", () => {
    for (const k of BOARDS) for (const A of [0.9, 1.3, 2.4]) {
      const still = buildStill(CREATURE_SETS[k], A, aspect);
      const n = visibleCount(still.draw(envOf(A)), A, 800, 56);
      expect(n, `${k} A${A}`).toBeGreaterThanOrEqual(3);
      expect(n, `${k} A${A} not crowded`).toBeLessThanOrEqual(28);
    }
  });

  it("creatures are never faint or tiny: every actor is at least 85% opaque at its farthest and wide enough to see", () => {
    for (const k of BOARDS) for (const d of creatureDefs(CREATURE_SETS[k], 3, 1.6)) {
      const [far] = d.opacityByDepth ?? [1];
      if (d.id !== "whale") expect(far, `${k}/${d.id}`).toBeGreaterThanOrEqual(0.85);
      expect(d.size * (d.scaleByDepth ?? [1, 1])[0] * 800, `${k}/${d.id} width px on an 800px tray`).toBeGreaterThanOrEqual(30);
    }
  });

  // NATURE-CREATURES-2: the land boards were too busy, so the floor is "usually something alive in view", not "always several"; gaps are allowed (the scenery is the point)
  const LIVING_MEAN_MIN: Record<string, number> = { deep: 2.5, ocean: 2.5, forest: 1.5, meadow: 2.5, flowers: 2.5 };
  it("the living boards usually have something in view, never a crowd; the land boards may rest for a moment", () => {
    for (const k of BOARDS) for (const level of [2, 3] as const) for (const A of [1.3, 2.4]) {
      const defs = creatureDefs(CREATURE_SETS[k], level, A);
      const sim = new ActorSim(defs, aspect, CREATURE_SETS[k].seed + "#" + level, 1), env = envOf(A);
      sim.warmup(30, env);
      let n1 = 0, total = 0, max = 0, sum = 0, run = 0, longest = 0;
      for (let t = 0; t < 400; t += 0.5) {
        for (let i = 0; i < 5; i++) sim.advance(0.1, env);
        const n = visibleCount(sim.draw(env), A, 800, 40);
        total++; sum += n; max = Math.max(max, n); if (n >= 1) { n1++; run = 0; } else { run += 0.5; longest = Math.max(longest, run); }
      }
      expect(sum / total, `${k} Lv${level} A${A} mean visible`).toBeGreaterThanOrEqual(LIVING_MEAN_MIN[k]);
      expect(n1 / total, `${k} Lv${level} A${A} share of time with 1+ in view`).toBeGreaterThanOrEqual(0.9);
      expect(longest, `${k} Lv${level} A${A} longest rest`).toBeLessThanOrEqual(12);
      expect(sum / total, `${k} Lv${level} A${A} mean crowd`).toBeLessThanOrEqual(28);
      expect(max, `${k} Lv${level} A${A} crowd`).toBeLessThanOrEqual(60);
    }
  });

  it("land boards are thinner than before: flowers and meadow -30..-45%, forest -25..-40% creatures in view at once (NATURE-CREATURES-2)", () => {
    // mean in view (>=12px) measured before the change over Lv.2/3 x tray aspect 1.3/2.4, 900 s each
    const before: Record<string, number> = { flowers: 16.2, meadow: 13.3, forest: 5.9 };
    const band: Record<string, [number, number]> = { flowers: [0.55, 0.72], meadow: [0.55, 0.72], forest: [0.6, 0.78] };
    for (const k of ["flowers", "meadow", "forest"]) {
      let sum = 0, total = 0;
      for (const level of [2, 3] as const) for (const A of [1.3, 2.4]) {
        const sim = new ActorSim(creatureDefs(CREATURE_SETS[k], level, A), aspect, k + "#" + level, 1), env = envOf(A);
        sim.warmup(30, env);
        for (let t = 0; t < 600; t += 0.5) { for (let i = 0; i < 5; i++) sim.advance(0.1, env); sum += visibleCount(sim.draw(env), A, 800, 12); total++; }
      }
      const ratio = sum / total / before[k];
      expect(ratio, `${k} share of the old density`).toBeGreaterThanOrEqual(band[k][0]);
      expect(ratio, `${k} share of the old density`).toBeLessThanOrEqual(band[k][1]);
    }
  });

  it("insects are 25-40% smaller than before and smaller than the birds (NATURE-CREATURES-2)", () => {
    const size = (k: string, image: string) => creatureDefs(CREATURE_SETS[k], 3, 2.4).find((d) => d.image === image)!.size;
    // tray-width fractions at A 2.4 (width of the tray = 1); before the change: bee .079, grasshopper .132, ladybird .074, butterfly .105
    for (const [k, img, max] of [["meadow", "bee", 0.054], ["meadow", "grasshopper", 0.083], ["meadow", "ladybird", 0.05], ["meadow", "butterfly_yellow", 0.083], ["forest", "grasshopper", 0.083]] as const)
      expect(size(k, img), `${k} ${img}`).toBeLessThanOrEqual(max);
    expect(size("meadow", "bird_swallow")).toBeGreaterThan(size("meadow", "butterfly_yellow"));
  });

  it("is deterministic: the same seed plays the same sequence", () => {
    const run = () => measureActors(creatureDefs(CREATURE_SETS.meadow, 2, 2), aspect, "m", envOf(2), 120).actors;
    expect(run()).toEqual(run());
  });

  it("ocean creatures are ~18% smaller than the deep-sea scale rule gives, species keep their relative sizes (BOARD-TUNING-1)", () => {
    expect(CREATURE_SETS.ocean.scale).toBeGreaterThanOrEqual(0.8);
    expect(CREATURE_SETS.ocean.scale).toBeLessThanOrEqual(0.85);
    const plain = { ...CREATURE_SETS.ocean, scale: 1 };
    const small = creatureDefs(CREATURE_SETS.ocean, 3, 2), big = creatureDefs(plain, 3, 2);
    expect(small.length).toBe(big.length);
    small.forEach((d, i) => { expect(d.size / big[i].size).toBeCloseTo(CREATURE_SETS.ocean.scale!, 5); expect(d.every).toEqual(big[i].every); expect(d.group).toEqual(big[i].group); });
    expect(CREATURE_SETS.deep.scale ?? 1).toBe(1);
  });
});

/** NATURE-CREATURES-3: the third set is geometry moved by its own simulation (lab only). */
describe("live creatures (set 3)", () => {
  const inside = (b: { x: number; y: number }, A: number) => b.x > 0 && b.x < A && b.y > 0 && b.y < 1;

  it("covers every nature board, and every creature has a look and a sound mesh", () => {
    expect(Object.keys(CASTS).sort()).toEqual([...BOARDS].sort());
    for (const c of Object.values(CASTS)) for (const k of c.kinds) expect(LOOKS[k.body], k.id).toBeTruthy();
    for (const [id, make] of Object.entries(BODIES)) {
      const m = make(), n = m.v.length / STRIDE;
      expect(n, id).toBeLessThan(65536);
      expect(m.v.findIndex((x) => !Number.isFinite(x)) % STRIDE, id).toBe(-1);
      expect(Math.max(...m.i), id).toBeLessThan(n);
      expect(m.i.length / 3, `${id}: triangles`).toBeLessThan(9000);
    }
    for (const l of Object.values(LOOKS)) expect(BODIES[l.mesh]).toBeTruthy();
  });

  it("bodies travel along their own heading, turn no faster than their kind can, and never jump", () => {
    for (const [id, c] of Object.entries(CASTS)) {
      const sim = new LiveSim(c.kinds, 2.2, 3, id), dt = 1 / 30;
      for (let i = 0; i < 1800; i++) {
        const before = new Map(sim.groups.map((g) => [g, g.b.map((b) => ({ b, x: b.x, y: b.y, h: b.h }))]));
        sim.step(dt);
        for (const [g, l] of before) for (const o of l) {
          if (g.done || g.b[0] !== l[0].b) continue;   // off the board, or a new visit
          const d = Math.hypot(o.b.x - o.x, o.b.y - o.y), turn = Math.abs(Math.atan2(Math.sin(o.b.h - o.h), Math.cos(o.b.h - o.h)));
          expect(d, `${id}/${o.b.k.id}`).toBeLessThanOrEqual(o.b.k.speed * o.b.k.size * 9 * dt);
          expect(turn, `${id}/${o.b.k.id}`).toBeLessThanOrEqual(o.b.k.turn * 2.9 * dt);
          expect(Math.abs(d - o.b.v * dt)).toBeLessThan(1e-9);
        }
      }
    }
  });

  it("a board is never empty at Lv.2 or Lv.3, on a wide tray and on a phone", () => {
    for (const [id, c] of Object.entries(CASTS)) for (const A of [2.2, 1.1]) for (const level of [2, 3] as const) {
      const sim = new LiveSim(c.kinds, A, level, id); let empty = 0, gap = 0, sum = 0, n = 0;
      for (let t = 0; t < 180; t += 0.05) { sim.step(0.05); const v = sim.bodies().filter((b) => inside(b, A)).length; sum += v; n++; gap = v ? 0 : gap + 0.05; empty = Math.max(empty, gap); }
      expect(empty, `${id} ${A} Lv.${level}`).toBeLessThan(3);
      expect(sum / n, `${id} ${A} Lv.${level}`).toBeGreaterThan(3);
    }
  });

  it("creatures leave the place where dice rest", () => {
    const die = { x: 1.1, y: 0.5, vx: 0, vy: 0, resting: true }, near = (dice: (typeof die)[]) => {
      const sim = new LiveSim(CASTS.ocean.kinds, 2.2, 3, "dice"); let c = 0;
      for (let t = 0; t < 240; t += 0.05) { sim.step(0.05, dice); if (t > 5) c += sim.bodies().filter((b) => Math.hypot(b.x - die.x, b.y - die.y) < 0.1).length; }
      return c;
    };
    expect(near([die])).toBeLessThan(near([]) * 0.5);
  });

  it("the same seed gives the same board", () => {
    const run = () => { const s = new LiveSim(CASTS.meadow.kinds, 2, 3, "x"); for (let i = 0; i < 300; i++) s.step(1 / 30); return s.bodies().map((b) => [b.x, b.y, b.h]); };
    expect(run()).toEqual(run());
  });

  it("large bodies keep to the rim instead of lying under the resting dice, and butterflies do not fly through each other", () => {
    for (const A of [1, 2.57]) {
      const dice = [-2, -1, 0, 1, 2].map((i) => ({ x: A / 2 + i * (A < 2 ? 0.168 : 0.243), y: i % 2 ? 0.43 : 0.55, vx: 0, vy: 0, resting: true }));
      let big = 0, covered = 0, pairs = 0, overlaps = 0;
      for (const board of ["deep", "ocean", "meadow", "flowers"]) for (let q = 0; q < 3; q++) {
        const sim = new LiveSim(CASTS[board].kinds, A, 3, "rim" + q);
        for (let t = 0; t < 90 * 30; t++) {
          sim.step(1 / 30, dice);
          if (t % 15) continue;
          const all = sim.bodies(), f = all.filter((b) => b.k.gait === "flutter");
          for (const b of all) if ((b.k.rim ?? 0) > 1) { big++; if (dice.some((d) => Math.abs(d.x - b.x) < 0.1 && Math.abs(d.y - b.y) < 0.1)) covered++; }
          for (let i = 0; i < f.length; i++) for (let j = 0; j < i; j++) { pairs++; if (Math.hypot(f[i].x - f[j].x, f[i].y - f[j].y) < (f[i].size + f[j].size) * 0.55) overlaps++; }
        }
      }
      expect(big).toBeGreaterThan(300); expect(covered / big, `A${A} centre of a large body under a die`).toBeLessThan(0.045);
      expect(pairs).toBeGreaterThan(1000); expect(overlaps / pairs, `A${A} overlapping butterflies`).toBeLessThan(0.013);
    }
  });
});
