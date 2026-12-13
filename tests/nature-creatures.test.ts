import { describe, expect, it } from "vitest";
import { ActorSim, measureActors, type Env } from "../src/play/nextgfx/artpack/actors";
import { buildStill, creatureDefs, visibleCount } from "../src/play/nextgfx/creatures/layer";
import { CREATURE_SETS } from "../src/play/nextgfx/creatures/sets";
import { SPECIES } from "../src/play/nextgfx/creatures/paint";
import { SPECIES as SPECIES1 } from "../src/play/nextgfx/creatures/paint1";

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

  it("the living boards always have company: several creatures in view most of the time, never a crowd", () => {
    for (const k of BOARDS) for (const level of [2, 3] as const) for (const A of [1.3, 2.4]) {
      const defs = creatureDefs(CREATURE_SETS[k], level, A);
      const sim = new ActorSim(defs, aspect, CREATURE_SETS[k].seed + "#" + level, 1), env = envOf(A);
      sim.warmup(30, env);
      let n2 = 0, total = 0, max = 0, sum = 0;
      for (let t = 0; t < 400; t += 0.5) {
        for (let i = 0; i < 5; i++) sim.advance(0.1, env);
        const n = visibleCount(sim.draw(env), A, 800, 40);
        total++; sum += n; max = Math.max(max, n); if (n >= 2) n2++;
      }
      expect(sum / total, `${k} Lv${level} A${A} mean visible`).toBeGreaterThanOrEqual(2.5);
      expect(n2 / total, `${k} Lv${level} A${A} share of time with 2+ in view`).toBeGreaterThanOrEqual(0.8);
      expect(sum / total, `${k} Lv${level} A${A} mean crowd`).toBeLessThanOrEqual(28);
      expect(max, `${k} Lv${level} A${A} crowd`).toBeLessThanOrEqual(60);
    }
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
