import { expect, test, type Page } from "@playwright/test";

/**
 * REVIEW-SUMMARY-1 (B안): one independent card per player — same size, same inner rows, numbers on one centre axis.
 * Sample numbers come from the dev preview (not a real analysis); the analysis wiring is covered by tests/ui/a3-match-result.spec.ts.
 */
const open = async (page: Page, scenario: string, stats = "ready") => {
  await page.goto(`match-result-preview.html?s=${scenario}&stats=${stats}`);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
};

for (const [scenario, count] of [["close", 2], ["field", 4], ["solo", 1]] as const) {
  test(`${scenario}: ${count} card(s) share size and axis, no overflow`, async ({ page }) => {
    const dialog = await open(page, scenario);
    const cards = dialog.locator(".a3-standings li");
    await expect(cards).toHaveCount(count);
    const boxes = await cards.evaluateAll((nodes) => nodes.map((node) => {
      const r = node.getBoundingClientRect();
      const centre = (selector: string) => { const n = node.querySelector(selector)!.getBoundingClientRect(); return n.left + n.width / 2 - (r.left + r.width / 2); };
      return { w: Math.round(r.width), h: Math.round(r.height), score: centre(".a3-score"), accuracy: centre('[data-metric="accuracy"] dd'), luck: centre('[data-metric="luck"] dd'),
        overflow: node.scrollWidth - node.clientWidth };
    }));
    for (const box of boxes) {
      expect(box.w).toBe(boxes[0].w);
      expect(box.h).toBe(boxes[0].h);
      expect(box.overflow).toBeLessThanOrEqual(0);
      for (const axis of [box.score, box.accuracy, box.luck]) expect(Math.abs(axis)).toBeLessThan(1.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const vp = page.viewportSize()!;
    const dialogBox = (await dialog.boundingBox())!;
    expect(dialogBox.x).toBeGreaterThanOrEqual(0);
    expect(dialogBox.x + dialogBox.width).toBeLessThanOrEqual(vp.width + 1);
  });
}

test("luck sign is coloured and the free-review count / pass promo never appear", async ({ page }) => {
  const dialog = await open(page, "close");
  await expect(dialog.locator('[data-metric="luck"] dd.luck-plus')).toHaveText("+12.50%p");
  await expect(dialog.locator('[data-metric="luck"] dd.luck-minus')).toHaveText("-50.00%p");
  await expect(dialog.locator('[data-metric="accuracy"] dd').first()).toHaveText("92.4");
  await expect(dialog.getByText(/무료 리뷰|남은 횟수|분석 패스|구독/)).toHaveCount(0);
  for (const name of ["상세 리뷰 보기", "리뷰 공유", "홈으로", "재대결"]) await expect(dialog.getByRole("button", { name })).toBeVisible();
});

test("pending keeps its space but shows nothing, rematch / leave stay usable; no data leaves the metrics out (never — or 분석 중)", async ({ page }) => {
  const dialog = await open(page, "close", "pending");
  await expect(dialog.getByText("분석 중")).toHaveCount(0);
  await expect(dialog.locator('.a3-review-metrics[data-state="pending"]').first()).toBeHidden();
  await expect(dialog.getByRole("button", { name: "재대결" })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "홈으로" })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "리뷰 공유" })).toBeDisabled();
  const none = await open(page, "field", "none");
  await expect(none.locator(".a3-review-metric")).toHaveCount(0);
  await expect(none.getByText("—", { exact: true })).toHaveCount(0);
});

test("리뷰 공유 sheet draws only the two numbers and offers PNG save", async ({ page }) => {
  const dialog = await open(page, "close");
  await dialog.getByRole("button", { name: "리뷰 공유" }).click();
  const sheet = page.getByRole("dialog", { name: "리뷰 공유" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("img", { name: /판단 정확도 92\.4, 주사위 운 \+12\.50%p/ })).toBeVisible();
  const size = await sheet.locator("canvas").evaluate((c: HTMLCanvasElement) => [c.width, c.height]);
  expect(size).toEqual([1200, 630]);
  await expect(sheet.getByRole("button", { name: "이미지 저장" })).toBeVisible();
});
