import { expect, test } from "@playwright/test";

/**
 * MOBILE-LANDSCAPE-1: rotating the phone keeps the shop's category and search, keeps the same mounted
 * nodes (no remount, so no repeated loads) and sends no new requests. Chromium emulation; real devices are checked separately.
 */
test("회전: 상점 카테고리와 검색어가 유지되고 화면을 다시 만들지 않으며 새 요청이 없다", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "휴대폰 회전");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./#shop");
  const cats = page.locator(".items-hub .cat-nav button");
  await expect(cats.nth(1)).toBeVisible();
  await cats.nth(1).click();
  const selected = async () => page.locator(".items-hub .cat-nav [aria-selected='true'], .items-hub .cat-nav .active, .items-hub .cat-nav [aria-pressed='true']").first().textContent();
  const before = await selected();
  expect(before, "선택된 카테고리가 있어야 비교가 의미 있다").toBeTruthy();
  const search = page.locator(".shop-toolbar input[type='search'], .shop-toolbar input").first();
  if (await search.isVisible()) await search.fill("골");
  await page.evaluate(() => { (document.querySelector(".items-hub .cat-nav") as HTMLElement & { __probe?: number }).__probe = 7; });
  const requests: string[] = [];
  page.on("request", (r) => { if (/\/api\//.test(r.url())) requests.push(r.method() + " " + r.url()); });
  for (const size of [{ width: 844, height: 390 }, { width: 390, height: 844 }, { width: 667, height: 375 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(250);
    expect(await selected(), `${size.width}×${size.height} 카테고리`).toBe(before);
    if (await search.isVisible()) await expect(search).toHaveValue("골");
    const probe = await page.evaluate(() => (document.querySelector(".items-hub .cat-nav") as HTMLElement & { __probe?: number }).__probe);
    expect(probe, `${size.width}×${size.height} 같은 노드`).toBe(7);
  }
  expect(requests, "회전으로 생긴 API 요청").toEqual([]);
});
