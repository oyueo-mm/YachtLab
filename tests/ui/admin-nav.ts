import type { Page } from "@playwright/test";
/** ADMIN-4 shell: open a console screen from the sidebar (or the menu drawer on narrow/short screens). */
export async function adminNav(page: Page, label: string) {
  const drawer = page.getByRole("button", { name: "메뉴 열기" });
  if (await drawer.isVisible()) await drawer.click();
  await page.locator(".adm-side .adm-nav-link").filter({ has: page.locator(".adm-nav-label", { hasText: new RegExp(`^${label}$`) }) }).first().click();
}
