import { afterEach, describe, expect, it, vi } from "vitest";

/** A still is one long task (draw + readback). Rendered while dice fly it froze the throw for ~0.4 s and the dice then jumped (PR #880 CI, preview-dice-resize). */
describe("dice stills wait for the dice", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  it("starts no render while a throw is in the air, and renders once it has landed", async () => {
    // asking for a canvas is the sign that a render began (it goes no further here: there is no WebGL)
    const canvas = vi.fn(() => { throw new Error("no WebGL"); });
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("document", { createElement: canvas, createElementNS: canvas });
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
    const { beginDiceMotion } = await import("../src/dice-motion");
    const { diceThumbnail } = await import("../src/dice3d/thumbnail");
    const land = beginDiceMotion(60_000);
    let settled = false;
    const still = diceThumbnail(null, 64).then((url) => ((settled = true), url));
    await new Promise((r) => setTimeout(r, 600)); // longer than the idle wait (400 ms at most)
    expect(canvas).not.toHaveBeenCalled();
    expect(settled).toBe(false);
    land();
    expect(await still).toBeNull();
    expect(canvas).toHaveBeenCalled();
  });
});
