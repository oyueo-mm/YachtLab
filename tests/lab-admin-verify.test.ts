import { beforeEach, describe, expect, it } from "vitest";
import { clearVerifyCache, verifyAdminToken, VERIFY_CACHE_MS, type VerifierDeps } from "../worker/src/lab/admin-verify";
import { fetchOnlineToken, LabSession, LabSessionError, labAuthServerUrl } from "../src/testlab/lab-session";

/** LAB-FIX-1: how the isolated lab Worker decides that a request comes from a signed-in administrator. */
const TOKEN = "AAAAAAAAAAAAAAAA." + "B".repeat(80);
const URL_ = "https://api.example.test/api/lab/verify";
let t = 1_000_000;
let calls: { url: string; init: RequestInit }[] = [];
let answer: () => Response | Promise<Response> = () => new Response(JSON.stringify({ ok: true, expiresAt: t + 600_000 }), { status: 200 });
let limited = false;
const deps = (over: Partial<VerifierDeps> = {}): VerifierDeps => ({
  url: URL_,
  fetch: (async (u: string, init: RequestInit) => {
    calls.push({ url: u, init });
    return answer();
  }) as unknown as typeof fetch,
  now: () => t,
  overLimit: async () => limited,
  ...over,
});
beforeEach(() => {
  clearVerifyCache();
  calls = [];
  limited = false;
  t = 1_000_000;
  answer = () => new Response(JSON.stringify({ ok: true, expiresAt: t + 600_000 }), { status: 200 });
});

describe("lab Worker administrator check (worker/src/lab/admin-verify.ts)", () => {
  it("admits only a 200 {ok:true}, sends the token as a Bearer header to the fixed URL, never in the URL", async () => {
    expect(await verifyAdminToken(TOKEN, deps())).toBe("ok");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(URL_);
    expect(calls[0].url).not.toContain(TOKEN);
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe("Bearer " + TOKEN);
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.redirect).toBe("manual");
  });
  it("is off without a verify URL and refuses badly shaped tokens before any call leaves the Worker", async () => {
    expect(await verifyAdminToken(TOKEN, deps({ url: undefined }))).toBe("off");
    expect(await verifyAdminToken(TOKEN, deps({ url: "" }))).toBe("off");
    for (const bad of ["", "x", "lab-test-key-0123456789-abcdefgh", TOKEN + " ", "A".repeat(16) + "." + "B".repeat(2000), "A".repeat(16) + ".B C".padEnd(40, "x")])
      expect(await verifyAdminToken(bad, deps())).toBe("denied");
    expect(calls).toHaveLength(0);
  });
  it("fails closed: a refusal, a bad answer, a redirect, a server error and a network error never admit", async () => {
    for (const status of [401, 403, 404]) {
      clearVerifyCache();
      answer = () => new Response("{}", { status });
      expect(await verifyAdminToken(TOKEN, deps())).toBe("denied");
    }
    for (const body of ["{}", JSON.stringify({ ok: false, expiresAt: t + 1000 }), JSON.stringify({ ok: true }), JSON.stringify({ ok: true, expiresAt: t - 1 }), "not json"]) {
      clearVerifyCache();
      answer = () => new Response(body, { status: 200 });
      expect(await verifyAdminToken(TOKEN, deps())).toBe("denied");
    }
    for (const status of [301, 302, 500, 502, 503]) {
      clearVerifyCache();
      answer = () => new Response(null, { status });
      expect(await verifyAdminToken(TOKEN, deps())).toBe("unavailable");
    }
    clearVerifyCache();
    answer = () => {
      throw new TypeError("network");
    };
    expect(await verifyAdminToken(TOKEN, deps())).toBe("unavailable");
  });
  it("caches an answer only for a few seconds (the longest a removed administrator keeps working) and never past the token's own expiry", async () => {
    expect(await verifyAdminToken(TOKEN, deps())).toBe("ok");
    expect(await verifyAdminToken(TOKEN, deps())).toBe("ok");
    expect(calls).toHaveLength(1);
    answer = () => new Response("{}", { status: 404 }); // the administrator was removed
    t += VERIFY_CACHE_MS - 1;
    expect(await verifyAdminToken(TOKEN, deps())).toBe("ok");
    t += 2;
    expect(await verifyAdminToken(TOKEN, deps())).toBe("denied");
    expect(calls).toHaveLength(2);
    // a token that expires in 5 seconds is not trusted for 30
    clearVerifyCache();
    calls = [];
    answer = () => new Response(JSON.stringify({ ok: true, expiresAt: t + 5000 }), { status: 200 });
    expect(await verifyAdminToken(TOKEN, deps())).toBe("ok");
    answer = () => new Response("{}", { status: 404 });
    t += 5001;
    expect(await verifyAdminToken(TOKEN, deps())).toBe("denied");
  });
  it("junk tokens cannot fan out to the game Worker: uncached checks are limited per client, cached ones are free", async () => {
    expect(await verifyAdminToken(TOKEN, deps())).toBe("ok");
    limited = true;
    expect(await verifyAdminToken(TOKEN, deps())).toBe("ok");
    expect(await verifyAdminToken("C".repeat(16) + "." + "D".repeat(60), deps())).toBe("limited");
    expect(calls).toHaveLength(1);
  });
});

describe("test-lab console session (src/testlab/lab-session.ts)", () => {
  it("requests a token from the game server, sends the lab token as Bearer and keeps nothing in storage", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const f = (async (u: string, init?: RequestInit) => {
      seen.push({ url: u, init });
      return new Response(JSON.stringify({ token: "TOK", expiresAt: 5 }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await fetchOnlineToken("https://api.example.test", f)).toEqual({ token: "TOK", expiresAt: 5 });
    expect(seen[0].url).toBe("https://api.example.test/api/lab/online");
    expect(seen[0].init?.method).toBe("POST");
  });
  it("maps refusals and a missing server to clear reasons", async () => {
    await expect(fetchOnlineToken(null)).rejects.toMatchObject({ reason: "unconfigured" });
    for (const status of [401, 403, 404]) await expect(fetchOnlineToken("https://x", (async () => new Response("{}", { status })) as unknown as typeof fetch)).rejects.toMatchObject({ reason: "denied" });
    await expect(fetchOnlineToken("https://x", (async () => { throw new TypeError("offline"); }) as unknown as typeof fetch)).rejects.toMatchObject({ reason: "network" });
    await expect(fetchOnlineToken("https://x", (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch)).rejects.toBeInstanceOf(LabSessionError);
  });
  it("holds the token in memory, drops it on stop, and reports a lost administrator (not a network blip) on renewal", async () => {
    let n = 0;
    let mode: "ok" | "denied" | "net" = "ok";
    const f = (async () => {
      if (mode === "net") throw new TypeError("offline");
      if (mode === "denied") return new Response("{}", { status: 404 });
      return new Response(JSON.stringify({ token: "TOK" + ++n, expiresAt: 1 }), { status: 200 });
    }) as unknown as typeof fetch;
    const lost: string[] = [];
    const s = new LabSession("https://x", (r) => lost.push(r), f);
    expect(s.token()).toBe("");
    await s.start();
    expect(s.token()).toBe("TOK1");
    mode = "net";
    await (s as unknown as { renew(first: boolean): Promise<void> }).renew(false);
    expect(s.token()).toBe("TOK1");
    expect(lost).toEqual([]);
    mode = "denied";
    await (s as unknown as { renew(first: boolean): Promise<void> }).renew(false);
    expect(s.token()).toBe("");
    expect(lost).toEqual(["denied"]);
    s.stop();
  });
  it("only a loopback server may be named by ?lab-auth-server= (no link can point the console at a foreign server)", () => {
    const set = (search: string) => Object.defineProperty(globalThis, "location", { value: { search }, configurable: true });
    set("?lab-auth-server=" + encodeURIComponent("http://127.0.0.1:9999"));
    expect(labAuthServerUrl()).toBe("http://127.0.0.1:9999");
    set("?lab-auth-server=" + encodeURIComponent("https://evil.example"));
    expect(labAuthServerUrl()).toBeNull();
    set("?lab-auth-server=" + encodeURIComponent("http://evil.example:80"));
    expect(labAuthServerUrl()).toBeNull();
    delete (globalThis as { location?: unknown }).location;
  });
});
