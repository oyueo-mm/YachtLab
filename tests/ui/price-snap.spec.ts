import { expect, test, type Page, type Route } from "@playwright/test";
import { DEFAULT_LOADOUT, itemById, priceOf, publicLook } from "../../src/economy/live/catalog";
import { SLOTS } from "../../src/economy/live/config";
import { DRAW_COST, drawOdds } from "../../src/economy/live/draw";
import { buildPriceSheet } from "../../src/economy/live/price-sheet";

/**
 * PRICE-SNAP (D-242): the page shows and quotes the prices in the server's snapshot, not its own bundle.
 * The mock server sells 민트 for 777 coins (bundle: priceOf), the next emote slot for 1,111 coins and a draw
 * for 260 coins; the buttons, the confirmation and the request quote all carry those numbers.
 */
/** the Worker reports its own clock; the standard pool's odds version depends on it (Christmas items join the pool during the season, GACHA-POOL-2) */
const serverNow = () => Date.now();
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);
const MINT = 777, SLOT = 1111, DRAW = 260;

function sheet() {
  const s = structuredClone(buildPriceSheet());
  s.items["dice.mint"] = { c: MINT };
  s.slots.prices = s.slots.prices.map((p, i) => (i === 0 ? { coins: SLOT, gems: p.gems } : p));
  s.draw.cost = DRAW;
  return s;
}

async function server(page: Page, initial: unknown, inventory: { id: string; level: number; via: string; at: number }[] = []) {
  let prices = initial;
  const requests: Record<string, unknown>[] = [];
  const snap = {
    config: "M3i-W30@1",
    wallet: { coins: 5000, gems: 300 },
    inventory,
    slots: { emote: SLOTS.emote.base, chat: SLOTS.chat.base },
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
  const current = () => ({ ...snap, ...(prices ? { prices } : {}) });
  const headers = { "access-control-allow-origin": "*" };
  await page.route(SERVER + "/**", async (route: Route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...headers, "access-control-allow-headers": "content-type, authorization" } });
    const path = new URL(req.url()).pathname;
    const body = req.method() === "POST" ? JSON.parse(req.postData() ?? "{}") : null;
    if (body) requests.push({ path, ...body });
    if (path === "/api/me/economy" || path === "/api/me/loadout") return route.fulfill({ headers, json: { snapshot: current() } });
    if (path === "/api/me/shop/buy" || path === "/api/me/shop/upgrade") return route.fulfill({ status: 409, headers, json: { error: { code: "PRICE_CHANGED", message: "가격이 바뀌었어요." } } });
    if (path === "/api/me/shop/draw") {
      if (body) return route.fulfill({ status: 409, headers, json: { error: { code: "PRICE_CHANGED", message: "가격이 바뀌었어요." } } });
      return route.fulfill({ headers, json: { snapshot: current(), draw: { now: serverNow(), remaining: 3, history: [], odds: { standard: drawOdds("standard", undefined, { now: serverNow() }).version } } } });
    }
    return route.fulfill({ status: 404, headers, json: { error: { code: "NOT_FOUND", message: "없음" } } });
  });
  await page.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), SESSION);
  return Object.assign(requests, { setPrices: (p: unknown) => { prices = p; } });
}

test("상점·슬롯·뽑기는 서버 snapshot 가격표를 표시하고 그 값으로 견적을 보낸다", async ({ page }) => {
  const requests = await server(page, sheet());
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#shop`);
  const mint = itemById("dice.mint")!;
  expect(priceOf(mint, "coins")).not.toBe(MINT);
  await page.locator('[role="tablist"]').filter({ hasText: "주사위" }).first().getByRole("tab", { name: /^주사위/ }).click();
  await expect(page.locator('[data-item="dice.mint"]')).toContainText("777");
  await page.getByRole("button", { name: "민트 자세히", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "민트 상세" });
  await expect(dialog.getByRole("button", { name: /으로 구매$/ })).toHaveCount(1); // the server sells it for coins only
  await dialog.getByRole("button", { name: "민트 코인 777으로 구매" }).click();
  await page.getByRole("button", { name: "구매", exact: true }).click();
  await expect.poll(() => requests.find((r) => r.path === "/api/me/shop/buy")).toMatchObject({ itemId: "dice.mint", currency: "coins", expectedPrice: MINT });
  await page.keyboard.press("Escape");

  const slotRow = page.locator(".slot-row").first();
  await expect(slotRow).toContainText("1,111");
  await page.getByRole("button", { name: "이모티콘 슬롯 코인 구매" }).click();
  await expect.poll(() => requests.find((r) => r.path === "/api/me/shop/slot")).toMatchObject({ kind: "emote", currency: "coins", expectedPrice: SLOT });

  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  await expect(page.getByRole("button", { name: `${DRAW}코인으로 뽑기` })).toBeEnabled();
  await page.getByRole("button", { name: `${DRAW}코인으로 뽑기` }).click();
  await expect.poll(() => requests.find((r) => r.path === "/api/me/shop/draw")).toMatchObject({ pool: "standard", expectedPrice: DRAW });
});

test("가격표가 없는 이전 Worker에는 번들 가격을 표시·견적한다", async ({ page }) => {
  const requests = await server(page, null);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#shop`);
  const price = priceOf(itemById("dice.mint")!, "coins")!;
  await page.locator('[role="tablist"]').filter({ hasText: "주사위" }).first().getByRole("tab", { name: /^주사위/ }).click();
  await page.getByRole("button", { name: "민트 자세히", exact: true }).first().click();
  await page.getByRole("dialog", { name: "민트 상세" }).getByRole("button", { name: `민트 코인 ${price.toLocaleString("ko-KR")}으로 구매` }).click();
  await page.getByRole("button", { name: "구매", exact: true }).click();
  await expect.poll(() => requests.find((r) => r.path === "/api/me/shop/buy")).toMatchObject({ itemId: "dice.mint", expectedPrice: price });
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  await expect(page.getByRole("button", { name: `${DRAW_COST}코인으로 뽑기` })).toBeVisible();
});

test("확인 창이 열린 사이 새 가격표가 들어와도 확인 창에 보인 가격으로만 견적한다(인벤토리 강화)", async ({ page }) => {
  await page.clock.install();
  const first = sheet();
  first.items["dice.gold"] = { ...first.items["dice.gold"], u: [1234, 2345] };
  const requests = await server(page, first, [{ id: "dice.gold", level: 1, via: "coins", at: 1 }]);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#inventory`);
  await page.getByRole("button", { name: "황금 자세히", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "황금 상세" });
  await dialog.getByRole("button", { name: /^황금 Lv\.2 강화$/ }).click();
  const ask = page.getByRole("dialog", { name: "강화할까요?" });
  await expect(ask).toContainText("1,234");
  // Meanwhile the server moves to a new release and the page re-reads the snapshot (tab shown again).
  const newer = structuredClone(first);
  newer.items["dice.gold"] = { ...newer.items["dice.gold"], u: [5555, 6666] };
  requests.setPrices(newer);
  const reloaded = page.waitForResponse((r) => r.url().endsWith("/api/me/economy") && r.request().method() === "GET");
  await page.clock.fastForward(31_000);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await reloaded;
  await ask.getByRole("button", { name: "강화", exact: true }).click();
  await expect.poll(() => requests.find((r) => r.path === "/api/me/shop/upgrade")).toMatchObject({ itemId: "dice.gold", expectedPrice: 1234 });
});
