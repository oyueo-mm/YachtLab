import { expect, test, type Page, type Route } from "@playwright/test";
import { DEFAULT_LOADOUT, publicLook } from "../../src/economy/live/catalog";
import { BEFORE_SEASONS, fixClock, pickDetail, pickOption, withMotion } from "./helpers";

/**
 * Shop / inventory / quests / achievements pages. The server is replaced by `page.route` with a small
 * in-memory account (the real server logic is covered by tests/economy-live.test.ts and the
 * wrangler end-to-end test tests/economy-worker.test.ts): this checks what the pages show and send.
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);
type Snap = Record<string, any>;
function account() {
  const snap: Snap = {
    config: "M3i-W30@1",
    wallet: { coins: 1500, gems: 30 },
    inventory: [] as { id: string; level: number; via: string; at: number }[],
    slots: { emote: 4, chat: 6 },
    loadout: { ...DEFAULT_LOADOUT },
    look: publicLook(DEFAULT_LOADOUT, new Map()),
    state: {
      day: 1, week: 1, rerolls: 0, rewarded: 2, streak: 1, dailyAll: false, weeklyAll: false,
      daily: [{ id: "d.play3", progress: 2, done: false }, { id: "d.win1", progress: 1, done: true }, { id: "d.yacht1", progress: 0, done: false }],
      weekly: [{ id: "w.play15", progress: 4, done: false }, { id: "w.win7", progress: 2, done: false }, { id: "w.yacht4", progress: 0, done: false }],
      counters: { match: 12, win: 6, yacht: 1, best: 214 }, achievements: ["a.match.10", "a.yacht.1", "s.200"],
    },
    ledger: [{ id: "q:daily:1:d.win1", at: 1, kind: "quest", coins: 20, gems: 0, coinsAfter: 1500, gemsAfter: 30, label: "일일 퀘스트 · 1승" }],
  };
  const requests: Record<string, any>[] = [];
  const handle = async (route: Route) => {
    const url = new URL(route.request().url());
    const body = route.request().postDataJSON?.() ?? null;
    if (body) requests.push({ path: url.pathname, ...body });
    const ok = () => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ snapshot: snap }) });
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" } });
    if (url.pathname === "/api/me/economy" || url.pathname === "/api/me/logout") return ok();
    if (url.pathname === "/api/me/shop/buy") {
      const price = body.itemId === "dice.mint" ? (body.currency === "coins" ? 250 : 15) : 0;
      snap.wallet = { ...snap.wallet, [body.currency]: snap.wallet[body.currency] - price };
      snap.inventory = [...snap.inventory, { id: body.itemId, level: 1, via: body.currency, at: 2 }];
      return ok();
    }
    if (url.pathname === "/api/me/shop/slot") {
      snap.slots = { ...snap.slots, [body.kind]: snap.slots[body.kind] + 1 };
      snap.wallet = { ...snap.wallet, [body.currency]: snap.wallet[body.currency] - (body.expectedPrice ?? 0) };
      return ok();
    }
    if (url.pathname === "/api/me/loadout") {
      snap.loadout = body.loadout;
      return ok();
    }
    if (url.pathname === "/api/me/quests/reroll") {
      snap.state = { ...snap.state, rerolls: 1, daily: snap.state.daily.map((q: any, i: number) => (i === body.index ? { id: "d.win2", progress: 0, done: false } : q)) };
      return ok();
    }
    return route.fulfill({ status: 404, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ error: { code: "NOT_FOUND", message: "없음" } }) });
  };
  return { snap, requests, handle };
}
async function open(page: Page, hash: string) {
  const acc = account();
  await page.route(SERVER + "/**", acc.handle);
  await page.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), SESSION);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#${hash}`);
  return acc;
}

test("상단과 사이드바에서 상품과 활동으로 이동할 수 있다", async ({ page }) => {
  await page.goto("#home");
  const top = page.getByRole("banner");
  for (const name of ["상점", "인벤토리", "프로필 메뉴"]) await expect(top.getByRole("button", { name, exact: true })).toBeVisible();
  // UI-3 (D-381): the gear moved into the profile menu; 보관함 shows only when the server has something for it
  await expect(top.getByRole("button", { name: "설정", exact: true })).toHaveCount(0);
  await top.getByRole("button", { name: "프로필 메뉴" }).click();
  await expect(top.locator(".top-profile-panel").getByRole("button", { name: "설정", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await top.getByRole("button", { name: "상점" }).click();
  await expect(page).toHaveURL(/#shop$/);
  await top.getByRole("button", { name: "인벤토리" }).click();
  await expect(page).toHaveURL(/#inventory$/);
  await page.getByRole("button", { name: "메뉴", exact: true }).click();
  const menu = page.getByRole("navigation", { name: "주요 메뉴" });
  for (const name of ["게임", "활동", "상점"]) await expect(menu.getByRole("region", { name })).toBeVisible();
  // 게임 2 + 활동 3 + 상점 2 (MOBILE-S21-1 D-861: the header shortcuts a narrow phone folds away). The 앱 group (앱 설치) appears only where installing is possible (MOBILE-PWA, D-246).
  await expect(menu.getByRole("region", { name: "게임" }).getByRole("button")).toHaveCount(2);
  await expect(menu.getByRole("region", { name: "활동" }).getByRole("button")).toHaveCount(3);
  await expect(menu.getByRole("region", { name: "상점" }).getByRole("button")).toHaveCount(2);
  await expect(menu.getByRole("button")).toHaveCount(await menu.getByRole("region", { name: "앱" }).count() ? 8 : 7);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("비회원도 상점을 둘러보고 미리보기하며, 구매를 누를 때만 로그인 팝업이 열린다(가짜 잔액·요청 없음)", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", (r) => r.method() !== "GET" && r.method() !== "OPTIONS" && r.url().startsWith(SERVER) && writes.push(r.url()));
  await page.route(SERVER + "/api/auth/config", (route) => route.fulfill({ json: { google: true }, headers: { "access-control-allow-origin": "*" } }));
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#shop`);
  await expect(page.getByTestId("coins")).toHaveCount(0);
  await expect(page.getByText("구매·뽑기·강화·장착은 로그인 후 이용할 수 있어요.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const dice = page.getByRole("region", { name: "주사위" });
  await expect(dice.locator(".item-card").first()).toBeVisible();
  await page.getByRole("tab", { name: /^주사위/ }).click();
  const card = page.getByRole("list", { name: "주사위 상품" }).locator(".item-card").filter({ has: page.locator(".item-card-price") }).first();
  await card.getByRole("button", { name: /자세히/ }).click();
  const detail = page.locator("dialog.item-detail");
  await expect(detail).toBeVisible();
  await detail.getByRole("button", { name: /구매/ }).first().click();
  const prompt = page.getByRole("dialog", { name: /로그인이 필요해요/ });
  await expect(prompt).toBeVisible();
  await expect(prompt.getByRole("button", { name: "Google로 로그인" })).toBeVisible();
  await prompt.getByRole("button", { name: "계속 둘러보기" }).click();
  await expect(prompt).toHaveCount(0);
  await expect(detail).toBeVisible();
  expect(writes).toEqual([]);
});

test("상점: 가로 상품 목록·상품군 탭·등급/가격 필터·업적 전용 표시, 상세에서 미리보기 후 확인을 거쳐 구매(요청 ID)", async ({ page }) => {
  await fixClock(page, BEFORE_SEASONS); // counts the launch catalog: the Christmas season (12-01 KST) adds a card
  const acc = await open(page, "shop");
  await expect(page.getByTestId("coins")).toHaveText("1,500");
  await expect(page.getByRole("tab", { name: "둘러보기" })).toHaveAttribute("aria-selected", "true");
  const diceSection = page.getByRole("region", { name: "주사위" });
  const rail = diceSection.getByRole("list", { name: "주사위 상품" });
  await expect(rail.locator(".item-card")).toHaveCount(35); // 29 launch dice + 5 of the 2026-11-27 collection (shown as "판매 준비 중" on an older server) + 1 ACHIEVE-2 reward
  await diceSection.getByRole("button", { name: "주사위 다음 상품" }).click();
  await expect.poll(() => rail.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: /더 보기/ })).toHaveCount(0);
  await page.getByRole("tab", { name: /^주사위/ }).click();
  await expect(page.getByRole("tab", { name: /^주사위/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("list", { name: "주사위 상품" })).not.toHaveClass(/shop-rail/);
  await expect(page.locator(".item-card")).toHaveCount(35); // every dice design (29 + 5 collection + dice.ach.gold, an achievement reward)
  await expect(page.locator('[data-item="dice.royal"] .item-card-price .short').first()).toBeVisible(); // not affordable
  await pickOption(page, "등급", "일반");
  await expect(page.locator(".item-card")).toHaveCount(6);
  await pickDetail(page, "가격", "지금 살 수 있는 것");
  await expect(page.locator(".item-card")).toHaveCount(6);
  await pickOption(page, "등급", "전체 등급");
  await pickDetail(page, "가격", "모든 가격");
  await page.getByRole("tab", { name: /^칭호/ }).click();
  await expect(page.locator('[data-item="title.300"]')).toContainText("업적 보상");
  await page.getByRole("tab", { name: /^주사위/ }).click();
  // detail: preview first (nothing is sent), then buy with a confirmation
  const before = acc.requests.length;
  await page.getByRole("button", { name: "민트 자세히", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "민트 상세" });
  await expect(dialog.getByRole("button", { name: "굴려 보기" })).toBeVisible();
  await dialog.getByRole("button", { name: "굴려 보기" }).click();
  expect(acc.requests.length).toBe(before);
  await dialog.getByRole("button", { name: "민트 코인 250으로 구매" }).click();
  await expect(page.getByRole("dialog", { name: "구매할까요?" })).toBeVisible();
  await page.getByRole("button", { name: "구매", exact: true }).click();
  await expect(page.locator('[data-item="dice.mint"]')).toContainText("보유 중");
  await expect(page.getByTestId("coins")).toHaveText("1,250");
  await expect(page.locator(".top-wallet")).toContainText("1,250");
  expect(acc.requests.at(-1)).toMatchObject({ path: "/api/me/shop/buy", itemId: "dice.mint", currency: "coins", requestId: expect.stringMatching(/^[A-Za-z0-9_-]{8,}$/) });
  await expect(page.getByRole("button", { name: "이모티콘 슬롯 코인 구매" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("상점: 강화형 상품은 사기 전에 Lv.1~3 차이를 미리 보고, 잔액이 부족해도 미리보기는 열린다", async ({ page }) => {
  await open(page, "shop");
  await page.getByRole("tab", { name: /^주사위/ }).click();
  await page.getByRole("button", { name: "황금 자세히", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "황금 상세" });
  await expect(dialog.getByRole("tab")).toHaveCount(3);
  await dialog.getByRole("tab", { name: /^Lv\.3/ }).click();
  // The chosen level's words show once, under the Lv. tabs (MOBILE-SHOP, D-240).
  await expect(dialog.getByRole("tab", { name: /^Lv\.3/ })).toHaveAttribute("aria-selected", "true");
  await expect(dialog.getByRole("tabpanel")).toContainText("황금빛 파동");
  await expect(dialog.getByText("재화가 부족해요.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: /^닉네임 효과/ }).click();
  await page.getByRole("button", { name: "오로라 자세히", exact: true }).click();
  const nf = page.getByRole("dialog", { name: "오로라 상세" });
  await nf.getByRole("tab", { name: /^Lv\.2/ }).click();
  await expect(nf.locator(".profile-card-sample .player-name")).toHaveClass(/namefx-aurora fx-lv2/);
  await nf.getByRole("button", { name: "같은 등급 상품 보기" }).click();
  await expect(page.getByRole("combobox", { name: "등급" })).not.toHaveText("전체 등급");
  await expect(page.getByRole("list", { name: "닉네임 효과 상품" })).toBeVisible();
});

test("구 Worker의 보드 강화는 준비 중으로 표시하고, 기존 주사위 강화 오류는 상세 창에 표시한다", async ({ page }) => {
  const acc = await open(page, "inventory");
  acc.snap.inventory = [
    { id: "board.felt_red", level: 1, via: "coins", at: 1 },
    { id: "dice.mint", level: 1, via: "coins", at: 2 },
  ];
  await page.reload();
  const attempts: string[] = [];
  let success = false;
  await page.route(SERVER + "/api/me/shop/upgrade", async (route) => {
    const { itemId, requestId } = route.request().postDataJSON() as { itemId: string; requestId: string };
    expect(requestId).toMatch(/^[A-Za-z0-9_-]{8,}$/);
    attempts.push(itemId);
    const headers = { "access-control-allow-origin": "*" };
    if (!success) return route.fulfill({ status: 400, headers, json: { error: { code: "MAX_LEVEL", message: "서버에서 이 단계를 강화할 수 없어요." } } });
    acc.snap.inventory[1].level = 2;
    acc.snap.wallet.coins = 1350;
    return route.fulfill({ headers, json: { snapshot: acc.snap, duplicate: false } });
  });
  await page.getByRole("tab", { name: /^보드판/ }).click();
  await page.getByRole("button", { name: "레드 펠트 자세히", exact: true }).click();
  const board = page.getByRole("dialog", { name: "레드 펠트 상세" });
  await expect(board.getByText("현재 서버에서는 이 단계의 강화를 준비 중이에요.")).toBeVisible();
  await expect(board.getByRole("button", { name: "레드 펠트 Lv.2 강화" })).toHaveCount(0);
  expect(attempts).toEqual([]);
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: /^주사위/ }).click();
  await page.getByRole("button", { name: "민트 자세히", exact: true }).click();
  const dice = page.getByRole("dialog", { name: "민트 상세" });
  const tryUpgrade = async () => {
    await dice.getByRole("button", { name: "민트 Lv.2 강화" }).click();
    await page.getByRole("dialog", { name: "강화할까요?" }).getByRole("button", { name: "강화", exact: true }).click();
  };
  await tryUpgrade();
  await expect(dice.getByRole("alert")).toHaveText("서버에서 이 단계를 강화할 수 없어요.");
  await expect(dice.getByText(/보유 Lv\.1/)).toBeVisible();
  success = true;
  await tryUpgrade();
  await expect(dice.getByText(/민트 Lv\.2 강화 완료/)).toBeVisible();
  await expect(dice.getByText(/보유 Lv\.2/)).toBeVisible();
  expect(attempts).toEqual(["dice.mint", "dice.mint"]);
});

test("인벤토리(INVENTORY-SLOT-1): 이모티콘 탭에서 슬롯을 바로 늘리고, 확인 창이 전후 슬롯 수와 가격을 보여준다", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const acc = await open(page, "inventory");
  await page.getByRole("tab", { name: /^이모티콘/ }).click();
  await expect(page.getByText("장착 10/10")).toBeVisible();
  await expect(page.locator(".slot-change")).toContainText("4 → 5");
  await page.getByRole("button", { name: "이모티콘 슬롯 코인 구매" }).click();
  const dialog = page.getByRole("dialog", { name: "슬롯을 늘릴까요?" });
  await expect(dialog).toContainText("4개 → 5개");
  await expect(dialog).toContainText("구매 후 잔액");
  expect(acc.requests.some((r) => r.path === "/api/me/shop/slot")).toBe(false); // nothing sent before confirming
  await dialog.getByRole("button", { name: "취소" }).click();
  await page.getByRole("button", { name: "이모티콘 슬롯 코인 구매" }).click();
  await dialog.getByRole("button", { name: "슬롯 늘리기" }).click();
  await expect(page.getByText("장착 10/11")).toBeVisible();
  expect(acc.requests.filter((r) => r.path === "/api/me/shop/slot")).toHaveLength(1);
  expect(acc.requests.at(-1)).toMatchObject({ path: "/api/me/shop/slot", kind: "emote", currency: "coins", expectedPrice: expect.any(Number), configVersion: "M3i-W30@1" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("인벤토리: 장착 이모티콘 순서를 끌어서(키보드 포함) 바꾸면 자동 저장된다", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "키보드 조작");
  const acc = await open(page, "inventory");
  await page.getByRole("tab", { name: /^이모티콘/ }).click();
  const order = page.getByRole("list", { name: "빠른 반응 순서" });
  // the mixed order is emote, line, emote, line …: the 3rd entry is the second emote (🎉); two steps up puts it first
  const grip = order.locator("li").nth(2).getByRole("button", { name: /순서 끌어서 바꾸기/ });
  await grip.focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(200);
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(300);
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(300);
  await page.keyboard.press("Space");
  await expect(page.locator(".loadout-save")).toContainText("저장됨");
  await expect.poll(() => acc.requests.at(-1)?.loadout?.emotes).toEqual(["emote.party", "emote.smile", "emote.clap", "emote.thumbs_up"]);
  expect(acc.requests.at(-1)).toMatchObject({ path: "/api/me/loadout" });
});

test("인벤토리: 장착 미리보기·상품군 탭·기본 이모티콘 4·채팅 6, 순서 변경은 자동 저장 (저장 버튼 없음)", async ({ page }) => {
  const acc = await open(page, "inventory");
  await expect(page.getByRole("region", { name: "장착 미리보기" }).or(page.locator(".loadout-preview"))).toBeVisible();
  await page.getByRole("tab", { name: /^이모티콘/ }).click();
  await expect(page.getByText("장착 10/10")).toBeVisible();
  const order = page.getByRole("list", { name: "빠른 반응 순서" });
  await expect(order.locator("li")).toHaveCount(10);
  await expect(page.getByRole("button", { name: "장착 저장" })).toHaveCount(0);
  await order.locator("li").nth(2).getByRole("button", { name: /앞으로$/ }).click();
  await order.locator("li").nth(1).getByRole("button", { name: /앞으로$/ }).click();
  await expect(page.locator(".loadout-save")).toContainText("저장됨");
  await expect.poll(() => acc.requests.at(-1)?.loadout?.emotes).toEqual(["emote.party", "emote.smile", "emote.clap", "emote.thumbs_up"]);
  expect(acc.requests.at(-1)).toMatchObject({ path: "/api/me/loadout" });
  const tabs = page.getByRole("tablist", { name: "상품 관리" });
  await tabs.getByRole("tab", { name: "상품" }).click();
  await tabs.getByRole("tab", { name: "인벤토리" }).click();
  await expect(order.locator("li").first()).toContainText("🎉");
  await page.getByRole("tab", { name: /^채팅/ }).click();
  await expect(page.getByText("장착 10/10")).toBeVisible();
  // a reload shows what the server kept — no success popup was ever shown
  await page.reload();
  await page.getByRole("tab", { name: /^이모티콘/ }).click();
  await expect(page.getByRole("list", { name: "빠른 반응 순서" }).locator("li").first()).toContainText("🎉");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("인벤토리 자동 저장: 빠르게 여러 번 바꿔도 마지막 선택만 순서대로 저장, 실패하면 서버 상태로 되돌리고 다시 시도", async ({ page }) => {
  const acc = await open(page, "inventory");
  await page.getByRole("tab", { name: /^채팅/ }).click();
  await expect(page.getByText("장착 10/10")).toBeVisible();
  const lines = ["화이팅!", "대단해요!", "감사합니다!"];
  for (const line of lines) await page.getByRole("button", { name: `${line} 해제` }).click();
  await expect(page.getByText("장착 7/10")).toBeVisible();
  await expect(page.locator(".loadout-save")).toContainText("저장됨");
  const saves = acc.requests.filter((r) => r.path === "/api/me/loadout");
  // coalesced: fewer requests than taps, and the last one is the final choice
  expect(saves.length).toBeLessThanOrEqual(lines.length);
  expect(acc.snap.loadout.chats).toHaveLength(3);
  expect(saves.at(-1)!.loadout.chats).toEqual(acc.snap.loadout.chats);
  // the server refuses the next change: the page goes back to what the server holds and says so
  let refuse = true;
  await page.route(SERVER + "/api/me/loadout", (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    if (!refuse) return route.fallback();
    return route.fulfill({ status: 409, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ error: { code: "NOT_OWNED", message: "보유하지 않은 아이템이에요." } }) });
  });
  const equipped = page.getByRole("button", { name: /해제$/ });
  const name = (await equipped.first().getAttribute("aria-label"))!.replace(/ 해제$/, "");
  await equipped.first().click();
  await expect(page.locator(".inventory-page").getByRole("alert")).toContainText("마지막으로 저장된 장착으로 되돌렸어요");
  await expect(page.locator(".loadout-save")).toContainText("저장하지 못했어요");
  await expect(page.getByText("장착 7/10")).toBeVisible();
  await expect(page.getByRole("button", { name: `${name} 해제` })).toBeVisible();
  refuse = false;
  await page.locator(".loadout-save").getByRole("button", { name: "다시 시도" }).click();
  await expect(page.locator(".loadout-save")).toContainText("저장됨");
  await expect(page.getByText("장착 6/10")).toBeVisible();
  await expect(page.locator(".inventory-page").getByRole("alert")).toHaveCount(0);
});

test("인벤토리 자동 저장: 늦게 도착한 이전 조회 응답이 방금 저장한 장착을 되돌리지 않는다 (검증 M-1)", async ({ page }) => {
  const acc = await open(page, "inventory");
  await page.getByRole("tab", { name: /^채팅/ }).click();
  await expect(page.getByText("장착 10/10")).toBeVisible();
  // the first save is refused, which makes the page re-read the account; that read answers late with the old state
  let refusals = 1;
  await page.route(SERVER + "/api/me/loadout", (route) => {
    if (route.request().method() === "OPTIONS" || refusals-- <= 0) return route.fallback();
    return route.fulfill({ status: 409, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ error: { code: "CONFLICT", message: "잠시 후 다시 시도해 주세요." } }) });
  });
  let slow = 0;
  await page.route(SERVER + "/api/me/economy", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    const stale = JSON.stringify({ snapshot: JSON.parse(JSON.stringify(acc.snap)) });
    slow++;
    await new Promise((r) => setTimeout(r, 2500));
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: stale });
  });
  await page.getByRole("button", { name: "화이팅! 해제" }).click();
  await expect(page.locator(".loadout-save")).toContainText("저장하지 못했어요");
  await expect.poll(() => slow).toBe(1);
  await page.locator(".loadout-save").getByRole("button", { name: "다시 시도" }).click();
  await expect(page.locator(".loadout-save")).toContainText("저장됨");
  await expect(page.getByText("장착 9/10")).toBeVisible();
  await page.waitForTimeout(3000); // the stale read has arrived by now
  await expect(page.getByText("장착 9/10")).toBeVisible();
  await page.getByRole("button", { name: "대단해요! 해제" }).click();
  await expect(page.locator(".loadout-save")).toContainText("저장됨");
  expect(acc.snap.loadout.chats).toHaveLength(4);
});

test("퀘스트: 진행도·보상·초기화 시각·하루 1회 교체·탭 선택 상태 / 재화 내역은 퀘스트에서 빠짐 / 업적: 달성·숨김", async ({ page }) => {
  await open(page, "quests");
  const panel = page.getByRole("tabpanel", { name: "일일" });
  const card = panel.locator(".quest-card", { hasText: "경기 3회 완료" });
  await expect(card).toBeVisible();
  await expect(card.locator(".quest-count")).toHaveText("2/3");
  await expect(card.getByLabel("보상 15코인")).toBeVisible();
  await expect(card.getByRole("progressbar", { name: "경기 3회 완료 진행도" })).toHaveAttribute("aria-valuenow", "2");
  await expect(panel.locator(".quest-card.done", { hasText: "1승" }).getByText("완료")).toBeVisible();
  await expect(panel.getByText(/뒤 초기화$/)).toBeVisible();
  await expect(panel.getByText("매일 00:00(한국 시간)에 새 퀘스트로 바뀌어요.")).toBeVisible();
  await expect(panel.locator(".quest-progress")).toContainText("1 / 3 완료");
  await expect(panel.locator(".quest-bonus")).toContainText("모두 완료 보너스");
  await expect(panel.locator(".quest-bonus")).toContainText("2개 남음");
  await expect(panel.getByText("무료 교체 1회 남음")).toBeVisible();
  const tabs = page.getByRole("tablist", { name: "퀘스트 종류" });
  await expect(tabs.getByRole("tab", { name: /일일/ })).toHaveAttribute("aria-selected", "true");
  await expect(tabs.getByRole("tab", { name: /일일/ })).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(tabs.getByRole("tab", { name: /주간/ })).toHaveAttribute("aria-selected", "false");
  // the coin/gem history moved to the wallet sheet
  await expect(page.getByText("최근 재화 내역")).toHaveCount(0);
  await expect(page.getByRole("list", { name: "재화 내역" })).toHaveCount(0);
  await page.getByRole("button", { name: "요트 기록 교체" }).click();
  await expect(page.getByText("2승")).toBeVisible();
  await expect(page.getByRole("button", { name: /교체$/ })).toHaveCount(0);
  await expect(panel.getByText("무료 교체 0회 남음")).toBeVisible();
  await tabs.getByRole("tab", { name: /일일/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tabpanel", { name: "주간" })).toBeVisible();
  await expect(page.getByRole("tabpanel", { name: "주간" }).getByText("매주 월요일 00:00(한국 시간)에 새 퀘스트로 바뀌어요.")).toBeVisible();
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#achievements`);
  await expect(page.getByText("달성 3 /")).toBeVisible();
  await expect(page.getByText("???").first()).toBeVisible();
  await expect(page.getByText("300점 이상")).toHaveCount(0);
});

test("상단 코인·보석을 누르면 지갑에서 잔액·최근 내역·획득/사용 구분·전체 내역을 본다", async ({ page }) => {
  const acc = await open(page, "home");
  const at = Date.UTC(2026, 10, 29, 8, 5);
  acc.snap.ledger = Array.from({ length: 30 }, (_, i) => i % 3 === 0
    ? { id: "buy" + i, at: at - i * 60_000, kind: "purchase", coins: -300, gems: 0, coinsAfter: 1500, gemsAfter: 30, label: `구매 · 상품 ${i}` }
    : { id: "m" + i, at: at - i * 60_000, kind: "match", coins: 20, gems: i % 5 === 1 ? 2 : 0, coinsAfter: 1500, gemsAfter: 30, label: `경기 보상 ${i}` });
  const full = [...acc.snap.ledger, ...Array.from({ length: 15 }, (_, i) => ({ id: "old" + i, at: at - (40 + i) * 60_000, kind: "quest", coins: 15, gems: 0, coinsAfter: 100, gemsAfter: 0, label: `일일 퀘스트 ${i}` }))];
  const asked: string[] = [];
  await page.route(SERVER + "/api/me/economy*", (route) => {
    if (route.request().method() === "OPTIONS") return acc.handle(route);
    asked.push(new URL(route.request().url()).search);
    const ledger = new URL(route.request().url()).searchParams.get("ledger") === "200" ? full : acc.snap.ledger;
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ snapshot: { ...acc.snap, ledger } }) });
  });
  await page.reload();
  const button = page.getByRole("button", { name: /^내 지갑 열기 · 코인 1,500 · 보석 30$/ });
  await expect(button).toBeVisible();
  await button.click();
  const sheet = page.getByRole("dialog", { name: "내 지갑" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("wallet-coins")).toHaveText("1,500");
  await expect(sheet.getByTestId("wallet-gems")).toHaveText("30");
  const list = sheet.getByRole("list", { name: "최근 내역" });
  await expect(list.getByRole("listitem")).toHaveCount(10);
  await expect(list.getByRole("listitem").first()).toContainText("구매 · 상품 0");
  await expect(list.getByRole("listitem").first()).toContainText("−300");
  await expect(list.getByRole("listitem").first()).toContainText("11. 29. 17:05");
  await expect(list.getByRole("listitem").first()).toContainText("잔액 1,500코인");
  await expect(list.locator("li.earn").first()).toContainText("+20");
  await sheet.getByRole("radio", { name: "사용" }).click();
  await expect(list.locator("li.earn")).toHaveCount(0);
  await expect(list.locator("li.spend")).toHaveCount(10);
  await sheet.getByRole("radio", { name: "획득" }).click();
  await expect(list.locator("li.spend")).toHaveCount(0);
  await sheet.getByRole("radio", { name: "전체" }).click();
  await sheet.getByRole("button", { name: "전체 내역 보기" }).click();
  const all = sheet.getByRole("list", { name: "전체 내역" });
  await expect(all.getByRole("listitem")).toHaveCount(45);
  await expect(all).toContainText("일일 퀘스트 14");
  await expect(sheet.getByText("내역 45건")).toBeVisible();
  expect(asked).toContain("?ledger=200");
  expect(await sheet.evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(button).toBeFocused();
  // reading the wallet never writes
  expect(acc.requests.filter((r) => r.path !== "/api/me/economy")).toHaveLength(0);
});

test("회원 홈에서 서버가 반환한 잔액과 장착 외형을 보여 준다", async ({ page }) => {
  const acc = await open(page, "home");
  acc.snap.look = { ...acc.snap.look, nameFx: "nameFx.aurora", nameFxLv: 2, title: "title.300" };
  await page.reload();
  await expect(page.locator(".top-wallet")).toContainText("1,500");
  await expect(page.locator(".top-wallet")).toContainText("30");
  await page.getByRole("button", { name: "프로필 메뉴" }).click();
  const account = page.locator(".top-profile-panel");
  await expect(account.getByRole("button", { name: "계정 설정" })).toBeVisible();
  await expect(account.getByRole("button", { name: "로그아웃" })).toBeVisible();
  await expect(account.locator(".player-icon")).toBeVisible();
  await expect(account.locator(".player-name")).toHaveClass(/namefx-aurora fx-lv2/);
  await expect(account.locator(".player-title")).toBeVisible();
});

test("게스트 홈에 계정 안내가 있고 휴대폰에서는 주요 메뉴로 이동할 수 있다", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("#home");
  const profile = page.getByRole("button", { name: "프로필 메뉴" });
  await profile.focus();
  await page.keyboard.press("Enter");
  const account = page.locator(".top-profile-panel");
  await expect(account.locator(".player-name")).toContainText("요트러");
  await expect(account.locator(".player-icon")).toBeVisible();
  await expect(page.locator(".top-wallet")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(account.getByRole("button", { name: "내 프로필" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(profile).toBeFocused();
  await profile.click();
  await account.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("region", { name: "로그인" })).toBeVisible();
  await page.getByRole("button", { name: "메뉴", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "메뉴" });
  await menu.getByRole("button", { name: "퀘스트" }).click();
  await expect(page).toHaveURL(/#quests$/);
  await expect(menu).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("계정 세션 변경과 로그아웃 후에도 최초 방문 튜토리얼이 다시 열리지 않는다", async ({ page }) => {
  const acc = account();
  await page.route(SERVER + "/**", acc.handle);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#home`);
  await page.evaluate((session) => localStorage.setItem("yachtlab.session.v1", session), SESSION);
  await page.reload();
  const profile = page.getByRole("button", { name: "프로필 메뉴" });
  const menu = page.locator(".top-profile-panel");
  await expect(page.locator(".top-wallet")).toContainText("1,500");
  await profile.click();
  await page.getByRole("button", { name: "계정 설정" }).click();
  await expect(page).toHaveURL(/#account$/);
  await profile.click();
  await menu.getByRole("button", { name: "로그아웃", exact: true }).click();
  await expect(page.locator(".top-wallet")).toHaveCount(0);
  expect(acc.requests.at(-1)?.path).toBe("/api/me/logout");
  await page.reload();
  await expect(page.getByRole("region", { name: "튜토리얼" })).toHaveCount(0);
  await profile.click();
  await expect(menu.getByRole("button", { name: "로그인", exact: true })).toBeVisible();
});

test("설치 팝업은 긴 회원 닉네임과 잔액이 있는 320~430px 홈을 밀지 않는다", async ({ page }) => {
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 760 });
    const acc = await open(page, "home");
    acc.snap.wallet.coins = 987_654_321;
    acc.snap.wallet.gems = 123_456_789;
    await page.evaluate(() => localStorage.setItem("yachtlab.online.name", "ABCDEFGH요트선수"));
    await page.reload();
    const profile = page.getByRole("button", { name: "프로필 메뉴" });
    await expect(page.locator(".top-wallet")).toContainText("987,654,321");
    const before = await profile.boundingBox();
    await page.evaluate(() => {
      const offer = new Event("beforeinstallprompt", { cancelable: true });
      Object.assign(offer, { prompt: async () => {}, userChoice: Promise.resolve({ outcome: "accepted" }) });
      window.dispatchEvent(offer);
    });
    const popup = page.getByRole("complementary", { name: "앱 설치" });
    await expect(popup).toBeVisible();
    expect(await profile.boundingBox()).toEqual(before);
    expect((await popup.boundingBox())!.y).toBeGreaterThanOrEqual(before!.y + before!.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await profile.click();
    await page.locator(".top-profile-panel").getByRole("button", { name: "계정 설정" }).click({ trial: true });
    await page.keyboard.press("Escape");
    await popup.getByRole("button", { name: "설치 안내 닫기" }).click();
    await expect(popup).toHaveCount(0);
    await page.evaluate(() => localStorage.removeItem("yachtlab.install-dismissed.v1"));
  }
});

test("보드 미리보기는 실제 굴림 면에 소재가 적용되고 킵한 눈을 유지한다", async ({ page }) => {
  const account = await open(page, "shop");
  await page.getByRole("tab", { name: /^보드판/ }).click();
  await page.getByRole("button", { name: "오로라 자세히", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "오로라 상세" });
  const board = dialog.getByRole("region", { name: "미리보기 보드" });
  await expect(board).toHaveClass(/bd-aurora/);
  await dialog.getByRole("tab", { name: /^Lv\.3/ }).click();
  await expect(board).toHaveClass(/bd-aurora bd-lv3 bd-static/);
  const tray = board.locator(".dice-row");
  await expect(tray).toHaveCSS("background-image", /radial-gradient/);
  await dialog.getByRole("button", { name: "굴려 보기" }).click();
  const die = board.getByRole("button", { name: /^주사위 1,/ });
  await die.click();
  await expect(die).toHaveAttribute("aria-pressed", "true");
  const kept = await die.getAttribute("aria-label");
  await dialog.getByRole("button", { name: "굴려 보기" }).click();
  await expect(die).toHaveAttribute("aria-label", kept!);
  // One button per moment: the board's large-straight reaction comes with the moment (no separate 족보 반응).
  await expect(dialog.getByRole("button", { name: "족보 반응" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "라지 스트레이트 연출" }).click();
  await expect.poll(() => page.evaluate(() => ((window as any).__yachtlabFxEvents ?? []).map((e: { type: string }) => e.type))).toContain("straight");
  expect(account.requests).toHaveLength(0);
});

test("상점 미리보기는 설정을 따라 소재별 굴림 소리와 강화 전 이모티콘 효과음을 재생한다", async ({ page }) => {
  const account = await open(page, "shop");
  await page.getByRole("tab", { name: /^주사위/ }).click();
  await page.getByRole("button", { name: "황금 자세히", exact: true }).click();
  // No separate preview switch: preview sounds follow the global sound settings.
  await expect(page.getByRole("checkbox", { name: "미리보기 효과음" })).toHaveCount(0);
  await page.getByRole("button", { name: "굴려 보기" }).click();
  const sound = () => page.evaluate(() => (window as any).__yachtlabSound.log.map(({ name, pack }: { name: string; pack?: string }) => [name, pack]));
  await expect.poll(sound).toContainEqual(["impact", "gold"]);
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: /^이모티콘/ }).click();
  await page.getByRole("button", { name: "대단해요 자세히", exact: true }).click();
  await page.getByRole("button", { name: "다시 보기" }).click();
  await expect.poll(sound).toContainEqual(["emote", "fire"]);
  expect(account.requests).toHaveLength(0);
});

test("뽑기 응답이 끊겨도 새로고침 후 같은 요청 ID로 정확히 같은 보상을 확인한다", async ({ page }) => {
  const acc = account();
  await page.addInitScript((value) => localStorage.setItem("yachtlab.session.v1", value), SESSION);
  const submitted: string[] = [];
  let receipt: Record<string, unknown> | undefined;
  await page.route(SERVER + "/**", async (route) => {
    if (!route.request().url().endsWith("/api/me/shop/draw") || route.request().method() === "OPTIONS") return acc.handle(route);
    const at = Date.parse("2026-12-10T12:00:00+09:00");
    if (route.request().method() === "POST") {
      const { requestId } = route.request().postDataJSON();
      submitted.push(requestId);
      if (!receipt) {
        receipt = { requestId, pool: "standard", at, hand: "pair", dice: [2, 2, 4, 1, 6], itemId: "dice.mint", duplicateCoins: 0, cost: 250 };
        acc.snap.wallet.coins -= 250;
        return route.abort();
      }
    }
    return route.fulfill({
      status: 200, headers: { "access-control-allow-origin": "*" }, json: {
        snapshot: acc.snap, draw: { now: at, remaining: receipt ? 4 : 5, history: receipt ? [receipt] : [] }, ...(receipt ? { receipt } : {}),
      },
    });
  });
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  await page.getByRole("button", { name: "250코인으로 1회 뽑기" }).click();
  await page.getByRole("dialog", { name: "주사위를 굴릴까요?" }).getByRole("button", { name: "뽑기", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("같은 요청");
  await page.reload();
  await page.getByRole("button", { name: "결과 확인" }).click();
  await expect(page.locator(".draw-result")).toContainText("민트");
  await expect(page.locator(".draw-result")).toContainText("2 · 2 · 4 · 1 · 6");
  expect(submitted).toEqual([submitted[0], submitted[0]]);
  await expect(page.getByTestId("coins")).toHaveText("1,250");
  await page.getByRole("button", { name: "확률 상세" }).click();
  await page.getByRole("dialog", { name: "뽑기 확률 상세" }).getByRole("tab", { name: "족보·판정 순서" }).click();
  await expect(page.locator('tr[data-hand="yacht"]')).toContainText("6/7,776");
  await expect(page.locator('tr[data-hand="yacht"]')).toContainText("0.077%");
});

test("10회 뽑기는 1회 요청 10번을 순차로 보내고, 중간에 끊기면 같은 요청 ID로 이어서 뽑는다", async ({ page }) => {
  const acc = account();
  acc.snap.wallet.coins = 5000;
  await page.addInitScript((value) => localStorage.setItem("yachtlab.session.v1", value), SESSION);
  const submitted: string[] = [];
  const receipts = new Map<string, Record<string, unknown>>();
  let failAt: number | null = 3;
  const at = Date.parse("2026-12-10T12:00:00+09:00");
  await page.route(SERVER + "/**", async (route) => {
    if (!route.request().url().endsWith("/api/me/shop/draw") || route.request().method() === "OPTIONS") return acc.handle(route);
    if (route.request().method() === "POST") {
      const { requestId } = route.request().postDataJSON();
      submitted.push(requestId);
      if (!receipts.has(requestId)) {
        if (failAt !== null && receipts.size === failAt) return route.abort();
        const n = receipts.size;
        receipts.set(requestId, { requestId, pool: "standard", at, hand: n === 5 ? "four" : "pair", dice: n === 5 ? [6, 6, 6, 6, 2] : [2, 2, 4, 1, 6], itemId: n % 2 ? "dice.mint" : "emote.bolt", duplicateCoins: n % 2 ? 0 : 25, cost: 250 });
        acc.snap.wallet.coins -= 250;
        if (n % 2 === 0) acc.snap.wallet.coins += 25;
      }
      return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, json: { snapshot: acc.snap, draw: { now: at, history: [...receipts.values()] }, receipt: receipts.get(requestId) } });
    }
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, json: { snapshot: acc.snap, draw: { now: at, history: [...receipts.values()] } } });
  });
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  await page.getByRole("button", { name: "2500코인으로 10회 뽑기" }).click();
  const dialog = page.getByRole("dialog", { name: "주사위를 굴릴까요?" });
  await expect(dialog).toContainText("10회");
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await dialog.getByRole("button", { name: "뽑기", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("3회까지");
  await page.reload();
  failAt = null;
  await page.getByRole("button", { name: "이어서 뽑기" }).click();
  await expect(page.locator(".draw-batch")).toBeVisible();
  await page.locator(".draw-batch").click();
  await expect(page.locator(".draw-batch-summary")).toContainText("신규 5개 · 중복 5개");
  await expect(page.locator(".draw-batch-summary")).toContainText("중복 환급 125코인");
  await expect(page.locator(".draw-batch-summary")).toContainText("전설");
  // 같은 요청 ID로 이어 갔으므로 서버에 쌓인 영수증은 정확히 10개이고, 처음 3개는 다시 보내졌다.
  expect(receipts.size).toBe(10);
  expect(new Set(submitted).size).toBe(10);
  expect(submitted.length).toBe(14);
});

/** GACHA-FUN-2: grab the dice pile and let go with a pointer sweep (px per step, steps ~16 ms apart). */
async function throwByHand(page: import("@playwright/test").Page, dx: number, dy: number, steps = 8) {
  const layer = page.locator(".dice-hand-layer");
  await expect(layer).toBeVisible();
  const box = (await layer.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height * 0.6;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) { await page.mouse.move(x + (dx * i) / steps, y + (dy * i) / steps); await page.waitForTimeout(16); }
  await page.mouse.up();
}
function drawServer(page: import("@playwright/test").Page, acc: ReturnType<typeof account>, dice: number[], opts: { hand?: string } = {}) {
  const submitted: string[] = [];
  const receipts = new Map<string, Record<string, unknown>>();
  const at = Date.parse("2026-12-10T12:00:00+09:00");
  const ready = page.route(SERVER + "/**", async (route) => {
    if (!route.request().url().endsWith("/api/me/shop/draw") || route.request().method() === "OPTIONS") return acc.handle(route);
    if (route.request().method() === "POST") {
      const { requestId } = route.request().postDataJSON();
      submitted.push(requestId);
      if (!receipts.has(requestId)) {
        receipts.set(requestId, { requestId, pool: "standard", at, hand: opts.hand ?? "pair", dice, itemId: "dice.mint", duplicateCoins: 0, cost: 250 });
        acc.snap.wallet.coins -= 250;
      }
      return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, json: { snapshot: acc.snap, draw: { now: at, history: [...receipts.values()] }, receipt: receipts.get(requestId) } });
    }
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, json: { snapshot: acc.snap, draw: { now: at, history: [...receipts.values()] } } });
  });
  return { submitted, receipts, ready };
}

test("던져서 뽑기: 잡아서 놓으면 그 세기로 던져지고, 주사위 눈은 서버가 정한 값과 같으며 요청은 1번뿐이다", async ({ page }) => {
  await withMotion(page, "3d");
  const acc = account();
  await page.addInitScript((value) => localStorage.setItem("yachtlab.session.v1", value), SESSION);
  const server = drawServer(page, acc, [2, 2, 4, 1, 6]);
  await server.ready;
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  await page.getByRole("button", { name: "250코인으로 던져서 1회 뽑기" }).click();
  await page.getByRole("dialog", { name: "주사위를 굴릴까요?" }).getByRole("button", { name: "뽑기", exact: true }).click();
  // 던지기 전에는 결과를 미리 보여 주지 않는다(등급 색·결과 카드 없음).
  await expect(page.locator(".dice-hand-layer")).toBeVisible();
  await expect(page.locator(".draw-board")).toHaveAttribute("data-phase", "grab");
  expect(await page.locator(".draw-board").getAttribute("data-tier")).toBeNull();
  await expect(page.locator(".draw-result")).toHaveCount(0);
  await throwByHand(page, 140, -120);
  await expect(page.locator(".draw-result")).toContainText("2 · 2 · 4 · 1 · 6", { timeout: 20_000 });
  const last = await page.evaluate(() => (window as any).__yachtlabDice.last);
  expect(last.mode).toBe("3d");
  expect(last.finals).toEqual(last.targets);
  expect(server.submitted).toHaveLength(1);
  await expect(page.getByTestId("coins")).toHaveText("1,250");
});

test("던져서 뽑기: 던지기 전에 새로고침해도 같은 요청 ID로 한 번만 지급된다", async ({ page }) => {
  await withMotion(page, "3d");
  const acc = account();
  await page.addInitScript((value) => localStorage.setItem("yachtlab.session.v1", value), SESSION);
  const server = drawServer(page, acc, [2, 2, 4, 1, 6]);
  await server.ready;
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  await page.getByRole("button", { name: "250코인으로 던져서 1회 뽑기" }).click();
  await page.getByRole("dialog", { name: "주사위를 굴릴까요?" }).getByRole("button", { name: "뽑기", exact: true }).click();
  await expect(page.locator(".dice-hand-layer")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "결과 확인" }).click();
  await expect(page.locator(".draw-result")).toContainText("2 · 2 · 4 · 1 · 6");
  expect(server.submitted).toHaveLength(2);
  expect(new Set(server.submitted).size).toBe(1);
  expect(server.receipts.size).toBe(1);
  await expect(page.getByTestId("coins")).toHaveText("1,250");
});

test("던져서 뽑기: '자동으로 던지기'와 아주 약한 던지기도 같은 결과를 보여 준다", async ({ page }) => {
  await withMotion(page, "3d");
  const acc = account();
  await page.addInitScript((value) => localStorage.setItem("yachtlab.session.v1", value), SESSION);
  const server = drawServer(page, acc, [3, 3, 3, 1, 5], { hand: "triple" });
  await server.ready;
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  const go = async () => {
    await page.getByRole("button", { name: /코인으로 던져서 1회 뽑기/ }).click();
    await page.getByRole("dialog", { name: "주사위를 굴릴까요?" }).getByRole("button", { name: "뽑기", exact: true }).click();
    await expect(page.locator(".draw-board")).toHaveAttribute("data-phase", "grab");
  };
  await go();
  await page.getByRole("button", { name: "자동으로 던지기" }).click();
  await expect(page.locator(".draw-result")).toContainText("3 · 3 · 3 · 1 · 5", { timeout: 20_000 });
  await page.keyboard.press("Escape");
  await go();
  await throwByHand(page, 2, 1, 2); // 거의 움직이지 않고 놓기: 떨어뜨리기
  await expect(page.locator(".draw-result")).toContainText("3 · 3 · 3 · 1 · 5", { timeout: 20_000 });
  expect(server.submitted).toHaveLength(2);
  expect(new Set(server.submitted).size).toBe(2);
});

test("던져서 뽑기: 터치로 잡아 끌고 놓아도 던져지고 화면은 스크롤되지 않는다", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium");
  await withMotion(page, "3d");
  const acc = account();
  await page.addInitScript((value) => localStorage.setItem("yachtlab.session.v1", value), SESSION);
  const server = drawServer(page, acc, [1, 2, 3, 4, 6], { hand: "large" });
  await server.ready;
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  await page.getByRole("button", { name: "250코인으로 던져서 1회 뽑기" }).click();
  await page.getByRole("dialog", { name: "주사위를 굴릴까요?" }).getByRole("button", { name: "뽑기", exact: true }).click();
  const layer = page.locator(".dice-hand-layer");
  await expect(layer).toBeVisible();
  const box = (await layer.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height * 0.6;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", px: number, py: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: px, y: py, id: 1 }] });
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await touch("touchStart", x, y);
  for (let i = 1; i <= 8; i++) { await touch("touchMove", x - i * 14, y - i * 16); await page.waitForTimeout(16); }
  await touch("touchEnd", 0, 0);
  await expect(page.locator(".draw-result")).toContainText("1 · 2 · 3 · 4 · 6", { timeout: 20_000 });
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  const last = await page.evaluate(() => (window as any).__yachtlabDice.last);
  expect(last.finals).toEqual(last.targets);
  expect(server.submitted).toHaveLength(1);
});

test("움직임 줄이기: 던지기 버튼 없이 간편 뽑기만 보이고 결과가 바로 나온다", async ({ page }) => {
  const acc = account();
  await page.addInitScript((value) => localStorage.setItem("yachtlab.session.v1", value), SESSION);
  const server = drawServer(page, acc, [2, 2, 4, 1, 6]);
  await server.ready;
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  await expect(page.getByRole("button", { name: "250코인으로 1회 뽑기" })).toBeVisible();
  await expect(page.getByRole("button", { name: /던져서/ })).toHaveCount(0);
  await page.getByRole("button", { name: "250코인으로 1회 뽑기" }).click();
  await page.getByRole("dialog", { name: "주사위를 굴릴까요?" }).getByRole("button", { name: "뽑기", exact: true }).click();
  await expect(page.locator(".draw-result")).toContainText("2 · 2 · 4 · 1 · 6");
  await expect(page.locator(".dice-hand-layer")).toHaveCount(0);
  expect(server.submitted).toHaveLength(1);
});

test("던져서 10회 뽑기: 요청은 10번이고 던지기는 한 번이며, 던지고 나면 카드가 열린다", async ({ page }) => {
  await withMotion(page, "3d");
  const acc = account();
  acc.snap.wallet.coins = 5000;
  await page.addInitScript((value) => localStorage.setItem("yachtlab.session.v1", value), SESSION);
  const server = drawServer(page, acc, [2, 2, 4, 1, 6]);
  await server.ready;
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  await page.getByRole("button", { name: "2500코인으로 던져서 10회 뽑기" }).click();
  await page.getByRole("dialog", { name: "주사위를 굴릴까요?" }).getByRole("button", { name: "뽑기", exact: true }).click();
  await expect(page.locator(".dice-hand-layer")).toBeVisible();
  await expect(page.locator(".draw-batch")).toHaveCount(0);
  await throwByHand(page, -100, -140);
  await expect(page.locator(".draw-batch")).toBeVisible({ timeout: 20_000 });
  await page.locator(".draw-batch").click();
  await expect(page.locator(".draw-batch-summary")).toContainText("10회 결과");
  expect(server.submitted).toHaveLength(10);
  expect(new Set(server.submitted).size).toBe(10);
  await expect(page.getByTestId("coins")).toHaveText("2,500");
});

test("게스트 지갑도 상단 잔액에서 지갑을 열고, 전체 내역은 게스트 경로 본문으로 요청한다(주소에 열쇠 없음)", async ({ page }) => {
  const acc = account();
  acc.snap.ledger = [{ id: "g1", at: Date.UTC(2026, 10, 29, 1, 0), kind: "match", coins: 12, gems: 0, coinsAfter: 12, gemsAfter: 0, label: "경기 보상 · 빠른 대전" }];
  acc.snap.wallet = { coins: 12, gems: 0 };
  const bodies: Record<string, any>[] = [];
  await page.route(SERVER + "/**", (route) => {
    const url = new URL(route.request().url());
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/api/features") return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ quickMatch: true, publicSpectate: true, signIn: true, economy: true, guestWallet: true }) });
    if (url.pathname === "/api/guest/economy") {
      expect(url.search).toBe("");
      bodies.push(route.request().postDataJSON());
      return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ snapshot: { ...acc.snap, guest: { state: "open", retentionDays: 180 } } }) });
    }
    return route.fulfill({ status: 404, contentType: "application/json", headers: cors, body: JSON.stringify({ error: { code: "NOT_FOUND", message: "없음" } }) });
  });
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#home`);
  await page.getByRole("button", { name: /^게스트 지갑 열기 · 코인 12 · 보석 0$/ }).click();
  const sheet = page.getByRole("dialog", { name: "게스트 지갑" });
  await expect(sheet.getByTestId("wallet-coins")).toHaveText("12");
  await expect(sheet.getByText(/180일/)).toBeVisible();
  await expect(sheet.getByRole("list", { name: "최근 내역" })).toContainText("경기 보상 · 빠른 대전");
  await sheet.getByRole("button", { name: "전체 내역 보기" }).click();
  await expect(sheet.getByRole("list", { name: "전체 내역" })).toContainText("+12");
  expect(bodies.at(-1)).toMatchObject({ ledger: 200, guestKey: expect.any(String) });
});
