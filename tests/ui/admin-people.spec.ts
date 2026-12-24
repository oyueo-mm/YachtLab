import { expect, test, type Page } from "@playwright/test";
import { serveAdminUi } from "../../worker/src/admin/origin";
import { ADMIN_UI } from "../../worker/src/admin/ui.generated";
import { adminNav } from "./admin-nav";

/**
 * ADMIN-4E 사용자 관리 · 보상 관리 against a MOCKED server (no Worker, no account, no real grant). Checks: member
 * search → detail drawer at #/users/u_…, same-nickname members told apart by id, the "보상 지급" hand-off, recipient
 * multi-select + direct ids, the draft only after a server preview of exactly the current request, the automatic
 * passkey step-up resending the SAME body once, a cancelled passkey running nothing and keeping the inputs, and the
 * campaign history detail.
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
const ADMIN = "a1." + "y".repeat(43);
const CH = "c".repeat(43);
const A = "u_AAAAAAAAAAAAAAAAAAAAA1", B = "u_BBBBBBBBBBBBBBBBBBBBB2", C = "u_CCCCCCCCCCCCCCCCCCCCC3";
const MEMBERS = [
  { userId: A, nickname: "주사위왕", createdAt: Date.UTC(2026, 10, 1), lastActive: "2026-11-29", status: "ok", statusUntil: null },
  { userId: B, nickname: "주사위왕", createdAt: Date.UTC(2026, 10, 2), lastActive: "2026-11-28", status: "restricted", statusUntil: Date.UTC(2026, 11, 5) },
  { userId: C, nickname: "요트", createdAt: Date.UTC(2026, 10, 3), lastActive: "2026-11-27", status: "ok", statusUntil: null },
];
const DETAIL = {
  account: { userId: A, provider: "google", nickname: "주사위왕", createdAt: Date.UTC(2026, 10, 1), lastMatchAt: Date.now() - 3600_000, liveSessions: 1, soloRecords: 2, online: { wins: 3, losses: 1, draws: 0 }, records: [{ mode: "online", verification: "server-verified", outcome: "win", n: 3 }] },
  lastActiveDay: "2026-11-29",
  economy: { enabled: true, wallet: { coins: 1200, gems: 5 }, items: 2, topItems: [{ id: "dice.classic", level: 2, via: "shop" }], achievements: 4 },
  ledger: { ok: true },
  standing: { suspended: false, restricted: false, suspendedUntil: null, restrictedUntil: null },
  inbox: [{ id: "op:rw_aaaaaaaaaaaaaaaa", kind: "reward", title: "점검 보상", coins: 100, gems: 0, expiresAt: null, at: Date.now(), claimedAt: null, revoked: false, expired: false }],
  sanctions: [],
};
const CAMPAIGN = { id: "rw_aaaaaaaaaaaaaaaa", actionId: "act_aaaaaaaaaaaaaaaa", status: "sending", scheduledAt: Date.UTC(2026, 10, 29, 3), createdAt: Date.UTC(2026, 10, 29, 2), title: "점검 보상", coins: 100, gems: 0, expiresAt: null, target: "users", deliveries: { done: 2, failed: 1 } };

async function mock(page: Page, opts: { reauthFirst?: boolean } = {}) {
  const calls: { method: string; path: string; body: any }[] = [];
  let sessions = 0;
  await page.addInitScript(([s]) => {
    sessionStorage.setItem("yachtlab.admin.member.v1", s as string);
    const buf = (t: string) => new TextEncoder().encode(t).buffer;
    const w = window as unknown as { PublicKeyCredential?: unknown; __cancel?: boolean };
    w.PublicKeyCredential = w.PublicKeyCredential ?? function () {};
    Object.defineProperty(navigator, "credentials", {
      value: { get: async () => { if (w.__cancel) throw new DOMException("x", "NotAllowedError"); return { id: "cred1", type: "public-key", response: { clientDataJSON: buf("cd"), authenticatorData: buf("ad"), signature: buf("sg") } }; } },
    });
  }, [SESSION] as const);
  let reauthNext = !!opts.reauthFirst;
  await page.route(SERVER + "/**", async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" } });
    const p = url.pathname;
    if (p.startsWith("/admin")) { const res = serveAdminUi(new Request(url), url, ADMIN_UI)!; return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }); }
    const body = r.postDataJSON?.() ?? null;
    calls.push({ method: r.method(), path: p + url.search, body });
    if (p === "/api/auth/config") return json(200, { google: true });
    if (p === "/api/features") return json(200, { signIn: true, economy: true });
    if (p === "/api/admin/passkey/login-options") return json(200, { enrolled: true, enrollOpen: false, publicKey: { challenge: CH, rpId: "127.0.0.1", userVerification: "required", allowCredentials: [{ type: "public-key", id: "Y3JlZDE" }] } });
    if (p === "/api/admin/session") { sessions++; return json(200, { token: ADMIN, role: "owner", method: "passkey", permissions: ["stats.read", "users.read", "audit.read", "reports.read", "rewards.write", "sanctions.write", "approve"], writes: true, selfApprove: true, approval: "single-operator", freshMs: 600000, reauthAt: Date.now() }); }
    if (p === "/api/admin/members") {
      const nick = url.searchParams.get("nickname") ?? "", id = url.searchParams.get("userId") ?? "";
      const rows = MEMBERS.filter((m) => (!id || m.userId === id) && (!nick || (m.nickname ?? "").includes(nick)));
      return json(200, { total: rows.length, page: 0, pageSize: 50, members: rows });
    }
    if (p === `/api/admin/members/${A}`) return json(200, DETAIL);
    if (p === "/api/admin/rewards/preview") {
      const n = body.target.type === "users" ? new Set(body.target.userIds).size : 7;
      return json(200, { preview: { recipients: n, coinsEach: body.coins, gemsEach: body.gems, totalCoins: n * body.coins, totalGems: n * body.gems, scheduledAt: Date.now(), expiresAt: body.expiresAt === "none" ? null : body.expiresAt, note: "존재하지 않는 계정은 지급 시 건너뜀" } });
    }
    if (p === "/api/admin/rewards" && r.method() === "POST") {
      if (reauthNext) { reauthNext = false; return json(401, { error: { code: "REAUTH_REQUIRED", message: "패스키 확인이 10분 지났어요." } }); }
      return json(201, { actionId: "act_bbbbbbbbbbbbbbbb", status: "pending", preview: {} });
    }
    if (p === "/api/admin/rewards") return json(200, { campaigns: [CAMPAIGN] });
    if (p === "/api/admin/actions") return json(200, { actions: [] });
    if (p === "/api/admin/reports") return json(200, { reports: [] });
    if (p === "/api/admin/appeals") return json(200, { appeals: [] });
    if (p === "/api/admin/suggestions") return json(200, { total: 0, page: 0, pageSize: 50, items: [] });
    if (p === "/api/admin/audit") return json(200, { entries: [], next: null });
    if (p === "/api/admin/overview") return json(200, { activity: { timezone: "Asia/Seoul", since: "2026-11-29", indexedMembers: 3, days: [] }, live: null, usage: null, flags: {}, concurrentVisitors: null });
    if (p === "/api/admin/stats") return json(200, { days: 30, economy: { issued: { coins: 0, gems: 0 }, spent: null, spentSince: null, daily: [] } });
    if (p === "/api/admin/stats/play") return json(200, { status: "off", trust: "client-reported" });
    if (p === "/api/me") return json(200, { profile: { userId: "u_AAAAAAAAAAAAAAAAAAAAAA", provider: "google", nickname: "운영자", createdAt: Date.UTC(2026, 10, 1) } });
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
  return { calls, sessions: () => sessions, setCancel: (on: boolean) => page.evaluate((v) => void ((window as unknown as { __cancel?: boolean }).__cancel = v), on) };
}

async function start(page: Page) {
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
}
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

test("members: search, same nickname told apart, detail drawer with URL, hand-off to rewards", async ({ page }) => {
  const m = await mock(page);
  await start(page);
  await adminNav(page, "사용자 관리");
  await expect(page.getByText("같은 닉네임 2").first()).toBeVisible();
  await page.getByRole("searchbox", { name: "닉네임 또는 회원 ID" }).fill(C);
  await page.getByRole("searchbox", { name: "닉네임 또는 회원 ID" }).press("Enter");
  await expect(page.getByRole("row")).toHaveCount(2);
  expect(m.calls.some((c) => c.path.startsWith("/api/admin/members?") && c.path.includes(`userId=${C}`) && c.path.includes("nickname=&"))).toBe(true);
  await page.getByRole("button", { name: "검색 지우기" }).click();
  await page.getByRole("row").filter({ hasText: A }).click();
  await expect(page).toHaveURL(new RegExp(`#/users/${A}$`));
  const drawer = page.getByRole("dialog", { name: "회원 상세" });
  await expect(drawer.getByText("최근 활동일(KST)")).toBeVisible();
  await drawer.getByRole("tab", { name: "재화·아이템" }).click();
  await expect(drawer.locator(".ui-stat", { hasText: "코인" }).first()).toContainText("1,200");
  await drawer.getByRole("tab", { name: /알림함/ }).click();
  await expect(drawer.getByRole("button", { name: "회수" })).toBeVisible();
  await noOverflow(page);
  await drawer.getByRole("button", { name: "보상 지급" }).click();
  await expect(page.getByRole("heading", { name: "보상 관리" })).toBeVisible();
  await expect(page.locator(".pp-picked")).toContainText("선택한 회원 1명");
  await expect(page.locator(".pp-chip")).toContainText("주사위왕");
});

test("rewards: multi-select + direct ids, draft only after a server preview of the current input, step-up resends the same body once", async ({ page }) => {
  const m = await mock(page, { reauthFirst: true });
  await start(page);
  await adminNav(page, "보상 관리");
  const draft = page.getByRole("button", { name: "지급 초안 만들기" });
  await expect(draft).toBeDisabled();
  await page.getByLabel("제목").fill("점검 보상");
  await page.getByLabel("코인(1인)").fill("100");
  await page.getByRole("searchbox", { name: "받을 회원 검색" }).fill("주사위왕");
  await page.getByRole("searchbox", { name: "받을 회원 검색" }).press("Enter");
  await page.getByRole("button", { name: "이 페이지 모두 선택" }).click();
  await page.getByText("회원 ID 직접 입력").click();
  await page.getByLabel("회원 ID(쉼표·줄바꿈으로 여러 명)").fill(`${C}, not-an-id`);
  await page.getByRole("button", { name: "목록에 추가" }).click();
  await expect(page.getByText("형식이 맞지 않는 1개는 추가하지 않았어요.")).toBeVisible();
  await expect(page.locator(".pp-picked")).toContainText("선택한 회원 3명");
  await page.getByLabel("수령 만료 없음(무기한)").check();
  await expect(draft).toBeDisabled(); // no server preview yet
  await page.getByRole("button", { name: "서버 미리보기" }).click();
  await expect(page.locator(".ui-stat", { hasText: "총 코인 발행" })).toContainText("300");
  await expect(draft).toBeEnabled();
  // a change after the preview needs a new preview
  await page.getByLabel("코인(1인)").fill("200");
  await expect(draft).toBeDisabled();
  await expect(page.getByText("미리보기 이후 입력이 바뀌었어요")).toBeVisible();
  await page.getByRole("button", { name: "서버 미리보기" }).click();
  await expect(page.locator(".ui-stat", { hasText: "총 코인 발행" })).toContainText("600");
  await draft.click();
  const dialog = page.getByRole("dialog", { name: "지급 초안 만들기" });
  await expect(dialog).toContainText("코인 600");
  const before = m.sessions();
  await dialog.getByRole("button", { name: "초안 만들기" }).click();
  await expect(page.getByRole("status").filter({ hasText: "act_bbbbbbbbbbbbbbbb" }).first()).toBeVisible();
  const posts = m.calls.filter((c) => c.method === "POST" && c.path === "/api/admin/rewards");
  expect(posts).toHaveLength(2); // refused (REAUTH_REQUIRED) → passkey → the same request once more
  expect(posts[1].body).toEqual(posts[0].body);
  expect(posts[0].body).toMatchObject({ title: "점검 보상", coins: 200, gems: 0, expiresAt: "none", target: { type: "users", userIds: [A, B, C] } });
  expect(m.sessions()).toBe(before + 1);
  await expect(page.getByLabel("제목")).toHaveValue(""); // form reset after the draft
});

test("rewards: a cancelled passkey runs nothing and keeps the inputs", async ({ page }) => {
  const m = await mock(page, { reauthFirst: true });
  await start(page);
  await adminNav(page, "보상 관리");
  await page.getByLabel("제목").fill("사과 보상");
  await page.getByLabel("보석(1인)").fill("5");
  await page.getByText("회원 ID 직접 입력").click();
  await page.getByLabel("회원 ID(쉼표·줄바꿈으로 여러 명)").fill(A);
  await page.getByRole("button", { name: "목록에 추가" }).click();
  await page.getByLabel("수령 만료 없음(무기한)").check();
  await page.getByRole("button", { name: "서버 미리보기" }).click();
  await page.getByRole("button", { name: "지급 초안 만들기" }).click();
  await m.setCancel(true);
  await page.getByRole("dialog", { name: "지급 초안 만들기" }).getByRole("button", { name: "초안 만들기" }).click();
  await expect(page.getByText("패스키 확인이 완료되지 않아 실행하지 않았어요").first()).toBeVisible();
  expect(m.calls.filter((c) => c.method === "POST" && c.path === "/api/admin/rewards")).toHaveLength(1);
  await expect(page.getByLabel("제목")).toHaveValue("사과 보상");
  await expect(page.locator(".pp-picked")).toContainText("선택한 회원 1명");
});

test("rewards history: status, delivery detail and confirm before retry", async ({ page }) => {
  const m = await mock(page);
  await start(page);
  await adminNav(page, "보상 관리");
  const row = page.getByRole("row").filter({ hasText: "rw_aaaaaaaaaaaaaaaa" });
  await expect(row).toContainText("전달 중");
  await expect(row).toContainText("2 / 3");
  await row.click();
  const d = page.getByRole("dialog", { name: "점검 보상" });
  await expect(d.getByText("act_aaaaaaaaaaaaaaaa")).toBeVisible();
  await d.getByRole("button", { name: "실패 1건 다시 보내기" }).click();
  await expect(page.getByRole("dialog", { name: "실패 건 다시 보내기" })).toBeVisible();
  expect(m.calls.some((c) => c.path.includes("/retry"))).toBe(false); // nothing sent before the confirmation
  await noOverflow(page);
});

for (const [w, h] of [[390, 844], [844, 390], [1024, 768], [1440, 900]] as const) {
  test(`rewards + members ${w}x${h}: no horizontal overflow`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await mock(page);
    await start(page);
    await adminNav(page, "보상 관리");
    await expect(page.getByRole("heading", { name: "보상 관리" })).toBeVisible();
    await noOverflow(page);
    await adminNav(page, "사용자 관리");
    await expect(page.getByRole("row").filter({ hasText: C })).toBeVisible();
    await noOverflow(page);
  });
}
