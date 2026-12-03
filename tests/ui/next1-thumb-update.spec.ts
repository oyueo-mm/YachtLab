import { expect, test, type Page } from "@playwright/test";

/**
 * NEXT-1 1-C / 1-H (2026-11-28).
 *  - Emote thumbnails are still pictures visible without hover (they used to sit paused on a transparent
 *    first frame); hovering a card plays the motion.
 *  - The "new version" notice floats: the home layout keeps the same positions and widths with or without it.
 */
test.use({ contextOptions: { reducedMotion: "no-preference" } });

async function emoteTab(page: Page) {
  await page.goto("#shop");
  const skip = page.getByRole("button", { name: "건너뛰기" });
  if (await skip.count()) await skip.first().click();
  await page.getByRole("button", { name: /^이모티콘/ }).first().click();
  await expect(page.locator(".item-card .item-thumb.cat-emote .emote-glyph").first()).toBeVisible();
}

test("이모티콘 상품 썸네일: 호버 없이 정적 이미지가 보이고, 호버는 움직임만 재생", async ({ page, isMobile }) => {
  await emoteTab(page);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(600);
  const glyphs = await page.$$eval(".item-card .item-thumb.cat-emote .emote-glyph", (els) =>
    els.filter((e) => e.getBoundingClientRect().top < innerHeight).map((e) => ({ opacity: Number(getComputedStyle(e).opacity), anim: getComputedStyle(e).animationName, text: e.textContent, art: !!e.querySelector("svg") })),
  );
  expect(glyphs.length).toBeGreaterThan(3);
  for (const g of glyphs) {
    // Emoji glyphs carry text; the YachtDiceLab die-character art carries an inline SVG instead.
    expect((g.text?.trim().length ?? 0) > 0 || g.art).toBe(true);
    expect(g.opacity).toBe(1);
    expect(g.anim).toBe("none");
  }
  // No particle canvases in the grid (Lv.3 bursts only run in the detail preview).
  await expect(page.locator(".item-card .emote-fx-canvas")).toHaveCount(0);
  if (!isMobile) {
    // Lv.1 art emotes stay still on purpose (motion is Lv.2+), so hover the first card that has motion.
    const card = page.locator(".item-card .item-card-button:has(.emote-glyph[data-anim], .emote-glyph:not(:has(svg)))").first();
    // 다이 캐릭터 그림은 CSS 모션이 없고 자체 재생기를 쓰므로, 그런 카드가 없으면 이 확인은 건너뛴다(DIE-EMOTE-UNIFY-1).
    if ((await card.count()) === 0) return;
    await card.hover();
    await expect.poll(() => card.locator(".emote-glyph").evaluate((e) => getComputedStyle(e).animationName)).not.toBe("none");
  }
});

async function homeBoxes(page: Page) {
  return page.$$eval("main.page-home > *:not(.update-notice), main.page-home section, main.page-home .card", (els) =>
    els.slice(0, 30).map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top + scrollY), Math.round(r.width)]; }),
  );
}

test("업데이트 알림: 플로팅으로 떠서 홈 레이아웃을 밀지 않고, 강제 새로고침 없이 닫을 수 있음", async ({ page }) => {
  let build = "";
  await page.route("**/version.json*", async (route) => {
    const res = await route.fetch();
    const own = (await res.json()).build as string;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ build: build || own }) });
  });
  await page.goto("./");
  await expect(page.locator("main.page-home")).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator(".update-notice")).toHaveCount(0);
  const before = await homeBoxes(page);

  build = "newer-build";
  await page.addInitScript(() => { (window as unknown as { __loads: number }).__loads = 1; });
  await page.reload();
  const notice = page.locator(".update-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("새 버전이 나왔어요");
  expect(await notice.evaluate((e) => getComputedStyle(e).position)).toBe("fixed");
  // The notice is not inside the page flow and the home layout is unchanged.
  expect(await notice.evaluate((e) => !!e.closest("main"))).toBe(false);
  await page.waitForTimeout(300);
  expect(await homeBoxes(page)).toEqual(before);
  // Fully on screen (safe margins) and no horizontal overflow.
  const box = (await notice.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(8);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width - 8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // 나중에: hidden for this tab, no reload happened.
  await page.evaluate(() => { (window as unknown as { __mark: number }).__mark = 7; });
  await notice.getByRole("button", { name: "나중에" }).click();
  await expect(notice).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBe(7);
  expect(await homeBoxes(page)).toEqual(before);
});
