import { describe, expect, it } from "vitest";
import { handleAdminRoute } from "../worker/src/admin/api";
import { CONFIRM_ISSUANCE_AT } from "../worker/src/admin/roles";
import { ADMIN_LIMITS, AdminCore, CODE_ISSUANCE_MAX, CODE_NO_END, DAY_MS, kstDay } from "../worker/src/admin/store";
import { EconomyStore } from "../worker/src/economy";
import { ADMIN_REWARD_POLICY_AR1, ADMIN_TECH_CAP, BALANCE_MAX, GRANT_SOURCES, RewardGrants, adminRewardPolicy, type GrantRequest } from "../worker/src/grants";
import { reply, req, sqlite, uid, world } from "./helpers/admin-fakes";

/**
 * ADMIN-3 (OWNER 2026-11-29T23:36Z, 23:55Z): uniform economic-policy limits are removed — the operator decides
 * amounts, audiences, how often, code periods and per-account counts. What stays: passkey re-auth, the typed
 * total-issuance confirmation, audit, duplicate-grant prevention (txId), the technical cap and the kill switches.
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
const use = (c: AdminCore, user: string, code: string, now: number) => {
  const r = c.redeem(user, 0, code, now);
  if (r.ok) c.confirmRedeem(user, r.redemptionId, true);
  return r;
};

describe("ADMIN-3 · redeem codes", () => {
  const now = Date.UTC(2026, 10, 30, 3);
  it("an unlimited code (stored as 0) never runs out; each account still uses it once by default", () => {
    const c = core();
    const made = c.createCode({ title: "무제한 쿠폰", coins: 10, endsAt: now + DAY_MS, maxTotal: "unlimited" }, A, now);
    if (!made.ok) throw Error(JSON.stringify(made));
    expect(c.code(made.id)).toMatchObject({ max_total: 0, per_account: 1 });
    c.setCodeStatus(made.id, "active");
    for (let i = 0; i < 150; i++) expect(use(c, uid("R" + i), made.code, now).ok, String(i)).toBe(true);
    expect(c.redeem(uid("R0"), 0, made.code, now)).toMatchObject({ code: "CODE_USED" });
  });
  it("per account: any count, or unlimited with a finite total (which still runs out)", () => {
    const c = core();
    const many = c.createCode({ title: "계정당 50회", coins: 1, endsAt: now + DAY_MS, maxTotal: 1000, perAccount: 50 }, A, now);
    const per = c.createCode({ title: "계정당 무제한", coins: 1, endsAt: now + DAY_MS, maxTotal: 3, perAccount: "unlimited" }, A, now);
    if (!many.ok || !per.ok) throw Error();
    expect(c.code(per.id)).toMatchObject({ max_total: 3, per_account: 0 });
    c.setCodeStatus(many.id, "active");
    c.setCodeStatus(per.id, "active");
    for (let i = 0; i < 50; i++) expect(use(c, U, many.code, now).ok, String(i)).toBe(true);
    expect(c.redeem(U, 0, many.code, now)).toMatchObject({ code: "CODE_USED" });
    for (let i = 0; i < 3; i++) expect(use(c, U, per.code, now).ok).toBe(true);
    expect(c.redeem(U, 0, per.code, now)).toMatchObject({ code: "CODE_EXHAUSTED" });
    // both unlimited would let one account receive without end: refused (technical bound on one code's issuance)
    expect(c.createCode({ title: "둘 다 무제한", coins: 1, endsAt: now + DAY_MS, maxTotal: "unlimited", perAccount: "unlimited" }, A, now)).toMatchObject({ code: "UNBOUNDED" });
  });
  it("no end date: a code without endsAt never expires (the old 90-day limit is gone)", () => {
    const c = core();
    const made = c.createCode({ title: "상시 쿠폰", coins: 1, maxTotal: 10 }, A, now);
    if (!made.ok) throw Error(JSON.stringify(made));
    expect(c.code(made.id)!.ends_at).toBe(CODE_NO_END);
    expect(c.createCode({ title: "1년 쿠폰", coins: 1, endsAt: now + 365 * DAY_MS, maxTotal: 10 }, A, now).ok).toBe(true);
    c.setCodeStatus(made.id, "active");
    expect(use(c, U, made.code, now + 5 * 365 * DAY_MS).ok).toBe(true);
  });
  it("amounts up to the technical cap; empty or 0 totals and amounts over the cap are refused", () => {
    const c = core();
    expect(c.createCode({ title: "큰 쿠폰", coins: 50_000, gems: 5_000, endsAt: now + DAY_MS, maxTotal: 5 }, A, now).ok).toBe(true);
    expect(c.createCode({ title: "보상 초과", coins: ADMIN_TECH_CAP.coins + 1, endsAt: now + DAY_MS, maxTotal: 5 }, A, now)).toMatchObject({ code: "INVALID" });
    expect(c.createCode({ title: "너무 큼", coins: 1, endsAt: now + DAY_MS, maxTotal: ADMIN_LIMITS.codeMaxTotal + 1 }, A, now)).toMatchObject({ code: "INVALID" });
    // only an explicit "unlimited" is unlimited (verification L-3)
    for (const maxTotal of ["", 0, null, undefined]) expect(c.createCode({ title: "빈 횟수", coins: 1, endsAt: now + DAY_MS, maxTotal }, A, now), String(maxTotal)).toMatchObject({ code: "INVALID" });
    // one code's issuance stays exact (verification L-A): finite total × amount, or per-account × amount when unlimited
    expect(c.createCode({ title: "총량 초과", coins: ADMIN_TECH_CAP.coins, endsAt: now + DAY_MS, maxTotal: ADMIN_LIMITS.codeMaxTotal }, A, now)).toMatchObject({ code: "INVALID" });
    expect(c.createCode({ title: "계정 총량 초과", coins: ADMIN_TECH_CAP.coins, endsAt: now + DAY_MS, maxTotal: "unlimited", perAccount: ADMIN_LIMITS.codeMaxPerAccount }, A, now)).toMatchObject({ code: "INVALID" });
    expect(c.createCode({ title: "총량 경계", coins: ADMIN_TECH_CAP.coins, endsAt: now + DAY_MS, maxTotal: CODE_ISSUANCE_MAX / ADMIN_TECH_CAP.coins }, A, now).ok).toBe(true);
    for (const perAccount of [0, -1, 1.5]) expect(c.createCode({ title: "계정 횟수", coins: 1, endsAt: now + DAY_MS, maxTotal: 5, perAccount }, A, now), String(perAccount)).toMatchObject({ code: "INVALID" });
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

describe("ADMIN-3 · approvals: total issuance typed back for bulk, unlimited and large ones", () => {
  const setup = async (approval?: string) => {
    const w = world({ ADMIN_ACCOUNTS: `${A}:owner,${B}:owner`, ADMIN_WRITES: "on", ADMIN_REWARD_POLICY: "AR-2", ...(approval ? { ADMIN_APPROVAL: approval } : {}) });
    const a = await w.adminLogin(w.account(A).session);
    const b = await w.adminLogin(w.account(B).session);
    w.account(U);
    return { w, a: a.token!, b: b.token! };
  };
  const reward = (w: ReturnType<typeof world>, coins: number, target: unknown = { type: "users", userIds: [U] }, gems = 0) => ({ title: "운영 보상", coins, gems, expiresAt: w.clock() + DAY_MS, target });
  const listed = async (w: ReturnType<typeof world>, t: string, id: string) => (await route(w, "/api/admin/actions?status=pending", t)).body.actions.find((x: any) => x.id === id);
  it("two-person: an unlimited code needs \"무제한\" typed back; a usual-size named grant needs only the action id", async () => {
    const { w, a, b } = await setup();
    const code = await route(w, "/api/admin/codes", a, { title: "무제한 쿠폰", coins: 5, endsAt: w.clock() + DAY_MS, maxTotal: "unlimited" });
    expect(code.body.preview.issuance).toMatchObject({ unlimited: true, coinsEach: 5, perAccount: 1 });
    const id = code.body.actionId;
    // the list tells the console exactly which confirmation the server will ask for
    const row = await listed(w, b, id);
    expect(row.issuance).toMatchObject({ unlimited: true });
    expect(row).not.toHaveProperty("payload"); // used on the server only (verification L-B)
    expect((await route(w, `/api/admin/actions/${id}/approve`, b, { confirm: id })).body.error.code).toBe("CONFIRM_ISSUANCE");
    expect((await route(w, `/api/admin/actions/${id}/approve`, b, { confirm: id, confirmIssuance: "무제한아님" })).body.error.code).toBe("CONFIRM_ISSUANCE");
    expect(w.admin.auditLog({ action: "action.approve" }).entries.filter((e) => e.result === "refused")).toHaveLength(2);
    expect((await route(w, `/api/admin/actions/${id}/approve`, b, { confirm: id, confirmIssuance: " 무제한 " })).body.ok).toBe(true);
    const small = await route(w, "/api/admin/rewards", a, reward(w, CONFIRM_ISSUANCE_AT.coins, undefined, CONFIRM_ISSUANCE_AT.gems));
    expect((await listed(w, b, small.body.actionId)).issuance).toBeNull();
    expect((await route(w, `/api/admin/actions/${small.body.actionId}/approve`, b, { confirm: small.body.actionId })).body.ok).toBe(true);
  });
  it("a larger-than-usual grant to one account is allowed and needs its total typed back", async () => {
    const { w, a, b } = await setup();
    const big = await route(w, "/api/admin/rewards", a, reward(w, 150_000, undefined, 3_000));
    expect(big.status, JSON.stringify(big.body)).toBe(201);
    const id = big.body.actionId;
    expect((await route(w, `/api/admin/actions/${id}/approve`, b, { confirm: id })).body.error).toMatchObject({ code: "CONFIRM_ISSUANCE", issuance: { coins: 150_000, gems: 3_000 } });
    expect((await route(w, `/api/admin/actions/${id}/approve`, b, { confirm: id, confirmIssuance: { coins: 150_000, gems: 3_000 } })).body.ok).toBe(true);
    expect((await route(w, "/api/admin/rewards", a, reward(w, ADMIN_TECH_CAP.coins + 1))).body.error.code).toBe("LIMIT");
  });
  it("everyone may receive any amount up to the technical cap; no campaign total cap; more than 20 named accounts count as bulk", async () => {
    const { w, a } = await setup();
    for (let i = 0; i < 30; i++) join(w.admin, uid("C" + i), w.clock());
    const all = await route(w, "/api/admin/rewards", a, reward(w, 1_000_000, { type: "all" }));
    expect(all.status, JSON.stringify(all.body)).toBe(201);
    expect(all.body.preview).toMatchObject({ bulk: true, policyVersion: "AR-2", totalCoins: 30_000_000 });
    const many = Array.from({ length: CONFIRM_ISSUANCE_AT.recipients + 1 }, (_, i) => uid("M" + i));
    for (const m of many) w.account(m);
    const named = await route(w, "/api/admin/rewards", a, reward(w, 1, { type: "users", userIds: many }));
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
  it("single-operator: one's own unlimited code needs a passkey check after the draft and \"무제한\" — no waiting time", async () => {
    const w = world({ ADMIN_ACCOUNTS: `${A}:owner`, ADMIN_WRITES: "on", ADMIN_APPROVAL: "single-operator", ADMIN_REWARD_POLICY: "AR-2" });
    const member = w.account(A);
    const a = (await w.adminLogin(member.session)).token!;
    const code = await route(w, "/api/admin/codes", a, { title: "무제한 쿠폰", coins: 5, maxTotal: "unlimited" });
    const id = code.body.actionId;
    expect((await route(w, `/api/admin/actions/${id}/approve`, a, { confirm: id, confirmIssuance: "무제한" })).body.error.code).toBe("REAUTH_AFTER_DRAFT");
    w.advance(1000);
    const t = (await w.adminLogin(member.session)).token!;
    expect((await route(w, `/api/admin/actions/${id}/approve`, t, { confirm: id })).body.error.code).toBe("CONFIRM_ISSUANCE");
    expect((await route(w, `/api/admin/actions/${id}/approve`, t, { confirm: id, confirmIssuance: "무제한" })).body.ok).toBe(true);
  });
});

describe("ADMIN-3 · AR-2 grants: no economic caps, technical cap and duplicate prevention unchanged", () => {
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
  const op = (n: number, over: Partial<GrantRequest> = {}): GrantRequest => ({ txId: "op:rw_" + String(n).padStart(16, "a"), source: "operator", coins: 100_000, gems: 0, policyVersion: "AR-2", label: "운영 선물", actor: "admin:ops1", delivery: "direct", ...over });
  it("no per-grant economic cap and no 30-day totals; the technical cap still refuses", () => {
    const g = setup();
    expect(adminRewardPolicy("AR-2")!.monthly).toBeNull();
    for (let i = 0; i < 40; i++) expect(g.issue(U, op(10 + i), T0 + i, { operator: true }).ok, String(i)).toBe(true);
    expect(g.issue(U, op(60, { coins: ADMIN_TECH_CAP.coins + 1 }), T0 + 60, { operator: true })).toMatchObject({ code: "LIMIT" });
    expect(g.issue(U, op(61, { source: "redeem-code", txId: "code:cd_" + "a".repeat(16), coins: 5_000, actor: "system" }), T0 + 61).ok).toBe(true);
    // a wallet never passes the technical balance cap (exact integers, verification L-A)
    const near = setup();
    (near as unknown as { econ: { balance: () => { coins: number; gems: number } } }).econ.balance = () => ({ coins: BALANCE_MAX - 10, gems: 0 });
    expect(near.issue(U, op(80, { coins: 11 }), T0, { operator: true })).toMatchObject({ code: "LIMIT" });
    expect(near.issue(U, op(81, { coins: 10 }), T0, { operator: true }).ok).toBe(true);
    // the same txId again is a duplicate, never a second payment
    expect(g.issue(U, op(10), T0 + 70, { operator: true })).toMatchObject({ ok: true, duplicate: true });
  });
  it("grants issued under AR-1 (older codes, campaigns) keep the AR-1 amounts and totals", () => {
    const g = setup();
    expect(g.issue(U, op(39, { policyVersion: "AR-1", coins: 2001 }), T0, { operator: true })).toMatchObject({ code: "LIMIT" });
    for (let i = 0; i < 2; i++) expect(g.issue(U, op(40 + i, { policyVersion: "AR-1", coins: 2000 }), T0 + i, { operator: true }).ok).toBe(true);
    expect(g.issue(U, op(50, { policyVersion: "AR-1", coins: 1001 }), T0 + 5, { operator: true })).toMatchObject({ code: "MONTHLY_LIMIT" });
    expect(g.issue(U, op(51, { coins: 1001 }), T0 + 6, { operator: true }).ok).toBe(true);
    expect(ADMIN_REWARD_POLICY_AR1.perGrant.operator.coins).toBe(2000);
  });
});

describe("ADMIN-3 · sanctions and gift deadlines (OWNER 00:21Z)", () => {
  const setupOne = async () => {
    const w = world({ ADMIN_ACCOUNTS: `${A}:owner`, ADMIN_WRITES: "on", ADMIN_APPROVAL: "single-operator", ADMIN_REWARD_POLICY: "AR-2" });
    const member = w.account(A);
    const a = (await w.adminLogin(member.session)).token!;
    w.account(U);
    return { w, member, a };
  };
  it("single-operator: sanctions over 30 days and permanent ones may be self-approved; permanent needs \"무기한 정지\"; lifting stays", async () => {
    const { w, member, a } = await setupOne();
    const long = await route(w, "/api/admin/sanctions", a, { userId: U, kind: "restrict", reason: "60일 이용 제한", days: 60 });
    w.advance(1000);
    let t = (await w.adminLogin(member.session)).token!;
    expect((await route(w, `/api/admin/actions/${long.body.actionId}/approve`, t, { confirm: long.body.actionId })).body.ok).toBe(true);
    const perm = await route(w, "/api/admin/sanctions", t, { userId: U, kind: "suspend", reason: "무기한 정지", days: null });
    const id = perm.body.actionId;
    w.advance(1000);
    t = (await w.adminLogin(member.session)).token!;
    const row = (await route(w, "/api/admin/actions?status=pending", t)).body.actions.find((x: any) => x.id === id);
    expect(row.confirmSanction).toBe("무기한 정지");
    expect((await route(w, `/api/admin/actions/${id}/approve`, t, { confirm: id })).body.error.code).toBe("CONFIRM_SANCTION");
    expect((await route(w, `/api/admin/actions/${id}/approve`, t, { confirm: id, confirmSanction: "무기한" })).body.error.code).toBe("CONFIRM_SANCTION");
    expect((await route(w, `/api/admin/actions/${id}/approve`, t, { confirm: id, confirmSanction: "무기한 정지" })).body.ok).toBe(true);
    expect(w.admin.auditLog({ action: "action.approve" }).entries.filter((e) => e.result === "refused" && (e.detail as any)?.code === "CONFIRM_SANCTION")).toHaveLength(2);
    // lifting works as before (audited)
    const sn = (w.admin.sanctions({ userId: U }) as { id: string; until: number | null; status: string }[]).find((s) => s.until === null && s.status === "active");
    expect(sn).toBeTruthy();
    expect((await route(w, `/api/admin/sanctions/${sn!.id}/lift`, t, { reason: "해제 확인" })).status).toBe(200);
    expect(w.admin.auditLog({ action: "sanction.lift" }).entries.length).toBeGreaterThan(0);
  });
  it("two-person: a permanent sanction also needs the typed confirmation", async () => {
    const w = world({ ADMIN_ACCOUNTS: `${A}:owner,${B}:owner`, ADMIN_WRITES: "on", ADMIN_REWARD_POLICY: "AR-2" });
    const a = (await w.adminLogin(w.account(A).session)).token!;
    const b = (await w.adminLogin(w.account(B).session)).token!;
    w.account(U);
    const perm = await route(w, "/api/admin/sanctions", a, { userId: U, kind: "suspend", reason: "무기한 정지", days: null });
    expect((await route(w, `/api/admin/actions/${perm.body.actionId}/approve`, b, { confirm: perm.body.actionId })).body.error.code).toBe("CONFIRM_SANCTION");
    expect((await route(w, `/api/admin/actions/${perm.body.actionId}/approve`, b, { confirm: perm.body.actionId, confirmSanction: "무기한 정지" })).body.ok).toBe(true);
  });
  it("unclaimed gifts: any deadline after 1 hour, or an explicit \"none\" for no expiry; empty is refused", async () => {
    const c = core();
    const now = Date.UTC(2026, 10, 30, 3);
    const base = { title: "선물", coins: 5, target: { type: "users", userIds: [U] } };
    expect(c.checkReward({ ...base, expiresAt: now + 400 * DAY_MS }, now).ok).toBe(true);
    expect(c.checkReward({ ...base, expiresAt: now + 60_000 }, now)).toMatchObject({ code: "INVALID" });
    for (const expiresAt of ["", null, undefined]) expect(c.checkReward({ ...base, expiresAt }, now), String(expiresAt)).toMatchObject({ code: "INVALID" });
    const ch = c.checkReward({ ...base, expiresAt: "none" }, now);
    if (!ch.ok) throw Error();
    expect(ch.payload.expiresAt).toBeNull();
    const act = c.draft("reward.campaign", ch.payload, {}, A, now);
    c.decide(act, B, "approved", now, false);
    c.scheduleCampaign(act, ch.payload, now);
    const items: { expiresAt: number | null }[] = [];
    await c.process(now + 365 * DAY_MS, async (_u, item) => (items.push(item), "ok"));
    expect(items).toEqual([expect.objectContaining({ expiresAt: null })]);
  });
});
