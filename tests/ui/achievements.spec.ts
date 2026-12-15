import { expect, test, type Page, type Route } from "@playwright/test";
import { DEFAULT_LOADOUT, publicLook } from "../../src/economy/live/catalog";
import { ACHIEVEMENTS_V2 } from "../../src/economy/live/achievements-v2";
import { ACHIEVEMENTS } from "../../src/economy/live/config";

/** Server achievements (38 + 93) plus the 9 device-record ones shown on this device only. */
// retired (server AI) achievements are hidden while locked: 143 + 34 new - 8 retired
const TOTAL = ACHIEVEMENTS.filter((a) => !a.retired).length + ACHIEVEMENTS_V2.filter((a) => a.verify === "device").length;

/**
 * ACHIEVE (D-277~D-279): 업적 수집 화면. The server is a `page.route` stub (economy snapshot, features, pins);
 * the real pin rules are covered by the friends/social worker tests. Checks what the page shows and sends.
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_" + "c".repeat(22) + "." + "d".repeat(43);
const EARNED = ["a.match.10", "a.match.25", "a.match.50", "a.match.100", "a.yacht.1", "s.200", "c.days.7", "x.300"];

function stub(opts: { socialV2: boolean }) {
  const snap = {
    config: "M3i-W30@2",
    wallet: { coins: 1500, gems: 30 },
    inventory: [],
    slots: { emote: 4, chat: 6 },
    loadout: { ...DEFAULT_LOADOUT },
    look: publicLook(DEFAULT_LOADOUT, new Map()),
    state: {
      day: 1, week: 1, rerolls: 0, rewarded: 0, streak: 0, dailyAll: false, weeklyAll: false, daily: [], weekly: [],
      counters: { match: 142, win: 8, yacht: 3, best: 301, days: 9, large: 4 }, achievements: EARNED,
    },
    ledger: [],
  };
  let pins: string[] = [];
  const puts: string[][] = [];
  const cors = { "access-control-allow-origin": "*" };
  const handle = async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...cors, "access-control-allow-headers": "content-type, authorization", "access-control-allow-methods": "GET, POST, PUT" } });
    if (url.pathname === "/api/me/economy") return route.fulfill({ json: { snapshot: snap }, headers: cors });
    if (url.pathname === "/api/features") return route.fulfill({ json: { quickMatch: true, signIn: true, economy: true, ...(opts.socialV2 ? { socialV2: true } : {}) }, headers: cors });
    if (url.pathname === "/api/me/profile/pins" && opts.socialV2) {
      if (req.method() !== "GET") {
        const ids = (req.postDataJSON() as { ids: string[] }).ids;
        puts.push(ids);
        pins = ids;
      }
      return route.fulfill({ json: { pins, visibility: "public", max: 3 }, headers: cors });
    }
    return route.fulfill({ status: 404, json: { error: { code: "NOT_FOUND", message: "없음" } }, headers: cors });
  };
  return { handle, puts };
}

async function open(page: Page, socialV2 = false, extra = "") {
  const s = stub({ socialV2 });
  await page.route(SERVER + "/**", s.handle);
  await page.addInitScript((v) => localStorage.setItem("yachtlab.session.v1", v), SESSION);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}${extra}#achievements`);
  await expect(page.getByRole("tabpanel", { name: "업적" })).toBeVisible();
  return s;
}

test("업적: 전체 진행률·받은 보상·단계별 시리즈·숨김 업적·카테고리/상태 필터", async ({ page }) => {
  await open(page);
  const panel = page.getByRole("tabpanel", { name: "업적" });
  expect(TOTAL).toBe(143 + 34 - 8);
  await expect(panel.getByText(`달성 ${EARNED.length} / ${TOTAL}`)).toBeVisible();
  const match = panel.locator('[data-unit="series:match"]');
  await expect(match).toContainText("경기 완료");
  await expect(match).toContainText("4/8단계");
  await expect(match).toContainText("142/250");
  await expect(match.getByRole("list", { name: "경기 완료 단계" }).getByRole("listitem")).toHaveCount(8);
  await expect(match.getByRole("listitem", { name: "경기 100회 완료 달성" })).toBeVisible();
  // hidden: x.300 earned is revealed, x.310 stays "???" with no threshold
  await expect(panel.locator('[data-unit="x.300"]')).toContainText("300점 이상");
  await expect(panel.locator('[data-unit="locked"]')).toHaveCount(9); // 10 hidden, x.300 earned
  await expect(panel.locator('[data-unit="locked"]').first()).toContainText("???");
  await expect(panel.locator('[data-unit^="x."]')).toHaveCount(1); // only the earned one carries its id
  await expect(panel.getByText("310점 이상")).toHaveCount(0);

  await panel.getByRole("button", { name: /^주사위·행운/ }).click();
  await expect(panel.locator('[data-unit="series:match"]')).toHaveCount(0);
  await expect(panel.locator('[data-unit="l.firstyacht"]')).toBeVisible();
  await panel.getByRole("button", { name: /^전체/ }).first().click();
  await panel.getByRole("group", { name: "달성 상태" }).getByRole("button", { name: "달성" }).click();
  const done = panel.getByRole("list", { name: "업적 목록" }).locator(".ach-card");
  await expect(done.first()).toBeVisible();
  for (const state of await done.evaluateAll((els) => els.map((e) => e.getAttribute("data-state")))) expect(state).toBe("done");
});

test("업적: 별로 대표 업적을 고르면 이 기기에 저장되고 프로필 슬롯과 같은 값이다", async ({ page }) => {
  await open(page);
  const panel = page.getByRole("tabpanel", { name: "업적" });
  await panel.getByRole("button", { name: "경기 완료 대표 업적으로 설정" }).click();
  const slots = panel.getByRole("list", { name: "대표 업적 슬롯" });
  await expect(slots.locator("li.filled")).toHaveCount(1);
  await expect(slots).toContainText("경기 100회 완료"); // the highest reached step of the series
  await expect(panel.getByRole("button", { name: "경기 완료 대표 업적 해제" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("list", { name: "대표 업적 슬롯" }).locator("li.filled")).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem("yachtlab.profile-pins.v1"))).toContain("a.match.100");
  // not earned → no star
  await expect(panel.getByRole("button", { name: /승리 대표 업적/ })).toHaveCount(0);
});

test("업적: SOCIAL_V2 서버면 대표 업적을 계정에 저장한다(PUT /api/me/profile/pins)", async ({ page }) => {
  const s = await open(page, true);
  const panel = page.getByRole("tabpanel", { name: "업적" });
  await expect(panel.getByText("계정에 저장돼요")).toBeVisible();
  await panel.getByRole("button", { name: "요트 대표 업적으로 설정" }).click();
  await expect.poll(() => s.puts.at(-1)).toEqual(["a.yacht.1"]);
});

for (const vp of [{ w: 320, h: 568 }, { w: 390, h: 844 }, { w: 844, h: 390 }, { w: 768, h: 1024 }, { w: 1440, h: 900 }]) {
  test(`업적 화면 ${vp.w}×${vp.h}: 가로 넘침 없이 카드와 필터가 보인다`, async ({ page }) => {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await open(page);
    const panel = page.getByRole("tabpanel", { name: "업적" });
    await expect(panel.locator(".ach-card").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const over = await panel.locator(".ach-card, .ach-summary, .ach-filters").evaluateAll((els) =>
      els.filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5 || e.scrollWidth > e.clientWidth + 1).length);
    expect(over).toBe(0);
    if (process.env.ACH_SHOTS) await page.screenshot({ path: `${process.env.ACH_SHOTS}/achievements-${vp.w}x${vp.h}.png`, fullPage: true });
  });
}

/* ACHIEVE-2 (D-424, D-428): 143 achievements in 8 categories and the short-landscape layout (MOBILE-2 §4). Emulation only. */
test("업적 143개: 새 8분류·숨김 유지·기기 기록 표시와 보상 안내", async ({ page }) => {
  await open(page);
  const panel = page.getByRole("tabpanel", { name: "업적" });
  await expect(panel.getByText("난이도별 AI 승리는 기기 기록으로 보여 줘요(보상 없음", { exact: false })).toBeVisible();
  await expect(panel.getByText(`달성 ${EARNED.length} / ${TOTAL}`)).toBeVisible();
  const chips = panel.getByRole("group", { name: "업적 카테고리" }).getByRole("button");
  await expect(chips).toHaveText([/^전체/, /^누적 플레이/, /^AI 도전/, /^전략·실력/, /^주사위·행운/, /^온라인·친선/, /^수집·강화/, /^꾸준한 활동/, /^숨김/]);
  await chips.filter({ hasText: "AI 도전" }).click();
  await expect(panel.locator('.ach-card[data-verify="device"]').first()).toContainText("기기 기록");
  await chips.filter({ hasText: "숨김" }).click();
  await expect(panel.locator('.ach-card[data-state="locked"]')).toHaveCount(9); // 10 hidden, x.300 earned
});

for (const vp of [{ w: 568, h: 320 }, { w: 640, h: 360 }, { w: 667, h: 375 }, { w: 740, h: 360 }, { w: 844, h: 390 }, { w: 915, h: 412 }, { w: 932, h: 430 }, { w: 1024, h: 600 }, { w: 1180, h: 820 }]) {
  test(`업적 가로 ${vp.w}×${vp.h}: 넘침 없음, 카드 2열 이상, 분류 칩 한 줄`, async ({ page }) => {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await open(page);
    const panel = page.getByRole("tabpanel", { name: "업적" });
    await expect(panel.locator(".ach-card").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const over = await panel.locator(".ach-card, .ach-summary, .ach-filters").evaluateAll((els) =>
      els.filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5 || e.scrollWidth > e.clientWidth + 1).length);
    expect(over).toBe(0);
    const columns = await panel.locator(".ach-card").evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().left))).size);
    expect(columns).toBeGreaterThanOrEqual(2);
    if (vp.h <= 500) {
      // one line of category chips (scrolls sideways), every chip still reachable and full height for touch
      const tops = await panel.getByRole("group", { name: "업적 카테고리" }).getByRole("button").evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
      expect(tops).toBe(1);
      const last = panel.getByRole("group", { name: "업적 카테고리" }).getByRole("button", { name: /^숨김/ });
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
      expect((await last.boundingBox())!.height).toBeGreaterThanOrEqual(36);
    }
    if (process.env.ACH_SHOTS) await page.screenshot({ path: `${process.env.ACH_SHOTS}/achievements-v2-${vp.w}x${vp.h}.png` });
  });
}
