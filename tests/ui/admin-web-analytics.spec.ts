import { expect, test, type Page } from "@playwright/test";
import { serveAdminUi } from "../../worker/src/admin/origin";
import { ADMIN_UI } from "../../worker/src/admin/ui.generated";
import { adminNav } from "./admin-nav";

/**
 * CF-ANALYTICS-1: the admin "웹 통계" screen against a MOCKED server. Checks: nothing collected yet shows an empty state
 * (no invented numbers), collected data shows the caveat about operator/test visits, estimates and UTC days, the four
 * tabs, an unavailable bot field is stated and not guessed, and no horizontal overflow on a phone.
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
const ADMIN = "a1." + "y".repeat(43);
const CH = "c".repeat(43);
const counted = (rows: [string, number][]) => rows.map(([key, count]) => ({ key, count, visits: null, bytes: null, sampleInterval: 10 }));
const DATA = {
  schema: "yachtlab-cloudflare-analytics-v1", generatedAt: "2026-12-06T08:00:00Z", host: "yachtdicelab.app", errors: [],
  notes: ["Counts are estimates: adaptive datasets are sampled and each series carries its sampleInterval."],
  rum: {
    range: { from: "2026-11-08", to: "2026-12-05", days: 28, timezone: "UTC" }, hourlyRange: { from: "2026-11-22", to: "2026-12-05", days: 14 },
    totals: { pageviews: 1230, visits: 410, sampleInterval: 10 },
    daily: [{ date: "2026-12-04", pageviews: 600, visits: 200, sampleInterval: 10 }, { date: "2026-12-05", pageviews: 630, visits: 210, sampleInterval: 10 }],
    hourly: [{ hour: "2026-12-05T15:00:00Z", pageviews: 40 }, { hour: "2026-12-05T16:00:00Z", pageviews: 90 }],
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

async function mock(page: Page, data: unknown) {
  await page.addInitScript(([s]) => {
    sessionStorage.setItem("yachtlab.admin.member.v1", s as string);
    const buf = (t: string) => new TextEncoder().encode(t).buffer;
    const w = window as unknown as { PublicKeyCredential?: unknown };
    w.PublicKeyCredential = w.PublicKeyCredential ?? function () {};
    Object.defineProperty(navigator, "credentials", {
      value: { get: async () => ({ id: "cred1", type: "public-key", response: { clientDataJSON: buf("cd"), authenticatorData: buf("ad"), signature: buf("sg"), userHandle: null }, getClientExtensionResults: () => ({}) }) },
    });
  }, [SESSION] as const);
  await page.route(SERVER + "/**", async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" } });
    const p = url.pathname;
    if (p.startsWith("/admin")) { const res = serveAdminUi(new Request(url), url, ADMIN_UI)!; return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }); }
    if (p === "/api/auth/config") return json(200, { google: true });
    if (p === "/api/features") return json(200, { signIn: true, economy: true });
    if (p === "/api/admin/passkey/login-options") return json(200, { enrolled: true, enrollOpen: false, publicKey: { challenge: CH, rpId: "127.0.0.1", userVerification: "required", allowCredentials: [{ type: "public-key", id: "Y3JlZDE" }] } });
    if (p === "/api/admin/session") return json(200, { token: ADMIN, role: "owner", method: "passkey", permissions: ["stats.read"] });
    if (p === "/api/admin/web-analytics") return json(200, { source: "cloudflare-analytics", fetchedAt: Date.now(), data });
    if (p === "/api/admin/overview") return json(200, { activity: { timezone: "Asia/Seoul", since: "2026-11-29", indexedMembers: 3, days: [] }, live: null, usage: null, flags: {}, concurrentVisitors: null });
    if (p === "/api/me") return json(200, { profile: { userId: "u_AAAAAAAAAAAAAAAAAAAAAA", provider: "google", nickname: "운영자", createdAt: Date.UTC(2026, 10, 1) } });
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
}
async function start(page: Page) {
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
  await adminNav(page, "웹 통계");
  await expect(page.getByRole("heading", { name: "웹 통계" })).toBeVisible();
}
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

test("nothing collected yet: an empty state, no numbers", async ({ page }) => {
  await mock(page, null);
  await start(page);
  await expect(page.getByText("아직 수집한 데이터가 없어요")).toBeVisible();
  await expect(page.getByText("샘플링 간격(평균)")).toHaveCount(0);
});

test("collected: caveat, tabs, estimates and an unavailable bot field stated", async ({ page }) => {
  await mock(page, DATA);
  await start(page);
  await expect(page.getByText("이 숫자는 순수 외부 이용자 수가 아니에요")).toBeVisible();
  await expect(page.getByText("1,230").first()).toBeVisible();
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
  await mock(page, DATA);
  await start(page);
  for (const name of ["방문·유입", "HTTP 요청", "웹 성능", "집계 기준"]) {
    await page.getByRole("tab", { name }).click();
    await noOverflow(page);
  }
});
