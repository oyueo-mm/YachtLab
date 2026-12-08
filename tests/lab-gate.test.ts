import { describe, expect, it } from "vitest";
import { handleLabGate, labAdminRoutes, LAB_ONLINE_MS, LAB_TICKET_MS, LAB_TOKEN_MS, type LabCrypto } from "../worker/src/admin/lab-gate";
import { can, parseAdminAccounts } from "../worker/src/admin/roles";
import { MENUS, visibleMenus } from "../src/admin/shell/nav";

const OWNER = "u_AAAAAAAAAAAAAAAAAAAAAA", VIEWER = "u_BBBBBBBBBBBBBBBBBBBBBB", GONE = "u_CCCCCCCCCCCCCCCCCCCCCC";
const accounts = parseAdminAccounts(`${OWNER}:owner,${VIEWER}:viewer`);
const crypto: LabCrypto = { seal: async (v) => "x." + btoa(JSON.stringify(v)), unseal: async <T,>(s?: string | null) => { try { return JSON.parse(atob((s ?? "").slice(2))) as T; } catch { return null; } } };
let t = 1_000_000;
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const call = async (path: string, init: RequestInit, c: LabCrypto | null = crypto) =>
  handleLabGate(new Request("https://w" + path, init), new URL("https://w" + path), { originAllowed: true, crypto: c, roleOf: (id) => accounts.get(id), now: () => t, limited: async () => false, client: "c" }, reply);
const ticketFor = async (actor: string, route = "watch") => {
  const r = labAdminRoutes({ crypto })[0];
  const out = await r.handle({ url: new URL("https://w/api/admin/lab/ticket"), match: r.path.exec("/api/admin/lab/ticket")!, body: { route }, actor, now: t });
  return out;
};

describe("LAB-ADMIN-1 lab gate", () => {
  it("only operator and owner hold lab.use; the menu follows the permission", () => {
    expect(can("owner", "lab.use")).toBe(true);
    expect(can("operator", "lab.use")).toBe(true);
    expect(can("viewer", "lab.use")).toBe(false);
    expect(can("support", "lab.use")).toBe(false);
    expect(MENUS.find((m) => m.id === "labs")?.perm).toBe("lab.use");
    expect(visibleMenus(["stats.read"]).some((m) => m.id === "labs")).toBe(false);
    expect(visibleMenus(["lab.use"]).some((m) => m.id === "labs")).toBe(true);
  });
  it("ticket route: permission, audit, only the listed labs", async () => {
    const r = labAdminRoutes({ crypto })[0];
    expect(r).toMatchObject({ method: "POST", permission: "lab.use", write: false, auditRead: true });
    expect((await ticketFor(OWNER, "admin")).status).toBe(400);
    expect((await ticketFor(OWNER, "test-lab")).status).toBe(200);
    expect((await ticketFor(OWNER, "tutorial-lab")).status).toBe(200);
    expect(await labAdminRoutes({ crypto: null })[0].handle({ url: new URL("https://w/"), match: [] as never, body: { route: "watch" }, actor: OWNER, now: t })).toMatchObject({ status: 503 });
  });
  it("ticket → token → check; a ticket is a ticket and a token is a token", async () => {
    const { ticket } = (await ticketFor(OWNER)).body as { ticket: string };
    const session = await call("/api/lab/session", { method: "POST", body: JSON.stringify({ ticket }) });
    expect(session!.status).toBe(200);
    const { token } = (await session!.json()) as { token: string };
    expect((await call("/api/lab/check", { method: "POST", headers: { authorization: "Bearer " + token } }))!.status).toBe(200);
    expect((await call("/api/lab/check", { method: "POST", headers: { authorization: "Bearer " + ticket } }))!.status).toBe(404);
    expect((await call("/api/lab/session", { method: "POST", body: JSON.stringify({ ticket: token }) }))!.status).toBe(404);
  });
  it("refuses a missing, forged, expired or revoked credential with the same 404", async () => {
    expect((await call("/api/lab/check", { method: "POST" }))!.status).toBe(404);
    expect((await call("/api/lab/check", { method: "POST", headers: { authorization: "Bearer nope" } }))!.status).toBe(404);
    expect((await call("/api/lab/session", { method: "POST", body: "{" }))!.status).toBe(404);
    // a viewer / an account no longer on the list gets nothing even with a well-formed credential
    for (const who of [VIEWER, GONE]) {
      const token = await crypto.seal({ k: "lab-token", u: who, exp: t + 1000 });
      expect((await call("/api/lab/check", { method: "POST", headers: { authorization: "Bearer " + token } }))!.status).toBe(404);
    }
    const { ticket } = (await ticketFor(OWNER)).body as { ticket: string };
    t += LAB_TICKET_MS + 1;
    expect((await call("/api/lab/session", { method: "POST", body: JSON.stringify({ ticket }) }))!.status).toBe(404);
    const tok = await crypto.seal({ k: "lab-token", u: OWNER, exp: t + LAB_TOKEN_MS });
    t += LAB_TOKEN_MS + 1;
    expect((await call("/api/lab/check", { method: "POST", headers: { authorization: "Bearer " + tok } }))!.status).toBe(404);
    expect(await call("/api/lab/check", { method: "POST" }, null)).toMatchObject({ status: 404 });
    const foreign = await handleLabGate(new Request("https://w/api/lab/check", { method: "POST" }), new URL("https://w/api/lab/check"), { originAllowed: false, crypto, roleOf: () => "owner", now: () => t, limited: async () => false, client: "c" }, reply);
    expect(foreign!.status).toBe(403);
    expect(await call("/api/lab/other", { method: "POST" })).toBeNull();
    expect(await call("/api/lab/check", { method: "GET" })).toBeNull();
  });
});

describe("LAB-FIX-1 online test lab session (online token + verify)", () => {
  const post = (path: string, token?: string, over: Partial<Parameters<typeof handleLabGate>[2]> = {}) =>
    handleLabGate(new Request("https://w" + path, { method: "POST", headers: token ? { authorization: "Bearer " + token } : {} }), new URL("https://w" + path), { originAllowed: true, crypto, roleOf: (id) => accounts.get(id), now: () => t, limited: async () => false, client: "c", ...over }, reply);
  const labToken = async (who = OWNER, ttl = LAB_TOKEN_MS) => crypto.seal({ k: "lab-token", u: who, exp: t + ttl });

  it("an administrator's lab token buys a 15 minute online token that never outlives the lab token; verify answers only ok + expiry", async () => {
    const res = await post("/api/lab/online", await labToken());
    expect(res!.status).toBe(200);
    const { token, expiresAt } = (await res!.json()) as { token: string; expiresAt: number };
    expect(expiresAt).toBe(t + LAB_ONLINE_MS);
    const short = await post("/api/lab/online", await labToken(OWNER, 60_000));
    expect(((await short!.json()) as { expiresAt: number }).expiresAt).toBe(t + 60_000);
    const verified = await post("/api/lab/verify", token);
    expect(verified!.status).toBe(200);
    expect(await verified!.json()).toEqual({ ok: true, expiresAt });
  });
  it("each credential works at its own step only (ticket, lab token and online token are not interchangeable)", async () => {
    const lab = await labToken();
    const online = (await (await post("/api/lab/online", lab))!.json()) as { token: string };
    const { ticket } = (await ticketFor(OWNER)).body as { ticket: string };
    for (const wrong of [ticket, online.token]) expect((await post("/api/lab/online", wrong))!.status).toBe(404);
    for (const wrong of [ticket, lab]) expect((await post("/api/lab/verify", wrong))!.status).toBe(404);
    expect((await post("/api/lab/check", online.token))!.status).toBe(404);
    expect((await post("/api/lab/session", online.token))!.status).toBe(404);
  });
  it("a removed or downgraded administrator, an expired token, junk and no credential all get the same 404", async () => {
    for (const who of [VIEWER, GONE]) {
      expect((await post("/api/lab/online", await labToken(who)))!.status).toBe(404);
      const online = await crypto.seal({ k: "lab-online", u: who, exp: t + 1000 });
      expect((await post("/api/lab/verify", online))!.status).toBe(404);
    }
    const ok = (await (await post("/api/lab/online", await labToken()))!.json()) as { token: string };
    t += LAB_ONLINE_MS + 1;
    expect((await post("/api/lab/verify", ok.token))!.status).toBe(404);
    for (const bad of [undefined, "nope", "x."]) {
      expect((await post("/api/lab/verify", bad))!.status).toBe(404);
      expect((await post("/api/lab/online", bad))!.status).toBe(404);
    }
    expect((await post("/api/lab/verify", ok.token, { crypto: null }))!.status).toBe(404);
  });
  it("verify is the lab Worker's server-to-server call (no Origin needed) with its own, larger rate limit; the online route stays browser-origin only", async () => {
    const lab = await labToken();
    expect((await post("/api/lab/online", lab, { originAllowed: false }))!.status).toBe(403);
    const online = (await (await post("/api/lab/online", lab))!.json()) as { token: string };
    const keys: string[] = [];
    const seen = await post("/api/lab/verify", online.token, { originAllowed: false, limited: async (key, perMinute) => (keys.push(key + ":" + perMinute), false) });
    expect(seen!.status).toBe(200);
    expect(keys).toEqual(["lab-verify:c:300"]);
    expect((await post("/api/lab/verify", online.token, { originAllowed: false, limited: async () => true }))!.status).toBe(429);
  });
});
