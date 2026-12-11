import { expect, test, type Locator } from "@playwright/test";

/** Press through the DOM: another lab panel's content can sit over a control on a phone and block a real pointer click. */
const tap = (l: Locator) => l.evaluate((el) => (el as HTMLElement).click());

/**
 * ENGINE-NEXT-2B (admin lab): technical checks only — the panel starts on request, the WebGL2 canvas sits in the tray of the real dice table, every board
 * draws at every level without a shader or context error, the dice events reach it, a missing WebGL2 falls back to the Canvas2D board, and nothing
 * calls the economy. How it looks and feels is the OWNER's call (VERIFY-SPLIT). CI renders in software, so the frames are few: no frame rate is asserted.
 */
const BOARDS = ["심해", "가산수 정원", "벚꽃길", "초원", "수묵 산수", "얼음", "사막", "화산", "바다", "숲", "꽃밭", "우주", "네온", "오로라", "폭풍", "황금", "대리석", "디저트 카페 식탁보", "아케이드", "해도", "황금 보물창고", "네온 시티", "실버 플레이트", "브론즈 플레이트", "초록 펠트", "파랑 펠트", "보라 펠트", "빨강 펠트", "모래 펠트", "네이비 벨벳", "크리스마스", "오크 나무", "월넛 나무", "갈색 가죽", "검정 가죽"];

test.beforeEach(async ({ page }) => {
  test.setTimeout(150000);
  const calls: string[] = [];
  await page.route(/workers\.dev|\/api\//, (route) => { calls.push(route.request().url()); return route.abort(); });
  (page as unknown as { calls: string[] }).calls = calls;
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
});

test("연구실은 켜기 전에는 아무것도 그리지 않고, 켜면 모든 보드판이 오류 없이 그려진다", async ({ page }) => {
  await page.goto("?lab=1#cosmetics-lab");
  await expect(page.getByTestId("ngx-lab-idle")).toBeVisible({ timeout: 40000 });
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await expect(lab).toBeVisible();
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  await tap(lab.getByRole("button", { name: "Lv.1", exact: true }));
  for (const board of BOARDS) {
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("ngx-error")).toHaveCount(0);
  }
  // Lv.3 with synthetic dice events: the layer takes them (it must not throw) and stays up
  await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
  for (const board of BOARDS) {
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
  // the measurements are shown here (lab only) and the comparison view has its divider
  await expect(page.getByTestId("ngx-metrics")).toBeVisible();
  await expect(page.getByTestId("ngx-renderer")).not.toHaveText("");
  await tap(lab.getByRole("button", { name: "나란히 비교" }));
  await expect(page.locator("[data-testid=ngx-wipe] input")).toBeVisible();
  await tap(lab.getByRole("button", { name: "기존 Canvas2D" }));
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
  expect((page as unknown as { calls: string[] }).calls.filter((u) => /economy|draw|wallet|shop/.test(u))).toEqual([]);
});

test("WebGL2를 쓸 수 없으면 기존 Canvas2D 보드판으로 남고 안내가 보인다", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    // only the next-generation probe and layer ask for webgl2 + float targets; refusing webgl2 everywhere also sends the dice table to its 2.5D fallback
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...a: unknown[]) {
      if (type === "webgl2") return null;
      return (orig as (...x: unknown[]) => unknown).call(this, type, ...a);
    } as typeof orig;
  });
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  await expect(page.getByTestId("ngx-fallback")).toBeVisible({ timeout: 40000 });
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
  await expect(page.getByTestId("ngx-lab").getByRole("button", { name: "차세대 WebGL2" })).toBeDisabled();
});

/**
 * ART-NEXT-2 level rule: Lv.1 is a still world, Lv.2 is the same world moving, Lv.3 the same world reacting. Technical form: at Lv.1 the frame does not
 * change over time, and the Lv.2 frame keeps the Lv.1 composition (compared coarsely, so only the large-scale picture counts, not the motion in the detail).
 */
test("Lv.1은 멈춘 화면이고 Lv.2·Lv.3은 같은 배경을 유지한다", async ({ page }, info) => {
  // the level rule does not depend on the viewport: one project is enough, and software GL frames are expensive
  test.skip(info.project.name !== "desktop", "viewport-independent");
  test.setTimeout(240000);
  const sharp = (await import("sharp")).default;
  const coarse = async () => {
    const buf = await page.locator(".ngx-stage canvas.nextgfx-canvas").first().screenshot();
    return sharp(buf).resize(16, 16, { fit: "fill", kernel: "cubic" }).removeAlpha().raw().toBuffer();
  };
  const diff = (a: Buffer, b: Buffer) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await expect(lab).toBeVisible();
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  const report: string[] = [];
  for (const board of BOARDS) {
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
    await tap(lab.getByRole("button", { name: "Lv.1", exact: true }));
    await page.waitForTimeout(500);
    const a = await coarse();
    await page.waitForTimeout(400);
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
    report.push(`${board}: still ${still.toFixed(1)}, lv2 ${lv2.toFixed(1)}, lv3 ${lv3.toFixed(1)}`);
    expect(still, `${board} Lv.1 must not move (${still})`).toBeLessThan(1);
    expect(lv2, `${board} Lv.2 must keep the Lv.1 composition (${lv2})`).toBeLessThan(12);
    expect(lv3, `${board} Lv.3 must keep the Lv.1 composition (${lv3})`).toBeLessThan(12);
  }
  console.log(report.join("\n"));
});
