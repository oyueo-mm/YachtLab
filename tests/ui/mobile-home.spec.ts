import { expect, test, type Page, type Route } from "@playwright/test";
import { DEFAULT_LOADOUT, publicLook } from "../../src/economy/live/catalog";
import { ACHIEVEMENTS } from "../../src/economy/live/config";

/**
 * MOBILE-HOME (D-243–D-245): compact home, quick match inside the online card, today's activity summary
 * from the server (hidden when a feature is off), two-column landscape. The server is a `page.route` mock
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
    if (url.pathname === "/api/me/economy") return flags.economy ? json(200, { snapshot }) : json(404, { error: { code: "ECONOMY_OFF", message: "꺼짐" } });
    return json(404, { error: { code: "NOT_FOUND", message: "없음" } });
  };
}
async function open(page: Page, flags: Flags, opts: Parameters<typeof mock>[1] & { signedIn?: boolean } = {}) {
  await page.route(SERVER + "/**", mock(flags, opts));
  if (opts.signedIn) await page.addInitScript((v) => localStorage.setItem("yachtlab.session.v1", v), SESSION);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#home`);
  await expect(page.locator(".lobby")).toBeVisible();
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("오늘 요약: 출석·퀘스트·보상함·업적을 서버 값으로 보여 주고 각 화면으로 이동한다", async ({ page }) => {
  await open(page, { economy: true, retention: true }, { signedIn: true, inbox: 2 });
  const today = page.getByRole("navigation", { name: "오늘" });
  await expect(today.getByRole("button")).toHaveCount(4);
  await expect(today.getByRole("button", { name: /출석/ })).toContainText("오늘 출석 전");
  await expect(today.getByRole("button", { name: /퀘스트/ })).toContainText("일일 1/3");
  await expect(today.getByRole("button", { name: /보상함/ })).toContainText("새 보상 2개");
  await expect(today.getByRole("button", { name: /업적/ })).toContainText(`2/${ACHIEVEMENTS.length} 달성`);
  await today.getByRole("button", { name: /퀘스트/ }).click();
  await expect(page).toHaveURL(/#quests$/);
  await page.goBack();
  await today.getByRole("button", { name: /보상함/ }).click();
  await expect(page).toHaveURL(/#rewards$/);
  expect(await noHorizontalScroll(page)).toBe(true);
});

test("오늘 요약: 출석을 마쳤고 보상이 없으면 강조하지 않는다", async ({ page }) => {
  await open(page, { economy: true, retention: true }, { signedIn: true, claimedToday: true });
  const today = page.getByRole("navigation", { name: "오늘" });
  await expect(today.getByRole("button", { name: /출석/ })).toContainText("오늘 출석 완료");
  await expect(today.getByRole("button", { name: /보상함/ })).toContainText("새 보상 없음");
  await expect(today.locator(".home-tile.due")).toHaveCount(0);
});

test("오늘 요약: 꺼진 기능은 홈에 보이지 않는다", async ({ page }) => {
  // RETENTION off on the server (flag reported on but the API answers RETENTION_OFF) → no attendance/inbox tiles
  await open(page, { economy: true, retention: true }, { signedIn: true, rewardsOff: true });
  const today = page.getByRole("navigation", { name: "오늘" });
  await expect(today.getByRole("button", { name: /퀘스트/ })).toBeVisible();
  await expect(today.getByRole("button", { name: /출석|보상함/ })).toHaveCount(0);
  await expect(page.locator(".lobby")).not.toContainText("준비 중");
});

test("오늘 요약: 로그인 전이고 경제·출석이 꺼져 있으면 요약 자체가 없다", async ({ page }) => {
  await open(page, { economy: false, retention: false });
  await expect(page.locator(".lobby .mode-card")).toHaveCount(2);
  await expect(page.getByRole("navigation", { name: "오늘" })).toHaveCount(0);
});

test("온라인 카드 안에 빠른 대전이 있고, 카드의 나머지 영역은 온라인 메뉴를 연다", async ({ page }) => {
  await open(page, { economy: false });
  const card = page.getByRole("group", { name: "온라인 대전" });
  await expect(card.getByRole("button", { name: "빠른 대전 시작" })).toBeVisible();
  await expect(card.getByRole("button", { name: /온라인 대전하기/ })).toBeVisible();
  // tap on the title area (not on either button) → the online menu
  await card.locator("#lobby-online-title").click({ force: true }); // the stretched button covers it
  await expect(page).toHaveURL(/#online$/);
});

for (const size of [{ width: 320, height: 568 }, { width: 360, height: 740 }, { width: 430, height: 932 }]) {
  test(`세로 ${size.width}px: 가로 넘침 없이 시작 버튼이 첫 화면에 보인다`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page, { economy: true, retention: true }, { signedIn: true, inbox: 1 });
    await expect(page.getByRole("navigation", { name: "오늘" })).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    const quick = (await page.getByRole("button", { name: "빠른 대전 시작" }).boundingBox())!;
    expect(quick.y + quick.height).toBeLessThanOrEqual(size.height);
    expect(quick.height).toBeGreaterThanOrEqual(44);
    // the intro paragraph stays (search), smaller than the title
    const [h1, p] = await page.locator(".lobby-hero").evaluate((el) => [el.querySelector("h1")!, el.querySelector("p")!].map((n) => parseFloat(getComputedStyle(n).fontSize)));
    expect(p).toBeLessThan(h1);
    for (const tile of await page.locator(".home-tile").all()) expect((await tile.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
}

for (const size of [{ width: 568, height: 320 }, { width: 844, height: 390 }, { width: 932, height: 430 }]) {
  test(`가로 ${size.width}×${size.height}: 소개·요약은 왼쪽, 대전 카드는 오른쪽 두 단으로 나뉜다`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page, { economy: true, retention: true }, { signedIn: true });
    await expect(page.getByRole("navigation", { name: "오늘" })).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    const hero = (await page.locator(".lobby-hero").boundingBox())!;
    const card = (await page.getByRole("group", { name: "온라인 대전" }).boundingBox())!;
    expect(card.x).toBeGreaterThanOrEqual(hero.x + hero.width);
    expect(card.y).toBeLessThan(hero.y + hero.height);
    const quick = (await page.getByRole("button", { name: "빠른 대전 시작" }).boundingBox())!;
    expect(quick.y + quick.height).toBeLessThanOrEqual(size.height);
  });
}
