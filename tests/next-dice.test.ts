import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ITEMS, itemById, lookAt } from "../src/economy/live/catalog";
import { NEXT_DICE } from "../src/dice3d/next/material";
import { LOOK_OF, NEXT_DICE_ROLLOUT, nextDieOf } from "../src/dice3d/next/rollout";
import { DIE_RADIUS, dieGeometry } from "../src/dice3d/next/geometry";
import { CLASSIC_DICE } from "../src/dice3d/stage";

/** D-1712: dice in the game drawn with baked materials. Which die is meant, what it needs on disk, and the ways back to the painted one. */
const dir = join(__dirname, "../src/dice3d/next/sheets"), files = readdirSync(dir);
const kb = (stem: string) => files.filter((f) => f.startsWith(`${stem}.`)).reduce((n, f) => n + statSync(join(dir, f)).size, 0) / 1024;
const dice = ITEMS.filter((i) => i.category === "dice" && i.look.dice);

/** dice.ach.gold is kept on disk as ach_gold */
const nameOf = (id: string) => id.slice(5).replace(".", "_");

const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
beforeEach(() => store.clear());

describe("baked dice in the game", () => {
  it("knows every die on sale by its colours, at every level", () => {
    localStorage.setItem("yachtlab.nextdice", "all");
    for (const it of dice) {
      const name = nameOf(it.id);
      if (!LOOK_OF[name]) { expect(NEXT_DICE, it.id).not.toContain(name); continue; }
      for (let lv = 1; lv <= it.maxLevel; lv++) expect(nextDieOf(lookAt(it, lv).dice!), `${it.id} Lv.${lv}`).toEqual({ name, level: lv });
    }
    expect(new Set(Object.values(LOOK_OF)).size).toBe(Object.keys(LOOK_OF).length);
    expect(Object.keys(LOOK_OF).sort()).toEqual([...NEXT_DICE].sort());
  });
  it("draws the plain die when nothing is equipped", () => expect(nextDieOf(CLASSIC_DICE)).toEqual({ name: "classic", level: 1 }));
  it("rolls out only dice whose pictures exist, each small enough to load in a match", () => {
    for (const name of NEXT_DICE_ROLLOUT) {
      expect(dice.map((i) => nameOf(i.id)), name).toContain(name);
      for (const k of ["c", "s"]) expect(files, name).toContain(`${name}.${k}.webp`);
    }
    for (const stem of new Set(files.map((f) => f.split(".")[0]))) {
      expect(kb(stem), stem).toBeLessThan(230);
      expect(NEXT_DICE, stem).toContain(stem.replace(/-[23]$/, ""));
    }
  });
  it("leaves the others, and everything when it is switched off, to the painted look", () => {
    const of = (id: string) => nextDieOf(lookAt(itemById(id)!, 1).dice!);
    expect(of("dice.ach.gold")).toEqual({ name: "ach_gold", level: 1 });
    expect(of("dice.pastel_lavender")).toEqual({ name: "pastel_lavender", level: 1 });
    expect(of("dice.heaven_wing")).toEqual({ name: "heaven_wing", level: 1 });
    expect(of("dice.lava")).toEqual({ name: "lava", level: 1 });
    localStorage.setItem("yachtlab.nextdice", "off");
    expect(of("dice.lava")).toBeNull();
  });
  it("gives up on a die that failed in this tab, and only on that one", async () => {
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await import("../src/dice3d/next/rollout");
    r.markNextDieFailed("lava", "test");
    expect(r.nextDieOf(lookAt(itemById("dice.lava")!, 3).dice!)).toBeNull();
    expect(r.nextDieOf(lookAt(itemById("dice.gold")!, 3).dice!)).toEqual({ name: "gold", level: 3 });
    warn.mockRestore();
  });
  it("keeps the outer size of the die, so what is seen is what the physics moves", () => {
    const g = dieGeometry("low"); g.computeBoundingBox();
    for (const v of [...g.boundingBox!.min.toArray(), ...g.boundingBox!.max.toArray()]) expect(Math.abs(v)).toBeCloseTo(0.5, 5);
    expect(g.groups).toHaveLength(6);
    expect(DIE_RADIUS).toBeLessThan(0.15);
  });
});
