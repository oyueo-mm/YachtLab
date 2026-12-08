import { expect } from "@playwright/test";
import { test } from "./warm-profile";
import { aiReplay, seedReplays, soloReplay } from "./review-fixtures";

// REVIEW-2 (D-288): review page skeleton. Slots keep the §12 reading order in both views and the tutorial anchors
// point at one element each.
test.use({ serviceWorkers: "block" });

const order = (review: import("@playwright/test").Locator) => review.evaluate((surface) =>
  [...surface.querySelectorAll<HTMLElement>(".review-shell [data-review-slot]")].map((node) => node.dataset.reviewSlot));

for (const [name, seed] of [["1인", () => ({ multi: [soloReplay()] })], ["AI 대전", () => ({ ai: [aiReplay()] })]] as const) {
  test(`${name} 리뷰 골격은 요약 → 주요 장면 → 흐름 → 복기 순서이고 보기 전환에도 장면이 유지된다`, async ({ page }) => {
    // The first v5 analysis is a cold worker start; on a loaded CI runner it can pass the default 30 s test budget.
    test.setTimeout(120_000);
    await seedReplays(page, seed());
    await page.getByRole("button", { name: "게임 리뷰" }).click();
    const review = page.getByRole("dialog", { name: "게임 리뷰" });
    await expect(review.getByText("분석 완료")).toBeVisible({ timeout: 90_000 });
    expect(await order(review)).toEqual(["toolbar", "summary", "breakdown", "moments", "flow", "player"]);
    for (const anchor of ["summary", "verdict", "accuracy", "luck", "breakdown", "moments", "flow", "player"])
      await expect(review.locator(`[data-review-anchor="${anchor}"]`)).toHaveCount(1);
    await review.getByRole("group", { name: "행동 탐색" }).getByRole("button", { name: "다음", exact: true }).click();
    await review.getByRole("group", { name: "행동 탐색" }).getByRole("button", { name: "다음", exact: true }).click();
    await expect(review.locator(".review-step-count")).toHaveText(/^3\//);
    await review.getByRole("radiogroup", { name: "리뷰 보기" }).getByRole("radio", { name: "상세 분석" }).click();
    expect(await order(review)).toEqual(["toolbar", "summary", "breakdown", "moments", "flow", "player", "detail"]);
    await expect(review.locator(".review-step-count")).toHaveText(/^3\//);
    await review.getByRole("radiogroup", { name: "리뷰 보기" }).getByRole("radio", { name: "간편 리뷰" }).click();
    await expect(review.locator(".review-step-count")).toHaveText(/^3\//);
    expect(await review.evaluate((surface) => surface.scrollWidth)).toBeLessThanOrEqual(await review.evaluate((surface) => surface.clientWidth));
  });
}
