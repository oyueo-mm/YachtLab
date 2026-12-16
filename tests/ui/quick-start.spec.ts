import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * QUICK-START-1: the promotion landing (#quick, used by the /go/<channel>/<k###>/ pages) is one click from a first game
 * for a brand-new visitor and no extra screen for a returning one. The home screen itself is not changed.
 */
async function freshGuest(browser: Browser, baseURL: string | undefined, page: Page) {
  const viewport = page.viewportSize() ?? { width: 1280, height: 900 };
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL, viewport, reducedMotion: "reduce", hasTouch: viewport.width < 760, isMobile: viewport.width < 760 });
  return { context, guest: await context.newPage() };
}

test("a brand-new visitor lands in an AI game with the welcome on top, and one click starts playing", async ({ browser, baseURL, page }) => {
  const { context, guest } = await freshGuest(browser, baseURL, page);
  await guest.goto("/#quick");
  await expect(guest).toHaveURL(/#play$/);
  const welcome = guest.locator("dialog.onboarding-dialog");
  await expect(welcome).toBeVisible();
  await welcome.getByRole("button", { name: /규칙을 알아요/ }).click();
  await expect(welcome).toBeHidden();
  await expect(guest.locator(".roll-button").first()).toBeVisible();
  await expect(guest).toHaveURL(/#play$/);
  await context.close();
});

test("a returning visitor (default storage state) keeps the home screen", async ({ page }) => {
  await page.goto("/#quick");
  await expect(page).toHaveURL(/#home$/);
});
