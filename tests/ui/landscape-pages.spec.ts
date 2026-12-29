import { expect, test, type Page, type Route } from "@playwright/test";
import { DEFAULT_LOADOUT, publicLook } from "../../src/economy/live/catalog";

/**
 * MOBILE-2 (D-365·D-366): landscape layouts for profile, inventory and shop use the width instead of
 * a shrunken portrait column. Signed-in member mocked as in profile-next1.spec. Chromium emulation;
 * real devices are checked separately.
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);
const loadout = { ...DEFAULT_LOADOUT, dice: "dice.thunder", board: "board.storm", title: "title.collector" } as typeof DEFAULT_LOADOUT;
const inventory = [["dice.thunder", 1], ["board.storm", 1], ["emote.bolt", 1], ["dice.meadow", 1], ["title.collector", 1], ["dice.galaxy", 2]].map(([id, level], i) => ({ id, level, via: "coins", at: i }));
const owned = new Map(inventory.map((i) => [i.id as string, i.level as number]));
const card = { aces: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18, choice: 24, four: 0, full: 25, small: 15, large: 30, yacht: 50 };
const base = (i: number, extra: Record<string, unknown>) => ({
  recordId: "m_rec" + String(i).padStart(4, "0"), mode: "online", rules: "yacht12@1", source: "server", verification: "server-verified",
  startedAt: 1_760_000_000_000 + i * 1e6, endedAt: 1_760_000_900_000 + i * 1e6, name: "나", score: 242, card, outcome: "win", endReason: "completed",
  opponent: { name: "상대" + i, kind: "member", score: 200, userId: "u_" + String(i).repeat(22).slice(0, 22) }, kind: "random", ...extra,
});
const records = [
  base(1, { kind: "random", outcome: "win", endReason: "resign", opponent: { name: "기권한상대", kind: "member", score: 120 } }),
  base(2, { kind: "friend", outcome: "loss", endReason: "timeout", score: 150, opponent: { name: "친구", kind: "member", score: 220 } }),
  base(3, { kind: "random", field: { players: 4, rank: 2, mode: "turns" }, outcome: "loss", opponent: { name: "철수 외 2명", kind: "member", score: 250 } }),
  base(4, { kind: "random", outcome: "draw", score: 242, opponent: { name: "아주아주긴닉네임을가진상대", kind: "member", score: 242 } }),
  ...Array.from({ length: 30 }, (_, i) => base(10 + i, { outcome: i % 3 ? "win" : "loss", endedAt: 1_700_000_900_000 + i * 1e6 })),
];
async function open(page: Page, hash = "profile") {
  const snap = { config: "M3i-W30@1", wallet: { coins: 1234567, gems: 4321 }, inventory, slots: { emote: 4, chat: 6 }, loadout, look: publicLook(loadout, owned),
    state: { day: 1, week: 1, rerolls: 0, rewarded: 0, streak: 3, dailyAll: false, weeklyAll: false, daily: [], weekly: [], counters: { match: 120, win: 1088, streak: 7 }, achievements: ["a.match.10", "a.match.100", "a.yacht.1", "a.win.10", "s.200", "l.firstyacht"] }, ledger: [] };
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,authorization" };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
  await page.route(SERVER + "/**", (route) => {
    const u = new URL(route.request().url());
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (u.pathname === "/api/me/economy") return json(route, { snapshot: snap });
    if (u.pathname === "/api/me") return json(route, { profile: { userId: "u_" + "a".repeat(22), provider: "google", nickname: "요트왕", createdAt: 1_690_000_000_000 } });
    if (u.pathname === "/api/me/records") return json(route, { records });
    return json(route, { error: { code: "NOT_FOUND", message: "-" } }, 404);
  });
  await page.addInitScript((s) => {
    localStorage.setItem("yachtlab.session.v1", s);
    localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true }));
    localStorage.setItem("yachtlab.coach.v1", JSON.stringify({ shop: 1, draw: 1, inventory: 1, quests: 1, achievements: 1 }));
    localStorage.setItem("yachtlab.profile-pins.v1", JSON.stringify(["a.match.100", "l.firstyacht"]));
  }, SESSION);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#${hash}`);
}

const SIZES = (process.env.SIZES ?? "568x320,667x375,844x390,932x430,1024x600").split(",").map((s) => s.split("x").map(Number));
type Box = { top: number; bottom: number; left: number; right: number; width: number; height: number };
const rect = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height } as Box;
  });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("프로필: 가로·태블릿은 전적 전체 폭 아래 최근 경기|1인 기록 2단, 꾸미기는 전체 폭", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "가로 배치");
  for (const size of [{ width: 844, height: 390 }, { width: 1024, height: 600 }, { width: 768, height: 1024 }]) {
    await page.setViewportSize(size);
    await open(page, "profile");
    await page.getByRole("tab", { name: "경기 기록" }).click(); // the same page stays open between sizes
    await expect(page.locator(".profile-versus")).toBeVisible();
    const at = `${size.width}×${size.height}`;
    const [versus, latest, side, grid] = await Promise.all([rect(page, ".profile-versus"), rect(page, ".profile-latest"), rect(page, ".profile-side"), rect(page, ".profile-grid")]);
    expect(versus.width, `${at} 전적 전체 폭`).toBeGreaterThan(grid.width - 2);
    expect(Math.abs(side.top - latest.top), `${at} 최근 경기와 1인 기록이 한 줄`).toBeLessThanOrEqual(1);
    expect(side.left, at).toBeGreaterThanOrEqual(latest.right);
    expect(await overflow(page), at).toBeLessThanOrEqual(0);
    await page.getByRole("tab", { name: "꾸미기" }).click();
    const collection = await rect(page, ".profile-collection");
    expect(collection.width, `${at} 수집 현황 전체 폭`).toBeGreaterThan(grid.width - 2);
    expect(await overflow(page), at).toBeLessThanOrEqual(0);
  }
});

test("인벤토리: 가로는 왼쪽 장착·미리보기, 오른쪽 카테고리·목록이고 미리보기가 첫 화면을 채우지 않는다", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "가로 배치");
  for (const size of [{ width: 568, height: 320 }, { width: 844, height: 390 }, { width: 932, height: 430 }, { width: 1024, height: 600 }]) {
    await page.setViewportSize(size);
    await open(page, "inventory");
    await expect(page.locator(".inv-top")).toBeVisible();
    const at = `${size.width}×${size.height}`;
    const [top, layout] = await Promise.all([rect(page, ".inv-top"), rect(page, ".inv-layout")]);
    expect(top.right, `${at} 미리보기는 왼쪽`).toBeLessThanOrEqual(layout.left + 1);
    expect(top.width, at).toBeLessThan(size.width * 0.45);
    expect(top.height, `${at} 미리보기는 화면 높이 안에서 따로 스크롤`).toBeLessThanOrEqual(size.height);
    // Categories are a chip row above the list, not a third column.
    expect(await page.locator(".inventory-page .cat-nav").evaluate((n) => getComputedStyle(n).flexDirection), at).toBe("row");
    const card = await rect(page, ".inv-main .item-card");
    expect(card.top, `${at} 첫 화면에 보유 아이템`).toBeLessThan(size.height);
    expect(await overflow(page), at).toBeLessThanOrEqual(0);
  }
  // PC keeps the preview above the list.
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "inventory");
  const [top, layout] = await Promise.all([rect(page, ".inv-top"), rect(page, ".inv-layout")]);
  expect(top.bottom).toBeLessThanOrEqual(layout.top);
});

test("상점: 짧은 가로는 낮은 배너, 검색 아래 한 줄 필터, 더 많은 카드 열", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "가로 배치");
  for (const size of [{ width: 667, height: 375 }, { width: 844, height: 390 }, { width: 932, height: 430 }]) {
    await page.setViewportSize(size);
    await open(page, "shop");
    await page.locator(".items-hub .cat-nav button").first().click();
    await expect(page.locator(".promo-slide").first()).toBeVisible();
    const at = `${size.width}×${size.height}`;
    expect((await rect(page, ".promo")).height, `${at} 배너 높이`).toBeLessThanOrEqual(size.height * 0.55);
    await page.locator(".items-hub .cat-nav button").nth(1).click();
    const filters = await page.locator(".shop-toolbar .econ-filters > *").evaluateAll((list) => list.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(filters).size, `${at} 필터 줄 수`).toBe(1);
    const cols = await page.locator(".item-grid.shop-grid-full > *").evaluateAll((list) => new Set(list.slice(0, 12).map((e) => Math.round(e.getBoundingClientRect().top))).size && list.filter((e) => Math.abs(e.getBoundingClientRect().top - list[0].getBoundingClientRect().top) < 2).length);
    expect(cols, `${at} 주사위 카드 열(OWNER 12-16: 4열 기본)`).toBe(4);
    // categories are one column and the two panes scroll on their own (the page itself does not scroll on the shop)
    const tabs = await page.locator(".shop-side .cat-nav button").evaluateAll((list) => new Set(list.map((e) => Math.round(e.getBoundingClientRect().left))).size);
    expect(tabs, `${at} 카테고리 1열`).toBe(1);
    const panes = await page.evaluate(() => ["shop-side", "shop-main"].map((c) => { const el = document.querySelector("." + c) as HTMLElement; return { c, scroll: el.scrollHeight > el.clientHeight, y: getComputedStyle(el).overflowY, o: getComputedStyle(el).overscrollBehaviorY }; }));
    for (const pane of panes) { expect(pane.y, `${at} ${pane.c} 독립 스크롤`).toBe("auto"); expect(pane.o).toBe("contain"); }
    expect(panes[0].scroll, `${at} 카테고리 목록이 낮은 화면에서 스크롤`).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1), `${at} 쪽 전체는 스크롤하지 않음`).toBe(true);
    await page.locator(".shop-side .cat-nav button").nth(2).click();
    const boardCols = await page.locator(".item-grid.shop-grid-full > *").evaluateAll((list) => list.filter((e) => Math.abs(e.getBoundingClientRect().top - list[0].getBoundingClientRect().top) < 2).length);
    expect(boardCols, `${at} 보드판 카드 열`).toBe(3);
    const art = await page.locator('.item-card[data-cat="board"] .item-card-art').first().boundingBox();
    expect(art!.width / art!.height, `${at} 보드판 썸네일은 가로 비율(16:10)`).toBeGreaterThan(1.5);
    expect(await overflow(page), at).toBeLessThanOrEqual(0);
  }
});

test("뽑기: 가로는 무대|설정 두 칸이고 무대와 뽑기 버튼이 한 화면에 들어간다", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "가로 배치");
  for (const size of [{ width: 667, height: 375 }, { width: 844, height: 390 }, { width: 932, height: 430 }]) {
    await page.setViewportSize(size);
    await open(page, "draw");
    await expect(page.locator(".draw-board")).toBeVisible();
    const at = `${size.width}×${size.height}`;
    const [stage, info2, main] = await Promise.all([rect(page, ".draw-stage-col"), rect(page, ".draw-info-col"), rect(page, ".draw-main")]);
    expect(info2.left, `${at} 설정은 오른쪽`).toBeGreaterThanOrEqual(stage.right);
    expect(Math.abs(info2.top - stage.top), at).toBeLessThanOrEqual(1);
    // The main button (price on it) is reachable without scrolling: inside the first screen below the 44px header.
    expect(main.bottom, `${at} 뽑기 버튼`).toBeLessThanOrEqual(size.height);
    expect(await overflow(page), at).toBeLessThanOrEqual(0);
  }
});
