import { describe, expect, it } from "vitest";
import { handleAdminRoute } from "../worker/src/admin/api";
import { BULK } from "../worker/src/admin/roles";
import { ADMIN_LIMITS, AdminCore, DAY_MS, kstDay } from "../worker/src/admin/store";
import { EconomyStore } from "../worker/src/economy";
import { ADMIN_REWARD_POLICY_AR1, ADMIN_REWARD_POLICY_AR2, GRANT_SOURCES, RewardGrants, adminRewardPolicy, type GrantRequest } from "../worker/src/grants";
import { reply, req, sqlite, uid, world } from "./helpers/admin-fakes";

/**
 * ADMIN-3 (OWNER 2026-11-29T23:36Z): the operator decides grant and code sizes, while passkey re-auth, audit,
 * duplicate-grant prevention, technical safety caps and the emergency switches stay. Per-account code uses
 * default to 1; unlimited codes and bulk grants need the total issuance confirmed explicitly.
 */
const A = uid("A"), B = uid("B"), U = uid("U"), W = uid("W");
const route = async (w: ReturnType<typeof world>, path: string, token: string | null, body?: unknown) => {
  const r = await handleAdminRoute(req(path, token, body), new URL("https://w.example" + path), w.backends(), reply);
  return { status: r.status, body: (await r.json()) as Record<string, any> };
};
const core = () => {
  const c = new AdminCore(sqlite());
  c.init();
  return c;
};
const join = (c: { activity: AdminCore["activity"] }, id: string, now: number) => c.activity({ userId: id, nickname: "n", createdAt: 0, day: kstDay(now), firstInWeek: true, firstInMonth: true, gapDays: null });

describe("ADMIN-3 · redeem codes", () => {
  const now = Date.UTC(2026, 10, 30, 3);
  it("an unlimited code (stored as 0) never runs out; each account still uses it once by default", () => {
    const c = core();
    const made = c.createCode({ title: "무제한 쿠폰", coins: 10, endsAt: now + DAY_MS, maxTotal: "unlimited" }, A, now);
    if (!made.ok) throw Error(JSON.stringify(made));
    expect(c.code(made.id)).toMatchObject({ max_total: 0, per_account: 1 });
    c.setCodeStatus(made.id, "active");
    for (let i = 0; i < 150; i++) {
      const r = c.redeem(uid("R" + i), 0, made.code, now);
      expect(r.ok, String(i)).toBe(true);
      if (r.ok) c.confirmRedeem(uid("R" + i), r.redemptionId, true);
    }
    expect(c.redeem(uid("R0"), 0, made.code, now)).toMatchObject({ code: "CODE_USED" });
  });
  it("a limited code still runs out; totals above the technical cap and per-account above 10 are refused", () => {
    const c = core();
    const made = c.createCode({ title: "한정 쿠폰", coins: 10, endsAt: now + DAY_MS, maxTotal: 1 }, A, now);
    if (!made.ok) throw Error();
    c.setCodeStatus(made.id, "active");
    const r = c.redeem(U, 0, made.code, now);
    if (!r.ok) throw Error();
    c.confirmRedeem(U, r.redemptionId, true);
    expect(c.redeem(W, 0, made.code, now)).toMatchObject({ code: "CODE_EXHAUSTED" });
    expect(c.createCode({ title: "너무 큼", coins: 1, endsAt: now + DAY_MS, maxTotal: ADMIN_LIMITS.codeMaxTotal + 1 }, A, now)).toMatchObject({ code: "INVALID" });
    expect(c.createCode({ title: "계정당 많음", coins: 1, endsAt: now + DAY_MS, maxTotal: 5, perAccount: ADMIN_LIMITS.codeMaxPerAccount + 1 }, A, now)).toMatchObject({ code: "INVALID" });
    expect(c.createCode({ title: "계정당 무제한", coins: 1, endsAt: now + DAY_MS, maxTotal: 5, perAccount: "unlimited" }, A, now)).toMatchObject({ code: "INVALID" });
    // only an explicit "unlimited" is unlimited (verification L-3)
    for (const maxTotal of ["", 0, null, undefined]) expect(c.createCode({ title: "빈 횟수", coins: 1, endsAt: now + DAY_MS, maxTotal }, A, now), String(maxTotal)).toMatchObject({ code: "INVALID" });
    expect(c.createCode({ title: "보상 초과", coins: ADMIN_REWARD_POLICY_AR2.perGrant["redeem-code"].coins + 1, endsAt: now + DAY_MS, maxTotal: 5 }, A, now)).toMatchObject({ code: "INVALID" });
  });
});

describe("ADMIN-3 · campaigns", () => {
  it("a segment campaign pays at most the recipient count confirmed at draft time", async () => {
    const c = core();
    const now = Date.UTC(2026, 10, 30, 3);
    join(c, U, now);
    const ch = c.checkReward({ title: "전체 보상", coins: 5, expiresAt: now + DAY_MS, target: { type: "all" } }, now);
    if (!ch.ok) throw Error();
    const act = c.draft("reward.campaign", { ...ch.payload, recipientCap: 1 }, {}, A, now);
    c.decide(act, B, "approved", now, false);
    join(c, W, now); // joined after the confirmation
    c.scheduleCampaign(act, { ...ch.payload, recipientCap: 1 }, now);
    const paid: string[] = [];
    await c.process(now, async (u) => (paid.push(u), "ok"));
    expect(paid).toHaveLength(1);
  });
});

describe("ADMIN-3 · approvals need the total issuance", () => {
  const setup = async (approval?: string) => {
    const w = world({ ADMIN_ACCOUNTS: `${A}:owner,${B}:owner`, ADMIN_WRITES: "on", ADMIN_REWARD_POLICY: "AR-2", ...(approval ? { ADMIN_APPROVAL: approval } : {}) });
    const a = await w.adminLogin(w.account(A).session);
    const b = await w.adminLogin(w.account(B).session);
    w.account(U);
    return { w, a: a.token!, b: b.token! };
  };
  it("two-person: an unlimited code needs \"무제한\" typed back; a small named grant needs only the action id", async () => {
    const { w, a, b } = await setup();
    const code = await route(w, "/api/admin/codes", a, { title: "무제한 쿠폰", coins: 5, endsAt: w.clock() + DAY_MS, maxTotal: "unlimited" });
    expect(code.body.preview.issuance).toMatchObject({ unlimited: true, coinsEach: 5, perAccount: 1 });
    const id = code.body.actionId;
    expect((await route(w, `/api/admin/actions/${id}/approve`, b, { confirm: id })).body.error.code).toBe("CONFIRM_ISSUANCE");
    expect((await route(w, `/api/admin/actions/${id}/approve`, b, { confirm: id, confirmIssuance: "무제한아님" })).body.error.code).toBe("CONFIRM_ISSUANCE");
    expect(w.admin.auditLog({ action: "action.approve" }).entries.filter((e) => e.result === "refused")).toHaveLength(2);
    expect((await route(w, `/api/admin/actions/${id}/approve`, b, { confirm: id, confirmIssuance: " 무제한 " })).body.ok).toBe(true);
    const small = await route(w, "/api/admin/rewards", a, { title: "개별 보상", coins: 2000, gems: 100, expiresAt: w.clock() + DAY_MS, target: { type: "users", userIds: [U] } });
    expect(small.body.preview.bulk).toBe(false);
    expect((await route(w, `/api/admin/actions/${small.body.actionId}/approve`, b, { confirm: small.body.actionId })).body.ok).toBe(true);
  });
  it("AR-2: everyone may receive the individual amount, more than 20 named accounts count as bulk", async () => {
    const { w, a } = await setup();
    join(w.admin, U, w.clock());
    const all = await route(w, "/api/admin/rewards", a, { title: "전체 보상", coins: 2000, gems: 100, expiresAt: w.clock() + DAY_MS, target: { type: "all" } });
    expect(all.status, JSON.stringify(all.body)).toBe(201);
    expect(all.body.preview).toMatchObject({ bulk: true, policyVersion: "AR-2" });
    expect((await route(w, "/api/admin/rewards", a, { title: "전체 보상", coins: 2001, expiresAt: w.clock() + DAY_MS, target: { type: "all" } })).body.error.code).toBe("LIMIT");
    const many = Array.from({ length: BULK.recipients + 1 }, (_, i) => uid("M" + i));
    for (const m of many) w.account(m);
    const named = await route(w, "/api/admin/rewards", a, { title: "다수 보상", coins: 1, expiresAt: w.clock() + DAY_MS, target: { type: "users", userIds: many } });
    expect(named.body.preview.bulk).toBe(true);
  });
  it("a bulk campaign drafted before ADMIN-3 (no confirmed recipient count) must be drafted again (verification L-1)", async () => {
    const { w, b } = await setup();
    join(w.admin, U, w.clock());
    const ch = w.admin.checkReward({ title: "옛 초안", coins: 5, expiresAt: w.clock() + DAY_MS, target: { type: "all" } }, w.clock());
    if (!ch.ok) throw Error();
    const id = w.admin.draft("reward.campaign", { ...ch.payload, policyVersion: "AR-1" }, w.admin.previewReward(ch.payload, w.clock()), A, w.clock());
    const r = await route(w, `/api/admin/actions/${id}/approve`, b, { confirm: id, confirmIssuance: { coins: 5, gems: 0 } });
    expect(r.body.error.code).toBe("REDRAFT");
  });
  it("single-operator: one's own unlimited code also needs \"무제한\" after the cooling-off and re-auth", async () => {
    const w = world({ ADMIN_ACCOUNTS: `${A}:owner`, ADMIN_WRITES: "on", ADMIN_APPROVAL: "single-operator", ADMIN_REWARD_POLICY: "AR-2" });
    const member = w.account(A);
    const a = (await w.adminLogin(member.session)).token!;
    const code = await route(w, "/api/admin/codes", a, { title: "무제한 쿠폰", coins: 5, endsAt: w.clock() + 2 * DAY_MS, maxTotal: "unlimited" });
    const id = code.body.actionId;
    w.advance(11 * 60_000);
    const t = (await w.adminLogin(member.session)).token!;
    expect((await route(w, `/api/admin/actions/${id}/approve`, t, { confirm: id })).body.error.code).toBe("CONFIRM_ISSUANCE");
    expect((await route(w, `/api/admin/actions/${id}/approve`, t, { confirm: id, confirmIssuance: "무제한" })).body.ok).toBe(true);
  });
  it("one campaign's total is capped (technical safety cap)", async () => {
    const { w, a } = await setup();
    const n = Math.floor(ADMIN_LIMITS.campaignMaxCoins / 2000) + 1;
    for (let i = 0; i < n; i++) join(w.admin, uid("C" + i), w.clock());
    const r = await route(w, "/api/admin/rewards", a, { title: "전체 보상", coins: 2000, expiresAt: w.clock() + DAY_MS, target: { type: "all" } });
    expect(r.body.error.code).toBe("LIMIT");
    expect(r.body.error.message).toContain("총량");
  });
});

describe("ADMIN-3 · AR-2 grant caps (duplicate prevention unchanged)", () => {
  const T0 = Date.UTC(2026, 10, 30, 3);
  const setup = () => {
    const db = sqlite();
    const econ = new EconomyStore(db as never);
    econ.init();
    econ.welcome(U, T0, null);
    const grants = new RewardGrants(db as never, econ, { enabled: new Set(GRANT_SOURCES) });
    grants.init();
    return grants;
  };
  const op = (n: number, over: Partial<GrantRequest> = {}): GrantRequest => ({ txId: "op:rw_" + String(n).padStart(16, "a"), source: "operator", coins: 2000, gems: 0, policyVersion: "AR-2", label: "운영 선물", actor: "admin:ops1", delivery: "direct", ...over });
  it("same per-grant cap, 30-day totals widened to 20,000 coins / 30 grants", () => {
    const g = setup();
    expect(adminRewardPolicy("AR-2")!.perGrant).toEqual(ADMIN_REWARD_POLICY_AR1.perGrant);
    expect(g.issue(U, op(1, { coins: 2001 }), T0, { operator: true })).toMatchObject({ code: "LIMIT" });
    for (let i = 0; i < 10; i++) expect(g.issue(U, op(10 + i), T0 + i, { operator: true }).ok, String(i)).toBe(true);
    expect(g.issue(U, op(30, { coins: 1 }), T0 + 50, { operator: true })).toMatchObject({ code: "MONTHLY_LIMIT" });
    // the same txId again is a duplicate, never a second payment
    expect(g.issue(U, op(10), T0 + 60, { operator: true })).toMatchObject({ ok: true, duplicate: true });
  });
  it("grants issued under AR-1 (older codes, campaigns) keep the AR-1 totals", () => {
    const g = setup();
    for (let i = 0; i < 2; i++) expect(g.issue(U, op(40 + i, { policyVersion: "AR-1" }), T0 + i, { operator: true }).ok).toBe(true);
    expect(g.issue(U, op(50, { policyVersion: "AR-1", coins: 1001 }), T0 + 5, { operator: true })).toMatchObject({ code: "MONTHLY_LIMIT" });
    expect(g.issue(U, op(51, { coins: 1001 }), T0 + 6, { operator: true }).ok).toBe(true);
  });
});
