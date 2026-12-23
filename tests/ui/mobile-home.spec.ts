import { expect, test, type Page, type Route } from "@playwright/test";
import { DEFAULT_LOADOUT, publicLook } from "../../src/economy/live/catalog";
import { ACHIEVEMENTS } from "../../src/economy/live/config";

/**
 * Home design E (D-243, D-244, D-245): title → quick-match card → four equal mode cards → activity row
 * (server state, hidden when a feature is off) → help; two columns on low landscape screens. The server is a `page.route` mock
 * with the response shapes of worker/src/index.ts (same as rewards.spec.ts).
 */
const SERVER = "http://127.0.0.1:8798";
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);
const H = { "access-control-allow-origin": "*" };

type Flags = Record<string, boolean>;
function mock(flags: Flags, opts: { claimedToday?: boolean; inbox?: number; rewardsOff?: boolean } = {}) {
  const snapshot = {
    config: "M3i-W30@2", wallet: { coins: 900, gems: 20 }, inventory: [], slots: { emote: 4, chat: 6 }, loadout: DEFAULT_LOADOUT, look: publicLook(DEFAULT_LOADOUT, new Map()),
    state: { day: 1, week: 1, daily: [{ id: "q1", progress: 3, done: true }, { id: "q2", progress: 1, done: false }, { id: "q3", progress: 0, done: false }], weekly: [], dailyAll: false, weeklyAll: false, rerolls: 0, rewarded: 0, counters: {}, achievements: [ACHIEVEMENTS[0].id, ACHIEVEMENTS[1].id], streak: 0 },
    ledger: [],
  };
  const rewards = {
    status: {
      enabled: true, policy: "C5-CORE@1", serverTime: Date.now(), day: 1, week: 1,
      attendance: { claimedToday: !!opts.claimedToday, claimed: 2, cycle: 0, total: 2, rewards: [{ coins: 10, gems: 0 }], nextResetAt: Date.now() + 3600_000 },
      activity: { current: 1, best: 1, activeToday: true, broken: false, restPerWeek: 1, restLeft: 1, milestones: [] },
      weeklyStreak: { current: 0, best: 0, tiers: [], paidCoins: 0, nextResetAt: Date.now() + 86_400_000 },
    },
    inbox: Array.from({ length: opts.inbox ?? 0 }, (_, i) => ({ txId: "t" + i, source: "suggestion", coins: 100, gems: 0, items: [], label: "보상", status: "inboxed", createdAt: 1, expiresAt: null })),
    history: [], redeem: true, wallet: { coins: 900, gems: 20 },
  };
  return async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...H, "access-control-allow-headers": "content-type, authorization" } });
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", headers: H, body: JSON.stringify(body) });
    if (url.pathname === "/api/features") return json(200, { quickMatch: true, publicSpectate: true, signIn: true, ...flags });
    if (url.pathname === "/api/me/rewards") return opts.rewardsOff ? json(404, { error: { code: "RETENTION_OFF", message: "준비 중" } }) : json(200, rewards);
    if (url.pathname === "/api/me/economy" || url.pathname === "/api/guest/economy") return flags.economy ? json(200, { snapshot }) : json(404, { error: { code: "ECONOMY_OFF", message: "꺼짐" } });
    return json(404, { error: { code: "NOT_FOUND", message: "없음" } });
  };
}
async function open(page: Page, flags: Flags, opts: Parameters<typeof mock>[1] & { signedIn?: boolean } = {}) {
  await page.route(SERVER + "/**", mock(flags, opts));
  if (opts.signedIn) await page.addInitScript((v) => localStorage.setItem("yachtlab.session.v1", v), SESSION);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#home`);
  await expect(page.locator(".home-screen")).toBeVisible();
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const ALL = { economy: true, retention: true, publicSpectate: true };

test("순서: 제목과 빠른 대전 → 같은 크기의 게임 모드 넷 → 활동 → 도움말", async ({ page }) => {
  await open(page, ALL, { signedIn: true });
  const order = await page.locator(".home-screen :is(.hn-table, .hn-modes, .lobby-today, .hn-foot)").evaluateAll((els) => els.map((el) => el.className.split(" ")[0]));
  expect(order).toEqual(["hn-table", "hn-modes", "lobby-today", "hn-foot"]);
  await expect(page.locator(".hn-table").getByRole("button", { name: "빠른 대전 시작" })).toBeVisible();
  const modes = page.getByRole("navigation", { name: "게임 모드" }).getByRole("button");
  await expect(modes).toHaveText([/친구 대전/, /AI 대전/, /1인 플레이/, /함께 플레이/]);
  const boxes = await Promise.all([0, 1, 2, 3].map(async (i) => (await modes.nth(i).boundingBox())!));
  for (const b of boxes.slice(1)) {
    expect(Math.abs(b.width - boxes[0].width)).toBeLessThanOrEqual(1);
    expect(Math.abs(b.height - boxes[0].height)).toBeLessThanOrEqual(1);
  }
});

test("게임 모드 카드는 각 모드로 바로 간다 (친구 대전은 온라인 화면의 친구 탭)", async ({ page }) => {
  await open(page, { economy: false });
  await page.getByRole("button", { name: /친구 대전/ }).click();
  await expect(page).toHaveURL(/#online$/);
  await expect(page.getByRole("tab", { name: /친구 대전/ })).toHaveAttribute("aria-selected", "true");
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#home`);
  await page.getByRole("button", { name: /AI 대전/ }).click();
  await expect(page).toHaveURL(/#play-setup$/);
  await page.goBack();
  await page.getByRole("button", { name: /함께 플레이/ }).click();
  await expect(page).toHaveURL(/#pvp-setup$/);
  await page.goBack();
  await page.getByRole("button", { name: /1인 플레이/ }).click();
  await expect(page).toHaveURL(/#solo$/);
});

test("활동: 출석·퀘스트·업적·관전방을 서버 값으로 짧게 보여 주고 각 화면으로 이동한다", async ({ page }) => {
  await open(page, ALL, { signedIn: true, inbox: 2 });
  const today = page.getByRole("navigation", { name: "오늘" });
  await expect(today.getByRole("button")).toHaveText([/출석/, /퀘스트/, /업적/, /관전방/]);
  await expect(today.getByRole("button", { name: /출석/ })).toContainText("출석 전 · 보상 2개");
  await expect(today.getByRole("button", { name: /퀘스트/ })).toContainText("일일 1/3");
  await expect(today.getByRole("button", { name: /업적/ })).toContainText(`2/${ACHIEVEMENTS.length}`);
  await expect(page.locator(".home-screen")).not.toContainText("일일 퀘스트"); // no quest list on home
  await today.getByRole("button", { name: /퀘스트/ }).click();
  await expect(page).toHaveURL(/#quests$/);
  await page.goBack();
  await today.getByRole("button", { name: /출석/ }).click();
  await expect(page).toHaveURL(/#rewards$/);
  await page.goBack();
  await today.getByRole("button", { name: /관전방/ }).click();
  await expect(page).toHaveURL(/#online$/);
  await expect(page.getByRole("tab", { name: /관전방/ })).toHaveAttribute("aria-selected", "true");
});

test("활동: 출석을 마쳤고 보상이 없으면 강조하지 않는다", async ({ page }) => {
  await open(page, ALL, { signedIn: true, claimedToday: true });
  const today = page.getByRole("navigation", { name: "오늘" });
  await expect(today.getByRole("button", { name: /출석/ })).toContainText("출석 완료");
  await expect(today.locator(".home-tile.due")).toHaveCount(0);
});

test("꺼진 기능은 홈에 보이지 않는다", async ({ page }) => {
  // the server reports retention but answers RETENTION_OFF → no attendance tile
  await open(page, ALL, { signedIn: true, rewardsOff: true });
  const today = page.getByRole("navigation", { name: "오늘" });
  await expect(today.getByRole("button", { name: /퀘스트/ })).toBeVisible();
  await expect(today.getByRole("button", { name: /출석/ })).toHaveCount(0);
  await expect(page.locator(".home-screen")).not.toContainText("준비 중");
});

test("비회원·경제 꺼짐·관전 꺼짐·빠른 대전 꺼짐: 게임 진입은 그대로, 활동 줄과 빠른 대전 버튼은 없다", async ({ page }) => {
  await open(page, { quickMatch: false, publicSpectate: false, economy: false, retention: false });
  await expect(page.getByRole("navigation", { name: "게임 모드" }).getByRole("button")).toHaveCount(4);
  await expect(page.locator(".lobby-quick-button")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "오늘" })).toHaveCount(0);
});

test("게스트 지갑이 켜진 서버에서는 비회원도 퀘스트·업적 칸을 본다(출석은 회원 전용)", async ({ page }) => {
  await open(page, { ...ALL, guestWallet: true });
  const today = page.getByRole("navigation", { name: "오늘" });
  await expect(today.getByRole("button")).toHaveText([/퀘스트/, /업적/, /관전방/]);
  await expect(today.getByRole("button", { name: /퀘스트/ })).toContainText("일일 1/3");
});

test("빠른 대전 버튼은 홈을 떠나지 않고 매칭을 시작한다", async ({ page }) => {
  await open(page, { economy: false });
  await page.getByRole("button", { name: "빠른 대전 시작" }).click();
  await expect(page).toHaveURL(/#home$/);
  await expect(page.locator(".home-screen")).toBeVisible();
});

for (const size of [{ width: 320, height: 568 }, { width: 360, height: 740 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 768, height: 1024 }, { width: 1440, height: 1000 }]) {
  test(`세로·PC ${size.width}×${size.height}: 가로 넘침 없이 빠른 대전 시작이 첫 화면에 보인다`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page, ALL, { signedIn: true, inbox: 1 });
    await expect(page.getByRole("navigation", { name: "오늘" })).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    const quick = (await page.getByRole("button", { name: "빠른 대전 시작" }).boundingBox())!;
    expect(quick.y + quick.height).toBeLessThanOrEqual(size.height);
    expect(quick.height).toBeGreaterThanOrEqual(44);
    // every way to play is in the first view, and the intro sentence stays for search and screen readers
    for (const b of await page.locator(".hn-mode").all()) { const r = (await b.boundingBox())!; expect(r.y + r.height).toBeLessThanOrEqual(size.height); }
    await expect(page.locator(".hn-table p")).toHaveText("친구와 함께, 또는 AI와 대결하세요.");
    for (const b of await page.locator(".home-tile, .hn-mode").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
}

for (const size of [{ width: 568, height: 320 }, { width: 844, height: 390 }, { width: 932, height: 430 }]) {
  test(`가로 ${size.width}×${size.height}: 제목·빠른 대전은 왼쪽, 게임 모드·활동은 오른쪽`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page, ALL, { signedIn: true });
    await expect(page.getByRole("navigation", { name: "오늘" })).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    const quickCard = (await page.locator(".hn-table").boundingBox())!;
    const modes = (await page.getByRole("navigation", { name: "게임 모드" }).boundingBox())!;
    expect(modes.x).toBeGreaterThanOrEqual(quickCard.x + quickCard.width);
    const quick = (await page.getByRole("button", { name: "빠른 대전 시작" }).boundingBox())!;
    expect(quick.y + quick.height).toBeLessThanOrEqual(size.height);
  });
}

for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1366, height: 768 }]) {
  test(`활동 ${size.width}×${size.height}: 출석·오늘의 요트·퀘스트·업적·관전방이 이 순서로 첫 화면에 다 보이고 이름이 잘리지 않는다`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page, { ...ALL, daily: true }, { signedIn: true, inbox: 2 });
    const tiles = page.getByRole("navigation", { name: "오늘" }).getByRole("button");
    await expect(tiles).toHaveText([/출석/, /오늘의 요트/, /퀘스트/, /업적/, /관전방/]);
    for (const tile of await tiles.all()) {
      const box = (await tile.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
      expect(await tile.evaluate((t) => [t, ...t.querySelectorAll("*")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").length)).toBe(0);
    }
  });
}

test("상단 메뉴: 넓고 낮은 창에서도 상점·보관함·친구 글자가 서로 겹치지 않는다", async ({ page }) => {
  for (const size of [{ width: 1110, height: 440 }, { width: 1030, height: 500 }, { width: 1366, height: 650 }]) {
    await page.setViewportSize(size);
    await open(page, ALL, { signedIn: true });
    const boxes = await page.locator(".shell-top button:visible, .shell-top a:visible").evaluateAll((all) => all.map((e) => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(), o = e.getBoundingClientRect(); return [Math.min(b.left, o.left), Math.max(b.right, o.right)]; }).sort((a, b) => a[0] - b[0]));
    for (let i = 1; i < boxes.length; i++) expect(boxes[i][0], `${size.width}: ${i}`).toBeGreaterThanOrEqual(boxes[i - 1][1] - 1);
  }
});
