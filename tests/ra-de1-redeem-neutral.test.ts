import { describe, expect, it } from "vitest";
import { handleAdminRoute, handleEngagementRoute } from "../worker/src/admin/api";
import { DAY_MS } from "../worker/src/admin/store";
import { reply, req, uid, world } from "./helpers/admin-fakes";

/**
 * RA-DE-1: a redeem code that exists (active, in period, for this account, not used up) must not be told
 * apart from a made-up code by any response the client sees while it cannot pay — whatever the reason
 * (C5 redeem-code source not approved, no approval record, C5 master switch off at the account). The real
 * reason goes to a counter only, the reservation is released and nothing is credited.
 */
const A = uid("A"), B = uid("B"), U = uid("U");
const ADMINS = `${A}:owner,${B}:owner`;
const PATHS = ["/api/me/rewards/redeem", "/api/me/redeem"] as const;
type W = ReturnType<typeof world>;
const call = async (w: W, path: string, token: string | null, body?: unknown, admin = false) => {
  const r = admin
    ? await handleAdminRoute(req(path, token, body), new URL("https://w.example" + path), w.backends(), reply)
    : (await handleEngagementRoute(req(path, token, body), new URL("https://w.example" + path), w.backends(), reply))!;
  return { status: r.status, headers: [...r.headers.entries()], body: (await r.json()) as Record<string, any> };
};
const gLedger = (w: W, m: { account: { econ: any; userId: string } }) =>
  m.account.econ.snapshot(m.account.userId, w.clock()).ledger.filter((l: { id: string }) => l.id.startsWith("g:"));

/** An approved, active code (two-person approval with ADMIN_REWARD_POLICY set). */
async function approvedCode(w: W, code: string) {
  const a = (await w.adminLogin(w.account(A).session)).token as string;
  const b = (await w.adminLogin(w.account(B).session)).token as string;
  const c = await call(w, "/api/admin/codes", a, { code, title: "쿠폰", coins: 30, endsAt: w.clock() + DAY_MS, maxTotal: 10 }, true);
  await call(w, `/api/admin/actions/${c.body.actionId}/approve`, b, { confirm: c.body.actionId }, true);
  return c.body;
}

async function expectSameAsUnknown(w: W, session: string, valid: string) {
  for (const path of PATHS) {
    const unknown = await call(w, path, session, { code: "NOSUCH2026" });
    const real = await call(w, path, session, { code: valid });
    expect(unknown.status).toBe(400);
    expect(real).toEqual(unknown);
  }
}

describe("RA-DE-1 · a valid code that cannot pay answers like an unknown code", () => {
  it("C5 redeem-code source not approved (production grant gate), ADMIN_REWARD_POLICY set", async () => {
    const w = world({ ADMIN_ACCOUNTS: ADMINS, ADMIN_WRITES: "on", ADMIN_REWARD_POLICY: "policy-1", GRANT_SOURCES: "production" });
    await approvedCode(w, "GATE2026");
    const m = w.account(U);
    await expectSameAsUnknown(w, m.session, "GATE2026");
    expect(gLedger(w, m)).toHaveLength(0);
    // reservation released every time: the code is not used up and the real reason went to a counter
    expect(w.admin.redemptions((w.admin.codes()[0] as { id: string }).id)).toHaveLength(0);
    expect(w.counts["code.refused.SOURCE_DISABLED"]).toBe(2);
    expect(w.counts["code.redeem"]).toBeUndefined();
  });

  it("an active code without an approval record (ADMIN_REWARD_POLICY unset at activation)", async () => {
    const w = world({ ADMIN_ACCOUNTS: ADMINS, ADMIN_WRITES: "on" });
    const made = w.admin.createCode({ code: "LEGACY2026", title: "쿠폰", coins: 30, endsAt: w.clock() + DAY_MS, maxTotal: 10 }, A, w.clock());
    if (!made.ok) throw Error("setup");
    w.admin.setCodeStatus(made.id, "active");
    const m = w.account(U);
    await expectSameAsUnknown(w, m.session, "LEGACY2026");
    expect(gLedger(w, m)).toHaveLength(0);
    expect(w.admin.redemptions(made.id)).toHaveLength(0);
    expect(w.counts["code.refused.APPROVAL_MISSING"]).toBe(2);
  });

  it("C5 master switch off at the account while the router gate is open", async () => {
    const w = world({ ADMIN_ACCOUNTS: ADMINS, ADMIN_WRITES: "on", ADMIN_REWARD_POLICY: "policy-1" });
    await approvedCode(w, "SWITCH2026");
    const m = w.account(U);
    m.account.rewardsOn = false;
    await expectSameAsUnknown(w, m.session, "SWITCH2026");
    expect(gLedger(w, m)).toHaveLength(0);
    expect(w.counts["code.refused.RETENTION_OFF"]).toBe(2);
  });

  it("RETENTION off: every code gets the same RETENTION_OFF answer before any lookup", async () => {
    const w = world({ ADMIN_ACCOUNTS: ADMINS, ADMIN_WRITES: "on", ADMIN_REWARD_POLICY: "policy-1", RETENTION: "off" });
    await approvedCode(w, "OFF2026A");
    const m = w.account(U);
    for (const path of PATHS) {
      const unknown = await call(w, path, m.session, { code: "NOSUCH2026" });
      expect(unknown.body.error.code).toBe("RETENTION_OFF");
      expect(await call(w, path, m.session, { code: "OFF2026A" })).toEqual(unknown);
    }
  });

  it("an approved, payable code still pays once with the existing success shapes", async () => {
    const w = world({ ADMIN_ACCOUNTS: ADMINS, ADMIN_WRITES: "on", ADMIN_REWARD_POLICY: "policy-1" });
    await approvedCode(w, "PAY2026A");
    const m = w.account(U);
    const ok = await call(w, "/api/me/redeem", m.session, { code: "PAY2026A" });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ ok: true, title: "쿠폰", coins: 30, gems: 0 });
    expect((await call(w, "/api/me/rewards/redeem", m.session, { code: "PAY2026A" })).body.error.code).toBe("CODE_USED");
    expect(gLedger(w, m)).toHaveLength(1);
  });
});
