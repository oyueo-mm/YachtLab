import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error plain ESM build script
import { build, SITE } from "../scripts/seo/build-pages.mjs";
// @ts-expect-error plain ESM content module
import { PAGES } from "../scripts/seo/pages-content.mjs";

describe("static search pages (D-062)", () => {
  it("committed HTML and sitemap match the generator", () => {
    expect(build({ check: true })).toEqual([]);
  });
  it("the primary play links use the fast-start route (#quick, D-1555)", () => {
    for (const page of PAGES as { path: string }[]) {
      const html = readFileSync(new URL(`../public/${page.path}index.html`, import.meta.url), "utf8");
      expect(html).toMatch(/<a class="play" href="[^"]*#quick">/);
    }
  });
  it("every page has its own title, description, canonical and one h1", () => {
    const titles = new Set<string>();
    for (const page of PAGES as { path: string; lang?: string }[]) {
      const html = readFileSync(new URL(`../public/${page.path}index.html`, import.meta.url), "utf8");
      const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
      expect(title.length).toBeGreaterThan(10);
      expect(titles.has(title)).toBe(false);
      titles.add(title);
      expect(html).toContain(`<link rel="canonical" href="${SITE}${page.path}">`);
      expect(html.match(/<h1>/g)?.length).toBe(1);
      expect(html).toMatch(/<meta name="description" content="[^"]{40,}">/);
      expect(() => JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)![1])).not.toThrow();
      expect(html).toContain(page.lang === "en" ? "independent of Hasbro" : "공식 제품이 아니며");
    }
  });
  it("no public page or index.html still names the old github.io address (D-720)", () => {
    for (const page of PAGES) expect(readFileSync(new URL(`../public/${page.path}index.html`, import.meta.url), "utf8")).not.toContain("oyueo-mm.github.io");
    expect(readFileSync(new URL("../index.html", import.meta.url), "utf8")).not.toContain("oyueo-mm.github.io");
    expect(readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8")).not.toContain("oyueo-mm.github.io");
  });
  it("the home page keeps the Search Console tag, canonical and structured data", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replaceAll("%SITE_URL%", SITE);
    expect(html).toContain('<meta name="google-site-verification" content="wJt-lkmKFMcAXpu9gEUMBhyBrWsPSftS2ig_4ozPeSE" />');
    expect(html).toContain('<meta name="google-site-verification" content="VWfBHxYBfZX7SXbbRJgkQUde530KF0-T7AaHnE31nGw" />');
    expect(html).toContain('<meta name="naver-site-verification" content="ae35124cb4d9bc25965e0c15233854e368808034" />');
    expect(html).toContain(`<link rel="canonical" href="${SITE}">`);
    expect(html).toContain("<title>요트다이스랩 | 무료 온라인 요트다이스(야추) AI·친구 대전 · YachtDiceLab</title>");
    expect(html).toContain('"@type":"VideoGame"');
    expect(html).toContain('%BASE_URL%guide/"');
    expect(html).toContain('%BASE_URL%faq/"');
  });
  it("publishes equivalent research sections, reciprocal locale links and article data", () => {
    for (const [lang, path, other] of [["ko", "research/", "./en/"], ["en", "research/en/", "../"]]) {
      const html = readFileSync(new URL(`../public/${path}index.html`, import.meta.url), "utf8");
      expect(html).toContain(`<html lang="${lang}">`);
      expect(html).toContain(`hreflang="ko" href="${SITE}research/"`);
      expect(html).toContain(`hreflang="en" href="${SITE}research/en/"`);
      expect(html).toContain(`href="${other}" rel="alternate"`);
      expect([...html.matchAll(/<section id="([^"]+)">/g)].map((match) => match[1])).toEqual([
        "abstract", "background", "related-work", "problem-formulation", "methodology", "model-evolution",
        "experimental-setup", "benchmark-results", "ablation-study", "computational-cost", "limitations",
        "reproducibility", "future-work", "references",
      ]);
      expect(html).toContain("50.548%");
      expect(html).toContain("49.924–50.114%");
      expect(html).toContain("shards-9571-v4D.jsonl");
      const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)![1]);
      expect(data["@graph"]).toContainEqual(expect.objectContaining({ "@type": "TechArticle", inLanguage: lang }));
    }
  });
});

describe("original data pages (GROWTH-SEO-1)", () => {
  it("stats page numbers match the generated statistics file", () => {
    const stats = JSON.parse(readFileSync(new URL("../scripts/seo/optimal-play-stats.json", import.meta.url), "utf8"));
    const html = readFileSync(new URL("../public/stats/index.html", import.meta.url), "utf8");
    expect(html).toContain(`평균 점수</th><td>${stats.mean.toFixed(1)}점`);
    expect(Math.abs(stats.mean - stats.theoreticalExpected)).toBeLessThan(0.5);
    expect(stats.opening).toHaveLength(252);
    expect(stats.opening.reduce((sum: number, o: { prob: number }) => sum + o.prob, 0)).toBeCloseTo(1, 9);
    const opening = readFileSync(new URL("../public/strategy/opening/index.html", import.meta.url), "utf8");
    expect((opening.match(/<tr><th scope="row">[1-6·]+<\/th><td>/g) ?? []).length).toBe(252);
  });
});
