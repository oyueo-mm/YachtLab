import { describe, expect, it } from "vitest";
import { ART_PACK_FORMAT, LIMITS, estimateTextureMB, manifestFromNames, parseManifest, resolveLighting, resolveRipple } from "../src/play/nextgfx/artpack/manifest";
import { artToTray, coverK } from "../src/play/nextgfx/artpack/scene";

const ok = () => ({ format: ART_PACK_FORMAT, id: "deep_sea.t", theme: "deep_sea", name: "t", license: "owner-generated, tool terms checked 2026-12-12", credit: "x", images: { base: "base.png", s: "s.png" }, base: "base" });

/** ART-RESET-1: the art pack manifest is the contract between finished art and the engine (docs/art/ART-PACK-SPEC.md). */
describe("art pack manifest", () => {
  it("accepts the smallest pack: a base picture and a stated origin", () => {
    const r = parseManifest(ok());
    expect(r.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(r.manifest?.base).toBe("base");
  });
  it("refuses a pack with no stated origin or an unknown picture key", () => {
    expect(parseManifest({ ...ok(), license: "" }).manifest).toBeNull();
    const bad = parseManifest({ ...ok(), sprites: [{ id: "a", image: "missing", x: 0.5, y: 0.5, w: 0.1 }] });
    expect(bad.manifest).toBeNull();
    expect(bad.issues.some((i) => /missing/.test(i.msg))).toBe(true);
    expect(parseManifest({ ...ok(), format: "other" }).manifest).toBeNull();
    expect(parseManifest("nope").manifest).toBeNull();
  });
  it("enforces the object, particle and overlay limits", () => {
    const sprites = Array.from({ length: LIMITS.sprites + 1 }, (_, i) => ({ id: `s${i}`, image: "s", x: 0.5, y: 0.5, w: 0.1 }));
    expect(parseManifest({ ...ok(), sprites }).manifest).toBeNull();
    const emitters = [{ id: "a", image: "s", kind: "fall", count: 300, size: 0.02 }, { id: "b", image: "s", kind: "rise", count: 300, size: 0.02 }];
    expect(parseManifest({ ...ok(), emitters }).manifest).toBeNull();
    expect(parseManifest({ ...ok(), sprites: [{ id: "a", image: "s", x: 0.5, y: 0.5, w: 0.1 }, { id: "a", image: "s", x: 0.2, y: 0.5, w: 0.1 }] }).manifest).toBeNull();
  });
  it("warns, but still loads, when lighting has nothing to light or a ripple has nowhere to go", () => {
    const r = parseManifest({ ...ok(), lighting: { strength: 0.8 }, reactions: { ripple: { amplitude: 0.01, speed: 0.5, wavelength: 0.1, decay: 1 } } });
    expect(r.manifest).not.toBeNull();
    expect(r.issues.filter((i) => i.level === "warn").length).toBe(2);
  });
  it("clamps values to what the engine supports", () => {
    expect(resolveLighting(parseManifest({ ...ok(), lighting: { strength: 9, key: { angle: 90, height: 0, intensity: 9 } } }).manifest!).strength).toBe(1);
    expect(resolveLighting(ok() as never).strength).toBe(0);
    expect(resolveRipple({ ...ok(), reactions: { ripple: { amplitude: 5, speed: 0, wavelength: 0, decay: 99 } } } as never)!.amplitude).toBe(0.05);
    expect(resolveRipple(ok() as never)).toBeNull();
  });
  it("builds a pack from file names when there is no manifest.json", () => {
    const r = manifestFromNames(["base.png", "depth.png", "Emissive.PNG", "interact.png", "sprite-a.png", "sprite-b.webp", "particle-fall.png", "overlay-rays.png", "readme.txt", "weird.png"], "sakura", "t");
    expect(r.manifest?.maps).toMatchObject({ depth: "depth", emissive: "emissive", interact: "interact" });
    expect(r.manifest?.sprites?.length).toBe(2);
    expect(r.manifest?.emitters?.[0].kind).toBe("fall");
    expect(r.manifest?.overlays?.[0].blend).toBe("add");
    expect(r.ignored.sort()).toEqual(["readme.txt", "weird.png"]);
    expect(parseManifest(r.manifest).manifest).not.toBeNull();
    expect(manifestFromNames(["depth.png"], "sakura", "t").manifest).toBeNull();
  });
  it("estimates texture memory from decoded sizes", () => {
    expect(estimateTextureMB([[1024, 1024]])).toBeCloseTo(5.36, 1);
  });
  it("places art space on the tray the way a cover fit crops it", () => {
    // a tray as wide as the art: identity (y flipped to GL's up)
    expect(artToTray(0.25, 0.25, 1.6, 1.6)).toEqual([0.25, 0.75]);
    // a wider tray crops the art's top and bottom: the art's edge falls outside the tray
    const [, v] = artToTray(0.5, 0, 2.4, 1.6);
    expect(v).toBeGreaterThan(1);
    // a narrower tray crops the sides
    const [u] = artToTray(0, 0.5, 1.0, 1.6);
    expect(u).toBeLessThan(0);
    expect(coverK(1.6, 1.6)).toEqual({ kx: 1, ky: 1 });
  });
});
