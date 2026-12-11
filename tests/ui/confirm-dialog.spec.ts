import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { DEFAULT_LOADOUT, publicLook } from "../../src/economy/live/catalog";
import { SLOTS } from "../../src/economy/live/config";
import { drawOdds } from "../../src/economy/live/draw";
import { buildPriceSheet } from "../../src/economy/live/price-sheet";

/**
 * D-329: confirmation modals (purchase, upgrade, draw) open centred in the visible area on every screen — they used
 * to open in the top-left corner (Tailwind reset removed the dialog's margin: auto) — and the purchase/upgrade
 * confirmation shows the item, levels, price and the balance afterwards. Mock server from price-snap.spec.ts.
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


async function centred(page: Page, dialog: Locator) {
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height + 0.5);
  expect(Math.abs(box.x + box.width / 2 - view.width / 2)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - view.height / 2)).toBeLessThan(2);
  for (const name of ["취소"]) await expect(dialog.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
}

for (const [w, h] of [[1180, 820], [820, 1180], [1440, 900], [390, 844], [844, 390]] as const) {
  test(`${w}x${h}: 강화·구매·뽑기 확인 창이 화면 가운데에 열리고 내용이 보인다`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const s = structuredClone(buildPriceSheet());
    s.items["dice.mint"] = { c: 777 };
    s.items["dice.gold"] = { ...s.items["dice.gold"], u: [1234, 2345] };
    const requests = await server(page, s, [{ id: "dice.gold", level: 1, via: "coins", at: 1 }]);
    await page.goto(`?online-server=${encodeURIComponent(SERVER)}#inventory`);
    await page.getByRole("button", { name: "황금 자세히", exact: true }).first().click();
    await page.getByRole("dialog", { name: "황금 상세" }).getByRole("button", { name: /^황금 Lv\.2 강화$/ }).click();
    const up = page.getByRole("dialog", { name: "강화할까요?" });
    await centred(page, up);
    await expect(up).toContainText("Lv.1 → Lv.2");
    await expect(up).toContainText("1,234");
    await expect(up).toContainText("강화 후 잔액");
    await expect(up).toContainText("3,766");
    await up.getByRole("button", { name: "취소" }).click();
    await expect(up).toBeHidden();
    expect(requests.filter((r) => r.path === "/api/me/shop/upgrade")).toHaveLength(0);

    await page.goto(`?online-server=${encodeURIComponent(SERVER)}#shop`);
    await page.getByRole("button", { name: "민트 자세히", exact: true }).first().click();
    await page.getByRole("dialog", { name: "민트 상세" }).getByRole("button", { name: "민트 코인 777으로 구매" }).click();
    const buy = page.getByRole("dialog", { name: "구매할까요?" });
    await centred(page, buy);
    await expect(buy).toContainText("구매 후 잔액");
    await expect(buy).toContainText("4,223");
    // one press sends one request, however fast the second tap comes
    await buy.getByRole("button", { name: "구매", exact: true }).dblclick();
    await expect.poll(() => requests.filter((r) => r.path === "/api/me/shop/buy").length).toBe(1);

    await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
    await page.getByRole("radio", { name: "10회" }).click();
    await page.getByRole("button", { name: /코인으로 10회/ }).click();
    await centred(page, page.getByRole("dialog", { name: "10회 뽑기를 진행할까요?" }));
  });
}
