import { expect, test } from "@playwright/test";

/** ADMIN-TEST-CENTER-1: dice and boards can be previewed at every upgrade level in the lab, with no server call. */
test("강화 단계 미리보기: 종류·상품·단계를 바꿔 보고 서버 요청은 없다", async ({ page }) => {
  const calls: string[] = [];
  await page.route(/workers\.dev|\/api\//, (route) => { calls.push(route.request().url()); return route.abort(); });
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
  await page.goto("?lab=1&labitem=upgrade#cosmetics-lab");
  const lab = page.getByTestId("upgrade-preview");
  await expect(lab).toBeVisible();
  await expect(lab.getByTestId("upgrade-stage")).toBeVisible();
  await expect(lab.getByTestId("upgrade-compare").locator("figure")).toHaveCount(3);
  for (const lv of ["Lv.2", "Lv.3"]) {
    await lab.getByRole("tab", { name: new RegExp(lv.replace(".", "\\.")) }).click();
    await expect(lab.getByRole("tab", { name: new RegExp(lv.replace(".", "\\.")) })).toHaveAttribute("aria-selected", "true");
  }
  await lab.getByRole("group", { name: "종류" }).getByRole("button", { name: "보드판" }).click();
  await expect(lab.getByRole("tab", { name: /Lv\.1/ })).toHaveAttribute("aria-selected", "true");
  expect(calls).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
