import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { DESIGN_SCREENS, parseDesign } from "../src/design/variant";
import { exampleAnswer, exampleSnapshot } from "../src/design/frame";
import { ITEMS } from "../src/economy/live/catalog";

describe("DESIGN-REVIEW-1 comparison pages", () => {
  it("does nothing while the labs are closed, whatever the address says", () => {
    for (const q of ["?design=home", "?design=current", "?design=home,table,result"]) expect(parseDesign(q, false)).toEqual({ frame: false, on: [] });
  });
  it("turns on only known screens; `current` is an isolated page with the live design", () => {
    expect(parseDesign("", true)).toEqual({ frame: false, on: [] });
    expect(parseDesign("?design=current", true)).toEqual({ frame: true, on: [] });
    expect(parseDesign("?design=table,home,nope", true)).toEqual({ frame: true, on: ["home", "table"] });
  });
  it("every rule of a candidate sheet is scoped to its own screen, so a loaded sheet cannot change another one", () => {
    for (const screen of DESIGN_SCREENS) {
      const css = readFileSync(`src/design/${screen}.css`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media[^{]*\{/g, "").replace(/\{[^{}]*\}/g, "\n");
      const scope = screen === "home" ? /home-next|\.hn-/ : new RegExp(`data-design~="${screen}"`);
      for (const line of css.split("\n").map((l) => l.trim()).filter((l) => l && l !== "}")) expect(line, screen).toMatch(scope);
    }
  });
  it("no other source file loads the candidates or the example data at start", () => {
    const boot = readFileSync("src/design/boot.ts", "utf8");
    expect(boot).not.toMatch(/import .* from "\.\/(frame|candidates)"/);
    expect(readdirSync("src/design/art")).toEqual(["home-dice.webp"]);
    expect(existsSync("src/design/candidates.ts")).toBe(true);
    expect(readFileSync("src/main.tsx", "utf8")).toContain('await import("./design/candidates")');
  });
  it("the example member uses real catalogue items and knows no purchase or match route", () => {
    const ids = new Set(ITEMS.map((i) => i.id));
    for (const i of exampleSnapshot().inventory) expect(ids.has(i.id), i.id).toBe(true);
    for (const path of ["/api/me/shop/buy", "/api/me/shop/upgrade", "/api/match", "/api/rooms", "/api/stats"]) expect(exampleAnswer(path)).toBeNull();
  });
});
