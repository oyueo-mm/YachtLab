import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { NEXT_BOARDS } from "../src/play/nextgfx/scenes";
import { LAB_PROTOTYPE_BOARDS, LAB_PROPOSAL_BOARDS } from "../src/play/nextgfx/scenes/lab-prototypes";
import { NEXT_BOARD_ROLLOUT, NEXT_BOARD_SCENES } from "../src/play/next-board-rollout";
import { MOMENT_VARIANT_IDS } from "../src/play/nextgfx/variants";
import { HEAVEN_GRADE, HELL_GRADE } from "../src/play/nextgfx/scenes/celestial4/grade4";
import { AFFINITY_NOTE, CELESTIAL_TEXT, CELESTIAL_VARIANT_TEXT } from "../src/lab/nextgfx/celestial-text";

/**
 * CELESTIAL-INFERNAL-6 (D-1429): light / material / depth candidates on the product pictures of "천국" and "지옥" are admin-lab comparison scenes ("board.heaven.r4",
 * "board.hell.r4"; variant 0 is the product look). The product shaders and the product chunk are not touched.
 */
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const root = join(__dirname, "..");
const src = join(root, "src");
const ids = ["board.heaven.r4", "board.hell.r4"];
const read = (p: string) => readFileSync(join(root, p), "utf8");
const drawOf = (id: string) => (LAB_PROPOSAL_BOARDS.find((b) => b.id === id)!.factory() as unknown as { drawFs: string }).drawFs;

describe("the quality candidates stay in the lab", () => {
  it("are registered for the lab only, never in the game's board list, rollout or catalogue", () => {
    expect(LAB_PROPOSAL_BOARDS.map((b) => b.id)).toEqual(expect.arrayContaining(ids));
    for (const id of ids) {
      expect(NEXT_BOARDS.map((b) => b.id)).not.toContain(id);
      expect(NEXT_BOARD_SCENES).not.toContain(id);
      expect(NEXT_BOARD_ROLLOUT.has(id)).toBe(false);
    }
    for (const b of LAB_PROPOSAL_BOARDS) expect(b.factory().id).toBe(b.id);
  });
  it("no game, economy or server file names them", () => {
    const allowed = ["src/play/nextgfx/scenes/celestial4/", "src/lab/nextgfx/", "src/play/nextgfx/scenes/lab-prototypes.ts", "src/play/nextgfx/variants.ts"];
    const users = walk(src).filter((f) => /\.(ts|tsx|css)$/.test(f) && /board\.(heaven|hell)\.r4\b/.test(readFileSync(f, "utf8"))).map((f) => relative(root, f));
    expect(users.length).toBeGreaterThan(0);
    for (const u of users) expect(allowed.some((a) => u.startsWith(a) || u === a), u).toBe(true);
    for (const f of walk(join(root, "worker/src")).filter((x) => /\.ts$/.test(x))) expect(readFileSync(f, "utf8"), f).not.toMatch(/board\.(heaven|hell)\.r4\b/);
  });
  it("offer the product look plus three candidates each, with lab texts", () => {
    for (const id of ids) {
      expect(MOMENT_VARIANT_IDS[id]).toEqual([0, 1, 2, 3]);
      expect(CELESTIAL_VARIANT_TEXT[id]).toHaveLength(4);
      expect(CELESTIAL_VARIANT_TEXT[id][0].name).toMatch(/운영/);
      expect(CELESTIAL_TEXT[id].name).toMatch(/후보/);
      expect(AFFINITY_NOTE[id]).toHaveLength(3);
    }
  });
});

describe("the product boards are not changed by the candidates", () => {
  it("the second-pass shaders still choose the A/B design from uVar and never carry the grading code", () => {
    for (const id of ["board.heaven.v2", "board.hell.v2"]) { // the second pass, the product until D-1694
      const fs = (LAB_PROTOTYPE_BOARDS.find((b) => b.id === id)!.factory() as unknown as { drawFs: string }).drawFs;
      expect(fs).toContain("V = step(.5, uVar);");
      expect(fs).not.toMatch(/heavenGrade|hellGrade/);
    }
  });
  it("the product chunk does not import the grading code", () => {
    for (const f of ["celestial2/heaven2.ts", "celestial2/hell2.ts"]) expect(read(`src/play/nextgfx/scenes/${f}`)).not.toMatch(/grade4/);
  });
  it("the candidate shaders fix the design to the product picture and call the grade after the fx layer", () => {
    const h = drawOf("board.heaven.r4"), g = drawOf("board.hell.r4");
    for (const fs of [h, g]) { expect(fs).toContain("V = 0.;"); expect(fs).not.toContain("V = step(.5, uVar);"); }
    expect(h.indexOf("col = heavenGrade(col, q, grad);")).toBeGreaterThan(h.indexOf("col = heavenFx(col, q, grad);"));
    expect(g.indexOf("col = hellGrade(col, q, H, lipY);")).toBeGreaterThan(g.indexOf("col = hellFx(col, q);"));
  });
});

describe("the grading code", () => {
  it("returns the colour untouched for candidate 0, and defines no helper the scene already has", () => {
    for (const code of [HEAVEN_GRADE, HELL_GRADE]) {
      expect(code).toContain("if (m < 1) return col;");
      expect(code).not.toMatch(/float (sparkAt|columnOf)\(/);
    }
  });
  it("draws no new object: no outlines, no solid() shapes", () => {
    for (const code of [HEAVEN_GRADE, HELL_GRADE]) expect(code).not.toMatch(/\bsolid\(|gsolid\(|sdBox\(|sdSeg\(|sdTri\(/);
  });
});
