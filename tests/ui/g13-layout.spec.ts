import { expect, test, type Page } from "@playwright/test";
import { returningVisitorState } from "./visitor";

/**
 * 13칸(yahtzee-13@1) 로컬 화면 레이아웃(D-1580): 작은 폰(320×568·375×667)과 가로 모드에서 가로 스크롤이 없고, 굴리기 버튼·차례 표시가
 * 화면 안에 있으며, 점수를 고를 수 있고, 돌려도 경기가 유지된다. 에뮬레이션만 본다(실기기는 OWNER).
 */
const start13 = async (page: Page) => {
  await page.goto("?rule13=1#pvp-setup");
  const rule = page.locator("label", { hasText: "13칸 규칙" });
  await rule.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await rule.click();
  await page.getByRole("button", { name: /게임 시작/ }).click();
  await expect(page.locator(".g13")).toBeVisible({ timeout: 15_000 });
};
const inView = (page: Page, selector: string) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect();
    return !!r && r.width > 0 && r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
  }, selector);
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const roll = async (page: Page) => {
  await page.locator(".roll-button").click();
  await expect(page.locator(".board-rolls b")).toHaveText("1", { timeout: 10_000 });
};

const SIZES: [number, number][] = [[320, 568], [375, 667], [390, 844], [667, 375], [844, 390]];
for (const [w, h] of SIZES)
  test(`13칸 로컬 ${w}×${h}: 가로 스크롤 없음·굴리기와 차례가 화면 안·점수 기록·턴 전환`, async ({ browser }, info) => {
    test.skip(info.project.name === "mobile", "뷰포트별 브라우저 컨텍스트를 직접 만든다");
    test.setTimeout(90_000);
    const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: w, height: h }, isMobile: true, hasTouch: true, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.addInitScript(() => localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true })));
    await start13(page);
    expect(await noSideScroll(page)).toBe(true);
    expect(await inView(page, ".roll-button"), "굴리기 버튼").toBe(true);
    expect(await inView(page, ".turn-indicator"), "차례 표시").toBe(true);
    await roll(page);
    const pick = page.locator(".g13-pick:not([disabled])").first();
    await pick.scrollIntoViewIfNeeded();
    expect(await noSideScroll(page)).toBe(true);
    await pick.click();
    await expect(page.locator(".board-rolls b")).toHaveText("0");
    await expect(page.locator(".turn-indicator")).toContainText("플레이어 2");
    if (w > h) {
      // landscape: the score sheet sits beside the board, on screen without scrolling
      expect(await inView(page, ".g13-scores"), "가로 모드 점수표").toBe(true);
    }
    await ctx.close();
  });

test("13칸 로컬: 폰을 돌려도 경기가 유지되고 가로 스크롤이 생기지 않는다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "뷰포트별 브라우저 컨텍스트를 직접 만든다");
  test.setTimeout(60_000);
  const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true })));
  await start13(page);
  await roll(page);
  await page.setViewportSize({ width: 667, height: 375 });
  await expect(page.locator(".board-rolls b")).toHaveText("1");
  expect(await noSideScroll(page)).toBe(true);
  expect(await inView(page, ".roll-button")).toBe(true);
  await page.setViewportSize({ width: 375, height: 667 });
  await expect(page.locator(".board-rolls b")).toHaveText("1");
  expect(await noSideScroll(page)).toBe(true);
  await ctx.close();
});
