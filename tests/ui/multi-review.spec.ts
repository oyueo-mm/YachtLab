import { expect, type Page } from "@playwright/test";
import { test } from "./warm-profile";
import { fixSeed, scoreCategory, startLocal } from "./helpers";

/**
 * MULTI-REVIEW-2: a real local 3-player game (every seat's dice and choices come from the replay) ends with exact
 * numbers on every player card, a detail review screen for all seats, and no horizontal overflow on a phone.
 * The analysis runs on this device in the product worker (no server).
 */
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function playThree(page: Page) {
  await fixSeed(page, 7);
  await startLocal(page, { count: 3, names: ["가람", "나래", "다온"], order: "입력한 순서" });
  for (let turn = 0; turn < 36; turn++) {
    await expect(page.getByRole("button", { name: "주사위 굴리기" })).toBeEnabled({ timeout: 15_000 });
    await page.getByRole("button", { name: "주사위 굴리기" }).click();
    await scoreCategory(page);
  }
}

test("3인 로컬: 결과 카드에 정확한 수치, 상세 리뷰는 세 명 모두, 가로 넘침 없음", async ({ page }) => {
  test.setTimeout(180_000);
  await playThree(page);
  const dialog = page.locator(".a3-result-dialog");
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(dialog.locator(".a3-standings li")).toHaveCount(3);
  // The numbers arrive when the device analysis finishes (bank build on first use); never an approximation: a number or "—".
  const accuracy = dialog.locator('.a3-standings li [data-metric="accuracy"] dd');
  await expect(accuracy.nth(0)).toHaveText(/^\d+\.\d$/, { timeout: 90_000 });
  for (let i = 0; i < 3; i++) await expect(accuracy.nth(i)).toHaveText(/^\d+\.\d$/);
  const luck = dialog.locator('.a3-standings li [data-metric="luck"] dd');
  for (let i = 0; i < 3; i++) await expect(luck.nth(i)).toHaveText(/^[+−-]?\d+\.\d+%p$|^0\.00%p$/);
  expect(await noHorizontalScroll(page)).toBe(true);
  // The popup keeps its actions: result review button is there and rematch does not wait for the analysis.
  await expect(dialog.getByRole("button", { name: "상세 리뷰 보기" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "한 번 더 플레이" })).toBeEnabled();
  const shots = process.env.MR_SHOTS;
  const tag = test.info().project.name;
  if (shots) await page.screenshot({ path: `${shots}/popup-${tag}.png` });
  await dialog.getByRole("button", { name: "상세 리뷰 보기" }).click();
  const review = page.locator("dialog.multi-review");
  await expect(review).toBeVisible({ timeout: 20_000 });
  await expect(review.locator(".review-player")).toHaveCount(3);
  await expect(review.getByText("분석 완료")).toBeVisible({ timeout: 30_000 });
  await expect(review.locator(".review-player .review-metric dd").first()).toContainText(/\d/);
  await expect(review.getByRole("img", { name: /라운드 시작 시점의 승리 점수율/ })).toBeVisible();
  await expect(review.getByText("AI 기준").first()).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/detail-${tag}.png` });
  expect(await noHorizontalScroll(page)).toBe(true);
  const box = (await review.locator(".review-content").boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  await page.keyboard.press("Escape");
  await expect(review).toBeHidden();
  // Rematch is not held back by the analysis.
  await page.getByRole("button", { name: "경기 결과", exact: true }).click();
  await dialog.getByRole("button", { name: "한 번 더 플레이" }).click();
  await expect(page.locator(".a3-result-dialog[open]")).toHaveCount(0);
});
