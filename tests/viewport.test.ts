import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MQ } from "../src/ui/viewport";

/** MOBILE-LAND (D-249): the breakpoints in code and in the shared stylesheet stay the same strings. */
describe("shared viewport breakpoints", () => {
  const css = readFileSync(new URL("../src/ui/layout-base.css", import.meta.url), "utf8");
  it("documents every query from viewport.ts in layout-base.css", () => {
    for (const query of Object.values(MQ)) expect(css).toContain(query);
  });
  it("loads the base before every other stylesheet", () => {
    const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
    const imports = [...main.matchAll(/^import "(\.\/[^"]+\.css)";$/gm)].map((m) => m[1]);
    expect(imports[0]).toBe("./ui/layout-base.css");
  });
});
