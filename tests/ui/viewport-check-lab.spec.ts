import { expect, test } from "@playwright/test";

/** ADMIN-TEST-CENTER-1: the lab's one-click screen-size check frames the site at every size and reports overflow. */
test("화면 크기 점검: 한 번에 7개 크기를 열고 결과를 보고한다", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.goto("?lab=1&labitem=viewport#cosmetics-lab");
  const lab = page.getByTestId("viewport-check");
  await lab.scrollIntoViewIfNeeded();
  await lab.getByRole("button", { name: "한 번에 점검", exact: true }).click();
  await expect(lab.locator("figure")).toHaveCount(7);
  await expect(lab.getByTestId("viewport-summary")).toHaveText(/가로 넘침|모든 크기/, { timeout: 40_000 });
  await expect(lab.locator("figcaption", { hasText: "점검 중" })).toHaveCount(0);
  await expect(lab.locator("figcaption", { hasText: "읽을 수 없음" })).toHaveCount(0);
});
