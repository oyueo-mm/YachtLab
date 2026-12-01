import { expect, test } from "@playwright/test";

/** TOOLTIP-2: the designed tooltip replaces the browser `title` hint on dice, without touching die selection. */
test("주사위 툴팁: 기본 title 없이 호버·키보드 포커스로 열리고 Esc·클릭으로 닫히며, 클릭은 고정을 바꾼다", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "마우스·키보드 동작");
  await page.goto("#play");
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  await expect(page.locator(".dice-animating")).toHaveCount(0, { timeout: 5000 });
  const die = page.locator(".die-button").first();
  await expect(die).not.toHaveAttribute("title", /.+/);
  await expect(page.locator(".ui-tip")).toHaveCount(0);
  await die.hover();
  const tip = page.locator(".ui-tip");
  await expect(tip).toBeVisible();
  await expect(tip).toContainText("고정");
  const box = (await tip.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.y).toBeGreaterThanOrEqual(0);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  // pressing the die hides the bubble and still toggles the hold
  await page.mouse.move(0, 0);
  await die.hover();
  await expect(tip).toBeVisible();
  await die.click();
  await expect(tip).toHaveCount(0);
  await expect(die).toHaveAttribute("aria-pressed", "true");
  // keyboard focus opens it too, and it is described to assistive tech
  await page.mouse.move(0, 0);
  await die.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(tip).toBeVisible();
  const describedBy = await die.getAttribute("aria-describedby");
  expect(describedBy).toBeTruthy();
  await expect(page.locator(`[id="${describedBy}"]`)).toContainText("클릭: 고정");
});
