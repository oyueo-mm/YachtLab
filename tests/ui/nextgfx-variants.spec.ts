import { expect, test, type Locator } from "@playwright/test";

const tap = (l: Locator) => l.evaluate((el) => (el as HTMLElement).click());

/**
 * TRACK-D (admin lab): the big-moment proposals of a board play without a shader or context error, and choosing none leaves the current look.
 * Technical checks only; which proposal looks right is the OWNER's call. SHOTS=<dir> also saves a frame per proposal and moment for review.
 */
test.use({ viewport: { width: 760, height: 900 } });
const MOMENTS = ["small", "straight", "full", "bonus", "yacht", "win"];

test("대리석 큰 순간 시안(현재·A·B)이 모든 큰 순간에서 오류 없이 재생된다", async ({ page }) => {
  test.setTimeout(240000);
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  await expect(page.getByTestId("ngx-variants")).toHaveCount(0);
  await tap(lab.getByRole("button", { name: "대리석 (이전 그림)", exact: true }));
  await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
  await expect(page.getByTestId("ngx-variants")).toBeVisible();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const v of [0, 1, 2]) {
    await tap(page.getByTestId(`ngx-variant-${v}`));
    await expect(page.getByTestId(`ngx-variant-${v}`)).toHaveAttribute("aria-pressed", "true");
    for (const m of MOMENTS) {
      await tap(page.getByTestId(`ngx-moment-${m}`));
      await page.waitForTimeout(900);
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
      if (process.env.SHOTS) await page.locator(".ngx-stage").screenshot({ path: `${process.env.SHOTS}/marble-v${v}-${m}.png` });
    }
  }
  expect(errors).toEqual([]);
  // another board has no proposals
  await tap(lab.getByRole("button", { name: "황금", exact: true }));
  await expect(page.getByTestId("ngx-variants")).toHaveCount(0);
});
