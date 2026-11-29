import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADMIN_UI } from "../worker/src/admin/ui.generated";
import { ADMIN_PAGE_CSP } from "../worker/src/admin/origin";

/**
 * D-451: the admin page the Worker serves is compiled from src/admin/** into worker/src/admin/ui.generated.ts.
 * This fails when that module is stale (run `npm run build:admin-ui`), and checks that the game site no longer
 * ships the admin console.
 */
describe("admin UI bundle", () => {
  it("the committed bundle matches the source", () => {
    expect(() => execFileSync(process.execPath, ["scripts/build-admin-ui.mjs", "--check"], { stdio: "pipe" })).not.toThrow();
  }, 120_000);
  it("the page has no inline script or style (it must run under the CSP)", () => {
    expect(ADMIN_UI.html).not.toMatch(/<script(?![^>]*\bsrc=)/i);
    expect(ADMIN_UI.html).not.toMatch(/\sstyle=/i);
    expect(ADMIN_PAGE_CSP).toContain("script-src 'self'");
    expect(Object.keys(ADMIN_UI.files).every((f) => /^assets\/[\w.-]+\.(js|css)$/.test(f))).toBe(true);
  });
  it("the game site (shared github.io origin) does not bundle the admin console or the admin API client", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    expect(app).not.toMatch(/admin\/AdminConsole|admin\/admin-client/);
    const moved = readFileSync("src/admin/AdminMoved.tsx", "utf8");
    expect(moved).not.toMatch(/admin-client|\/api\/admin/);
  });
});
