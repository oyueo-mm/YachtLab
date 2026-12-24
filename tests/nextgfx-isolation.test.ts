import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NEXT_BOARDS } from "../src/play/nextgfx/scenes";
import { NEXT_BOARD_ROLLOUT, NEXT_BOARD_SCENES } from "../src/play/next-board-rollout";
import { QUALITY } from "../src/play/nextgfx/core";

/** ENGINE-NEXT-2B/3: the next-generation boards are presentation only (D-1230, D-1240). Runtime and scenes: src/play/nextgfx; the lab UI: src/lab/nextgfx. */
const root = join(__dirname, "../src/play/nextgfx");
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const files = walk(root).filter((f) => /\.(ts|tsx)$/.test(f));

describe("nextgfx isolation", () => {
  it("reads the cosmetic event bus only: no dice values, rules, scores, AI, economy, network or storage", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/from "\.\.\/(\.\.\/)*(engine|ai|dp|match|replay|economy|server|client|online)\b/);
      expect(src, f).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|Math\.random\(\)/);
    }
  });
  it("loads lazily: only the lab, the board layer's mount module and the layer itself reach the scenes", () => {
    const users = walk(join(__dirname, "../src")).filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes("/nextgfx/") && /(from|import\() ?"[^"]*nextgfx\//.test(readFileSync(f, "utf8"))).map((f) => f.replace(/.*\/src\//, "src/")).sort();
    // NATURE-CREATURES-1: the Canvas2D fallback of the nature boards reaches the creatures through one dynamic import (and a type-only import), nothing else
    // CELESTIAL-INFERNAL-3: the Canvas2D living layer of heaven and hell is one dynamic import too (celestial-overlay.ts)
    // DESIGN-REVIEW-1: a board art candidate on the game of a comparison page (labs only) is one dynamic import of main.tsx; DesignLab only lists the committed packs
    // GRAPHICS-METHOD-1 (D-1711): the 3D space candidate runs on the board runtime; tests/graphics-method.test.ts checks that only the lab reaches src/lab/graphics
    // SPACE-3D-1 (D-1692): the 3D space lab shows the board in use beside the candidate, through dynamic imports only
    // the board won from the lab's crane opens as its own scene (board-place.ts), for the lab's candidate look only
    expect(users).toEqual(["src/design/pack.ts", "src/lab/CosmeticsLab.tsx", "src/lab/DesignLab.tsx", "src/lab/graphics/SpaceLab.tsx", "src/lab/graphics/SpaceProbe.tsx", "src/lab/graphics/board-place.ts", "src/lab/graphics/space/quality.ts", "src/lab/graphics/space/space-scene.ts", "src/lab/space3d/CourtProbe.tsx", "src/lab/space3d/HellSpaceLab.tsx", "src/play/celestial-overlay.ts", "src/play/creature-scene.ts", "src/play/next-board-mount.ts"]);
    for (const f of ["HellSpaceLab", "CourtProbe"]) expect(readFileSync(join(__dirname, `../src/lab/space3d/${f}.tsx`), "utf8").match(/^import (?!type).*nextgfx\//gm) ?? []).toEqual([]);
    const main = readFileSync(join(__dirname, "../src/main.tsx"), "utf8");
    expect(main).toMatch(/import\("\.\/design\/pack"\)/);
    expect(main).not.toMatch(/from "\.\/design\/pack"/);
    const ov = readFileSync(join(__dirname, "../src/play/celestial-overlay.ts"), "utf8");
    expect(ov).toMatch(/import\("\.\/nextgfx\/scenes\/celestial\/fallback"\)/);
    expect(ov.match(/^import (?!type).*nextgfx\//gm) ?? []).toEqual([]);
    const cs = readFileSync(join(__dirname, "../src/play/creature-scene.ts"), "utf8");
    expect(cs).toMatch(/import\("\.\/nextgfx\/creatures\/canvas"\)/);
    expect(cs.match(/^import (?!type).*nextgfx\//gm) ?? []).toEqual([]);
    expect(readFileSync(join(__dirname, "../src/lab/CosmeticsLab.tsx"), "utf8")).toMatch(/lazy\(\(\) => import\("\.\/nextgfx\/NextGfxLab"\)\)/);
    const layer = readFileSync(join(__dirname, "../src/play/BoardFxLayer.tsx"), "utf8");
    expect(layer).toMatch(/import\("\.\/next-board-mount"\)/);
    expect(layer).not.toMatch(/from "\.\/nextgfx/);
  });
  it("the rollout list only names boards that have a scene, and the scene list is the registry", () => {
    expect([...NEXT_BOARDS.map((b) => b.id)].sort()).toEqual([...NEXT_BOARD_SCENES].sort());
    for (const id of NEXT_BOARD_ROLLOUT) expect(NEXT_BOARD_SCENES).toContain(id);
  });
  it("every board has its own scene, and the quality tiers ascend", () => {
    for (const b of NEXT_BOARDS) expect(b.factory().id).toBe(b.id);
    expect(QUALITY.low.sim).toBeLessThan(QUALITY.mid.sim);
    expect(QUALITY.mid.sim).toBeLessThan(QUALITY.high.sim);
    expect(QUALITY.low.particles).toBeLessThan(QUALITY.high.particles);
  });
  it("the metrics and the test handle live in the lab component only", () => {
    for (const f of files.filter((x) => !x.endsWith("NextGfxLab.tsx"))) expect(readFileSync(f, "utf8"), f).not.toMatch(/__yachtlabNextGfx/);
  });
});
