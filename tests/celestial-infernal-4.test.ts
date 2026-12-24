import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { NEXT_BOARDS } from "../src/play/nextgfx/scenes";
import { LAB_PROPOSAL_BOARDS, LAB_PROTOTYPE_BOARDS } from "../src/play/nextgfx/scenes/lab-prototypes";
import { NEXT_BOARD_ROLLOUT, NEXT_BOARD_SCENES } from "../src/play/next-board-rollout";
import { MOMENT_VARIANT_IDS } from "../src/play/nextgfx/variants";
import { FL3, HEAVEN3, HELL3, HZ3 } from "../src/play/nextgfx/scenes/celestial3/layout3";
import { hexVec } from "../src/play/nextgfx/scenes/celestial/layout";
import { AFFINITY_NOTE, CELESTIAL_TEXT, CELESTIAL_VARIANT_TEXT } from "../src/lab/nextgfx/celestial-text";
import { COLLECTION7_KO } from "../src/i18n/collection7-ko";

/**
 * CELESTIAL-INFERNAL-4 (D-1426, D-1427): the third-pass improvement proposals of the heaven and hell boards ("board.heaven.r3", "board.hell.r3") are admin-lab
 * comparison scenes. The product boards stay as they are until the OWNER chooses; nothing of the proposals reaches the game, the shop, the draw pools or the rollout.
 */
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const src = join(__dirname, "../src");
const proposals = ["board.heaven.r3", "board.hell.r3"];

describe("the third-pass proposals stay in the lab", () => {
  it("are registered for the lab only, apart from the product boards and the earlier passes", () => {
    expect(LAB_PROPOSAL_BOARDS.map((b) => b.id).filter((id) => id.endsWith(".r3"))).toEqual(proposals);   // ".r4" (CELESTIAL-INFERNAL-6) joins the same lab list
    expect(LAB_PROTOTYPE_BOARDS.map((b) => b.id)).toEqual(["board.heaven.v1", "board.hell.v1", "board.heaven.v2", "board.hell.v2"]);
    for (const id of proposals) {
      expect(NEXT_BOARDS.map((b) => b.id)).not.toContain(id);
      expect(NEXT_BOARD_SCENES).not.toContain(id);
      expect(NEXT_BOARD_ROLLOUT.has(id)).toBe(false);
    }
    for (const b of LAB_PROPOSAL_BOARDS) expect(b.factory().id).toBe(b.id);
  });
  it("no game, economy or server file names them", () => {
    const allowed = ["src/play/nextgfx/scenes/celestial3/", "src/lab/nextgfx/", "src/play/nextgfx/scenes/lab-prototypes.ts", "src/play/nextgfx/variants.ts"];
    const users = walk(src).filter((f) => /\.(ts|tsx|css)$/.test(f) && /board\.(heaven|hell)\.r3\b/.test(readFileSync(f, "utf8"))).map((f) => relative(join(src, ".."), f));
    expect(users.length).toBeGreaterThan(0);
    for (const u of users) expect(allowed.some((a) => u.startsWith(a) || u === a), u).toBe(true);
    const worker = join(__dirname, "../worker/src");
    for (const f of walk(worker).filter((x) => /\.ts$/.test(x))) expect(readFileSync(f, "utf8"), f).not.toMatch(/board\.(heaven|hell)\.r3\b/);
  });
  it("offer three directions each with lab texts, and the dice-collection notes of both boards", () => {
    for (const id of proposals) {
      expect(MOMENT_VARIANT_IDS[id]).toEqual([0, 1, 2]);
      expect(CELESTIAL_VARIANT_TEXT[id]).toHaveLength(3);
      expect(CELESTIAL_TEXT[id].name).toMatch(/개선안/);
      expect(AFFINITY_NOTE[id]).toHaveLength(3);
    }
    // the dice are named by the OWNER's short names everywhere the lab shows them
    for (const id of proposals) expect(AFFINITY_NOTE[id].join(" ")).toMatch(/천사|악마/);
    expect(COLLECTION7_KO.name.heavenWing).toBe("천사");
    expect(COLLECTION7_KO.name.hellEmber).toBe("악마");
  });
});

describe("palettes and layout", () => {
  it("have one palette per direction, valid colours, and a terrace under the horizon", () => {
    expect(FL3).toBeLessThan(HZ3);
    expect(HEAVEN3.pal).toHaveLength(3);
    expect(HEAVEN3.sun).toHaveLength(3);
    expect(HEAVEN3.rays).toHaveLength(3);
    expect(HELL3.pal).toHaveLength(3);
    for (const arr of [HELL3.lava, HELL3.smoke, HELL3.glow]) expect(arr).toHaveLength(3);
    for (const p of [...HEAVEN3.pal, ...HELL3.pal]) for (const v of Object.values(p)) { expect(v).toMatch(/^#[0-9a-f]{6}$/i); for (const c of hexVec(v)) expect(c).toBeGreaterThanOrEqual(0); }
    for (const [x, y] of HEAVEN3.sun) { expect(Math.abs(x)).toBeLessThanOrEqual(1); expect(y).toBeGreaterThan(HZ3); expect(y).toBeLessThan(1); }
  });
});
