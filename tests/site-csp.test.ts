import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs build script
import { cspReportOnly, headersFile, inlineScriptHashes } from "../scripts/site/build-site.mjs";

describe("SECURITY-2 P-7: site CSP (report-only)", () => {
  it("hashes own inline scripts and skips JSON-LD, external and empty scripts", () => {
    const html = `<script type="application/ld+json">{"a":1}</script><script src="/a.js"></script><script> </script><script>let x = 1;</script>`;
    const hashes = inlineScriptHashes(html);
    expect(hashes).toHaveLength(1);
    expect(hashes[0]).toMatch(/^'sha256-[A-Za-z0-9+/]{43}='$/);
  });

  it("allows only the site, its API host and the old address; no inline script, no objects, no framing", () => {
    const csp = cspReportOnly({ apiUrl: "https://api.yachtdicelab.app", legacyOrigin: "https://oyueo-mm.github.io", scriptHashes: ["'sha256-x'"] });
    expect(csp).toContain("script-src 'self' 'sha256-x'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-(inline|eval)/);
    expect(csp).toContain("connect-src 'self' https://api.yachtdicelab.app wss://api.yachtdicelab.app https://oyueo-mm.github.io");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
  });

  it("is sent as Content-Security-Policy-Report-Only in the site _headers, and is absent when not given", () => {
    const csp = cspReportOnly({ apiUrl: "https://api.yachtdicelab.app", legacyOrigin: "https://oyueo-mm.github.io" });
    expect(headersFile({ legacyOrigin: "https://oyueo-mm.github.io", indexable: false, csp })).toMatch(/^  Content-Security-Policy-Report-Only: default-src 'self'/m);
    expect(headersFile({ legacyOrigin: "https://oyueo-mm.github.io", indexable: false })).not.toContain("Content-Security-Policy");
    expect(headersFile({ legacyOrigin: "https://oyueo-mm.github.io", indexable: false, csp })).not.toMatch(/^  Content-Security-Policy:/m);
  });
});
