import { describe, expect, it, vi } from "vitest";
import { zenFloor } from "../src/play/board-art/zen";

/**
 * The zen garden floor is baked in two per-pixel passes (1.5 s on a desktop, several times that on a phone). As one long task it froze
 * taps and frames, and the CI shop tests hit their 45 s limit on it; it must hand the thread back in short slices.
 */
describe("zenFloor", () => {
  it("bakes in slices (yields to the event loop many times) and still returns the canvas", async () => {
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k) => {
        if (k === "createImageData") return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
        if (k === "measureText") return () => ({ width: 1 });
        return k in t ? t[k as string] : () => ctx;
      },
      set: (t, k, v) => ((t[k as string] = v), true),
    });
    const canvas = { width: 0, height: 0, getContext: () => ctx };
    vi.stubGlobal("document", { createElement: () => canvas });
    const yields = vi.spyOn(globalThis, "setTimeout");
    try {
      const out = await zenFloor(720, 300, 1);
      expect(out).toBe(canvas);
      const slices = yields.mock.calls.filter((c) => c[1] === 0).length;
      expect(slices, "yields while baking").toBeGreaterThan(8);
    } finally {
      yields.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
