import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * ADMIN-3 (OWNER 2026-11-30T00:30Z): the profile screen shows "관리자 모드" at the bottom only when the server
 * says the signed-in account is an administrator (`profile.admin`), and it opens the admin-only Worker origin
 * (D-451). Members and guests never see it. Runs on the desktop and mobile projects.
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);

async function open(page: Page, opts: { admin?: boolean; signedIn?: boolean }) {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,authorization" };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
  const adminCalls: string[] = [];
  await page.route(SERVER + "/**", (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith("/api/admin")) adminCalls.push(u.pathname);
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (u.pathname === "/admin/") return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: "<!doctype html><meta charset=utf-8><title>YachtLab 관리자</title><h1>관리자 전용 주소</h1>" });
    if (u.pathname === "/api/me") return json(route, { profile: { userId: "u_" + "a".repeat(22), provider: "google", nickname: "운영자", createdAt: 1_690_000_000_000, ...(opts.admin ? { admin: true } : {}) } });
    if (u.pathname === "/api/me/records") return json(route, { records: [] });
    return json(route, { error: { code: "NOT_FOUND", message: "-" } }, 404);
  });
  await page.addInitScript((s) => {
    if (s) localStorage.setItem("yachtlab.session.v1", s);
    else localStorage.removeItem("yachtlab.session.v1"); // guest (init scripts of an earlier open run first)
    localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true }));
  }, opts.signedIn === false ? "" : SESSION);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#profile`);
  return adminCalls;
}

test("관리자 계정: 프로필 하단의 관리자 모드가 관리자 전용 주소로 바로 이동한다", async ({ page }) => {
  const adminCalls = await open(page, { admin: true });
  const button = page.getByRole("button", { name: "관리자 모드" });
  await expect(button).toBeVisible({ timeout: 15_000 });
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();
  expect(box && box.width >= 44 && box.height >= 36).toBeTruthy(); // tappable on mobile
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await button.click();
  await page.waitForURL(SERVER + "/admin/");
  await expect(page.getByRole("heading", { name: "관리자 전용 주소" })).toBeVisible();
  expect(adminCalls).toEqual([]); // the game site itself never called the admin API
});

test("일반 회원과 비회원에게는 관리자 모드가 없다", async ({ page }) => {
  await open(page, { admin: false });
  await expect(page.getByText("운영자").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "관리자 모드" })).toHaveCount(0);
  await open(page, { signedIn: false });
  await page.waitForTimeout(500);
  await expect(page.getByRole("button", { name: "관리자 모드" })).toHaveCount(0);
});
