import { expect, test } from "@playwright/test";
import { mockAdmin, startAdmin } from "./helpers/admin-analytics-mock";

/** D-1683: the adopted console design keeps every value readable — wide tables become labelled cards on a phone and stay tables on a PC. */
const PLAY = { status: "ok", trust: "client-reported", rows: [{ day: "2026-12-20", key: "visit|guest|new|0|phone|ko", n: 5 }] };
const SIZES = [["phone", 390, 844], ["small phone", 320, 568], ["landscape phone", 844, 390], ["laptop", 1366, 650], ["pc", 1920, 1080]] as const;

for (const [name, width, height] of SIZES)
  test(`admin table on a ${name}: nothing scrolls sideways or is cut`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockAdmin(page, { "/api/admin/stats/play": PLAY, "/api/admin/seo": { data: null }, "/api/admin/web-analytics": { data: null } });
    await startAdmin(page, "데이터 출처·수집 상태", "데이터 출처·수집 상태");
    const row = page.getByRole("row", { name: /자체 이용 통계/ });
    await expect(row).toContainText("수집 중");
    await expect(row.getByRole("cell").first()).toBeVisible(); // still a table for assistive technology
    const label = await row.getByRole("cell").nth(1).evaluate((el) => getComputedStyle(el, "::before").content);
    expect(label).toBe(width < 768 ? '"핵심 수치"' : "none");
    const cut = await page.evaluate(() => [...document.querySelectorAll(".ui-table-wrap, .ui-stat, .ui-card")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className));
    expect(cut).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });

test("a server that collects play statistics is never shown as off", async ({ page }) => {
  await mockAdmin(page, { "/api/admin/stats/play": PLAY });
  await startAdmin(page, "이용 행동", "이용 행동");
  await expect(page.locator(".ui-stat", { hasText: "방문(기기·날짜)" })).toContainText("5");
  await expect(page.locator("main")).not.toContainText("꺼져 있어요");
});

test("an explanation inside a figure strip is not clipped", async ({ page }) => {
  await mockAdmin(page, { "/api/admin/stats/play": PLAY });
  await startAdmin(page, "서비스 개요", "서비스 개요");
  await page.getByRole("button", { name: "경기 완료율 설명" }).focus();
  const tip = page.getByRole("tooltip");
  await expect(tip).toBeVisible();
  const onTop = await tip.evaluate((el) => { const r = el.getBoundingClientRect(); const at = document.elementFromPoint(Math.min(innerWidth - 4, r.left + r.width / 2), r.top + 6); return getComputedStyle(el).pointerEvents === "none" || !!at && el.contains(at); });
  expect(onTop).toBe(true);
  expect(await page.locator(".ui-stats").first().evaluate((el) => getComputedStyle(el).overflow)).toBe("visible");
});
