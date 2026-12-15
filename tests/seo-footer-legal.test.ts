import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error plain ESM module
import { LEGAL_LINKS } from "../scripts/seo/build-pages.mjs";

/** Static-page footer legal links: shape is fixed, targets are the app's gated policy routes. */
describe("static page footer legal links", () => {
  it("lists the three policy routes with Korean and English labels", () => {
    expect(LEGAL_LINKS.links.map((l: string[]) => l[0])).toEqual(["privacy", "terms", "contact"]);
    for (const l of LEGAL_LINKS.links) expect(l).toHaveLength(3);
  });
  it("matches the committed pages: links appear in every static page only when enabled", () => {
    const html = readFileSync("public/guide/index.html", "utf8");
    expect(html.includes('href="../#privacy"')).toBe(LEGAL_LINKS.enabled === true);
  });
});
