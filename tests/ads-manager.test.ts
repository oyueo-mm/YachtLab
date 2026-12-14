import { describe, expect, it } from "vitest";
import { AD_FORBIDDEN_ROUTES, AD_SLOTS, adMode, slotAllowedOn } from "../src/ads/config";
import { AdManager } from "../src/ads/manager";
import { createMockProvider, type AdProvider } from "../src/ads/provider";
import { routes } from "../src/routes";

/** Minimal DOM stand-in (the test environment is node, like the rest of the suite). */
function el(): HTMLElement & { kids: unknown[]; childElementCount: number; querySelector(sel: string): unknown } {
  const kids: unknown[] = [];
  const doc = { createElement: () => ({ setAttribute() {}, style: {}, textContent: "", tag: "mock" }) };
  return { kids, ownerDocument: doc, appendChild: (n: unknown) => kids.push(n), replaceChildren: () => kids.splice(0), get childElementCount() { return kids.length; }, querySelector: () => (kids.length ? kids[0] : null) } as never;
}
const ok = { mode: "mock" as const, provider: createMockProvider(), getConsent: () => "granted" as const };

describe("ADS-DISPLAY-1 ad management layer", () => {
  it("is off unless the mode is exactly mock; live is rejected", () => {
    expect(adMode(undefined)).toBe("off");
    expect(adMode("live")).toBe("off");
    expect(adMode("MOCK")).toBe("off");
    expect(adMode("mock")).toBe("mock");
  });

  it("never allows a slot on a game, pay, sign-in or admin screen, and every game-shell route is forbidden", () => {
    for (const slot of Object.keys(AD_SLOTS) as (keyof typeof AD_SLOTS)[])
      for (const r of AD_FORBIDDEN_ROUTES) expect(slotAllowedOn(slot, r)).toBe(false);
    for (const [name, def] of Object.entries(routes)) if (def.shell === "game" || def.shell === "lab") expect(AD_FORBIDDEN_ROUTES, name).toContain(name);
    for (const s of Object.values(AD_SLOTS)) for (const r of s.routes) expect(r in routes).toBe(true);
  });

  it("stays silent when off, killed, slot-disabled, on a blocked route, or without consent", async () => {
    const c = el();
    expect(await new AdManager({ ...ok, mode: "off" }).request("home_banner", "home", c)).toBe("off");
    expect(await new AdManager({ ...ok, getRemote: () => ({ killed: true }) }).request("home_banner", "home", c)).toBe("killed");
    expect(await new AdManager({ ...ok, getRemote: () => ({ disabledSlots: ["home_banner"] }) }).request("home_banner", "home", c)).toBe("slot_disabled");
    expect(await new AdManager(ok).request("home_banner", "play", c)).toBe("blocked_route");
    expect(await new AdManager({ ...ok, getConsent: () => null }).request("home_banner", "home", c)).toBe("no_consent");
    expect(await new AdManager({ ...ok, getConsent: () => "declined" }).request("home_banner", "home", c)).toBe("no_consent");
    expect(c.childElementCount).toBe(0);
  });

  it("loads the mock ad and counts it", async () => {
    const m = new AdManager(ok);
    const c = el();
    expect(await m.request("home_banner", "home", c)).toBe("filled");
    expect(c.querySelector("[data-ad-mock]")).not.toBeNull();
    expect(m.snapshot().home_banner).toMatchObject({ requests: 1, filled: 1 });
    m.release(c);
    expect(c.childElementCount).toBe(0);
  });

  it("turns a throwing, hanging or ad-blocked provider into a quiet failure", async () => {
    const boom: AdProvider = { id: "boom", load: () => Promise.reject(new Error("x")), destroy() {} };
    const hang: AdProvider = { id: "hang", load: () => new Promise(() => {}), destroy() {} };
    expect(await new AdManager({ ...ok, provider: boom }).request("home_banner", "home", el())).toBe("failed");
    expect(await new AdManager({ ...ok, provider: hang, loadTimeoutMs: 20 }).request("home_banner", "home", el())).toBe("timeout");
    expect(await new AdManager({ ...ok, provider: createMockProvider({ outcome: "blocked" }) }).request("home_banner", "home", el())).toBe("blocked");
  });
});

describe("server ad switch (Worker ADS_DISPLAY via /api/features)", () => {
  const c = () => el();
  it("an explicit server false stops even the mock; unknown (no server) leaves the mock on", async () => {
    const m = new AdManager(ok);
    expect(m.active("home_banner", "home")).toBe("ok");
    m.setServerFeature({ ads: false });
    expect(m.active("home_banner", "home")).toBe("killed");
    expect(await m.request("home_banner", "home", c())).toBe("killed");
    m.setServerFeature({ ads: true });
    expect(m.active("home_banner", "home")).toBe("ok");
    m.setServerFeature(null);
    expect(m.active("home_banner", "home")).toBe("ok");
  });
  it("a real provider needs an explicit true; missing or older Worker keeps it off", () => {
    const m = new AdManager({ ...ok, requireServerOn: true });
    expect(m.active("home_banner", "home")).toBe("killed");
    m.setServerFeature({});
    expect(m.active("home_banner", "home")).toBe("killed");
    m.setServerFeature({ ads: true });
    expect(m.active("home_banner", "home")).toBe("ok");
  });
  it("notifies subscribers only when the switch changes", () => {
    const m = new AdManager(ok);
    let n = 0;
    const off = m.subscribe(() => n++);
    m.setServerFeature({ ads: true });
    m.setServerFeature({ ads: true });
    m.setServerFeature({ ads: false });
    expect(n).toBe(2);
    off();
    m.setServerFeature({ ads: true });
    expect(n).toBe(2);
  });
});
