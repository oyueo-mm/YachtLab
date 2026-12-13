import { describe, expect, it } from "vitest";
import { layoutCircuit } from "../src/play/nextgfx/scenes/neon-circuit";

/** NEON-REBUILD-1 (D-1400): the wiring of the black-glass neon board is data, so its structure can be checked without a GPU. */
const ASPECTS = [0.85, 1.2, 1.55, 2.1, 2.7];
describe("네온 회로 배치", () => {
  it("is deterministic: the same aspect always gives the same board", () => {
    for (const A of ASPECTS) expect(JSON.stringify(layoutCircuit(A))).toBe(JSON.stringify(layoutCircuit(A)));
  });
  it("keeps every wire, pad and via inside the tray", () => {
    for (const A of ASPECTS) {
      const L = layoutCircuit(A);
      for (const w of L.wires) for (const p of w.pts) {
        expect(p.x, `A=${A}`).toBeGreaterThanOrEqual(-0.05);
        expect(p.x).toBeLessThanOrEqual(A + 0.05);
        expect(p.y).toBeGreaterThanOrEqual(-0.05);
        expect(p.y).toBeLessThanOrEqual(1.05);
      }
      for (const v of L.vias) { expect(v.x).toBeGreaterThan(0); expect(v.x).toBeLessThan(A); expect(v.y).toBeGreaterThan(0); expect(v.y).toBeLessThan(1); }
    }
  });
  it("places chips without overlap and wires every chip", () => {
    for (const A of ASPECTS) {
      const L = layoutCircuit(A);
      L.chips.forEach((a, i) => L.chips.slice(i + 1).forEach((b) => {
        const overlap = Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 && Math.abs(a.cy - b.cy) < (a.h + b.h) / 2;
        expect(overlap, `A=${A}: chips ${i} overlap`).toBe(false);
      }));
      for (const c of L.chips) {
        const touching = L.wires.filter((w) => [w.pts[0], w.pts[w.pts.length - 1]].some((p) => Math.abs(p.x - c.cx) <= c.w / 2 + 0.03 && Math.abs(p.y - c.cy) <= c.h / 2 + 0.03));
        expect(touching.length, `A=${A}: a chip has no wiring`).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it("gives the simulation entry points inside the tray (world units, y up)", () => {
    for (const A of ASPECTS) {
      const L = layoutCircuit(A);
      expect(L.sources.length).toBeGreaterThanOrEqual(6);
      for (const s of L.sources) { expect(s.x).toBeGreaterThan(0); expect(s.x).toBeLessThan(A); expect(s.y).toBeGreaterThan(0); expect(s.y).toBeLessThan(1); }
    }
  });
});
