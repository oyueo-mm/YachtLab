import { deepDensity, startsLight, worldDensity } from "../src/play/nextgfx/scenes/world3d/start";
import { describe, expect, it } from "vitest";
import { NEXT_BOARDS } from "../src/play/nextgfx/scenes";
import { LAB_WORLD_BOARDS } from "../src/play/nextgfx/scenes/lab-prototypes";
import { FLOWER_WORLD, MEADOW_WORLD } from "../src/play/nextgfx/scenes/world3d/fields";
import { INK_WORLD } from "../src/play/nextgfx/scenes/world3d/brush";
import { DESERT_WORLD, ICE_WORLD } from "../src/play/nextgfx/scenes/world3d/extremes";
import { VOLCANO_WORLD } from "../src/play/nextgfx/scenes/world3d/fire";
import { SAKURA_WORLD } from "../src/play/nextgfx/scenes/world3d/garden";
import { AURORA_WORLD, SPACE_WORLD } from "../src/play/nextgfx/scenes/world3d/night";
import { VAULT_WORLD } from "../src/play/nextgfx/scenes/world3d/hoard";
import { STORM_WORLD } from "../src/play/nextgfx/scenes/world3d/quay";
import { CAFE_WORLD, XMAS_WORLD } from "../src/play/nextgfx/scenes/world3d/table";
import { PRIOR_BOARDS } from "../src/play/nextgfx/scenes/prior";
import { WORLD_BOARDS } from "../src/play/nextgfx/scenes/world3d";
import { MADE_WORLDS } from "../src/play/nextgfx/scenes/world3d/made";
import { WORK_WORLDS } from "../src/play/nextgfx/scenes/world3d/works";
import { OCEAN_WORLD } from "../src/play/nextgfx/scenes/world3d/shore";
import { WORLD_TEXT } from "../src/lab/nextgfx/labtext";
import { unitFor, WorldScene, type World } from "../src/play/nextgfx/scenes/world3d/scene";
import { DEEP_WORLD, FOREST_WORLD } from "../src/play/nextgfx/scenes/world3d/wilds";
import { TILT } from "../src/play/nextgfx/creatures/live/shader";

/** NATURE-WORLD-1: the nature boards as geometry. No browser here: the plants are built and counted as a phone and a PC would, so that the budget cannot creep. */
const WORLDS = [MEADOW_WORLD, FLOWER_WORLD, FOREST_WORLD, DEEP_WORLD, OCEAN_WORLD, VOLCANO_WORLD, ICE_WORLD, DESERT_WORLD, SAKURA_WORLD, AURORA_WORLD, SPACE_WORLD, INK_WORLD, VAULT_WORLD, CAFE_WORLD, XMAS_WORLD, STORM_WORLD, ...MADE_WORLDS, ...WORK_WORLDS];
const stand = (w: World, A: number, density = 1) => w.plants(A * unitFor(A), unitFor(A) / Math.cos(TILT), density);
function load(w: World, A: number, density = 1) {
  const cost = new Map<string, number>();
  let tris = 0;
  for (const p of stand(w, A, density)) {
    const form = Math.floor(p.seed * 97) % p.sp.forms, k = p.sp.id + form;
    if (!cost.has(k)) cost.set(k, p.sp.make(form * 131 + p.sp.id.length * 17 + 5, Math.max(0.45, density)).tris);
    tris += cost.get(k)!;
  }
  return { tris, batches: cost.size };
}

describe("nature worlds", () => {
  it("are the boards of the game, except the ones that did not pass the review or that the OWNER sent back (D-1735)", () => {
    const live = new Map(NEXT_BOARDS.map((b) => [b.id, b]));
    expect(LAB_WORLD_BOARDS.map((b) => b.id).sort()).toEqual(["arcade_screen", "aurora", "bronze_plate", "gold_table", "neon_grid", "space", "volcano"].map((id) => `board.${id}.r3`));
    expect(WORLD_BOARDS).toHaveLength(WORLDS.length - 7);
    for (const b of WORLD_BOARDS) { expect(live.get(b.id), b.id).toBe(b); expect(WORLD_TEXT[b.id], b.id).toBeTruthy(); expect(b.factory()).toBeInstanceOf(WorldScene); }
    // the scene each board had before stays in the lab only
    expect(PRIOR_BOARDS.map((b) => b.id).sort()).toEqual(WORLD_BOARDS.map((b) => `${b.id}.v2`).sort());
    for (const b of LAB_WORLD_BOARDS) { expect(live.has(b.id)).toBe(false); expect(live.has(b.id.replace(/\.r3$/, ""))).toBe(true); expect(WORLD_TEXT[b.id.replace(/\.r3$/, "")], b.id).toBeTruthy(); }
  });

  it("every plant is a sound mesh that fits 16-bit indices", () => {
    const seen = new Set<string>();
    for (const w of WORLDS) for (const p of stand(w, 1)) {
      if (seen.has(p.sp.id)) continue;
      seen.add(p.sp.id);
      for (let form = 0; form < p.sp.forms; form++) {
        const m = p.sp.make(form * 131 + 5, 1), n = m.pos.length / 3;
        expect(n, p.sp.id).toBeLessThan(65536);
        expect(m.pos.every(Number.isFinite), p.sp.id).toBe(true);
        expect(m.nrm.every((x) => Math.abs(x) <= 127), p.sp.id).toBe(true);
        expect(m.idx.length % 3).toBe(0);
        expect(m.idx.every((i) => i >= 0 && i < n), p.sp.id).toBe(true);
      }
    }
    expect(seen.size).toBeGreaterThan(25);
  });

  it("stays inside the triangle and draw-call budget on a phone and on a PC", () => {
    for (const w of WORLDS) {
      const phone = load(w, 1), pc = load(w, 2.57), light = load(w, 1, 0.65), strip = load(w, 11.8);
      expect(phone.tris, `${w.id} phone`).toBeLessThan(650_000);
      expect(pc.tris, `${w.id} pc`).toBeLessThan(1_150_000);
      expect(light.tris, `${w.id} mid`).toBeLessThan(phone.tris);
      expect(strip.tris, `${w.id} strip`).toBeLessThan(1_700_000);
      expect(pc.batches, `${w.id} calls`).toBeLessThanOrEqual(50);
    }
  });

  it("the same board grows the same way every time and covers the whole tray", () => {
    for (const w of WORLDS) for (const A of [1, 2.57]) {
      const a = stand(w, A), b = stand(w, A), U = unitFor(A);
      expect(a.length).toBe(b.length);
      expect(a.slice(0, 50).map((p) => [p.sp.id, p.x, p.y])).toEqual(b.slice(0, 50).map((p) => [p.sp.id, p.x, p.y]));
      for (const q of [0, 1, 2, 3]) expect(a.some((p) => p.x > (A * U * q) / 4 && p.x < (A * U * (q + 1)) / 4 && p.y > 0), `${w.id} ${q}`).toBe(true);
    }
  });

  it("tall flowers leave the middle, where the dice come to rest, calmer than the rim", () => {
    const A = 2.57, U = unitFor(A), W = A * U, H = U / Math.cos(TILT), tall = new Set(["poppy", "cosmos", "cosmosw", "spike"]);
    let mid = 0, rim = 0;
    for (const p of stand(FLOWER_WORLD, A)) if (tall.has(p.sp.id) && p.x > 0 && p.x < W && p.y > 0 && p.y < H) { if (Math.abs(p.x / W - 0.5) < 0.2 && Math.abs(p.y / H - 0.48) < 0.2) mid++; else rim++; }
    expect(mid / 0.16).toBeLessThan((rim / 0.84) * 0.6);
  });
});

describe("how a world starts (D-1734)", () => {
  it("a touch or small device starts light unless the player asked for high quality", () => {
    expect(startsLight(true, "auto")).toBe(true);
    expect(startsLight(true, "low")).toBe(true);
    expect(startsLight(true, "high")).toBe(false);
    expect(startsLight(false, "auto")).toBe(false);
  });
  it("the deep sea draws at 1.5 pixels or less on a small device, and never above another world", () => {
    for (const dpr of [1, 2, 3]) for (const tier of [0, 1, 2]) {
      expect(deepDensity(tier, dpr, true)).toBeLessThanOrEqual(1.5);
      expect(deepDensity(tier, dpr, true)).toBeLessThanOrEqual(worldDensity(tier, dpr));
      expect(deepDensity(tier, dpr, false)).toBe(worldDensity(tier, dpr));
    }
  });
});
