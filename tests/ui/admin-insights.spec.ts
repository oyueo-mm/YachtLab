import { expect, test } from "@playwright/test";
import { mockAdmin, startAdmin } from "./helpers/admin-analytics-mock";

/**
 * CF-ANALYTICS-1 (D-1172): the admin "분석 종합" screen against a MOCKED server. Every source keeps its own number and basis,
 * a source that is off or not collected is listed as such (no filler numbers), and different visit measures are not summed.
 */
const ROUTES = {
  "/api/admin/stats/play": { status: "off", trust: "client-reported" },
  "/api/admin/seo": { fetchedAt: 1, data: { generatedAt: "2026-12-06T04:17:00Z", performance: { range: { from: "2026-11-06", to: "2026-12-03", days: 28 }, totals: { clicks: 12, impressions: 480 } } } },
  "/api/admin/web-analytics": { fetchedAt: 1, data: { generatedAt: "2026-12-06T08:00:00Z", rum: { range: { from: "2026-11-08", to: "2026-12-05", days: 28 }, totals: { pageviews: 1230, visits: 410, sampleInterval: 10 } }, http: null } },
  "/api/admin/overview": { activity: { since: "2026-11-30", days: [{ day: "2026-12-05", dau: 7 }] }, matches: { total: 33 }, generatedAt: Date.now() },
};

test("each source keeps its own number and basis; off and missing sources are stated", async ({ page }) => {
  await mockAdmin(page, ROUTES);
  await startAdmin(page, "데이터 출처·수집 상태", "데이터 출처·수집 상태");
  const row = (name: string) => page.locator("tr", { hasText: name }).first();
  await expect(row("Cloudflare 웹 분석")).toContainText("조회 1,230 · 방문 410");
  await expect(row("Cloudflare 웹 분석")).toContainText("샘플링 추정");
  await expect(row("Cloudflare HTTP 분석")).toContainText("수집 전");
  await expect(row("Google Search Console")).toContainText("클릭 12 · 노출 480");
  await expect(row("Bing 웹마스터")).toContainText("수집하지 않음");
  await expect(row("네이버 서치어드바이저")).toContainText("수집하지 않음");
  await expect(row("자체 이용 통계")).toContainText("꺼짐");
  await expect(row("서버 통계")).toContainText("활동 회원 7(2026-12-05)");
  await expect(row("서버 통계")).toContainText("종료 경기 33");
  await expect(page.getByText("방문 수는 출처마다 뜻이 달라요")).toBeVisible();
});

test("phone width: no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await mockAdmin(page, ROUTES);
  await startAdmin(page, "데이터 출처·수집 상태", "데이터 출처·수집 상태");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
