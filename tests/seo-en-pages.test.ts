import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error plain ESM build script
import { EN_PUBLIC } from "../scripts/seo/build-pages.mjs";
// @ts-expect-error plain ESM content module
import { EN_PAGES } from "../scripts/seo/en-content.mjs";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("English static pages gate", () => {
  it("while en-public.json is off the pages are noindex, out of the sitemap and not hreflang-linked", () => {
    if (EN_PUBLIC) return;
    const sitemap = read("public/sitemap.xml");
    for (const page of EN_PAGES as { path: string }[]) {
      const html = read(`public/${page.path}index.html`);
      expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
      expect(sitemap).not.toContain(`${page.path}`);
    }
    expect(read("public/guide/index.html")).not.toContain('hreflang="en"');
    expect(read("public/faq/index.html")).not.toContain('hreflang="en"');
  });
  it("when public the pages are indexable and pair with the Korean pages", () => {
    if (!EN_PUBLIC) return;
    const sitemap = read("public/sitemap.xml");
    for (const page of EN_PAGES as { path: string }[]) {
      const html = read(`public/${page.path}index.html`);
      expect(html).not.toContain("noindex");
      expect(html).toContain('hreflang="x-default"');
      expect(sitemap).toContain(`/${page.path}`);
    }
  });
  it("scoring facts match the Korean guide (63 bonus 35, straights 15/30, yacht 50, 12 categories)", () => {
    const html = read("public/en/guide/index.html");
    for (const s of ["63 or more", "35", "15 points", "30 points", "50 points", "12 categories", "7,776", "2.006%", "15.432%", "0.077%"]) expect(html).toContain(s);
  });
});
