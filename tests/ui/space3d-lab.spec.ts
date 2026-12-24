import { expect, test, type Locator, type Page } from "@playwright/test";

/** Press through the DOM: another lab panel can sit over a control on a phone and block a real pointer click. */
const tap = (l: Locator) => l.evaluate((el) => (el as HTMLElement).click());

/**
 * SPACE-3D-1 (admin lab): technical checks only. The heaven and hell boards draw on the game's board engine with the real dice table over them, and survive every level,
 * low-spec step and a real throw without a shader or script error. How they look is the OWNER's call.
 */
async function open(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (c) => { if (c.type() === "error" && /shader|webgl|glsl/i.test(c.text())) errors.push(c.text()); });
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
  await page.goto("?lab=1&labitem=hell-space#cosmetics-lab");
  await tap(page.getByTestId("s3d-toggle"));
  return errors;
}
const drawn = (l: Locator) => expect(l.locator("canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 }); // the engine shows its canvas with the first finished frame
const painted = async (l: Locator) => expect((await l.screenshot()).length).toBeGreaterThan(4000); // a blank canvas compresses to almost nothing

for (const [theme, label] of [["hell", "지옥"], ["heaven", "천국"]] as const) for (const [size, name] of [["pc", "PC"], ["phone", "휴대전화"]] as const) {
  test(`${label} 새 보드(${name} 크기)는 Lv.1~3, 저사양 단계, 실제 굴림에서 오류 없이 그려진다`, async ({ page }) => {
    test.setTimeout(120000);
    const errors = await open(page), host = page.getByTestId("s3d-host");
    await tap(page.getByTestId(`s3d-theme-${theme}`));
    await tap(page.getByTestId(`s3d-size-${size}`));
    await drawn(host);
    for (const lv of [1, 2, 3]) { await tap(page.getByTestId(`s3d-lv-${lv}`)); await page.waitForTimeout(300); }
    await tap(page.getByTestId("s3d-aff-1"));
    await tap(page.getByTestId("s3d-roll"));
    await page.waitForTimeout(2000);
    await painted(host);
    await tap(page.getByTestId("s3d-step-2")); // a forced step: the place moves even on a software renderer, where the automatic choice keeps it still
    await drawn(host);
    await page.waitForTimeout(600);
    await painted(host);
    if (size === "phone") { await tap(page.getByTestId("s3d-pair")); await drawn(page.getByTestId("s3d-host-live")); }
    expect(errors).toEqual([]);
  });
}
test("그림을 받지 못하면 새 보드는 그 이유를 알리고 멈춘다", async ({ page }) => {
  await page.route(/hell_p[ch]_lit/, (r) => (r.request().resourceType() === "image" ? r.abort() : r.continue()));
  await open(page);
  await expect(page.getByTestId("s3d-info")).toContainText("그릴 수 없습니다", { timeout: 30000 });
});
test("측정 단추는 이전 보드와 현재 보드를 번갈아 재고, 자연 보드까지 결과를 표로 남긴다", async ({ page }) => {
  test.setTimeout(420000);
  const errors = await open(page);
  await tap(page.getByTestId("s3d-size-phone"));
  await page.evaluate(() => (window as unknown as { __yachtlabCourtProbe: (s: number) => Promise<void> }).__yachtlabCourtProbe(2));
  await expect(page.getByTestId("court-probe").locator("thead th")).toHaveCount(12); // heaven and hell (four), then three nature boards, the deep sea both ways
  expect(errors).toEqual([]);
});
