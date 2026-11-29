import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { handleAdminRoute, type AdminBackends } from "../worker/src/admin/api";
import { reply, uid, world } from "./helpers/admin-fakes";

/**
 * SEC-1 재감사 잔여 발견(공개 ID만): RA-ADM-1, RA-ADM-2·3, ADM-2, INT-6.
 * 단위 수준(node:sqlite 위의 AdminCore·MemberOps + 실제 관리자 라우터).
 */
const A = uid("A"), B = uid("B"), U = uid("U");
const DAY = 86_400_000;
type W = ReturnType<typeof world>;
const post = async (w: W, path: string, token: string, body: unknown, backends: AdminBackends = w.backends()) => {
  const r = await handleAdminRoute(new Request("https://w.example" + path, { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify(body) }), new URL("https://w.example" + path), backends, reply);
  return { status: r.status, body: (await r.json()) as Record<string, any> };
};
/** Backends whose admin hub op `name` throws while `on()` is true. */
const failingOp = (w: W, name: string, on: () => boolean) => {
  const backends = w.backends();
  const op = backends.admin.op.bind(backends.admin) as (n: string, ...x: unknown[]) => Promise<unknown>;
  backends.admin = { ...backends.admin, op: (n: string, ...x: unknown[]) => (n === name && on() ? Promise.reject(new Error("hub down")) : op(n, ...x)) } as typeof backends.admin;
  return backends;
};
const login = async (w: W, who: string) => (await w.adminLogin(w.accounts.has(who) ? "s1." + who + "." + "x".repeat(43) : w.account(who).session)).token as string;
const setup = async (env: Record<string, string> = {}) => {
  const w = world({ ADMIN_ACCOUNTS: `${A}:owner,${B}:owner`, ADMIN_WRITES: "on", ...env });
  const a = await login(w, A);
  const b = await login(w, B);
  const m = w.account(U);
  return { w, a, b, m };
};

describe("RA-ADM-1 · 재개 기한과 승인 기록", () => {
  it("승인 후 재개 기한(24시간)이 지난 실패 작업은 재개할 수 없다", async () => {
    const { w, a, b, m } = await setup();
    const id = (await post(w, "/api/admin/sanctions", a, { userId: U, kind: "suspend", reason: "기한 시험", days: 3 })).body.actionId as string;
    let down = true;
    const r1 = await post(w, `/api/admin/actions/${id}/approve`, b, { confirm: id }, failingOp(w, "recordSanction", () => down));
    expect(r1.status).toBe(500);
    expect(w.admin.action(id)!.status).toBe("failed");
    down = false;
    w.advance(DAY + 60_000);
    const b2 = await login(w, B); // fresh re-authentication: the deadline, not the re-auth, refuses
    const r = await post(w, `/api/admin/actions/${id}/resume`, b2, { confirm: id });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("EXPIRED");
    expect(m.account.member.standing(w.clock()).suspended).toBe(false);
    expect(w.admin.action(id)!.status).toBe("failed");
  });
  it("재개한 관리자는 승인자 기록을 덮어쓰지 않는다(작성자·승인자·재개자 별도 기록)", async () => {
    const { w, a, b } = await setup({ ADMIN_REWARD_POLICY: "p1" });
    const d = await post(w, "/api/admin/rewards", a, { title: "점검 보상", message: "불편을 드려 죄송해요", coins: 10, gems: 0, expiresAt: w.clock() + 7 * DAY, target: { type: "users", userIds: [U] } });
    const id = d.body.actionId as string;
    expect((await post(w, `/api/admin/actions/${id}/approve`, b, { confirm: id }, failingOp(w, "scheduleCampaign", () => true))).status).toBe(500);
    expect(w.admin.action(id)!.status).toBe("failed");
    w.advance(60_000);
    const a2 = await login(w, A); // the AUTHOR resumes (owners hold the approve permission)
    expect((await post(w, `/api/admin/actions/${id}/resume`, a2, { confirm: id })).status).toBe(200);
    const campaign = w.admin.campaigns()[0];
    const payload = (w.admin as unknown as { one: (q: string, ...p: unknown[]) => { payload: string } }).one("SELECT payload FROM campaigns WHERE id = ?", campaign.id);
    expect(JSON.parse(payload.payload).approvedBy).toBe(B);
    const row = w.admin.action(id)! as Record<string, unknown>;
    expect(row).toMatchObject({ created_by: A, decided_by: B, resumed_by: A });
    const done = w.admin.auditLog({ limit: 50 }).entries.find((e: any) => e.action === "action.execute" && e.target === id && e.result === "ok") as any;
    expect(done.actor).toBe(A);
    expect(done.detail).toMatchObject({ approver: B, resumedBy: A });
  });
});

describe("RA-ADM-2·3 · 재개 상태와 색인 판정", () => {
  it("늦게 끝난 이전 시도의 실패가 최신 시도의 성공을 가리지 않는다", () => {
    const w = world();
    const id = w.admin.draft("sanction.apply", { userId: U }, {}, A, w.clock());
    w.admin.decide(id, B, "approved", w.clock(), false);
    const e = (at: number) => ({ at, actor: B, role: "owner", resume: false });
    expect(w.admin.beginExecution(id, e(w.clock())).ok).toBe(true);
    w.advance(121_000);
    const second = w.admin.beginExecution(id, { ...e(w.clock()), resume: true });
    expect(second).toMatchObject({ ok: true, attempt: 2 });
    w.admin.finishExecution(id, "failed", { error: "timeout", attempt: 1 }, e(w.clock())); // attempt 1 answers late
    expect(w.admin.action(id)!.status).toBe("executing"); // attempt 2 is still the live one
    w.admin.finishExecution(id, "executed", { attempt: 2 }, e(w.clock()));
    expect(w.admin.action(id)!.status).toBe("executed");
  });
  it("다른 관리자가 재개해도 이미 활성화된 코드를 실패로 오판하지 않는다", async () => {
    const { w, a, b } = await setup({ ADMIN_REWARD_POLICY: "p1" });
    const id = (await post(w, "/api/admin/codes", a, { title: "쿠폰", coins: 10, endsAt: w.clock() + DAY, maxTotal: 5 })).body.actionId as string;
    const path = `/api/admin/actions/${id}/approve`;
    await expect(handleAdminRoute(new Request("https://w.example" + path, { method: "POST", headers: { authorization: "Bearer " + b, "content-type": "application/json" }, body: JSON.stringify({ confirm: id }) }), new URL("https://w.example" + path), failingOp(w, "finishExecution", () => true), reply)).rejects.toThrow();
    expect(w.admin.action(id)!.status).toBe("executing");
    w.advance(121_000);
    const a2 = await login(w, A);
    const r = await post(w, `/api/admin/actions/${id}/resume`, a2, { confirm: id });
    expect(r.status).toBe(200);
    expect(w.admin.action(id)!.status).toBe("executed");
    const codeId = (w.admin.action(id)!.payload as { codeId: string }).codeId;
    expect((w.admin.code(codeId) as Record<string, unknown>).approved_by).toBe(B);
  });
  it("재개된 제재의 종료 시각은 계정과 관리자 색인에서 같다(재개 시각으로 밀리지 않음)", async () => {
    const { w, a, b, m } = await setup();
    const id = (await post(w, "/api/admin/sanctions", a, { userId: U, kind: "suspend", reason: "종료 시각 시험", days: 3 })).body.actionId as string;
    const approvedAt = w.clock();
    const account = m.account as unknown as { applySanction: (s: unknown) => Promise<unknown> };
    const real = account.applySanction.bind(account);
    let down = true;
    account.applySanction = (s) => (down ? Promise.reject(new Error("account down")) : real(s));
    expect((await post(w, `/api/admin/actions/${id}/approve`, b, { confirm: id })).status).toBe(500);
    down = false;
    w.advance(3600_000);
    const b2 = await login(w, B);
    expect((await post(w, `/api/admin/actions/${id}/resume`, b2, { confirm: id })).status).toBe(200);
    const sid = "sn_" + id.slice(4, 20);
    const onAccount = (await m.account.mySanctions()).find((s) => s.id === sid)!;
    expect(w.admin.sanction(sid)!.until).toBe(onAccount.until);
    expect(onAccount.until).toBe(approvedAt + 3 * DAY);
  });
  it("실패 뒤 관리자 색인에서 해제된 제재는 재개가 계정에 다시 적용하지 않는다", async () => {
    const { w, a, b, m } = await setup();
    const id = (await post(w, "/api/admin/sanctions", a, { userId: U, kind: "suspend", reason: "해제 후 재개", days: 3 })).body.actionId as string;
    const account = m.account as unknown as { applySanction: (s: unknown) => Promise<unknown> };
    const real = account.applySanction.bind(account);
    let down = true;
    account.applySanction = (s) => (down ? Promise.reject(new Error("account down")) : real(s));
    expect((await post(w, `/api/admin/actions/${id}/approve`, b, { confirm: id })).status).toBe(500);
    down = false;
    const sid = "sn_" + id.slice(4, 20);
    expect((await post(w, `/api/admin/sanctions/${sid}/lift`, b, { reason: "잘못된 제재" })).status).toBe(200);
    w.advance(60_000);
    const b2 = await login(w, B);
    const r = await post(w, `/api/admin/actions/${id}/resume`, b2, { confirm: id });
    expect(r.status).toBe(500);
    expect(m.account.member.standing(w.clock()).suspended).toBe(false);
  });
});

describe("ADM-2 · 제재 해제 실패 시 재시도", () => {
  const suspended = async () => {
    const s = await setup();
    const id = (await post(s.w, "/api/admin/sanctions", s.a, { userId: U, kind: "suspend", reason: "해제 재시도", days: 3 })).body.actionId as string;
    expect((await post(s.w, `/api/admin/actions/${id}/approve`, s.b, { confirm: id })).status).toBe(200);
    expect(s.m.account.member.standing(s.w.clock()).suspended).toBe(true);
    const account = s.m.account as unknown as { liftSanction: (id: string) => Promise<boolean> };
    const real = account.liftSanction.bind(account);
    const ctl = { down: 1 };
    account.liftSanction = (x) => (ctl.down-- > 0 ? Promise.reject(new Error("account down")) : real(x));
    return { ...s, sid: "sn_" + id.slice(4, 20), ctl };
  };
  it("계정 반영이 실패하면 성공으로 답하지 않고, 같은 해제 요청을 다시 보내면 계정에 반영된다", async () => {
    const { w, b, m, sid } = await suspended();
    const r1 = await post(w, `/api/admin/sanctions/${sid}/lift`, b, { reason: "오판" });
    expect(r1.status).toBe(502);
    expect(r1.body.error.code).toBe("LIFT_PENDING");
    expect(m.account.member.standing(w.clock()).suspended).toBe(true);
    const r2 = await post(w, `/api/admin/sanctions/${sid}/lift`, b, { reason: "오판" });
    expect(r2.status).toBe(200);
    expect(m.account.member.standing(w.clock()).suspended).toBe(false);
    // synced: a third request is the old "not active" answer again
    expect((await post(w, `/api/admin/sanctions/${sid}/lift`, b, { reason: "오판" })).status).toBe(400);
  });
  it("관리자 허브 알람이 계정 반영을 자동으로 다시 시도한다", async () => {
    const { w, b, m, sid } = await suspended();
    expect((await post(w, `/api/admin/sanctions/${sid}/lift`, b, { reason: "오판" })).status).toBe(502);
    const next = w.admin.nextWorkAt();
    expect(next).not.toBeNull();
    w.advance(Math.max(0, next! - w.clock()));
    const n = await w.admin.processLifts(w.clock(), (userId, id) => w.accounts.get(userId)!.liftSanction(id));
    expect(n).toMatchObject({ done: 1 });
    expect(m.account.member.standing(w.clock()).suspended).toBe(false);
    expect(w.admin.nextWorkAt()).toBeNull();
  });
});

describe("INT-6 · 제재 색인 불일치와 가입 가용성", () => {
  it("관리자 색인 기록이 실패하면 계정만 정지된 채 남지 않는다(색인에 없는 정지는 탈퇴·재가입으로 사라짐)", async () => {
    const { w, a, b, m } = await setup();
    const id = (await post(w, "/api/admin/sanctions", a, { userId: U, kind: "suspend", reason: "색인 불일치", days: 3 })).body.actionId as string;
    expect((await post(w, `/api/admin/actions/${id}/approve`, b, { confirm: id }, failingOp(w, "recordSanction", () => true))).status).toBe(500);
    const accountSuspended = m.account.member.standing(w.clock()).suspended;
    const carried = w.admin.signup(U, w.clock());
    // invariant: whatever the account enforces, the registry carries to a re-join (or the account enforces nothing yet)
    expect(accountSuspended ? carried.length > 0 : true).toBe(true);
  });
  it("재가입으로 승계된 정지는 회원 색인 상태에도 보인다", () => {
    const w = world();
    const t0 = w.clock();
    w.admin.activity({ userId: U, nickname: "n", createdAt: t0 - DAY, day: 1, firstInWeek: true, firstInMonth: true, gapDays: null } as never);
    w.admin.recordSanction("sn_" + "a".repeat(16), { userId: U, kind: "suspend", reason: "재가입 시험", days: null, reportId: null }, A, null, t0);
    w.advance(3600_000);
    w.admin.deleted(U, w.clock());
    w.advance(3600_000);
    expect(w.admin.signup(U, w.clock())).toHaveLength(1);
    w.admin.activity({ userId: U, nickname: "n2", createdAt: w.clock(), day: 2, firstInWeek: true, firstInMonth: false, gapDays: 1 } as never);
    expect(w.admin.searchMembers({ userId: U }).members[0]).toMatchObject({ status: "suspended", statusUntil: null });
  });
  it("승계 제재 조회는 읽기만 한다(관리자 허브 쓰기 장애에도 가입이 막히지 않음), 가입 집계는 계정 생성 뒤 따로", () => {
    const w = world();
    w.admin.recordSanction("sn_" + "b".repeat(16), { userId: U, kind: "restrict", reason: "읽기 전용 시험", days: 7, reportId: null }, A, null, w.clock());
    const sql = (w.admin as unknown as { sql: { exec: (q: string, ...p: unknown[]) => unknown } }).sql;
    const exec = sql.exec.bind(sql);
    sql.exec = (q: string, ...p: unknown[]) => { if (!/^\s*(select|pragma|with)/i.test(q)) throw new Error("write limit"); return exec(q, ...p); };
    expect(w.admin.carriedSanctions(U, w.clock())).toHaveLength(1);
    sql.exec = exec;
    const src = readFileSync("worker/src/index.ts", "utf8");
    const body = src.slice(src.indexOf("async ensureAndCode("), src.indexOf("async exchange("));
    expect(body).not.toMatch(/op\("carriedSanctions"[^;]*\.catch\(/);
    expect(body.indexOf('op("carriedSanctions"')).toBeLessThan(body.indexOf("ensureUser(userId, provider"));
    expect(body.indexOf('op("signup"')).toBeGreaterThan(body.indexOf("ensureUser(userId, provider"));
    expect(src).toMatch(/const ADMIN_OPS = new Set\(\[[^\]]*"carriedSanctions"/);
  });
});
