import { expect, test, type Page, type Route } from "@playwright/test";
import { DEFAULT_LOADOUT, publicLook } from "../../src/economy/live/catalog";

/**
 * MOBILE-SHOP (D-240~D-242): the item detail sheet on phones (portrait 320~430px) and low landscape screens.
 * - no horizontal scroll inside the sheet or the page (the collection-note case was 544px wide at 320px)
 * - Lv.1~3 sit right under the preview (beside it on a low landscape screen), the chosen level's words once below them
 * - the close button and the buy / equip / upgrade buttons stay on screen while the body scrolls
 * - touch targets are at least 44px tall
 */
const PORTRAIT = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 430, height: 932 },
];
const LANDSCAPE = [
  { width: 568, height: 320 },
  { width: 740, height: 360 },
  { width: 932, height: 430 },
];
// Items whose detail carries a collection note (the overflow case), a dice item and an emote.
const ITEMS = [
  { tab: "보드판", name: "초원" },
  { tab: "주사위", name: "황금" },
  { tab: "이모티콘", name: "신남" },
];

async function openDetail(page: Page, tab: string, name: string) {
  await page.locator('[role="tablist"]').filter({ hasText: "주사위" }).first().getByRole("tab", { name: new RegExp("^" + tab) }).click();
  await page.getByRole("button", { name: `${name} 자세히`, exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: `${name} 상세` });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function layout(page: Page) {
  return page.evaluate(() => {
    const d = document.querySelector("dialog[open]") as HTMLDialogElement;
    const box = d.getBoundingClientRect();
    const outside = [...d.querySelectorAll<HTMLElement>("*")]
      .filter((el) => el.getClientRects().length && getComputedStyle(el).position !== "fixed")
      .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1); })
      .map((el) => el.className.toString().slice(0, 40));
    return {
      sheet: { sw: d.scrollWidth, cw: d.clientWidth, left: box.left, right: box.right },
      page: { sw: document.documentElement.scrollWidth, vw: innerWidth },
      outside,
    };
  });
}

const inViewport = async (page: Page, locator: ReturnType<Page["locator"]>) => {
  const r = await locator.boundingBox();
  const v = page.viewportSize()!;
  return !!r && r.y >= 0 && r.y + r.height <= v.height + 1 && r.x >= 0 && r.x + r.width <= v.width + 1;
};

test.describe("상품 상세 모바일 레이아웃", () => {
  test.skip(({ isMobile }) => !isMobile, "phone layouts only (the mobile project)");
  for (const size of [...PORTRAIT, ...LANDSCAPE]) {
    test(`${size.width}x${size.height}: 가로 넘침 없음, Lv은 미리보기 바로 아래, 닫기·구매 버튼 상시 노출`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("#shop");
      for (const { tab, name } of ITEMS) {
        const dialog = await openDetail(page, tab, name);
        const m = await layout(page);
        expect(m.sheet.sw, `${name}: sheet scroll width`).toBeLessThanOrEqual(m.sheet.cw + 1);
        expect(m.outside, `${name}: elements outside the sheet`).toEqual([]);
        expect(m.page.sw).toBeLessThanOrEqual(m.page.vw);
        expect(m.sheet.left).toBeGreaterThanOrEqual(0);
        expect(m.sheet.right).toBeLessThanOrEqual(size.width + 1);

        // Lv. tabs: directly after the preview, before the moment buttons; one description panel.
        const tabs = dialog.getByRole("tablist", { name: "강화 단계 비교" });
        await expect(tabs.getByRole("tab")).toHaveCount(3);
        const preview = dialog.locator(".item-stage > :first-child");
        const tabsBox = (await tabs.boundingBox())!;
        const previewBox = (await preview.boundingBox())!;
        if (size.width > size.height) {
          // SHOP-UX-2: low landscape puts the levels right beside the (tall) preview, not under a short one.
          expect(tabsBox.x, `${name}: levels beside the preview`).toBeGreaterThanOrEqual(previewBox.x + previewBox.width - 1);
          expect(tabsBox.y, `${name}: levels at the preview's top`).toBeLessThan(previewBox.y + previewBox.height / 2);
          expect(previewBox.height, `${name}: preview height`).toBeGreaterThanOrEqual(size.height * 0.55);
        } else {
          expect(tabsBox.y).toBeGreaterThanOrEqual(previewBox.y + previewBox.height - 1);
          expect(tabsBox.y - (previewBox.y + previewBox.height)).toBeLessThan(16);
        }
        const moments = dialog.locator(".item-stage .stage-actions").first();
        expect((await moments.boundingBox())!.y).toBeGreaterThan(tabsBox.y);
        await expect(dialog.getByRole("tabpanel")).toHaveCount(1);
        await dialog.getByRole("tab", { name: /^Lv\.2/ }).click();
        await expect(dialog.getByRole("tab", { name: /^Lv\.2/ })).toHaveAttribute("aria-selected", "true");

        // Touch targets (the dice in the tray keep the game's size and scale with the board).
        const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("dialog[open] button")]
          .filter((b) => b.getClientRects().length && !(b.getAttribute("aria-label") ?? "").startsWith("주사위 "))
          .map((b) => [b.getAttribute("aria-label") ?? b.textContent, Math.round(b.getBoundingClientRect().height)] as const)
          .filter(([, h]) => h < 44));
        expect(small, `${name}: buttons under 44px`).toEqual([]);

        // Scroll the sheet to the end: the close button and the purchase buttons are still on screen.
        await page.evaluate(() => { const d = document.querySelector("dialog[open]")!; d.scrollTop = d.scrollHeight; });
        const close = dialog.getByRole("button", { name: "닫기" });
        expect(await inViewport(page, close), `${name}: close at bottom`).toBe(true);
        // The action footer (buy buttons, or the sale state for an item not on sale yet).
        const actions = dialog.locator(".item-detail-actions");
        expect(await inViewport(page, actions), `${name}: actions at bottom`).toBe(true);
        await page.evaluate(() => { document.querySelector("dialog[open]")!.scrollTop = 0; });
        expect(await inViewport(page, actions), `${name}: actions at top`).toBe(true);
        const buy = dialog.getByRole("button", { name: /으로 구매$/ });
        for (const b of await buy.all()) expect(await inViewport(page, b), `${name}: buy button`).toBe(true);
        await close.click();
        await expect(dialog).toHaveCount(0);
      }
    });
  }

  test("화면을 돌려도 열린 상세와 선택한 Lv.이 유지된다", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("#shop");
    const dialog = await openDetail(page, "주사위", "황금");
    await dialog.getByRole("tab", { name: /^Lv\.3/ }).click();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("tab", { name: /^Lv\.3/ })).toHaveAttribute("aria-selected", "true");
    const m = await layout(page);
    expect(m.sheet.sw).toBeLessThanOrEqual(m.sheet.cw + 1);
    expect(m.outside).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(dialog.getByRole("tab", { name: /^Lv\.3/ })).toHaveAttribute("aria-selected", "true");
  });
});

/* ---------- inventory: the member detail (equip, show level, upgrade) ---------- */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);
async function member(page: Page) {
  const snap = {
    config: "M3i-W30@1",
    wallet: { coins: 50000, gems: 3000 },
    inventory: [
      { id: "board.meadow", level: 1, via: "coins", at: 1 },
      { id: "dice.gold", level: 2, via: "coins", at: 1 },
    ],
    slots: { emote: 4, chat: 6 },
    loadout: { ...DEFAULT_LOADOUT },
    look: publicLook(DEFAULT_LOADOUT, new Map()),
    state: {
      day: 1, week: 1, rerolls: 0, rewarded: 0, streak: 1, dailyAll: false, weeklyAll: false,
      daily: [{ id: "d.play3", progress: 0, done: false }, { id: "d.win1", progress: 0, done: false }, { id: "d.yacht1", progress: 0, done: false }],
      weekly: [{ id: "w.play15", progress: 0, done: false }, { id: "w.win7", progress: 0, done: false }, { id: "w.yacht4", progress: 0, done: false }],
      counters: { match: 0, win: 0, yacht: 0, best: 0 }, achievements: [],
    },
    ledger: [],
  };
  await page.route(SERVER + "/**", (route: Route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" } });
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/economy" || path === "/api/me/loadout")
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ snapshot: snap }) });
    return route.fulfill({ status: 404, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ error: { code: "NOT_FOUND", message: "없음" } }) });
  });
  await page.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), SESSION);
}

test("인벤토리 상세(320px·가로 568px): 장착·단계 표시·강화 버튼이 화면 안에 있고 넘치지 않는다", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layouts only");
  await member(page);
  for (const size of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
    await page.setViewportSize(size);
    await page.goto(`?online-server=${encodeURIComponent(SERVER)}#inventory`);
    const card = page.getByRole("button", { name: "황금 자세히", exact: true }).first();
    await card.click();
    const dialog = page.getByRole("dialog", { name: "황금 상세" });
    await expect(dialog).toBeVisible();
    const m = await layout(page);
    expect(m.sheet.sw).toBeLessThanOrEqual(m.sheet.cw + 1);
    expect(m.outside).toEqual([]);
    await page.evaluate(() => { const d = document.querySelector("dialog[open]")!; d.scrollTop = d.scrollHeight; });
    for (const name of [/^장착/, /^황금 Lv\.3 강화$/]) {
      const b = dialog.getByRole("button", { name }).first();
      await expect(b).toBeVisible();
      expect(await inViewport(page, b), String(name)).toBe(true);
    }
    expect(await inViewport(page, dialog.getByRole("button", { name: "닫기" }))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});
