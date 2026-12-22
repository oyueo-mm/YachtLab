import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { FRAME_ROUTES, frameAllows, framedByOtherOrigin } from "../src/lab/lab-frame";
import { routes, type Route } from "../src/routes";
import { ADMIN_LAB_FRAME_ORIGIN, ADMIN_PAGE_CSP, ADMIN_PAGE_HEADERS } from "../worker/src/admin/origin";
import { GAME_SITE, LABS, LAB_FRAME_SANDBOX } from "../src/admin/screens/Labs";
import { LAB_ROUTES } from "../worker/src/admin/lab-gate";
// @ts-expect-error plain .mjs build script
import { cspReportOnly, headersFile } from "../scripts/site/build-site.mjs";

/** LAB-INTEGRATED-1 (OWNER 12-22 §10): the labs run inside the admin console in a frame of the game site. */
const top = {};
const crossParent = { get location(): { href: string } { throw new Error("SecurityError"); } };
const sameParent = { location: { href: "https://yachtdicelab.app/#test-lab" } };

describe("LAB-INTEGRATED-1 frame detection", () => {
  it("is framed only when the parent is another origin (the admin console); the test lab's same-origin seat frames are not", () => {
    const self = {};
    expect(framedByOtherOrigin({ self, top: self, parent: sameParent })).toBe(false); // top-level page
    expect(framedByOtherOrigin({ self, top, parent: sameParent })).toBe(false); // seat frame inside the lab
    expect(framedByOtherOrigin({ self, top, parent: crossParent })).toBe(true); // inside the console
    expect(framedByOtherOrigin(undefined)).toBe(false);
  });

  it("a framed lab opens the labs and offline practice only; every server-backed screen falls back", () => {
    for (const r of Object.keys(routes) as Route[]) if (routes[r].tier === "lab") expect(frameAllows(r, true), r).toBe(true);
    for (const r of ["online", "online-room", "spectate", "shop", "draw", "inventory", "quests", "achievements", "rewards", "friends", "mailbox", "admin", "daily", "solo", "account", "profile", "suggestions"] as Route[]) expect(frameAllows(r, true), r).toBe(false);
    for (const r of ["home", "tutorial", "learn", "play", "pvp", "records"] as Route[]) expect(frameAllows(r, true), r).toBe(true);
    // not framed: nothing changes
    for (const r of Object.keys(routes) as Route[]) expect(frameAllows(r, false)).toBe(true);
    for (const r of FRAME_ROUTES) expect(routes[r], r).toBeTruthy();
  });
});

describe("LAB-INTEGRATED-1 headers", () => {
  it("the console may frame exactly the game site and is itself never framed", () => {
    expect(new URL(GAME_SITE).origin).toBe(ADMIN_LAB_FRAME_ORIGIN);
    const d = ADMIN_PAGE_CSP.split("; ");
    expect(d).toContain("frame-src https://yachtdicelab.app");
    expect(d.filter((x) => x.startsWith("frame-src"))).toHaveLength(1);
    expect(d).toContain("frame-ancestors 'none'");
    expect(d).toContain("default-src 'none'");
    expect(ADMIN_PAGE_HEADERS["x-frame-options"]).toBe("DENY");
  });

  it("the game site lets only itself and the admin origin frame it; X-Frame-Options stays for old browsers", () => {
    const base = { apiUrl: "https://api.yachtdicelab.app", legacyOrigin: "https://oyueo-mm.github.io" };
    expect(cspReportOnly(base)).toContain("frame-ancestors 'self';");
    const csp = cspReportOnly({ ...base, adminUrl: "https://yachtlab-online.hoho96385210.workers.dev" });
    expect(csp.split("; ").find((x: string) => x.startsWith("frame-ancestors"))).toBe("frame-ancestors 'self' https://yachtlab-online.hoho96385210.workers.dev");
    expect(headersFile({ legacyOrigin: base.legacyOrigin, indexable: true, csp })).toContain("X-Frame-Options: SAMEORIGIN");
  });

  it("the site config's admin origin is the Worker's ADMIN_HOST", () => {
    const cfg = JSON.parse(readFileSync("site/site.config.json", "utf8")) as { adminUrl: string };
    const host = /^ADMIN_HOST\s*=\s*"([^"]+)"/m.exec(readFileSync("worker/wrangler.toml", "utf8"))?.[1];
    expect(cfg.adminUrl).toBe(`https://${host}`);
  });

  it("the frame is sandboxed without top navigation, and every console entry opens an allowed lab route", () => {
    expect(LAB_FRAME_SANDBOX).not.toMatch(/allow-top-navigation/);
    expect(LAB_FRAME_SANDBOX).toMatch(/allow-scripts/);
    for (const l of LABS) expect(LAB_ROUTES as readonly string[]).toContain(l.route ?? l.id);
  });
});
