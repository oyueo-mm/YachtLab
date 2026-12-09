import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NEXT_BOARDS } from "../src/lab/nextgfx/scenes";
import { QUALITY } from "../src/lab/nextgfx/core";

/** ENGINE-NEXT-2B: the next-generation board lab is presentation only and lives in the admin lab chunk (D-1230). */
const root = join(__dirname, "../src/lab/nextgfx");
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
  it("only the cosmetics lab loads it, lazily", () => {
    const users = walk(join(__dirname, "../src")).filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes("/lab/nextgfx/") && /nextgfx\//.test(readFileSync(f, "utf8"))).map((f) => f.replace(/.*\/src\//, "src/"));
    expect(users).toEqual(["src/lab/CosmeticsLab.tsx"]);
    expect(readFileSync(join(__dirname, "../src/lab/CosmeticsLab.tsx"), "utf8")).toMatch(/lazy\(\(\) => import\("\.\/nextgfx\/NextGfxLab"\)\)/);
  });
  it("the game's board layer never imports it (operating boards unchanged)", () => {
    for (const f of ["src/play/BoardFx.tsx", "src/play/BoardFxLayer.tsx", "src/play/board-scene.ts"]) expect(readFileSync(join(__dirname, "..", f), "utf8"), f).not.toMatch(/nextgfx/);
  });
  it("lists the five boards of the brief, each with its own scene, and the quality tiers ascend", () => {
    expect(NEXT_BOARDS.map((b) => b.id)).toEqual(["board.deep_sea", "board.zen_garden", "board.sakura", "board.meadow", "board.ink_landscape"]);
    for (const b of NEXT_BOARDS) expect(b.factory().id).toBe(b.id);
    expect(QUALITY.low.sim).toBeLessThan(QUALITY.mid.sim);
    expect(QUALITY.mid.sim).toBeLessThan(QUALITY.high.sim);
    expect(QUALITY.low.particles).toBeLessThan(QUALITY.high.particles);
  });
  it("the metrics and the test handle live in the lab component only", () => {
    for (const f of files.filter((x) => !x.endsWith("NextGfxLab.tsx"))) expect(readFileSync(f, "utf8"), f).not.toMatch(/__yachtlabNextGfx/);
  });
});
