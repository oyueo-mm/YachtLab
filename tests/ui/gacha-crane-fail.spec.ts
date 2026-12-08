import { expect, test } from "@playwright/test";

/**
 * LAB-FIX-1: the machine failing to start (no WebGL) used to unmount the whole app (white page, nav included).
 * Now the panel shows a message with a retry and the rest of the lab stays up. Technical check only.
 */
test("WebGL을 만들 수 없으면 앱은 그대로 두고 뽑기 패널에 안내와 다시 시도를 보인다", async ({ page }) => {
  test.setTimeout(120000);
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem("yachtlab.visited.v1", "1");
    const w = window as unknown as { __noGL?: boolean };
    w.__noGL = true;
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (w.__noGL && /webgl/.test(type)) return null;
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest) as never;
    } as typeof orig;
  });
  await page.goto("?lab=1#cosmetics-lab");
  const lab = page.getByTestId("crane-lab");
  await expect(lab).toBeVisible({ timeout: 40000 });
  await lab.getByRole("button", { name: "낮음" }).evaluate((el) => (el as HTMLElement).click());
  await page.getByTestId("crane-start").evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId("crane-fail")).toBeVisible({ timeout: 20000 });
  // the app is still there
  await expect(lab).toBeVisible();
  expect(await page.evaluate(() => (document.getElementById("root")?.innerHTML.length ?? 0) > 1000)).toBe(true);
  // retry once the device works again
  await page.evaluate(() => { (window as unknown as { __noGL?: boolean }).__noGL = false; });
  await page.getByTestId("crane-fail").getByRole("button", { name: "다시 시도" }).evaluate((el) => (el as HTMLElement).click());
  await expect(page.locator("[data-testid=crane-lab] canvas")).toBeVisible({ timeout: 90000 });
  await expect(page.getByTestId("crane-fail")).toHaveCount(0);
});

test("뽑기 기계 chunk를 못 불러와도(배포 직후 옛 페이지) 앱은 그대로 두고 한 번만 새로고침한 뒤 안내를 보인다", async ({ page }) => {
  test.setTimeout(120000);
  let loads = 0;
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.route(/CraneLab(\.tsx|-[\w-]+\.js)/, (route) => { loads++; return route.fulfill({ status: 404, body: "not found" }); });
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
  await page.goto("?lab=1#cosmetics-lab");
  await expect(page.getByTestId("crane-fail")).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole("heading", { name: "꾸미기 미리보기" })).toBeVisible();
  expect(loads).toBeGreaterThanOrEqual(1);
  expect(loads).toBeLessThanOrEqual(4); // one reload at most, never a loop
});
