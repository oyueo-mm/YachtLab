import { expect, test, type Page, type Route } from "@playwright/test";
import { DEFAULT_LOADOUT, publicLook } from "../../src/economy/live/catalog";

/**
 * SHOP-PC-1 (D-1125): the PC item detail puts the big preview on the left and Lv. tabs, show buttons and
 * status on the right; nothing scrolls inside the dialog and the footer buttons stay visible.
 * SHOP_SHOTS=<dir> also writes screenshots (never in CI).
 */
const OUT = `${process.env.SHOP_SHOTS}/`;
const SIZES = [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1024, height: 768 }];
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);
test.skip(({ isMobile }) => isMobile, "PC layout only (phones: mobile-shop.spec.ts)");

async function member(page: Page, hash: string) {
  const inventory = [
    { id: "dice.thunder", level: 2, via: "coins", at: 1 }, { id: "board.storm", level: 1, via: "coins", at: 2 },
    { id: "dice.mint", level: 1, via: "coins", at: 3 }, { id: "fx.confetti", level: 3, via: "gems", at: 4 },
    { id: "bubble.gold", level: 1, via: "coins", at: 5 }, { id: "profile.crown", level: 1, via: "coins", at: 6 },
  ];
  const loadout = { ...DEFAULT_LOADOUT, dice: "dice.thunder", board: "board.storm", fx: "fx.confetti", bubble: "bubble.gold" };
  const owned = new Map(inventory.map((i) => [i.id, i.level]));
  const snap = { config: "M3i-W30@1", catalogRev: 2, serverTime: Date.parse("2026-11-28T12:00:00+09:00"), wallet: { coins: 2400, gems: 40 }, inventory, slots: { emote: 4, chat: 6 }, loadout, look: publicLook(loadout, owned),
    state: { day: 1, week: 1, rerolls: 0, rewarded: 0, streak: 0, dailyAll: false, weeklyAll: false, daily: [], weekly: [], counters: {}, achievements: [] }, ledger: [] };
  await page.route(SERVER + "/**", (route: Route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,authorization" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/economy") return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ snapshot: snap }) });
    if (path === "/api/me/shop/draw") return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ snapshot: snap, draw: { now: snap.serverTime, remaining: 5, history: [] } }) });
    return route.fulfill({ status: 404, contentType: "application/json", headers: cors, body: JSON.stringify({ error: { code: "NOT_FOUND", message: "-" } }) });
  });
  await page.addInitScript((s) => { localStorage.setItem("yachtlab.session.v1", s); localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true })); if (location.hash !== "#tour") localStorage.setItem("yachtlab.coach.v1", JSON.stringify({ shop: 1, draw: 1, inventory: 1 })); }, SESSION);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#${hash}`);
  await page.waitForTimeout(1200);
}



const CASES = [
  { tab: "주사위", name: "번개", file: "dice-mythic", owned: true },
  { tab: "주사위", name: "민트", file: "dice-owned2", owned: true },
  { tab: "보드판", name: "초원", file: "board-unowned", owned: false },
  { tab: "이모티콘", name: "신남", file: "emote", owned: false },
];
for (const size of SIZES) for (const c of CASES) test(`${size.width}x${size.height} ${c.file}`, async ({ page }, info) => {
  await page.setViewportSize(size);
  await member(page, "shop");
  await page.locator('[role="tablist"]').filter({ hasText: "주사위" }).first().getByRole("tab", { name: new RegExp("^" + c.tab) }).click();
  await page.getByRole("button", { name: `${c.name} 자세히`, exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: `${c.name} 상세` });
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(800);
  if (process.env.SHOP_SHOTS) await page.screenshot({ path: `${OUT}${size.width}-${c.file}.png` });
  const m = await dialog.evaluate((d) => {
    const r = (sel: string) => { const e = d.querySelector(sel) as HTMLElement | null; const b = e?.getBoundingClientRect(); return b ? { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width } : null; };
    const box = d.getBoundingClientRect();
    return { preview: r(".stage-preview"), tabs: r(".level-tabs"), actions: r(".item-detail-actions"), box: { t: box.top, b: box.bottom }, scroll: d.scrollHeight - d.clientHeight, sw: d.scrollWidth - d.clientWidth, vh: innerHeight };
  });
  expect(m.preview).not.toBeNull();
  if (m.tabs) expect(m.tabs.l).toBeGreaterThan(m.preview!.r - 1); // tabs sit right of the preview
  expect(m.preview!.w).toBeGreaterThan(380);
  expect(m.scroll).toBeLessThanOrEqual(1); // no inner scroll
  expect(m.sw).toBeLessThanOrEqual(1);
  expect(m.box.b).toBeLessThanOrEqual(m.vh); // footer (buy / equip) on screen
  expect(m.actions!.b).toBeLessThanOrEqual(m.vh);
  if (c.owned === false) await expect(dialog).not.toContainText("아직 보유하지 않은");
});

test("인벤토리 PC: 저장 안내가 슬롯 열 아래로 들어가 별도 열을 차지하지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await member(page, "inventory");
  const m = await page.evaluate(() => {
    const r = (sel: string) => { const b = document.querySelector(sel)?.getBoundingClientRect(); return b ? { l: b.left, r: b.right, t: b.top, b: b.bottom } : null; };
    return { slots: r(".loadout-slots"), save: r(".loadout-save"), box: r(".loadout-preview") };
  });
  expect(m.slots && m.save && m.box).toBeTruthy();
  expect(m.save!.l).toBeGreaterThanOrEqual(m.slots!.l - 1); // under the slots, not a third column
  expect(m.save!.t).toBeGreaterThanOrEqual(m.slots!.b - 1);
  expect(m.slots!.r).toBeGreaterThan(m.box!.r - 40); // the slots reach the panel's right edge
});
