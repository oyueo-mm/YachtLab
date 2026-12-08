import { expect, test } from "@playwright/test";

// DEVOPS-7 (D-1204): a screen whose code cannot be fetched must not take the whole app down.
test.use({ serviceWorkers: "block" });
const SOLO_CHUNK = "**/assets/SoloGame-*.js";

test("화면 코드를 받지 못해도 앱 셸은 남고, 다시 불러오기로 그 화면이 열린다", async ({ page }) => {
  await page.route(SOLO_CHUNK, (route) => route.abort());
  await page.goto("#home");
  await expect(page.getByRole("button", { name: "홈으로", exact: true })).toBeVisible();
  await page.evaluate(() => { location.hash = "#solo"; });
  const alert = page.getByRole("alert").filter({ hasText: "화면을 불러오지 못했어요" });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  // the shell is still there (the root was not emptied), and the failed screen offers a way out
  expect(await page.locator("#root > *").count()).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "홈으로", exact: true })).toBeVisible();
  await page.unroute(SOLO_CHUNK);
  await alert.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(page.locator(".roll-button")).toBeEnabled({ timeout: 15_000 });
});

test("코드 청크 실패에 따른 자동 새로고침은 한 번만 일어난다", async ({ page }) => {
  let loads = 0;
  page.on("load", () => { loads++; });
  await page.route(SOLO_CHUNK, (route) => route.abort());
  await page.goto("#solo");
  await expect(page.getByRole("alert").filter({ hasText: "화면을 불러오지 못했어요" })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(3000);
  // the first load and at most one automatic reload, never a loop
  expect(loads).toBeLessThanOrEqual(2);
});
