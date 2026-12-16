import { expect, test } from "@playwright/test";
import { pickDetail, withMotion } from "./helpers";

/** SHOP-UX-1 (D-1441): every category is visible without a sideways scroll, and the showcase fits every phone size. */
const PORTRAIT = [[320, 568], [360, 640], [390, 844], [412, 915], [768, 1024]] as const;
const LANDSCAPE = [[568, 320], [667, 375], [740, 360], [844, 390], [915, 412]] as const;

for (const [w, h] of [...PORTRAIT, ...LANDSCAPE]) {
  test(`상점 카테고리·쇼케이스 ${w}x${h}: 카테고리가 모두 보이고 가로 넘침·잘림 없음`, async ({ page }) => {
    await withMotion(page);
    await page.setViewportSize({ width: w, height: h });
    await page.route(/workers\.dev|\/api\//, (route) => route.abort());
    await page.goto("#shop");
    const tabs = page.locator(".shop-side [role=tab]");
    await expect(tabs).toHaveCount(10);
    const boxes = await tabs.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, r: r.right, w: r.width, h: r.height }; }));
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(-1);
      expect(b.r).toBeLessThanOrEqual(w + 1);
      expect(b.h).toBeGreaterThanOrEqual(44);
      expect(b.w).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    // category change keeps the shop usable: pick one, the list shows its heading
    await page.locator(".shop-side").getByRole("tab", { name: /^보드판/ }).click();
    await expect(page.getByRole("heading", { name: /^보드판/ }).first()).toBeVisible();
    await page.locator(".shop-side").getByRole("tab", { name: /^둘러보기/ }).click();

    // showcase
    await pickDetail(page, "테마 컬렉션", "번개 컬렉션");
    await page.locator('[data-item="board.storm"] .item-card-button').click();
    const detail = page.getByRole("dialog", { name: /상세/ });
    await detail.getByRole("button", { name: "크게 체험하기" }).click();
    const exp = page.getByRole("dialog", { name: /크게 체험/ });
    await expect(exp).toBeVisible();
    await expect(page.locator(".fx-preview")).toHaveCount(1);
    const stage = await exp.locator(".fx-preview").boundingBox();
    expect(stage!.height).toBeGreaterThan(h * 0.4);
    const bar = await exp.getByRole("navigation", { name: "장면 타임라인" }).locator("button").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, r: r.right, h: r.height }; }));
    for (const b of bar) { expect(b.x).toBeGreaterThanOrEqual(-1); expect(b.r).toBeLessThanOrEqual(w + 1); }
    expect(await exp.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    // 상세 mode: manual controls exist and stay inside the screen
    await exp.getByRole("button", { name: "상세", exact: true }).click();
    const roll = exp.getByRole("button", { name: "굴리기", exact: true });
    await roll.scrollIntoViewIfNeeded();
    const rb = await roll.boundingBox();
    expect(rb!.x + rb!.width).toBeLessThanOrEqual(w + 1);
    expect(await exp.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await exp.getByRole("button", { name: "닫기" }).click();
    await expect(exp).toHaveCount(0);
  });
}

test("휴대폰 세로: 스크롤하면 카테고리 전환 바가 따라오고 같은 그리드를 연다", async ({ page }) => {
  await withMotion(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.goto("#shop");
  await expect(page.locator(".shop-side [role=tab]")).toHaveCount(10);
  await page.evaluate(() => window.scrollTo(0, 1400));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(900);
  const dock = page.getByRole("button", { name: /카테고리 바꾸기/ });
  await expect(dock).toBeVisible();
  await dock.click();
  await page.locator(".cat-dock").getByRole("tab", { name: /^보드판/ }).click();
  await expect(page.getByRole("heading", { name: /^보드판/ }).first()).toBeVisible();
  await expect(page.locator(".cat-dock .cat-nav")).toHaveCount(0);
});

test("검색·카테고리·정렬은 상세를 열었다 닫아도, 다른 화면에 다녀와도 그대로 남는다", async ({ page }) => {
  await withMotion(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.goto("#shop");
  await page.locator(".shop-side").getByRole("tab", { name: /^보드판/ }).click();
  const search = page.getByRole("searchbox", { name: /상품 이름/ });
  await search.fill("번개");
  const summary = page.locator(".shop-result-summary");
  await expect(summary).toBeVisible();
  const before = await summary.innerText();
  await page.locator(".item-card-button").first().click();
  const detail = page.getByRole("dialog", { name: /상세/ });
  await expect(detail).toBeVisible();
  await detail.getByRole("button", { name: /^닫기/ }).first().click();
  await expect(detail).toHaveCount(0);
  await expect(search).toHaveValue("번개");
  await expect(page.getByRole("heading", { name: /^보드판/ }).first()).toBeVisible();
  expect(await summary.innerText()).toBe(before);
  // another screen and back: the shop stays mounted with the same query
  await page.goto("#inventory");
  await page.goto("#shop");
  await expect(page.getByRole("searchbox", { name: /상품 이름/ })).toHaveValue("번개");
});

for (const [w, h] of [[667, 375], [740, 360], [844, 390], [915, 412]] as const) {
  test(`가로 상세 ${w}x${h}: 구매 영역이 단계·함께 보기·연출 조작을 가리지 않고, 조작은 자기 영역에서 스크롤`, async ({ page }) => {
    await withMotion(page);
    await page.setViewportSize({ width: w, height: h });
    await page.route(/workers\.dev|\/api\//, (route) => route.abort());
    await page.goto("#shop");
    await page.locator(".shop-side").getByRole("tab", { name: /^보드판/ }).click();
    await page.getByRole("button", { name: "심해 자세히", exact: true }).click();
    const detail = page.getByRole("dialog", { name: /상세/ });
    await expect(detail.getByRole("button", { name: /구매/ }).first()).toBeVisible();
    const r = await detail.evaluate((el) => {
      const box = (s: string) => { const b = el.querySelector(s)!.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; };
      const controls = el.querySelector(".stage-controls") as HTMLElement;
      return { controls: box(".stage-controls"), actions: box(".item-detail-actions"), levels: box(".level-tabs"), scroll: getComputedStyle(controls).overflowY, dlgScroll: (el as HTMLElement).scrollHeight - (el as HTMLElement).clientHeight, vh: window.innerHeight };
    });
    expect(r.controls.bottom, "조작 영역은 구매 영역 위에서 끝남").toBeLessThanOrEqual(r.actions.top + 1);
    expect(r.actions.bottom, "구매 영역은 화면 안").toBeLessThanOrEqual(r.vh);
    expect(r.levels.top, "단계 선택은 처음부터 보임").toBeGreaterThanOrEqual(0);
    expect(r.scroll).toBe("auto");
    expect(r.dlgScroll, "대화상자 전체는 스크롤하지 않음").toBeLessThanOrEqual(1);
  });
}
