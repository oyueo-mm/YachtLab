import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs build script
import { cspReportOnly, headersFile, inlineScriptHashes, redirectsFile } from "../scripts/site/build-site.mjs";

describe("SECURITY-2 P-7: site CSP (enforced, D-1481)", () => {
  it("hashes own inline scripts and skips JSON-LD, external and empty scripts", () => {
    const html = `<script type="application/ld+json">{"a":1}</script><script src="/a.js"></script><script> </script><script>let x = 1;</script>`;
    const hashes = inlineScriptHashes(html);
    expect(hashes).toHaveLength(1);
    expect(hashes[0]).toMatch(/^'sha256-[A-Za-z0-9+/]{43}='$/);
  });

  it("allows only the site, its API host and the old address; no inline script, no objects, no framing", () => {
    const csp = cspReportOnly({ apiUrl: "https://api.yachtdicelab.app", legacyOrigin: "https://oyueo-mm.github.io", scriptHashes: ["'sha256-x'"] });
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com/beacon.min.js/ 'sha256-x'");
    // 'wasm-unsafe-eval' compiles WebAssembly only (the review and strong AI run it in a Worker); JS eval and inline scripts stay refused.
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
    expect(csp).toContain("connect-src 'self' https://api.yachtdicelab.app wss://api.yachtdicelab.app https://oyueo-mm.github.io");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("base-uri 'self'");
  });

  it("TEST-LAB: only the lab host is added to connect-src when given; the headers allow framing by the same origin only", () => {
    const csp = cspReportOnly({ apiUrl: "https://api.yachtdicelab.app", legacyOrigin: "https://oyueo-mm.github.io", labUrl: "https://yachtlab-lab.example.workers.dev" });
    expect(csp).toContain("https://oyueo-mm.github.io https://yachtlab-lab.example.workers.dev wss://yachtlab-lab.example.workers.dev;");
    expect(cspReportOnly({ apiUrl: "https://api.yachtdicelab.app", legacyOrigin: "https://oyueo-mm.github.io" })).not.toContain("yachtlab-lab");
    const headers = headersFile({ legacyOrigin: "https://oyueo-mm.github.io", indexable: true, csp });
    expect(headers).toContain("X-Frame-Options: SAMEORIGIN");
    expect(headers).not.toContain("X-Frame-Options: DENY");
  });

  it("is enforced by default; report-only only when asked, and absent when no policy is given", () => {
    const csp = cspReportOnly({ apiUrl: "https://api.yachtdicelab.app", legacyOrigin: "https://oyueo-mm.github.io" });
    const enforced = headersFile({ legacyOrigin: "https://oyueo-mm.github.io", indexable: false, csp });
    expect(enforced).toMatch(/^  Content-Security-Policy: default-src 'self'/m);
    expect(enforced).not.toContain("Report-Only");
    expect(headersFile({ legacyOrigin: "https://oyueo-mm.github.io", indexable: false, csp, reportOnly: true })).toMatch(/^  Content-Security-Policy-Report-Only: default-src 'self'/m);
    expect(headersFile({ legacyOrigin: "https://oyueo-mm.github.io", indexable: false })).not.toContain("Content-Security-Policy");
  });

  it("D-1486 the only third-party script is Cloudflare Web Analytics' beacon, by path prefix: no wildcard, no other host, connect-src unchanged", () => {
    const csp = cspReportOnly({ apiUrl: "https://api.yachtdicelab.app", legacyOrigin: "https://oyueo-mm.github.io" });
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com/beacon.min.js/");
    expect(csp).not.toMatch(/\*/);
    expect(csp.match(/https:\/\/[a-z0-9.-]+/g)!.filter((h: string) => !/yachtdicelab\.app|oyueo-mm\.github\.io/.test(h))).toEqual(["https://static.cloudflareinsights.com"]);
    expect(csp.split("; ").find((d: string) => d.startsWith("connect-src"))).not.toMatch(/cloudflareinsights/);
  });

  it("allows no ad host: a provider must be added deliberately, host by host", () => {
    const csp = cspReportOnly({ apiUrl: "https://api.yachtdicelab.app", legacyOrigin: "https://oyueo-mm.github.io" });
    expect(csp).not.toMatch(/googlesyndication|doubleclick|googletagmanager|adservice/);
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).not.toMatch(/frame-src/); // frames fall back to default-src 'self'
  });
});

describe("challenge link redirect (D-1557)", () => {
  it("sends /c/<number>/<score>/ to the query form with the registered campaign codes, and nowhere else", () => {
    const rules = redirectsFile().split("\n").filter((l: string) => l && !l.startsWith("#"));
    expect(rules).toHaveLength(2);
    for (const rule of rules) {
      const [from, to, code] = rule.split(" ");
      expect(from).toMatch(/^\/c\/:id\/:t\/?$/);
      expect(to).toBe("/?ch=:id&t=:t&utm_source=share&utm_medium=referral&utm_campaign=c006&utm_content=k013#daily");
      expect(code).toBe("302");
    }
  });
});
