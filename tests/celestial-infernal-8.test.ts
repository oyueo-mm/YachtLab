import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NEXT_BOARDS } from "../src/play/nextgfx/scenes";
import { NEXT_BOARD_ROLLOUT, NEXT_BOARD_SCENES } from "../src/play/next-board-rollout";
import { parseManifest } from "../src/play/nextgfx/artpack/manifest";
import { MOMENT_VARIANT_IDS } from "../src/play/nextgfx/variants";
import { CELESTIAL_TEXT, CELESTIAL_VARIANT_TEXT } from "../src/lab/nextgfx/celestial-text";
import { CELESTIAL_PACK_BOARDS, CELESTIAL_PACK_VARIANTS } from "../src/lab/nextgfx/celestial-packs";

/**
 * CELESTIAL-INFERNAL-7 (D-1691): the heaven and hell boards as finished pictures ("board.heaven.r6", "board.hell.r6", art-packs/heaven|hell/r6-*) moved by the
 * art-pack engine. Lab only: not in the game's board list, rollout or catalogue; the product boards are untouched.
 */
const root = join(__dirname, "..");
const ids = ["board.heaven.r6", "board.hell.r6"];
const dirs = (theme: string) => readdirSync(join(root, "art-packs", theme)).filter((n) => n.startsWith("r6-")).sort();
const counts: Record<string, number> = { "board.heaven.r6": 3, "board.hell.r6": 4 };

describe("the finished-picture boards stay in the lab", () => {
  it("are registered for the lab only, never in the game's board list, rollout or catalogue", () => {
    expect(CELESTIAL_PACK_BOARDS.map((b) => b.id)).toEqual(ids);
    for (const id of ids) {
      expect(NEXT_BOARDS.map((b) => b.id)).not.toContain(id);
      expect(NEXT_BOARD_SCENES).not.toContain(id);
      expect(NEXT_BOARD_ROLLOUT.has(id)).toBe(false);
      expect(MOMENT_VARIANT_IDS[id]).toBeUndefined();
      expect(CELESTIAL_TEXT[id].name).toMatch(/새 그림/);
      expect(CELESTIAL_VARIANT_TEXT[id]).toHaveLength(counts[id]);
      expect(CELESTIAL_PACK_VARIANTS[id]).toHaveLength(counts[id]);
    }
    expect(CELESTIAL_PACK_BOARDS.map((b) => b.factory().id)).toEqual(ids);
  });
  it("one pack per variant, each a valid art pack with its credit and licence and every file present", () => {
    for (const [theme, id] of [["heaven", "board.heaven.r6"], ["hell", "board.hell.r6"]] as const) {
      const names = dirs(theme);
      expect(names).toHaveLength(counts[id]);
      let total = 0;
      for (const n of names) {
        const dir = join(root, "art-packs", theme, n);
        const { manifest, issues } = parseManifest(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")));
        expect(issues.filter((i) => i.level === "error"), n).toEqual([]);
        expect(manifest!.license, n).toMatch(/Apache-2\.0/);
        expect(manifest!.credit, n).toBeTruthy();
        for (const f of Object.values(manifest!.images)) expect(existsSync(join(dir, f as string)), `${n}/${f}`).toBe(true);
        const bytes = readdirSync(dir).reduce((s, f) => s + statSync(join(dir, f)).size, 0);
        expect(bytes, n).toBeLessThan(8 * 1024 * 1024);
        total += bytes;
      }
      expect(total).toBeLessThan(40 * 1024 * 1024);
    }
  });
  it("keep to the UI rules: the lab texts are Korean, the code carries none", () => {
    const src = readFileSync(join(root, "src/lab/nextgfx/celestial-packs.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(src).not.toMatch(/[\u3131-\uD79D]/);
  });
});
