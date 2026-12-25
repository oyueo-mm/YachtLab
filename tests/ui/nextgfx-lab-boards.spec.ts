import { expect, test } from "@playwright/test";
import { BOARDS, labHooks, noEconomyCalls, openLab, parts, tap } from "./nextgfx-lab-shared";

/** ENGINE-NEXT-2B (admin lab): every board draws at Lv.1 and Lv.3 without an error (technical checks only; see nextgfx-lab.spec.ts). */
labHooks();

for (const [k, boards] of parts(BOARDS, 12).entries()) test(`모든 보드판이 Lv.1과 Lv.3에서 오류 없이 그려진다 (${k + 1}, ${boards[0]}부터)`, async ({ page }) => {
  const lab = await openLab(page);
  await tap(lab.getByRole("button", { name: "Lv.1", exact: true }));
  for (const board of boards) {
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("ngx-error")).toHaveCount(0);
  }
  // Lv.3 with synthetic dice events: the layer takes them (it must not throw) and stays up
  await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
  for (const board of boards) {
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
    await page.evaluate(() => {
      const tray = document.querySelector(".ngx-stage .dice-tray-area, .ngx-stage .dice-row") ?? document.querySelector(".ngx-stage section")!;
      const r = tray.getBoundingClientRect();
      const emit = (window as unknown as { __yachtlabNextGfx: { emitFx: (e: unknown) => void } }).__yachtlabNextGfx.emitFx;
      for (const [type, fx, fy] of [["roll", 0.5, 0.5], ["trail", 0.4, 0.5], ["trail", 0.45, 0.5], ["impact", 0.5, 0.4], ["land", 0.6, 0.5], ["yacht", 0.5, 0.5]] as const) emit({ type, x: r.left + fx * r.width, y: r.top + fy * r.height, strength: 12, id: 1 });
    });
    await page.waitForTimeout(400);
    await expect(page.getByTestId("ngx-error")).toHaveCount(0);
  }
  noEconomyCalls(page);
});
