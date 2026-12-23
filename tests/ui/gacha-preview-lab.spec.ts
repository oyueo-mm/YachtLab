import { expect, test } from "@playwright/test";

/** ADMIN-TEST-CENTER-1: the gacha reveal can be forced per rarity in the lab; it never calls the server. */
test("뽑기 연출: 희귀도·중복을 골라 재생하고 서버 요청은 없다", async ({ page }) => {
  const calls: string[] = [];
  await page.route(/workers\.dev|\/api\//, (route) => { calls.push(route.request().url()); return route.abort(); });
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
  await page.goto("?lab=1&labitem=gacha#cosmetics-lab");
  const lab = page.getByTestId("gacha-preview");
  await expect(lab).toBeVisible();
  for (const tier of ["일반", "고급", "영웅", "전설", "신화"]) {
    await lab.getByRole("group", { name: "희귀도" }).getByRole("button", { name: new RegExp(tier) }).click();
    await lab.getByLabel(/3D 무대/).uncheck();
    await lab.getByRole("button", { name: "연출 보기", exact: true }).click();
    await expect(lab.locator(".draw-result")).toBeVisible({ timeout: 9000 });
  }
  await lab.getByLabel(/이미 가진/).check();
  await lab.getByRole("button", { name: "연출 보기", exact: true }).click();
  await expect(lab.locator(".draw-result.duplicate")).toBeVisible({ timeout: 9000 });
  expect(calls.filter((u) => /draw|economy|wallet/.test(u))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
