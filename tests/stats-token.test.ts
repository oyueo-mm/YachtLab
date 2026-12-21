import { describe, expect, it } from "vitest";
import { handleAdminRoute } from "../worker/src/admin/api";
import { reply, req, world } from "./helpers/admin-fakes";

/** STATS-TOKEN-1: a read-only token that reaches only the aggregate report; create/revoke are owner + fresh passkey; the secret is never stored or logged. */
const OWNER = "u_AAAAAAAAAAAAAAAAAAAAAA";
const ADMINS = `${OWNER}:owner,u_BBBBBBBBBBBBBBBBBBBBBB:operator`;
const call = (w: ReturnType<typeof world>, path: string, token: string | null, body?: unknown) =>
  handleAdminRoute(req(path, token, body), new URL("https://w.example" + path), w.backends(), reply);
const setup = async () => {
  const w = world({ ADMIN_ACCOUNTS: ADMINS });
  const t = (await w.adminLogin(w.account(OWNER).session)).token!;
  const made = (await (await call(w, "/api/admin/stats-tokens", t, { label: "cloud", days: 30 })).json()) as { id: string; token: string; expiresAt: number };
  return { w, t, made };
};

describe("stats token", () => {
  it("creates once, shows the secret once, stores only a hash", async () => {
    const { w, t, made } = await setup();
    expect(made.token).toMatch(/^ystat1\./);
    const list = JSON.stringify(await (await call(w, "/api/admin/stats-tokens", t)).json());
    expect(list).not.toContain(made.token.split(".")[2]);
    expect(JSON.stringify(w.admin.auditLog({}).entries)).not.toContain(made.token.split(".")[2]);
  });
  it("reads the aggregate report and is audited as a stats-token actor", async () => {
    const { w, made } = await setup();
    const r = await call(w, "/api/admin/stats-read/report?days=7&view=summary&compact=1", made.token);
    expect(r.status).toBe(200);
    expect(JSON.stringify(await r.json())).not.toContain(OWNER);
    const log = w.admin.auditLog({ action: "stats.report.token" }).entries;
    expect(log.length).toBe(1);
    expect(log[0].actor).toBe("stats-token:" + made.id);
  });
  it("reaches nothing else: other admin routes treat it as unknown", async () => {
    const { w, made } = await setup();
    for (const p of ["/api/admin/report", "/api/admin/me", "/api/admin/stats-tokens", "/api/admin/stats/play"]) {
      expect([401, 403, 404]).toContain((await call(w, p, made.token)).status);
    }
    expect((await call(w, "/api/admin/stats-tokens", made.token, { label: "x", days: 1 })).status).not.toBe(200);
  });
  it("wrong, revoked and expired tokens look like a missing route", async () => {
    const { w, t, made } = await setup();
    expect((await call(w, "/api/admin/stats-read/report", made.token.slice(0, -2) + "xx")).status).toBe(404);
    expect((await call(w, "/api/admin/stats-read/report", null)).status).toBe(404);
    expect((await call(w, "/api/admin/stats-tokens/revoke", t, { id: made.id })).status).toBe(200);
    expect((await call(w, "/api/admin/stats-read/report", made.token)).status).toBe(404);
    const again = (await (await call(w, "/api/admin/stats-tokens", t, { label: "b", days: 1 })).json()) as { token: string };
    w.advance(2 * 86400_000);
    expect((await call(w, "/api/admin/stats-read/report", again.token)).status).toBe(404);
  });
  it("limits live tokens and validates label and days", async () => {
    const { w, t } = await setup();
    expect((await call(w, "/api/admin/stats-tokens", t, { label: "", days: 5 })).status).toBe(400);
    expect((await call(w, "/api/admin/stats-tokens", t, { label: "a", days: 400 })).status).toBe(400);
    await call(w, "/api/admin/stats-tokens", t, { label: "b", days: 5 });
    await call(w, "/api/admin/stats-tokens", t, { label: "c", days: 5 });
    expect((await call(w, "/api/admin/stats-tokens", t, { label: "d", days: 5 })).status).toBe(409);
  });
  it("revoke-all ends every token; daily limit stops further reads", async () => {
    const { w, t, made } = await setup();
    const store = w.admin as unknown as { checkStatsToken: (tok: string, now: number, perDay: number) => Promise<{ ok: boolean; reason?: string }> };
    const now = w.clock();
    expect((await store.checkStatsToken(made.token, now, 2)).ok).toBe(true);
    expect((await store.checkStatsToken(made.token, now, 2)).ok).toBe(true);
    expect(await store.checkStatsToken(made.token, now, 2)).toMatchObject({ ok: false, reason: "daily-limit" });
    expect((await call(w, "/api/admin/stats-tokens/revoke-all", t, {})).status).toBe(200);
    expect((await store.checkStatsToken(made.token, now, 99)).ok).toBe(false);
  });
  it("only an owner with a fresh passkey can manage tokens", async () => {
    const w = world({ ADMIN_ACCOUNTS: ADMINS });
    const op = (await w.adminLogin(w.account("u_BBBBBBBBBBBBBBBBBBBBBB").session)).token!;
    expect((await call(w, "/api/admin/stats-tokens", op)).status).toBe(403);
    expect((await call(w, "/api/admin/stats-tokens", op, { label: "x", days: 5 })).status).toBe(403);
    const t = (await w.adminLogin(w.account(OWNER).session)).token!;
    w.advance(11 * 60_000);
    expect([401]).toContain((await call(w, "/api/admin/stats-tokens", t, { label: "x", days: 5 })).status);
  });
});
