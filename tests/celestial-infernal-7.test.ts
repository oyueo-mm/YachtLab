import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { NEXT_BOARDS } from "../src/play/nextgfx/scenes";
import { LAB_PROTOTYPE_BOARDS, LAB_PROPOSAL_BOARDS } from "../src/play/nextgfx/scenes/lab-prototypes";
import { NEXT_BOARD_ROLLOUT, NEXT_BOARD_SCENES } from "../src/play/next-board-rollout";
import { AFFINITY_NOTE, CELESTIAL_TEXT } from "../src/lab/nextgfx/celestial-text";

/**
 * CELESTIAL-INFERNAL-7 (D-1690): "천국"·"지옥" redrawn from nothing as admin-lab comparison scenes ("board.heaven.r5", "board.hell.r5"): a new composition, new forms,
 * new detail. They are neither a regrade of the product picture nor a variant of the second or third proposal. The product boards are not touched.
 */
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const root = join(__dirname, "..");
const ids = ["board.heaven.r5", "board.hell.r5"];
const read = (p: string) => readFileSync(join(root, p), "utf8");
const drawOf = (id: string) => (LAB_PROPOSAL_BOARDS.find((b) => b.id === id)!.factory() as unknown as { drawFs: string }).drawFs;

describe("the redrawn boards stay in the lab", () => {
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
    const allowed = ["src/play/nextgfx/scenes/celestial5/", "src/lab/nextgfx/", "src/play/nextgfx/scenes/lab-prototypes.ts"];
    const users = walk(join(root, "src")).filter((f) => /\.(ts|tsx|css)$/.test(f) && /board\.(heaven|hell)\.r5\b/.test(readFileSync(f, "utf8"))).map((f) => relative(root, f));
    expect(users.length).toBeGreaterThan(0);
    for (const u of users) expect(allowed.some((a) => u.startsWith(a) || u === a), u).toBe(true);
    for (const f of walk(join(root, "worker/src")).filter((x) => /\.ts$/.test(x))) expect(readFileSync(f, "utf8"), f).not.toMatch(/board\.(heaven|hell)\.r5\b/);
  });
  it("have lab texts and affinity notes", () => {
    for (const id of ids) {
      expect(CELESTIAL_TEXT[id].name).toMatch(/새 그림/);
      expect(AFFINITY_NOTE[id]).toHaveLength(3);
    }
  });
});

describe("the redrawn boards are new pictures, not a regrade or an old variant", () => {
  it("do not reuse the shaders or layouts of the product, second or third proposals", () => {
    for (const f of ["heaven5.ts", "hell5.ts", "kit5.ts", "index.ts"]) {
      const code = read(`src/play/nextgfx/scenes/celestial5/${f}`);
      expect(code, f).not.toMatch(/celestial2\/(heaven2|hell2|layout2)|celestial3|celestial4|celestial\/layout|grade4/);
    }
  });
  it("the second-pass shaders are unchanged by them", () => {
    for (const id of ["board.heaven.v2", "board.hell.v2"]) { // the second pass, the product until D-1694
      const fs = (LAB_PROTOTYPE_BOARDS.find((b) => b.id === id)!.factory() as unknown as { drawFs: string }).drawFs;
      expect(fs).toContain("V = step(.5, uVar);");
    }
  });
  it("keep the level model: still at Lv.1, motion from the clock at Lv.2, dice fields and the dice affinity at Lv.3", () => {
    for (const id of ids) {
      const fs = drawOf(id);
      expect(fs).toContain("uLv > 1.5");
      expect(fs).toContain("uAff");
      expect(fs).toContain("texture(uS, vUv)");
      expect(fs).toContain("uBigAge");
    }
  });
  it("draw their world about the stair's foot, smaller on a narrow tray, instead of cropping it", () => {
    for (const id of ids) expect(drawOf(id)).toMatch(/min\(1\., uA \/ 1\.6\)/);
  });
});
