import { expect, test } from "@playwright/test";
import { returningVisitorState } from "./visitor";

/** DESIGN-REVIEW-1 (D-1684): the longest names (German) stay inside their buttons on the smallest phone. */
test("독일어 320×568: 홈·설정·상점 분류의 이름이 버튼 밖으로 나가지 않는다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "size is explicit");
  const context = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 320, height: 568 }, baseURL: "http://127.0.0.1:5173/YachtLab/", locale: "de-DE" });
  const page = await context.newPage();
  const spilled = (selector: string) => page.locator(selector).evaluateAll((list) => list.filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  for (const [hash, selector] of [["home", ".hn-mode, .home-tile"], ["shop", ".cat-nav button"]] as const) {
    await page.goto("about:blank");
    await page.goto("./?lang=de&online-server=http%3A%2F%2F127.0.0.1%3A9#" + hash);
    await expect(page.locator(selector).first()).toBeVisible();
    expect(await spilled(selector), hash).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), hash).toBeLessThanOrEqual(320);
  }
  await page.goto("./?lang=de#play");
  await page.getByRole("banner").getByRole("button", { name: "Einstellungen", exact: true }).click();
  await expect(page.locator(".st-tab").first()).toBeVisible();
  expect(await spilled(".st-tab, .st-tab span"), "settings").toEqual([]);
  await context.close();
});
