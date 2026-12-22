import { describe, expect, it, vi } from "vitest";

// LAB-INTEGRATED-1: inside the admin console (ADMIN_FRAMED) the game page never acts as a member, opens no guest wallet
// and reports no counters, even when the browser does not partition storage and a member session is stored.
vi.mock("../src/lab/lab-frame", async (orig) => ({ ...(await orig<typeof import("../src/lab/lab-frame")>()), ADMIN_FRAMED: true }));

const store = new Map<string, string>();
globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 } as Storage;

describe("LAB-INTEGRATED-1 framed isolation", () => {
  it("no member session, no guest wallet, no counters", async () => {
    const { session } = await import("../src/identity/account-client");
    const { setGuestWallet, walletReady, guestWallet } = await import("../src/identity/economy-client");
    const { excludedFromStats } = await import("../src/analytics/traffic-class");
    for (const [k] of [["yachtlab.session.v1"], ["yachtlab.account.session.v1"]]) store.set(k, "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43));
    expect(session()).toBeNull();
    setGuestWallet("https://api.yachtdicelab.app", true);
    expect(walletReady("https://api.yachtdicelab.app")).toBe(false);
    expect(guestWallet("https://api.yachtdicelab.app")).toBe(false);
    expect(excludedFromStats()).toBe(true);
  });
});
