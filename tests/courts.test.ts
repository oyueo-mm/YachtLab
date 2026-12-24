import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { addFloorTable, claimFloor, floorTableMoved, type FloorTable } from "../src/dice3d/floor-dice";
import { NEXT_BOARDS } from "../src/play/nextgfx/scenes";
import { COURT_BOARDS, courtCap, courtDensity } from "../src/play/nextgfx/scenes/courts";
import { updateSettings } from "../src/settings";
import { LAB_PROTOTYPE_BOARDS } from "../src/play/nextgfx/scenes/lab-prototypes";
import { cropOf, makeView, project, shapeOf } from "../src/play/nextgfx/scenes/courts/view";
import { compositeFs, plateFs, type FloorLook } from "../src/play/nextgfx/scenes/courts/shader";
import { FORCE, forceOf } from "../src/play/nextgfx/scenes/courts/force";
import { momentGlsl } from "../src/play/nextgfx/scenes/courts/moments";

/** CELESTIAL-INFERNAL-9 (D-1693): the heaven and hell boards on the game's board engine. */
const table = (host: HTMLElement) => { const t = { host, depth: null as number | null, view: () => ({ size: 50, distance: 14, cx: 3, cz: 3 }), each: () => undefined, setBoardFloor(d: number | null) { t.depth = d; } }; return t satisfies FloorTable; };
/** The two sister elements of a dice surface: the tray the board fills and the stage the dice are drawn on. */
const surface = () => { const tray = {} as HTMLElement, stage = { parentElement: { contains: (e: unknown) => e === tray } } as unknown as HTMLElement; return { tray, stage }; };

describe("dice shadows shared by the dice table and a board", () => {
  it("hands the shadows over only while a board of the same tray claims them and knows its depth", () => {
    const a = surface(), b = surface(), ta = table(a.stage), tb = table(b.stage), moved = vi.fn();
    const offA = addFloorTable(ta), offB = addFloorTable(tb), claim = claimFloor(a.tray, moved);
    expect(claim.table()).toBe(ta);
    expect(ta.depth).toBeNull();
    claim.setDepth(4.35);
    expect(ta.depth).toBe(4.35);
    expect(tb.depth).toBeNull();
    moved.mockClear();
    floorTableMoved(tb); expect(moved).not.toHaveBeenCalled();
    floorTableMoved(ta); expect(moved).toHaveBeenCalledTimes(1);
    claim.release();
    expect(ta.depth).toBeNull();
    offA(); offB();
  });
  it("finds a table that arrives after the board, and lets go of one that leaves", () => {
    const s = surface(), claim = claimFloor(s.tray, () => undefined); claim.setDepth(4);
    expect(claim.table()).toBeNull();
    const t = table(s.stage), off = addFloorTable(t);
    expect(t.depth).toBe(4);
    off();
    expect(claim.table()).toBeNull();
    claim.release();
  });
});

describe("which part of the picture a tray shows", () => {
  const views = { wide: makeView(3.2, 300 / 52, 18), tall: makeView(720 / 760, 380 / 58, 18) };
  it("stays inside the picture and keeps its proportions for every tray", () => {
    for (let A = 0.6; A < 6; A += 0.05) {
      const v = views[shapeOf(A)], [sx, sy, ox, oy] = cropOf(A, v);
      for (const [o, s] of [[ox, sx], [oy, sy]]) { expect(o).toBeGreaterThanOrEqual(-1e-9); expect(o + s).toBeLessThanOrEqual(1 + 1e-9); }
      expect((sx * v.aspect) / sy).toBeCloseTo(A, 5);
    }
  });
  it("shows a phone the lower edge of the floor", () => {
    for (const A of [326 / 187, 356 / 248, 396 / 305]) { expect(shapeOf(A)).toBe("tall"); expect(cropOf(A, views.tall)[3]).toBeCloseTo(0.09, 5); }
    for (const A of [366 / 155, 595 / 275, 830 / 272, 1170 / 426]) expect(shapeOf(A)).toBe("wide");
  });
  it("puts the middle of the floor in the middle of the picture", () => {
    for (const v of Object.values(views)) { const [x, y] = project(v, [0, 0, 0]); expect(x).toBeCloseTo(0.5, 6); expect(y).toBeCloseTo(0.5, 6); expect(project(v, [0, 0, 1])[1]).toBeLessThan(0.5); }
  });
});

describe("the chosen heaven and hell boards", () => {
  const look: FloorLook = { light: [0.3, 0.5], tint: [0, 0, 0], k: 0.6, line: [0, 0, 0], lineW: [0, 0.1], soft: [1, 1, 1], softW: [0, 0.1], glow: [1, 1, 1], spot: [1, 1, 1], bloom: 0.2 };
  it("are the product boards, and the pictures they replaced stay in the lab only", () => {
    expect(COURT_BOARDS.map((b) => b.id)).toEqual(["board.heaven", "board.hell"]);
    for (const b of COURT_BOARDS) { expect(b.factory().id).toBe(b.id); expect(NEXT_BOARDS.find((x) => x.id === b.id)).toBe(b); }
    const lab = LAB_PROTOTYPE_BOARDS.map((b) => b.id);
    for (const id of ["board.heaven.v2", "board.hell.v2"]) { expect(lab).toContain(id); expect(NEXT_BOARDS.map((x) => x.id)).not.toContain(id); }
  });
  it("draw fewer pixels on lower tiers and never more than two per CSS pixel", () => {
    for (const light of [true, false]) for (const dpr of [1, 1.5, 2, 3]) { const d = [0, 1, 2].map((t) => courtDensity(t, dpr, courtCap(light).px)); expect(d[0]).toBeLessThanOrEqual(2); expect(d[0]).toBeGreaterThanOrEqual(d[1]); expect(d[1]).toBeGreaterThan(d[2]); }
  });
  it("begin light on phones and small computers, unless the player asks for the high quality", () => {
    expect(courtCap(true)).toEqual({ least: 1, px: 1.5 }); expect(courtCap(false)).toEqual({ least: 0, px: 2 });
    const cores = (n: number, coarse: boolean) => { vi.stubGlobal("navigator", { hardwareConcurrency: n, deviceMemory: 8 }); vi.stubGlobal("matchMedia", () => ({ matches: coarse })); };
    try {
      const { density } = COURT_BOARDS[0];
      cores(8, true); expect(density!(0, 3)).toBe(1.5);
      cores(8, false); expect(density!(0, 3)).toBe(2);
      cores(8, true); updateSettings({ fxQuality: "high" }); expect(density!(0, 3)).toBe(2);
    } finally { updateSettings({ fxQuality: "auto" }); vi.unstubAllGlobals(); }
  });
  it("leave no hole in their shader sources", () => {
    for (const src of [plateFs("heaven", "tall", { A: 1 }), plateFs("heaven", "wide", { A: 1 }), plateFs("hell", "tall", { A: 1 }), compositeFs(look, "heaven", { A: 1 }), compositeFs(look, "hell", { A: 1 })]) { expect(src.startsWith("#version 300 es\n")).toBe(true); expect(src).not.toMatch(/undefined|NaN|\[object|texture2D|\$\{/); }
  });
  it("keep the stone still at Lv.3: the plate is read where it lies, whatever landed", () => {
    for (const theme of ["heaven", "hell"] as const) { const reads = [...compositeFs(look, theme, { A: 1 }).matchAll(/texture\(uPlate,\s*([^)]*)\)/g)].map((m) => m[1]); expect(reads.length).toBeGreaterThan(0); expect(new Set(reads)).toEqual(new Set(["vUv"])); }
  });
  it("are loudest for a yacht and quieter for the hands that come often", () => {
    for (const theme of ["heaven", "hell"] as const) { const f = FORCE[theme]; expect(Math.max(...f)).toBe(f[4]); expect(f.filter((x) => x === f[4])).toHaveLength(1); for (const i of [0, 2, 3]) expect(f[i]).toBeLessThan(f[4] * 0.85); expect(forceOf(theme, "yacht")).toBe(f[4]); expect(momentGlsl(theme)).not.toContain("FORCE"); }
  });
  it("give every hand a scene of its own", () => {
    for (const theme of ["heaven", "hell"] as const) {
      const body = momentGlsl(theme), scenes = body.slice(body.indexOf("if (kind < 1.5)")).split(/\} else (?:if \(kind < \d\.5\))?\{/);
      expect(scenes).toHaveLength(5); expect(new Set(scenes.map((x) => x.replace(/\/\/.*/g, "").trim())).size).toBe(5); expect(scenes[4]).toMatch(/kind < 5\.5 \?/);   // the last one draws a yacht and a win, told apart inside
    }
  });
  it("fetch at most 700 KB of pictures for one tray", () => {
    const dir = join(__dirname, "../src/play/nextgfx/scenes/courts/pictures"), files = readdirSync(dir), kb = (p: RegExp) => files.filter((f) => p.test(f)).reduce((s, f) => s + readFileSync(join(dir, f)).length, 0) / 1024;
    for (const p of [/^door_pc|^cloud/, /^door_ph|^cloud/, /^hell_pc/, /^hell_ph/]) { expect(kb(p)).toBeGreaterThan(50); expect(kb(p)).toBeLessThan(700); }
  });
});

it("only a scene that asks for it holds the first frame: an own field of an older board is never taken for the hook", () => {
  for (const b of NEXT_BOARDS) if (!COURT_BOARDS.includes(b)) expect((b.factory() as { picturesReady?: unknown }).picturesReady, b.id).toBeUndefined();
  for (const b of COURT_BOARDS) expect(typeof b.factory().picturesReady, b.id).toBe("function");
});
