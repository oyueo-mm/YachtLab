import { expect, test, type Page } from "@playwright/test";

/**
 * SOCIAL-INVENTORY-2: the shop's emote / chat sub-groups (다이 캐릭터 · 이모지·기호, 상황별 채팅, 신규).
 * Phone widths: the chip row scrolls sideways inside itself, never widens the page, and its chips are touch-sized.
 */
const SIZES = [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }];

async function openTab(page: Page, tab: string) {
  await page.locator('[role="tablist"]').filter({ hasText: "주사위" }).first().getByRole("tab", { name: new RegExp("^" + tab) }).click();
}
const cards = (page: Page) => page.locator(".shop-results .item-card");

test.describe("상점 이모티콘·채팅 분류", () => {
  for (const size of SIZES) {
    test(`${size.width}x${size.height}: 분류 칩이 페이지를 넓히지 않고 터치 크기를 지킨다`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("#shop");
      for (const tab of ["이모티콘", "채팅"]) {
        await openTab(page, tab);
        const row = page.locator(".social-groups");
        await expect(row).toBeVisible();
        const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth }));
        expect(m.sw).toBeLessThanOrEqual(m.vw);
        const small = await row.locator(".social-group").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)).filter((h) => h < 36));
        expect(small).toEqual([]);
      }
    });
  }

  test("이모티콘: 다이 캐릭터와 이모지·기호가 나뉘고 칩 숫자와 목록 수가 같다", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto("#shop");
    await openTab(page, "이모티콘");
    const total = await cards(page).count();
    const num = async (label: string) => Number((await page.locator(".social-group", { hasText: label }).locator("small").innerText()).trim());
    const dai = num("다이 캐릭터"), emoji = num("이모지·기호");
    expect((await dai) + (await emoji)).toBe(total);
    await page.locator(".social-group", { hasText: "다이 캐릭터" }).click();
    await expect(cards(page)).toHaveCount(await dai);
    await expect(page.locator(".social-group.active")).toHaveText(/다이 캐릭터/);
    await page.locator(".social-group", { hasText: "신규" }).click();
    for (const c of await cards(page).all()) await expect(c.locator(".new-chip")).toHaveCount(1);
    // switching the category starts again from 전체
    await openTab(page, "채팅");
    await expect(page.locator(".social-group.active")).toHaveText(/^전체/);
  });

  test("채팅: 상황별 분류 합계가 전체와 같다", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto("#shop");
    await openTab(page, "채팅");
    const total = await cards(page).count();
    let sum = 0;
    for (const label of ["인사·마무리", "응원·칭찬", "기대·긴장", "아쉬움·당황", "역전·요트", "장난·도발"]) {
      const chip = page.locator(".social-group", { hasText: label });
      const n = Number((await chip.locator("small").innerText()).trim());
      await chip.click();
      await expect(cards(page)).toHaveCount(n);
      sum += n;
    }
    expect(sum).toBe(total);
  });
});
