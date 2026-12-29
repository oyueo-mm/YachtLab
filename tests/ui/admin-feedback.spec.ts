import { expect, test, type Page } from "@playwright/test";
import { serveAdminUi } from "../../worker/src/admin/origin";
import { ADMIN_UI } from "../../worker/src/admin/ui.generated";
import { adminNav } from "./admin-nav";

/**
 * ADMIN-1 / FEEDBACK-1 pages against a MOCKED online server (page.route on a loopback address): no
 * Worker, no account, no production data. Checks the admin gate, read-only screens, "미집계" display,
 * mobile menu, and that a suggestion containing HTML is rendered as text (SEC-1 stored XSS).
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
const ADMIN = "a1." + "y".repeat(43);
const XSS = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>';
// the dashboard only charts recent days, so the mocked activity days are counted back from today
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

async function mock(page: Page, opts: { admin: boolean }) {
  await page.addInitScript(([s, server]) => {
    if (location.origin === server) sessionStorage.setItem("yachtlab.admin.member.v1", s); // the admin page's own sign-in
    else localStorage.setItem("yachtlab.session.v1", s);
  }, [SESSION, SERVER] as const);
  await page.route(SERVER + "/**", async (route) => {
    const url = new URL(route.request().url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" } });
    const p = url.pathname;
    // D-451: the admin console is the Worker's own /admin/ page (the compiled bundle, served with its CSP)
    if (p.startsWith("/admin")) { const res = serveAdminUi(new Request(url), url, ADMIN_UI)!; return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }); }
    if (p === "/api/auth/config") return json(200, { google: true });
    if (p === "/api/features") return json(200, { signIn: true, economy: true });
    // ADMIN-2 (D-353): no passkey enrolled → the console falls back to a plain session request (this mock grants it)
    if (p === "/api/admin/passkey/login-options") return opts.admin ? json(200, { enrolled: false, enrollOpen: false }) : json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
    if (p === "/api/admin/session") return opts.admin ? json(200, { token: ADMIN, role: "owner", permissions: ["stats.read", "users.read", "audit.read", "reports.read", "reports.write", "notices.write", "rewards.write", "codes.write", "sanctions.write", "suggestions.write", "approve"], writes: false, selfApprove: false, freshMs: 600000 }) : json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
    if (p === "/api/admin/overview") return json(200, { activity: { timezone: "UTC", since: daysAgo(1), indexedMembers: 3, days: [{ day: daysAgo(2), dau: 0, wau: 0, mau: 0, signups: 0, deleted: 0, returns: {} }, { day: daysAgo(1), dau: 2, wau: 2, mau: 2, signups: 1, deleted: 0, returns: { new: 1, "1d": 1 } }] }, live: { waiting: 0, playing: { random: 1, friend: 0, ai: 0 } }, usage: { roomsToday: 4, dailyRoomLimit: 300 }, flags: { adminWrites: false, feedback: true }, concurrentVisitors: null });
    if (p === "/api/admin/stats") return json(200, { days: 30, economy: { issued: { coins: 0, gems: 0 }, spent: null, spentSince: null, daily: [] } });
    if (p === "/api/admin/stats/play") return json(200, { status: "off", trust: "client-reported" });
    if (p === "/api/admin/members") return json(200, { total: 1, page: 0, pageSize: 50, members: [{ userId: "u_BBBBBBBBBBBBBBBBBBBBBB", nickname: "회원1", createdAt: Date.UTC(2026, 10, 1), lastActive: daysAgo(1), status: "ok", statusUntil: null }] });
    if (p === "/api/suggestions") return json(200, { total: 1, page: 0, pageSize: 20, items: [{ id: "sg_aaaaaaaaaaaaaaaa", category: "uiux", title: XSS, body: XSS, status: "received", votes: 3, author: "테스터", private: false, createdAt: Date.now(), updatedAt: Date.now(), answer: null, answeredAt: null }] });
    if (p === "/api/suggestions/sg_aaaaaaaaaaaaaaaa") return json(200, { suggestion: { id: "sg_aaaaaaaaaaaaaaaa", category: "uiux", title: XSS, body: XSS + "\nhttps://evil.example", status: "received", votes: 3, author: "테스터", private: false, createdAt: Date.now(), updatedAt: Date.now(), answer: null, answeredAt: null } });
    if (p === "/api/suggestions/contributors") return json(200, { contributors: [] });
    if (p === "/api/admin/rewards") return json(200, { campaigns: [] });
    // ADMIN-4: the shell's queue counts and the dashboard's recent events
    if (p === "/api/admin/actions") return json(200, { actions: [] });
    if (p === "/api/admin/reports") return json(200, { reports: [] });
    if (p === "/api/admin/appeals") return json(200, { appeals: [] });
    if (p === "/api/admin/audit") return json(200, { entries: [], next: null });
    // FEEDBACK-2 (#202): a signed-out private bug report with reproduction details
    const guest = { id: "sg_bbbbbbbbbbbbbbbb", category: "bug", title: "로그인 버튼 무반응", body: "눌러도 아무 일이 없어요", status: "adopted", votes: 0, reports: 0, hidden: false, private: true, guest: true, author: "비회원 제보", createdAt: Date.now(), answer: null, repro: { browser: XSS, os: "Android 15", screen: "844x390", build: "17db768", page: "#account", mode: "-", error: "E_AUTH", token: "SHOULD-NOT-RENDER" } };
    if (p === "/api/admin/suggestions") return json(200, { total: 1, page: 0, pageSize: 50, items: [guest] });
    if (p === "/api/admin/suggestions/sg_bbbbbbbbbbbbbbbb") return json(200, { suggestion: guest, history: [] });
    if (p === "/api/me") return json(200, { profile: { userId: "u_AAAAAAAAAAAAAAAAAAAAAA", provider: "google", nickname: "운영자", createdAt: Date.UTC(2026, 10, 1) } });
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
}

test("admin console: non-admin is refused, admin sees read-only dashboard with 미집계 values", async ({ page }) => {
  await mock(page, { admin: false });
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("alert")).toContainText("관리자 권한");
});

test("admin console: dashboard, members and writes-off banner", async ({ page }) => {
  await mock(page, { admin: true });
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
  // ANALYTICS-1: concurrent visitors are collected now (미집계 while the server has no room info)
  await expect(page.locator(".ui-stat", { hasText: "동시 접속자" })).toContainText("미집계");
  await expect(page.locator(".ui-stat", { hasText: "회원 수(색인)" })).toContainText("3");
  await expect(page.locator(".ui-stat", { hasText: "진행 중 경기" })).toContainText("1");
  await expect(page.getByRole("img", { name: /활성 회원 추이/ })).toBeVisible();
  await adminNav(page, "사용자 관리");
  await expect(page.getByRole("cell", { name: "회원1" })).toBeVisible();
  await adminNav(page, "보상 관리");
  await expect(page.getByText("관리자 쓰기 기능(ADMIN_WRITES)이 꺼져 있어요")).toBeVisible();
  await expect(page.getByRole("button", { name: "지급 초안 만들기" })).toBeDisabled();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("suggestion board renders HTML in posts as plain text and links as text", async ({ page }) => {
  await mock(page, { admin: false });
  await page.goto(`./?online-server=${SERVER}#suggestions`);
  await expect(page.getByRole("heading", { name: "제안 및 건의" })).toBeVisible();
  await page.locator(".eng-item").first().click();
  await expect(page.locator(".eng-detail h1")).toHaveText(XSS);
  await expect(page.locator(".eng-detail img, .eng-detail script, .eng-detail a")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});

/**
 * MOBILE-2 (D-352) → ADMIN-4B (D-498): landscape phones get a slim top bar and the menu as a drawer — no sidebar
 * column squeezing the content, no horizontal overflow, content right below the bar.
 */
for (const [w, h] of [[568, 320], [667, 375], [740, 360], [844, 390], [932, 430]] as const) {
  test(`admin console landscape ${w}x${h}: slim bar, menu drawer, no overflow`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await mock(page, { admin: true });
    await page.goto(SERVER + "/admin/");
    await page.getByRole("button", { name: "관리자 세션 시작" }).click();
    await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
    await expect(page.locator(".adm-side")).toHaveCount(0); // drawer closed: no column beside the content
    const bar = (await page.locator(".adm-top").boundingBox())!;
    expect(bar.height).toBeLessThanOrEqual(56);
    const shell = (await page.locator(".adm").boundingBox())!;
    const tiles = await page.locator(".ui-stat").all();
    expect(tiles.length).toBeGreaterThan(3);
    for (const el of tiles) {
      const box = (await el.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(shell.x + shell.width + 1);
    }
    await page.getByRole("button", { name: "메뉴 열기" }).click();
    for (const b of await page.locator(".adm-side-foot .ui-btn").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await page.locator(".adm-side .adm-nav-link", { hasText: "사용자 관리" }).click();
    await expect(page.locator(".adm-side")).toHaveCount(0);
    await expect(page.getByRole("cell", { name: "회원1" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
}

test("admin console tablet 1024x600 keeps the sidebar", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await mock(page, { admin: true });
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.locator(".adm-side nav")).toBeVisible();
  await expect(page.getByRole("button", { name: "메뉴 열기" })).toHaveCount(0);
});

test("admin suggestion detail shows a signed-out report's repro details as text, without the reward form", async ({ page }) => {
  await mock(page, { admin: true });
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
  await adminNav(page, "사용자 제안");
  await expect(page.getByRole("cell", { name: /비회원/ })).toBeVisible();
  await page.locator(".ui-table").getByRole("button", { name: "열기", exact: true }).click();
  await expect(page.getByText("로그인하지 않은 사용자의 비공개 제보")).toBeVisible();
  await expect(page.getByRole("cell", { name: "E_AUTH" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "844x390" })).toBeVisible();
  await expect(page.getByText("SHOULD-NOT-RENDER")).toHaveCount(0); // unknown keys are not shown
  await expect(page.getByRole("button", { name: "보상 초안 만들기" })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});
