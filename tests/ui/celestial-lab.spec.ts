import { expect, test, type Locator } from "@playwright/test";

/** Press through the DOM: another lab panel's content can sit over a control on a phone and block a real pointer click. */
const tap = (l: Locator) => l.evaluate((el) => (el as HTMLElement).click());

/**
 * CELESTIAL-INFERNAL-1 (admin lab): technical checks only. Both prototypes draw at every level in both directions without a shader or context error, the dice
 * events and the dice affinity reach them, the Canvas2D twin paints when the WebGL2 layer is off, and nothing calls the economy. How it looks is the OWNER's call.
 */
// CELESTIAL-INFERNAL-3: the second pass is the product boards "천국" and "지옥"; the first pass stays as ".v1" drafts
const BOARDS = ["천국 1차 (시제품)", "지옥 1차 (시제품)", "천국", "지옥"];

test.beforeEach(async ({ page }) => {
  test.setTimeout(290000);
  const calls: string[] = [];
  await page.route(/workers\.dev|\/api\//, (route) => { calls.push(route.request().url()); return route.abort(); });
  (page as unknown as { calls: string[] }).calls = calls;
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
});

test("천국·지옥 시제품은 Lv.1~3과 두 시안, 주사위 조합에서 오류 없이 그려지고 Canvas2D 폴백도 그려진다", async ({ page }) => {
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await expect(lab).toBeVisible({ timeout: 40000 });
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  for (const board of BOARDS) {
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.getByTestId("ngx-affinity")).toBeVisible();
    for (const level of ["Lv.1", "Lv.2", "Lv.3"]) {
      await tap(lab.getByRole("button", { name: level, exact: true }));
      await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
    }
    // the two directions and the dice affinity, with synthetic dice events and every big moment
    for (const variant of [1, 0]) {
      await tap(page.getByTestId(`ngx-variant-${variant}`));
      for (const aff of [1, 2, 0]) {
        await tap(page.getByTestId(`ngx-aff-${aff}`));
        await page.evaluate(() => {
          const tray = document.querySelector(".ngx-stage .dice-tray-area, .ngx-stage .dice-row") ?? document.querySelector(".ngx-stage section")!;
          const r = tray.getBoundingClientRect();
          const emit = (window as unknown as { __yachtlabNextGfx: { emitFx: (e: unknown) => void } }).__yachtlabNextGfx.emitFx;
          for (const [type, fx, fy] of [["roll", 0.5, 0.5], ["trail", 0.4, 0.5], ["impact", 0.5, 0.4], ["land", 0.6, 0.7], ["land", 0.4, 0.8], ["yacht", 0.5, 0.5]] as const) emit({ type, x: r.left + fx * r.width, y: r.top + fy * r.height, strength: 12, id: 1 });
        });
        await page.waitForTimeout(250);
        await expect(page.getByTestId("ngx-error")).toHaveCount(0);
      }
    }
    // the prototype dice (look override on the real table): each one lands without an error and drives the collection the board reacts to
    for (const key of ["heaven-a", "heaven-b", "hell-a", "hell-b"]) {
      await tap(page.getByTestId(`ngx-dice-${key}`));
      await tap(page.getByTestId("ngx-roll"));
      await page.waitForTimeout(200);
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
    }
    for (const k of ["small", "straight", "bonus", "full", "yacht", "win"]) {
      await tap(page.getByTestId(`ngx-moment-${k}`));
      await page.waitForTimeout(150);
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
    }
    // the Canvas2D twin: paints into the tray when the WebGL2 layer is not the one shown
    await tap(lab.getByRole("button", { name: "기존 Canvas2D" }));
    await expect(page.locator(".ngx-stage canvas.celestial-fb")).toBeVisible();
    await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
    // the twin paints on its next animation frame (and a second-pass board swaps in the WebGL2 still a moment later): wait for lit pixels instead of reading at once
    const paintedNow = () => page.locator(".ngx-stage canvas.celestial-fb").evaluate((c: HTMLCanvasElement) => {
      const g = c.getContext("2d")!;
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let lit = 0;
      for (let i = 0; i < d.length; i += 4 * 97) if (d[i] + d[i + 1] + d[i + 2] > 30) lit++;
      return lit;
    });
    await expect.poll(paintedNow, { timeout: 20000 }).toBeGreaterThan(50);
    if (board.includes("2차")) {
      // once the still has settled the picture is still lit (a blank still must never cover the painted floor)
      await page.waitForTimeout(2500);
      expect(await paintedNow()).toBeGreaterThan(50);
    }
    await tap(lab.getByRole("button", { name: "차세대 WebGL2" }));
  }
  expect((page as unknown as { calls: string[] }).calls.filter((u) => /economy|draw|wallet|shop/.test(u))).toEqual([]);
});

// CELESTIAL-INFERNAL-4: the third-pass proposals (lab only) draw at every level in all three directions, with every dice collection and every big moment, without a shader or context error
test("천국·지옥 3차 개선안은 Lv.1~3, 세 시안, 주사위 조합, 모든 족보 연출에서 오류 없이 그려진다", async ({ page }) => {
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await expect(lab).toBeVisible({ timeout: 40000 });
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  for (const board of ["천국 3차 개선안 (비교)", "지옥 3차 개선안 (비교)"]) {
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.locator("[data-testid^=ngx-variant-]")).toHaveCount(3);
    for (const level of ["Lv.1", "Lv.2", "Lv.3"]) {
      await tap(lab.getByRole("button", { name: level, exact: true }));
      await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
    }
    for (const variant of [2, 1, 0]) {
      await tap(page.getByTestId(`ngx-variant-${variant}`));
      for (const aff of [1, 2, 0]) {
        await tap(page.getByTestId(`ngx-aff-${aff}`));
        await page.evaluate(() => {
          const tray = document.querySelector(".ngx-stage .dice-tray-area, .ngx-stage .dice-row") ?? document.querySelector(".ngx-stage section")!;
          const r = tray.getBoundingClientRect();
          const emit = (window as unknown as { __yachtlabNextGfx: { emitFx: (e: unknown) => void } }).__yachtlabNextGfx.emitFx;
          for (const [type, fx, fy] of [["roll", 0.5, 0.5], ["trail", 0.4, 0.5], ["impact", 0.5, 0.4], ["land", 0.6, 0.7], ["land", 0.4, 0.8]] as const) emit({ type, x: r.left + fx * r.width, y: r.top + fy * r.height, strength: 12, id: 1 });
        });
        await page.waitForTimeout(200);
        await expect(page.getByTestId("ngx-error")).toHaveCount(0);
      }
    }
    for (const k of ["small", "straight", "bonus", "full", "yacht", "win"]) {
      await tap(page.getByTestId(`ngx-moment-${k}`));
      await page.waitForTimeout(150);
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
    }
  }
});
