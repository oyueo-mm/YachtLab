import { expect, test } from "@playwright/test";
import { mockAdmin, startAdmin } from "./helpers/admin-analytics-mock";

/** D-1173: the admin "이용 행동" screen against a MOCKED server — off state shows no numbers, ok state shows the sample caveat and per-tab figures, no overflow on a phone. */
const R = (key: string, n: number, day = "2026-12-01") => ({ day, key, n });
const OK = {
  status: "ok", trust: "client-reported", from: "2026-11-06", to: "2026-12-05", keptFrom: "2026-09-07",
  rows: [
    R("visit|guest|new|0|phone|ko", 5), R("visit|member|return|7-13|phone|ko", 3), R("session|guest|<30s|1", 4), R("session|guest|5-15m|4-7", 4),
    R("session.entry|home", 8), R("screen.flow|home|play", 6), R("game.start|ai|1|2|guest", 10), R("game.finish|ai|1|2|win|guest", 6),
    R("feature|tutorial.start|guest", 8), R("feature|tutorial.finish|guest", 2), R("tutorial.step|0", 8), R("utm.cmp|instagram|c001|k001", 20), R("acq.first_game|instagram|c001", 7),
  ],
};

test("collection off: an explanation and no numbers", async ({ page }) => {
  await mockAdmin(page, { "/api/admin/stats/play": { status: "off", trust: "client-reported" } });
  await startAdmin(page, "이용 행동", "이용 행동");
  await expect(page.getByText("이용 통계 수집이 꺼져 있어요")).toBeVisible();
  await expect(page.getByText("방문(기기·날짜)")).toHaveCount(0);
});

test("collected: sample caveat, member/guest filter and the continuous sections", async ({ page }) => {
  await mockAdmin(page, { "/api/admin/stats/play": OK });
  await startAdmin(page, "이용 행동", "이용 행동");
  await expect(page.getByText("동의한 기기만 센 표본이에요")).toBeVisible();
  await expect(page.getByText("방문(기기·날짜)")).toBeVisible();
  await page.getByRole("radio", { name: "로그인", exact: true }).click();
  await expect(page.locator(".ui-stat", { hasText: "방문(기기·날짜)" })).toContainText("3");
  await page.getByRole("radio", { name: "전체", exact: true }).click();
  // all five groups are on one page; the bar only jumps. Screen names are Korean and the flow diagram is drawn.
  await expect(page.getByRole("heading", { name: "튜토리얼·기능" })).toHaveCount(1);
  await page.getByRole("button", { name: "화면·이동" }).click();
  await expect(page.locator(".ui-barlist").getByText("홈 → 경기").first()).toBeVisible();
  await expect(page.locator("svg.adm-flow")).toHaveCount(1);
  await expect(page.getByText("home → play")).toHaveCount(0);
  await page.getByRole("button", { name: "게임 이용" }).click();
  await expect(page.getByText("완료율 60.0%").first()).toBeVisible();
  await expect(page.getByText("완료율 25.0%").first()).toBeVisible();
  await expect(page.getByText("35.0%").first()).toBeVisible();
});

test("phone width: no horizontal overflow on any section", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await mockAdmin(page, { "/api/admin/stats/play": OK });
  await startAdmin(page, "이용 행동", "이용 행동");
  for (const name of ["방문·재방문", "화면·이동", "게임 이용", "튜토리얼·기능", "유입·전환"]) {
    await page.getByRole("button", { name }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  }
});

test("group feed: the next menu of the group follows only after scrolling; sidebar, address and other groups stay put", async ({ page }) => {
  await mockAdmin(page, { "/api/admin/stats/play": OK, "/api/admin/web-analytics": { data: null }, "/api/admin/seo": { fetchedAt: Date.now(), data: null } });
  const calls: string[] = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (u.pathname.startsWith("/api/admin/")) calls.push(u.pathname); });
  await startAdmin(page, "이용 행동", "이용 행동");
  // opening one menu loads only that menu; neighbours are placeholders
  expect(calls.some((c) => c.includes("web-analytics"))).toBe(false);
  await expect(page.locator("#feed-web.adm-feed-ph")).toHaveCount(1);
  // our own jump right after opening does not count as scrolling; keep scrolling like a reader until the neighbour arrives
  await page.locator("#adm-main").hover();
  await expect.poll(async () => { await page.mouse.wheel(0, 20000); return page.locator("#feed-web.adm-feed-ph").count(); }).toBe(0);
  await expect.poll(() => calls.some((c) => c.includes("web-analytics"))).toBe(true);
  // the group stays in the group: a menu of another group is never mounted by scrolling
  await expect(page.locator("#feed-economy")).toHaveCount(0);
  await page.mouse.wheel(0, 20000);
  await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/#\/(web|users|reports|appeals|suggestions)/);
  await expect.poll(() => page.title()).not.toContain("이용 행동"); // the title follows the screen in view too
});

test("overview card: collection on shows headline counts and opens 이용 행동", async ({ page }) => {
  await mockAdmin(page, { "/api/admin/stats/play": OK });
  await page.goto("http://127.0.0.1:8799/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  const card = page.locator("section", { has: page.getByRole("heading", { name: "이용 행동" }) });
  await expect(card.locator(".ui-stat", { hasText: "방문" }).first()).toContainText("8");
  await expect(card.locator(".ui-stat", { hasText: "게임 시작" })).toContainText("10");
  await expect(card.locator(".ui-stat", { hasText: "튜토리얼" })).toContainText("완료 2");
  await expect(card.getByText("이용 통계 수집이 꺼져 있어요")).toHaveCount(0);
  await card.getByRole("button", { name: "이용 행동 열기" }).first().click();
  await expect(page).toHaveURL(/#\/behavior$/);
});
