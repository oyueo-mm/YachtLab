import { expect } from "@playwright/test";
import { test } from "./warm-profile";
import { aiReplay, seedReplays, soloReplay } from "./review-fixtures";

// A5 review screen: 1인 units, failure state, filters, chart ↔ timeline sync and equal names.
test.use({ serviceWorkers: "block" });

test("1인 리뷰는 기대점수(점) 단위의 한 명만 보여 주고 분석 실패와 재시도를 구분한다", async ({ page }) => {
  await seedReplays(page, { multi: [soloReplay()] });
  const workerModule = "**/assets/review-worker-*.js";
  await page.route(workerModule, (route) => route.abort());
  await page.getByRole("button", { name: "게임 리뷰" }).click();
  const review = page.getByRole("dialog", { name: "게임 리뷰" });
  await expect(review.getByRole("alert")).toBeVisible({ timeout: 20_000 });
  await expect(review.getByRole("region", { name: "최종 결과" })).toContainText("1인");
  // Timeline and board stay usable without analysis; no grade is invented.
  // REVIEW-2 §6.4: the simple review folds the scoreboard of that moment; it opens on demand.
  await expect(review.getByRole("table", { name: "당시 점수판" })).toBeHidden();
  await review.locator(".review-scene-board > summary").click();
  await expect(review.getByRole("table", { name: "당시 점수판" })).toBeVisible();
  await review.getByRole("radiogroup", { name: "리뷰 보기" }).getByRole("radio", { name: "상세 분석" }).click();
  await expect(review.getByRole("list", { name: "행동 타임라인" }).locator(".review-grade:not(.none)")).toHaveCount(0);
  await page.unroute(workerModule);
  await review.getByRole("button", { name: "분석 다시 시도" }).click();
  await expect(review.getByText("분석 완료")).toBeVisible({ timeout: 30_000 });
  const summary = review.getByRole("region", { name: "최종 결과" });
  await expect(summary.locator(".review-player")).toHaveCount(1);
  await expect(summary).toContainText("점");
  await expect(summary).not.toContainText("%p");
  await expect(review.getByRole("group", { name: "기대 최종점수 그래프" })).toBeVisible();
  await expect(review.getByRole("combobox", { name: "플레이어" })).toHaveCount(0);
  expect(await review.evaluate((surface) => surface.scrollWidth)).toBeLessThanOrEqual(await review.evaluate((surface) => surface.clientWidth));
});

test("필터·하이라이트·그래프가 같은 행동을 가리키고 AI 좌석은 난이도 이름으로 표시한다", async ({ page }) => {
  test.setTimeout(90_000);
  await seedReplays(page, { ai: [aiReplay(["요트", "요트"], "review-same-names", 91)] });
  await page.getByRole("button", { name: "게임 리뷰" }).click();
  const review = page.getByRole("dialog", { name: "게임 리뷰" });
  await expect(review.getByText("분석 완료")).toBeVisible({ timeout: 60_000 });
  const summary = review.getByRole("region", { name: "최종 결과" });
  // 1-G: the AI seat is named by its difficulty, so it no longer shares the human's name.
  await expect(summary).toContainText("AI · 매우 어려움");
  await expect(summary).not.toContainText("DP Expert");
  await expect(summary).not.toContainText("요트 (선공)");
  // A key moment of the simple review moves the board to that action.
  const moment = review.getByRole("region", { name: "주요 장면" }).locator(".mistakes .review-moment-open").first();
  await moment.click();
  const label = await review.locator(".review-current strong").innerText();
  await expect(review.getByLabel("판단 설명")).toHaveText(/추천 선택이 승리점수율이 .*%p 더 높았어요/);
  await review.getByRole("radiogroup", { name: "리뷰 보기" }).getByRole("radio", { name: "상세 분석" }).click();
  const timeline = review.getByRole("list", { name: "행동 타임라인" });
  // The detailed analysis keeps the same action selected.
  const current = timeline.locator("[aria-current=step]");
  await expect(current).toHaveCount(1);
  expect(await current.getAttribute("aria-label")).toContain(label.split(" · ")[0]);

  await review.getByRole("radiogroup", { name: "장면 필터" }).getByRole("radio", { name: "실수" }).click();
  const shown = timeline.locator("button .review-grade");
  const count = await shown.count();
  for (let i = 0; i < count; i++) await expect(shown.nth(i)).toHaveText(/^\?/);

  await review.getByRole("radiogroup", { name: "장면 필터" }).getByRole("radio", { name: "불운" }).click();
  await expect(timeline.locator(".review-luck-tag.luck-minus").first()).toBeVisible();

  await review.getByRole("radiogroup", { name: "장면 필터" }).getByRole("radio", { name: "전체" }).click();

  // The per-round loss/luck bar selects that round.
  await review.getByRole("radiogroup", { name: "그래프" }).getByRole("radio", { name: "손실·운" }).click();
  await review.getByRole("group", { name: /라운드별 판단 손실과 주사위 운 그래프/ }).getByRole("button", { name: /^5라운드/ }).click();
  await expect(review.locator(".review-current strong")).toContainText("5라운드");
  await expect(review.getByRole("button", { name: /5라운드/ }).and(timeline.locator("[aria-current=step]"))).toHaveCount(1);
  // The current action stays visible inside the timeline's own scroll area.
  await review.getByRole("button", { name: "마지막", exact: true }).click();
  await expect.poll(() => timeline.evaluate((list) => {
    const item = list.querySelector("[aria-current=step]")!.getBoundingClientRect(), box = list.getBoundingClientRect();
    return item.top >= box.top - 1 && item.bottom <= box.bottom + 1;
  })).toBe(true);
  await review.getByRole("radio", { name: "점수", exact: true }).click();
  await expect(review.getByRole("group", { name: "라운드별 점수 그래프" })).toContainText("AI · 매우 어려움");
  expect(await review.evaluate((surface) => surface.scrollWidth)).toBeLessThanOrEqual(await review.evaluate((surface) => surface.clientWidth));
});
