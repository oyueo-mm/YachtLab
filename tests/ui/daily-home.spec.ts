import { returningVisitorState } from "./visitor";
import { devices, expect, test, type BrowserContext } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { dayStart } from "../../src/daily/calendar";

/** DAILY-UX-5 PR3: the main screen is a content-selection screen — two cards on one skeleton, 내 기록 gone, 지난 도전 behind a small button. Layout numbers only (objective), no taste. */
let worker: LocalWorker;
let idp: FakeIdp;
const ORIGIN = "http://127.0.0.1:5173";
const DATE = "2026-12-04";
const contexts: BrowserContext[] = [];
test.beforeAll(async () => {
  test.setTimeout(150_000);
  idp = await startFakeIdp();
  worker = await startLocalWorker({
    ALLOWED_ORIGINS: ORIGIN, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/",
    TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on", RETENTION: "on", DAILY: "on", DAILY_SECRET: "ui-home-secret-".padEnd(40, "q"), DAILY_TEST_OFFSET_MS: String(dayStart(DATE) + 3600_000 - Date.now()),
  });
});
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined))); });
test.afterAll(async () => { await worker?.stop(); idp?.close(); });

for (const width of [1280, 390, 320] as const) {
  test(`일일 메인: 카드 정렬·내 기록 없음·지난 도전 버튼 (${width})`, async ({ browser }, testInfo) => {
    test.setTimeout(90_000);
    const session = await fakeLogin(worker.url, idp, `home-${testInfo.project.name}-${width}`, ORIGIN);
    const ctx = await browser.newContext({ storageState: returningVisitorState(), ...(width < 800 ? { ...devices["Pixel 7"], viewport: { width, height: 800 } } : { viewport: { width, height: 900 } }) });
    await ctx.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session);
    contexts.push(ctx);
    const page = await ctx.newPage();
    await page.goto(`${ORIGIN}/YachtLab/?online-server=${encodeURIComponent(worker.url)}#daily`);
    const cards = page.locator(".daily-card");
    await expect(cards).toHaveCount(3, { timeout: 20_000 }); // 오늘의 도전 · 오늘의 퍼즐 · 같은 주사위로 겨루기(X06b)
    await expect(page.locator(".daily-records")).toHaveCount(0);
    await expect(page.locator(".daily-archive")).toHaveCount(0);
    const box = async (sel: string, i: number) => (await cards.nth(i).locator(sel).first().boundingBox())!;
    const a = await cards.nth(0).boundingBox();
    if (width >= 800) {
      // side by side: same height, same top, title / divider / bottom button on the same Y, same button height
      for (const i of [1, 2]) {
        const b = await cards.nth(i).boundingBox();
        expect(Math.abs(a!.height - b!.height)).toBeLessThanOrEqual(1);
        expect(Math.abs(a!.y - b!.y)).toBeLessThanOrEqual(1);
        for (const sel of ["h2", ".daily-card-body", ".daily-card-foot", ".daily-card-foot > button"]) {
          const [x, y] = [await box(sel, 0), await box(sel, i)];
          expect(Math.abs(x.y - y.y), sel + " y").toBeLessThanOrEqual(1);
          expect(Math.abs(x.height - y.height) <= 1 || sel === ".daily-card-body", sel + " height").toBeTruthy();
        }
        const [x, y] = [await box(".daily-card-foot > button", 0), await box(".daily-card-foot > button", i)];
        expect(Math.abs(x.height - y.height)).toBeLessThanOrEqual(1);
      }
    }
    for (const b of await page.locator(".daily-card-foot > button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "지난 도전" }).click();
    await expect(page.locator(".daily-archive")).toBeVisible();
    await page.getByRole("button", { name: /오늘의 요트로/ }).click();
    await expect(cards).toHaveCount(3);
  });
}
