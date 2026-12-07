import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/legal/release", () => ({ LEGAL_PREVIEW: false, LEGAL_VISIBLE: false, POLICY_ROUTES: [] }));

const setup = (hash: string, search = "", token?: { token: string; expiresAt: number }) => {
  const store = new Map<string, string>();
  if (token) store.set("yachtlab.lab.token.v1", JSON.stringify(token));
  vi.stubGlobal("location", { hash, search, pathname: "/" });
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  return store;
};
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe("LAB-ADMIN-1 game-site gate (production build: LEGAL_PREVIEW false)", () => {
  it("a direct lab link opens home without a token, and the research option stays hidden", async () => {
    setup("#watch", "?lab=1");
    const r = await import("../src/routes");
    for (const lab of r.labTools) { vi.stubGlobal("location", { hash: "#" + lab, search: "", pathname: "/" }); expect(r.currentRoute()).toBe("home"); }
    vi.stubGlobal("location", { hash: "#watch", search: "?lab=1", pathname: "/" });
    expect(r.researchToolsEnabled()).toBe(false);
    vi.stubGlobal("location", { hash: "#shop", search: "", pathname: "/" });
    expect(r.currentRoute()).toBe("shop");
  });
  it("an unexpired token opens the lab screens; an expired one does not", async () => {
    setup("#tournament", "", { token: "t", expiresAt: Date.now() + 60_000 });
    let r = await import("../src/routes");
    expect(r.currentRoute()).toBe("tournament");
    vi.resetModules();
    setup("#tournament", "", { token: "t", expiresAt: Date.now() - 1 });
    r = await import("../src/routes");
    expect(r.currentRoute()).toBe("home");
  });
  it("the ticket fragment is consumed, only a matching server answer stores a token, and check fails closed", async () => {
    const replace = vi.fn();
    vi.stubGlobal("history", { state: null, replaceState: replace });
    const store = setup("#lab-ticket=watch~TICKET");
    const g = await import("../src/lab/lab-gate");
    expect(g.pendingTicket()).toEqual({ route: "watch", ticket: "TICKET" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ token: "TOK", route: "analysis", expiresAt: Date.now() + 1000 }), { status: 200 })));
    expect(await g.exchangeTicket("https://api.example")).toBeNull(); // route mismatch
    expect(replace).toHaveBeenCalled();
    expect(store.size).toBe(0);
    setup("#lab-ticket=watch~TICKET");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ token: "TOK", route: "watch", expiresAt: Date.now() + 1000 }), { status: 200 })));
    expect(await g.exchangeTicket("https://api.example")).toBe("watch");
    expect(await g.checkLab(null)).toBe(false); // no server
    setup("#home");
    expect(await g.checkLab("https://api.example")).toBe(false); // no token
    expect(g.pendingTicket()).toBeNull();
  });
});
