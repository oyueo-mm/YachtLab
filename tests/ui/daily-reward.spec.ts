import { returningVisitorState } from "./visitor";
import { devices, expect, test, type Browser, type BrowserContext } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { dayStart } from "../../src/daily/calendar";

/**
 * DAILY-REWARD-1 UI (headless Chromium emulation, not a real device): the puzzle home card and puzzle screen show the
 * per-level coins and the all-clear progress, an answer shows the verdict, my value vs the best, the recommended action,
 * the top 3 (full list folded) and the next-level button; the layout does not overflow on phones.
 * Worker: ECONOMY + RETENTION on so the reward amounts are shown.
 */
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
    TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on", RETENTION: "on", DAILY: "on", DAILY_SECRET: "ui-reward-secret-".padEnd(40, "q"), DAILY_TEST_OFFSET_MS: String(dayStart(DATE) + 3600_000 - Date.now()),
  });
});
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined))); });
test.afterAll(async () => { await worker?.stop(); idp?.close(); });
const at = (hash: string) => `?online-server=${encodeURIComponent(worker.url)}#${hash}`;

async function visitor(browser: Browser, session: string, width?: number) {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), ...(width ? { ...devices["Pixel 7"], viewport: { width, height: 800 } } : { viewport: { width: 1280, height: 900 } }) });
  await ctx.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session);
  contexts.push(ctx);
  return ctx.newPage();
}
const overflow = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [undefined, 360, 320] as const) {
  test(`퍼즐: 보상 표시·즉시 결과·최선 비교·다음 난이도 (${width ?? "데스크톱"})`, async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const session = await fakeLogin(worker.url, idp, `reward-ui-${testInfo.project.name}-${width ?? "pc"}`, ORIGIN);
    const page = await visitor(browser, session, width);
    await page.goto(at("daily"));
    const home = page.locator("#daily-card-puzzle").locator("..");
    await expect(home).toContainText("쉬움 · 10코인");
    await expect(home).toContainText("보통 · 20코인");
    await expect(home).toContainText("어려움 · 35코인");
    await expect(home).toContainText("전체 클리어 0/3 · 보너스 +30코인");
    await page.getByRole("button", { name: "퍼즐 풀기" }).click();
    const progress = page.getByLabel("오늘의 퍼즐 현황");
    await expect(progress).toContainText("전체 클리어 0/3 · 보너스 +30코인");
    await expect(page.getByRole("tab", { name: /쉬움/ })).toContainText("10코인");
    await expect(page.getByRole("tab", { name: /보통/ })).toContainText("20코인");
    await expect(page.getByRole("tab", { name: /어려움/ })).toContainText("35코인");
    // one compact row: the three levels sit side by side and the old progress card is gone (DAILY-PUZZLE-UX-2)
    const tabs = await page.getByRole("tab").all();
    const tops = await Promise.all(tabs.map(async (t) => (await t.boundingBox())!.y));
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
    await expect(page.locator(".daily-progress")).toHaveCount(0);
    await expect(page.locator(".daily-chip")).toHaveCount(0);

    const card = page.locator(".daily-puzzle-card");
    const choice = card.locator(".daily-choices button").first();
    if (await choice.count()) await choice.click();
    else await card.locator(".score-option").first().click();

    const result = card.getByRole("region", { name: /결과와 해설/ });
    await expect(result).toBeVisible();
    await expect(result.locator(".daily-verdict h3")).toHaveText(/정답이에요!|아쉬워요/);
    if (!(await result.locator(".daily-reco h4").innerText()).includes("정답")) await expect(result.getByLabel("내 선택과 최선 비교")).toContainText("최선 대비 손실");
    await expect(result.locator(".daily-reco")).toContainText(/추천 행동|정답/);
    await expect(result.locator(".daily-core")).toContainText("핵심 전략");
    await expect(result.locator("details.daily-detail")).toHaveCount(1);
    // a correct first answer shows the coins the server paid; a wrong one says the free try is used
    const correct = (await result.locator(".daily-verdict h3").innerText()).includes("정답");
    if (correct) await expect(result.locator(".daily-coin")).toContainText(/\+10코인/);
    else await expect(result.locator(".daily-coin")).toContainText("무료 도전은 끝났어요");
    await expect(page.getByRole("tab", { name: /쉬움/ })).toContainText(correct ? "클리어" : "오답");
    await expect(result.getByRole("button", { name: "다음 난이도 풀기" })).toBeVisible();
    // top 3 by default; the full list folds out
    const rows = result.locator(".daily-values tbody tr");
    if (await result.getByRole("button", { name: /전체 \d+개 비교 펼치기/ }).count()) {
      await expect(rows).toHaveCount(3);
      await result.getByRole("button", { name: /전체 \d+개 비교 펼치기/ }).click();
      expect(await rows.count()).toBeGreaterThan(3);
    }
    if (process.env.REWARD_SHOT) await page.screenshot({ path: `${process.env.REWARD_SHOT}/puzzle-result-${width ?? "pc"}.png`, fullPage: true });
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await result.getByRole("button", { name: "다음 난이도 풀기" }).click();
    await expect(page.getByRole("tab", { name: /보통/ })).toHaveAttribute("aria-selected", "true");
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    if (width) for (const b of await page.locator(".daily-next button, .daily-level-tabs button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(36);
  });
}
