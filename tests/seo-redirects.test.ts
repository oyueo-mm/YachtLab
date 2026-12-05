import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM module
import { verifyRedirects } from "../scripts/seo/verify-redirects.mjs";

const canonical = "https://yachtdicelab.app";

describe("official host redirect audit", () => {
  it("checks the canonical response and direct permanent redirects from HTTP and www", async () => {
    const observed: string[] = [];
    const fetchFn = (async (address: string, init: RequestInit) => {
      expect(init.redirect).toBe("manual");
      observed.push(new URL(address).origin);
      const u = new URL(address);
      expect(u.pathname).toBe("/strategy/order/");
      expect(u.search).toBe("?utm_source=seo-audit&encoded=a%2Fb&empty=&repeat=1&repeat=2");
      return u.origin === canonical
        ? new Response("", { status: 200 })
        : new Response("", { status: 301, headers: { location: canonical + u.pathname + u.search } });
    }) as typeof fetch;

    expect(await verifyRedirects([canonical + "/strategy/order/"], fetchFn)).toEqual({ checks: 4, errors: [] });
    expect(observed).toEqual([canonical, "http://yachtdicelab.app", "http://www.yachtdicelab.app", "https://www.yachtdicelab.app"]);
  });

  it("reports a loop, a temporary redirect and a query-dropping redirect", async () => {
    const fetchFn = (async (address: string) => {
      const u = new URL(address);
      if (u.origin === canonical) return new Response("", { status: 302, headers: { location: address } });
      if (u.origin === "http://yachtdicelab.app") return new Response("", { status: 301, headers: { location: canonical + u.pathname } });
      if (u.origin === "http://www.yachtdicelab.app") return new Response("", { status: 301, headers: { location: address.replace("http:", "https:") } });
      return new Response("", { status: 308, headers: { location: canonical + u.pathname + u.search } });
    }) as typeof fetch;

    const report = await verifyRedirects([canonical + "/guide/", "https://example.com/"], fetchFn);
    expect(report.checks).toBe(4);
    expect(report.errors).toHaveLength(4);
    expect(report.errors).toEqual([
      expect.stringContaining("HTTP 302"),
      expect.stringContaining("→ https://yachtdicelab.app/guide/"),
      expect.stringContaining("→ https://www.yachtdicelab.app/guide/"),
      "Unexpected sitemap address: https://example.com/",
    ]);
  });
});
