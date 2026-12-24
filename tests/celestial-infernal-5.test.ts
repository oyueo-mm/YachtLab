import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HEAVEN_FX, HELL_FX } from "../src/play/nextgfx/scenes/celestial2/fx4";
import { heaven2Scene } from "../src/play/nextgfx/scenes/celestial2/heaven2";
import { hell2Scene } from "../src/play/nextgfx/scenes/celestial2/hell2";

/**
 * CELESTIAL-INFERNAL-5 (D-1428, OWNER 12-15 05:08 final direction): the product boards keep their artwork; only effects are improved, and only from Lv.2.
 * The pixel identity of the Lv.1 still (before/after) was checked on the rendered canvas; these tests pin the structure that guarantees it.
 */
const root = join(__dirname, "../src/play/nextgfx/scenes");
const read = (f: string) => readFileSync(join(root, f), "utf8");

describe("effect-only layers", () => {
  it("every effect function returns the colour untouched below Lv.2", () => {
    expect(HEAVEN_FX).toMatch(/vec3 heavenFx\(vec3 col, vec2 q, vec2 grad\)\{\s*if \(uLv < 1\.5\) return col;/);
    expect(HELL_FX).toMatch(/vec3 hellFx\(vec3 col, vec2 q\)\{\s*if \(uLv < 1\.5\) return col;/);
  });
  it("the scenes call them after the artwork and every other change in main is gated by uLv", () => {
    const heaven = read("celestial2/heaven2.ts"), hell = read("celestial2/hell2.ts");
    expect(heaven).toContain("col = heavenFx(col, q, grad);");
    expect(hell).toContain("col = hellFx(col, q);");
    // the only places that alter the picture besides the layer: the shimmer of the air and the flow in the cracks, both multiplied by step(1.5, uLv)
    expect(hell).toMatch(/q\.x \+= step\(1\.5, uLv\)/);
    expect(hell).toMatch(/float flow = step\(1\.5, uLv\)/);
    expect(hell).toMatch(/\+ flow \* \.28\)/);
    expect(hell).toMatch(/\+ \.06 \* flow\)/);
  });
  it("the shell binds the level and the scenes still build their own ids", () => {
    expect(read("celestial/base.ts")).toContain('f("uLv", this.rt.level)');
    expect(heaven2Scene().id).toBe("board.heaven.v2");
    expect(hell2Scene().id).toBe("board.hell.v2");
  });
  it("adds no artwork: no new object, outline or palette entry in the layer", () => {
    for (const fx of [HEAVEN_FX, HELL_FX]) {
      expect(fx).not.toMatch(/sdBox|sdEll|sdSeg|solid\(|island\(|cumulus\(|temple\(/);
    }
  });
});
