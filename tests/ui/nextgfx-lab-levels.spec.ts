import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { BOARDS, labHooks, tap } from "./nextgfx-lab-shared";

labHooks();

/**
 * ART-NEXT-2 level rule: Lv.1 is a still world, Lv.2 is the same world moving, Lv.3 the same world reacting. Technical form: at Lv.1 the frame does not
 * change over time, and the Lv.2 frame keeps the Lv.1 composition (compared coarsely, so only the large-scale picture counts, not the motion in the detail).
 */
// DEVOPS-8: one test per board. A single test looped over every board, so its one fixed budget had to grow with each board added to the lab (36 boards ran
// 160 s alone locally and hit the 240 s cap on loaded CI runners, #637 and #643). Each board now has its own budget, so cost per test stays constant, a
// failure names its board, and the budget is not a function of the board count.
// The lab page is opened once and shared (serial), so the per-board cost is the board's own, not a page load and a lab start each.
test.describe("레벨 규칙(보드별)", () => {
  test.describe.configure({ mode: "serial" });
  let page: Page, ctx: BrowserContext;
  test.beforeAll(async ({ browser }, info) => {
    if (info.project.name !== "desktop") return; // the level rule does not depend on the viewport: one project is enough, and software GL frames are expensive
    ctx = await browser.newContext({ baseURL: info.project.use.baseURL });
    page = await ctx.newPage();
    await page.route(/workers\.dev|\/api\//, (route) => route.abort());
    await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
    await page.goto("?lab=1#cosmetics-lab");
    await tap(page.getByTestId("ngx-start"));
    const lab = page.getByTestId("ngx-lab");
    await expect(lab).toBeVisible();
    await tap(lab.getByRole("button", { name: "품질 낮음" }));
    await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  });
  test.afterAll(async () => { await ctx?.close(); });
for (const board of BOARDS) {
  test(`Lv.1은 멈춘 화면이고 Lv.2·Lv.3은 같은 배경을 유지한다 — ${board}`, async ({}, info) => {
    test.skip(info.project.name !== "desktop", "viewport-independent");
    test.setTimeout(90000);
    const sharp = (await import("sharp")).default;
    const coarse = async () => {
      const buf = await page.locator(".ngx-stage canvas.nextgfx-canvas").first().screenshot();
      return sharp(buf).resize(16, 16, { fit: "fill", kernel: "cubic" }).removeAlpha().raw().toBuffer();
    };
    const diff = (a: Buffer, b: Buffer) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
    const lab = page.getByTestId("ngx-lab");
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
    await tap(lab.getByRole("button", { name: "Lv.1", exact: true }));
    await page.waitForTimeout(500);
    let a = await coarse(), calm = 0;
    for (let k = 0; k < 60 && calm < 4; k++) { await page.waitForTimeout(400); const n = await coarse(); calm = diff(a, n) < 1 ? calm + 1 : 0; a = n; }
    expect(calm, `${board} never settled`).toBeGreaterThanOrEqual(4);
    const still = diff(a, await coarse());
    await tap(lab.getByRole("button", { name: "Lv.2", exact: true }));
    await page.waitForTimeout(300);
    // a second frame only when the first differs: a lightning flash or a light sweep is motion, not a different background
    let lv2 = diff(a, await coarse());
    if (lv2 >= 12) lv2 = Math.min(lv2, diff(a, await page.waitForTimeout(500).then(coarse)));
    await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
    await page.waitForTimeout(300);
    let lv3 = diff(a, await coarse());
    if (lv3 >= 12) lv3 = Math.min(lv3, diff(a, await page.waitForTimeout(500).then(coarse)));
    console.log(`${board}: still ${still.toFixed(1)}, lv2 ${lv2.toFixed(1)}, lv3 ${lv3.toFixed(1)}`);
    expect(still, `${board} Lv.1 must not move (${still})`).toBeLessThan(1);
    expect(lv2, `${board} Lv.2 must keep the Lv.1 composition (${lv2})`).toBeLessThan(12);
    expect(lv3, `${board} Lv.3 must keep the Lv.1 composition (${lv3})`).toBeLessThan(12);
  });
}
});
