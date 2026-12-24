import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RIM, Splats } from "../src/play/nextgfx/kit";

/** TRACK-D (OWNER 12-12 §4): a resting die hides what is drawn under it, so the boards answer around it; big moments belong to Lv.3. */
describe("enhancement rules of the WebGL2 boards", () => {
  it("a resting die is answered on two points of its rim, never at its centre", () => {
    const sp = new Splats();
    sp.addRim(0.8, 0.5, 3, 0.07, 0.4, 0, 0.3);
    expect(sp.n).toBe(2);
    for (let i = 0; i < sp.n; i++) {
      const d = Math.hypot(sp.a[i * 4] - 0.8, sp.a[i * 4 + 1] - 0.5);
      expect(d).toBeCloseTo(RIM, 4);
      expect(sp.a[i * 4 + 2]).toBeCloseTo(0.07 * 0.8, 4);
      expect(sp.a[i * 4 + 3]).toBeCloseTo(0.4, 4);
      expect(sp.b[i * 4 + 1]).toBeCloseTo(0.3, 4);
    }
    // the two points are opposite each other, and another die gets another angle
    expect(sp.a[0] + sp.a[4]).toBeCloseTo(1.6, 4);
    const sq = new Splats();
    sq.addRim(0.8, 0.5, 4, 0.07, 0.4);
    expect(sq.a[0]).not.toBeCloseTo(sp.a[0], 3);
  });
  const dir = join(__dirname, "../src/play/nextgfx/scenes");
  const files = readdirSync(dir).filter((f) => f.endsWith(".ts"));
  it("no scene puts a splat at the centre of a resting die", () => {
    for (const f of files) {
      const src = readFileSync(join(dir, f), "utf8");
      expect(src, f).not.toMatch(/d\.resting\)\s*(\{[^}]*)?sp\.add\(d\.x, d\.y/);
      expect(src, f).not.toMatch(/\n\s+if \(d\.resting\) \{\s*\n[^}]*\bsp\.add\(d\.x, d\.y/);
    }
  });
  it("the big moments are drawn from Lv.3 only", () => {
    for (const f of files) expect(readFileSync(join(dir, f), "utf8"), f).not.toMatch(/rt\.level >= 2 && this\.big\.active/);
  });
});

describe("lab-only moment proposals", () => {
  it("production boards stay on variant 0 until the OWNER picks a proposal", async () => {
    const { MOMENT_VARIANT_IDS, momentVariant, setMomentVariant } = await import("../src/play/nextgfx/variants");
    for (const id of Object.keys(MOMENT_VARIANT_IDS)) {
      expect(momentVariant(id)).toBe(0);
      expect(MOMENT_VARIANT_IDS[id][0]).toBe(0);
    }
    setMomentVariant("board.marble.v2", 2);
    expect(momentVariant("board.marble.v2")).toBe(2);
    setMomentVariant("board.marble.v2", 0);
    expect(momentVariant("board.marble.v2")).toBe(0);
  });
});
