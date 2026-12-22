import { expect, test, type Page } from "@playwright/test";
import { mockAdmin, startAdmin } from "./helpers/admin-analytics-mock";

/**
 * CF-ANALYTICS-1: the admin "웹 통계" screen against a MOCKED server. Checks: nothing collected yet shows an empty state
 * (no invented numbers), collected data shows the caveat about operator/test visits, estimates and UTC days, the four
 * tabs, an unavailable bot field is stated and not guessed, and no horizontal overflow on a phone.
 */
const counted = (rows: [string, number][]) => rows.map(([key, count]) => ({ key, count, visits: null, bytes: null, sampleInterval: 10 }));
const DATA = {
  schema: "yachtlab-cloudflare-analytics-v1", generatedAt: "2026-12-06T08:00:00Z", host: "yachtdicelab.app", errors: [],
  notes: ["Counts are estimates: adaptive datasets are sampled and each series carries its sampleInterval."],
  rum: {
    range: { from: "2026-11-08", to: "2026-12-05", days: 28, timezone: "UTC" }, hourlyRange: { from: "2026-11-22", to: "2026-12-05", days: 14 },
    totals: { pageviews: 1230, visits: 410, sampleInterval: 10 },
    daily: [{ date: "2026-12-04", pageviews: 600, visits: 200, sampleInterval: 10 }, { date: "2026-12-05", pageviews: 630, visits: 210, sampleInterval: 10 }],
    hourly: [{ hour: "2026-12-05T15:00:00Z", pageviews: 40 }, { hour: "2026-12-05T16:00:00Z", pageviews: 90 }],
    live: { from: "2026-12-04T09:00:00Z", to: "2026-12-06T08:25:00Z", partialHour: "2026-12-06T08:00:00Z", totals: { pageviews: 777, visits: 55 },
      hours: [{ hour: "2026-12-06T06:00:00Z", pageviews: 300, visits: 20 }, { hour: "2026-12-06T07:00:00Z", pageviews: 400, visits: 30 }, { hour: "2026-12-06T08:00:00Z", pageviews: 77, visits: 5 }] },
    referers: counted([["l.instagram.com", 300], ["google.com", 120]]), paths: counted([["/", 800], ["/faq/", 90]]), countries: counted([["South Korea", 1000]]),
    devices: counted([["mobile", 900], ["desktop", 330]]), browsers: counted([["Chrome", 700]]), os: counted([["iOS", 500]]),
    vitals: { events: 120, sampleInterval: 1, quantiles: { lcpP50: 1500, lcpP75: 2100, lcpP90: 3000, clsP75: 0.04, inpP75: 180 } }, performance: null,
  },
  http: {
    range: { from: "2026-11-08", to: "2026-12-05", days: 28, timezone: "UTC" },
    totals: { requests: 54000, bytes: 3_200_000_000, sampleInterval: 10, status2xx: 50000, status3xx: 2000, status4xx: 1900, status5xx: 100, cacheHitRatio: 0.82 },
    daily: [{ date: "2026-12-05", requests: 2000, bytes: 100000000, sampleInterval: 10 }],
    status: counted([["200", 50000], ["503", 100]]), cache: counted([["hit", 40000]]), source: counted([["eyeball", 50000]]), hosts: counted([["yachtdicelab.app", 40000]]),
    paths: counted([["/api/rooms/:id", 900]]), countries: null, devices: null, errorPaths: counted([["/api/rooms/:id", 40]]),
    bots: { supported: [], unsupported: [{ field: "botScore", reason: "no-access" }] },
  },
};

const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

test("nothing collected yet: an empty state, no numbers", async ({ page }) => {
  await mockAdmin(page, { "/api/admin/web-analytics": { data: null } });
  await startAdmin(page, "유입·마케팅", "웹 통계");
  await expect(page.getByText("아직 수집한 데이터가 없어요")).toBeVisible();
  await expect(page.getByText("샘플링 간격(평균)")).toHaveCount(0);
});

test("collected: caveat, tabs, estimates and an unavailable bot field stated", async ({ page }) => {
  await mockAdmin(page, { "/api/admin/web-analytics": { source: "cloudflare-analytics", fetchedAt: Date.now(), data: DATA } });
  await startAdmin(page, "유입·마케팅", "웹 통계");
  await expect(page.getByText("이 숫자는 순수 외부 이용자 수가 아니에요")).toBeVisible();
  await expect(page.getByText("1,230").first()).toBeVisible();
  await expect(page.getByText("최근 48시간 페이지 조회").first()).toBeVisible();
  await expect(page.getByText("777").first()).toBeVisible();
  await expect(page.getByText("수집이 오래 멈춰 있어요")).toBeVisible(); // the fixture snapshot is old by now
  await expect(page.getByText("l.instagram.com").first()).toBeVisible();
  await page.getByRole("tab", { name: "HTTP 요청" }).click();
  await expect(page.getByText("54,000").first()).toBeVisible();
  await expect(page.getByText("82.0%").first()).toBeVisible();
  await expect(page.getByText("봇 구분 값을 제공하지 않아요")).toBeVisible();
  await page.getByRole("tab", { name: "웹 성능" }).click();
  await expect(page.getByText("2,100 ms").first()).toBeVisible();
  await expect(page.getByText("0.040").first()).toBeVisible();
  await expect(page.getByText("이 항목은 수집하지 못했어요")).toBeVisible();
  await page.getByRole("tab", { name: "집계 기준" }).click();
  await expect(page.getByText("?traffic=internal").first()).toBeVisible();
});

test("phone width: no horizontal overflow on any tab", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await mockAdmin(page, { "/api/admin/web-analytics": { source: "cloudflare-analytics", fetchedAt: Date.now(), data: DATA } });
  await startAdmin(page, "유입·마케팅", "웹 통계");
  for (const name of ["방문·유입", "HTTP 요청", "웹 성능", "집계 기준"]) {
    // Measured in the same task as the click and again after the next frame: a chart that drew one frame at its
    // 600 px fallback width used to push the phone page 273 px wider for that frame (flaky on CI).
    await expect(page.getByRole("tab", { name })).toBeVisible();
    const widths = await page.evaluate((n) => new Promise<number[]>((done) => {
      const over = () => document.documentElement.scrollWidth - window.innerWidth;
      (Array.from(document.querySelectorAll<HTMLElement>('[role="tab"]')).find((e) => e.textContent?.trim() === n))!.click();
      const now = over();
      requestAnimationFrame(() => done([now, over()]));
    }), name);
    for (const w of widths) expect(w, `${name} overflow`).toBeLessThanOrEqual(1);
    await noOverflow(page);
  }
});

test("admin9: 유입·마케팅 has 웹 통계·검색 노출 tabs and official external tool links", async ({ page }) => {
  await mockAdmin(page, { "/api/admin/web-analytics": { data: null }, "/api/admin/seo": { fetchedAt: Date.now(), data: null } });
  await startAdmin(page, "유입·마케팅", "웹 통계");
  await expect(page.locator(".adm-side .adm-nav-label", { hasText: /^검색 노출$/ })).toHaveCount(0);
  const links = page.getByRole("navigation", { name: "외부 분석 도구" }).getByRole("link");
  await expect(links).toHaveCount(4);
  for (const l of await links.all()) expect(await l.getAttribute("href")).toMatch(/^https:\/\//);
  await page.getByRole("tab", { name: "검색 노출" }).click();
  await expect(page).toHaveURL(/#\/seo$/);
  await expect(page.getByRole("heading", { name: "검색 노출" })).toBeVisible();
});
