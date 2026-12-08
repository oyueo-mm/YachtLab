import { expect, type Page } from "@playwright/test";
import { test } from "./warm-profile";
import { aiReplay, seedReplays, soloReplay } from "./review-fixtures";

// REVIEW-2 §9 (REV-EDU): the game review tutorial on a first review, and §8 term help.
test.use({ serviceWorkers: "block" });

const KEY = "yachtlab.review-tour.v1";
async function freshTour(page: Page) {
  await page.addInitScript((key) => { if (!sessionStorage.getItem("tour-reset")) { localStorage.removeItem(key); sessionStorage.setItem("tour-reset", "1"); } }, KEY);
}
async function openReview(page: Page, nth = 0) {
  await page.getByRole("button", { name: "게임 리뷰" }).nth(nth).click();
  const review = page.getByRole("dialog", { name: "게임 리뷰", exact: true });
  await expect(review.getByText(/분석 완료|저장된 분석/)).toBeVisible({ timeout: 60_000 });
  return review;
}
const inViewport = async (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  return r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth + 0.5 && r.bottom <= window.innerHeight + 0.5;
});

test("첫 1인 리뷰에서 6단계 안내가 한 번 열리고, 건너뛰면 저장되며 사용법으로 다시 볼 수 있다", async ({ page }) => {
  test.setTimeout(120_000);
  await freshTour(page);
  await seedReplays(page, { multi: [soloReplay()] });
  const review = await openReview(page);
  const card = page.getByRole("dialog", { name: /^리뷰 안내/ });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText("1 / 6");
  await expect(card).toContainText("게임 리뷰란?");
  expect(await inViewport(page, ".coach-card")).toBe(true);
  // the highlighted part is on screen
  expect(await inViewport(page, '[data-review-anchor="summary"]')).toBe(true);

  const next = card.getByRole("button", { name: /다음/ });
  await next.click();
  await expect(card).toContainText("판단 정확도");
  await next.click();
  await expect(card).toContainText("주사위 운");
  await expect(card).toContainText("점이에요");
  await next.click();
  await expect(card).toContainText("2 / 6".replace("2", "4"));
  await expect(card).toContainText("그래프의 한 지점을 직접 눌러 보세요");
  // The spotlight does not block the real chart: pick a point.
  const chart = review.getByRole("group", { name: "기대 최종점수 그래프" }).locator("svg");
  const box = (await chart.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height / 2);
  await expect(card).toContainText("좋아요!");
  await card.getByRole("button", { name: "이전 안내" }).click();
  await expect(card).toContainText("3 / 6");
  await card.getByRole("button", { name: /다음/ }).click();
  await card.getByRole("button", { name: /다음/ }).click();
  await expect(card).toContainText("실제 선택과 AI 추천");
  await card.getByRole("button", { name: /다음/ }).click();
  await expect(card).toContainText("6 / 6");
  await review.locator('[data-review-anchor="moments"] button.review-moment-open:not([disabled])').first().click();
  await expect(card).toContainText("좋아요!");
  // Esc skips (the review dialog itself stays open) and the choice is saved on this device.
  await card.focus();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(review).toBeVisible();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}"), KEY)).toEqual({ solo: "skipped" });
  // 사용법 opens it again from the first step; finishing marks it done.
  await review.getByRole("button", { name: "사용법" }).click();
  await expect(card).toContainText("1 / 6");
  for (let i = 0; i < 5; i++) await card.getByRole("button", { name: /다음/ }).click();
  await card.getByRole("button", { name: "확인" }).click();
  await expect(card).toHaveCount(0);
  await expect(review.getByRole("button", { name: "사용법" })).toBeFocused();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}"), KEY)).toEqual({ solo: "done" });
  // No horizontal scroll was introduced.
  expect(await review.evaluate((surface) => surface.scrollWidth)).toBeLessThanOrEqual(await review.evaluate((surface) => surface.clientWidth));
});

test("1인 리뷰를 본 뒤 첫 대전 리뷰는 기준과 단위 차이만 짧게 안내한다", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript((key) => localStorage.setItem(key, JSON.stringify({ solo: "done" })), KEY);
  await seedReplays(page, { ai: [aiReplay()] });
  await openReview(page);
  const card = page.getByRole("dialog", { name: /^리뷰 안내/ });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText("1 / 1");
  await expect(card).toContainText("승리점수율");
  await expect(card).toContainText("%p");
  await card.getByRole("button", { name: "확인" }).click();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}"), KEY)).toEqual({ solo: "done", match: "done" });
});

test("용어 도움말은 누르면 열리고 Esc로 닫히며 화면 밖으로 나가지 않는다", async ({ page }) => {
  test.setTimeout(120_000);
  await seedReplays(page, { ai: [aiReplay()] });
  const review = await openReview(page);
  await expect(page.getByRole("dialog", { name: /^리뷰 안내/ })).toHaveCount(0);
  const help = review.getByRole("button", { name: "판단 정확도 도움말" }).first();
  await help.click();
  const tip = page.getByRole("tooltip");
  await expect(tip).toBeVisible();
  await expect(tip).toContainText("승률이 아니에요");
  await expect(help).toHaveAttribute("aria-expanded", "true");
  expect(await inViewport(page, ".term-help-pop")).toBe(true);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await expect(review).toBeVisible();
  // luck help uses the match unit
  await review.getByRole("button", { name: "주사위 운 도움말" }).first().click();
  await expect(page.getByRole("tooltip")).toContainText("%p");
  // tapping elsewhere closes it
  await review.getByRole("heading", { name: "게임 리뷰" }).click();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});
