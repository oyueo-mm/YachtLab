import { expect, test } from "@playwright/test";

/** ADMIN-TEST-CENTER-1: the tutorial test lab lists the tutorials, resets their state and runs one on its own. */
test("튜토리얼 테스트: 목록, 상태 초기화, 개별 실행, 최초 방문 재현", async ({ page }) => {
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("yachtlab.visited.v1", "1");
    localStorage.setItem("yachtlab.tutorial-outcome.v1", "skipped");
    localStorage.setItem("yachtlab.coach.v1", JSON.stringify({ shop: 1 }));
  });
  await page.goto("?lab=1#tutorial-lab");
  await expect(page.getByRole("heading", { name: "튜토리얼 테스트" })).toBeVisible();
  await expect(page.locator(".lab-tool", { hasText: "첫 게임 튜토리얼" })).toContainText("결과 skipped");
  await expect(page.locator(".lab-tool", { hasText: "상점을 처음" })).toContainText("본 기록 있음");
  await page.getByRole("button", { name: "완료·건너뜀 기록 초기화", exact: true }).click();
  await expect(page.locator(".lab-tool", { hasText: "상점을 처음" })).toContainText("아직 안 봄");
  expect(await page.evaluate(() => localStorage.getItem("yachtlab.tutorial-outcome.v1"))).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "최초 방문 환경 재현", exact: true }).click();
  await expect(page.getByText("최초 방문 상태로 만들었어요")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("yachtlab.visited.v1"))).toBe("new");
  await page.locator(".lab-tool", { hasText: "첫 게임 튜토리얼" }).click();
  await expect(page).toHaveURL(/#tutorial$/);
});
