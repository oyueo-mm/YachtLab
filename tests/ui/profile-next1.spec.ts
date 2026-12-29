import { expect, test, type Page, type Route } from "@playwright/test";
import { DEFAULT_LOADOUT, publicLook } from "../../src/economy/live/catalog";

/**
 * PROFILE (NEXT-1 §4, D-267~269): records & achievements profile with a mocked signed-in server.
 *  - 전적 numbers never wrap (one line per tile) from 320 px to PC
 *  - 최근 경기: type (빠른·친구·다인전·AI·1인), real end reason, game review or 결과 상세
 *  - 대표 업적 in the header, theme collections with item pictures and progress
 *  - account management only in the separate settings area (#account): logout and deletion kept
 *  - back from 전체 기록 or a closed review returns to the same scroll position
 * PROFILE_SHOTS=<dir> saves screenshots (emulated viewports, not real devices).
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
    localStorage.setItem("yachtlab.profile-pins.v1", JSON.stringify(["a.match.100", "l.firstyacht"]));
  }, SESSION);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#${hash}`);
}
const recent = (page: Page) => page.getByRole("region", { name: "최근 경기" });

test("최근 경기: 경기 유형·실제 종료 사유·리뷰 또는 결과 상세", async ({ page }) => {
  await open(page);
  const list = recent(page);
  await expect(list.locator("li").first()).toBeVisible({ timeout: 15_000 });
  await expect(list).toContainText("빠른 대전");
  await expect(list).toContainText("상대 기권");
  await expect(list).toContainText("친구 대전");
  await expect(list).toContainText("시간 초과");
  await expect(list).toContainText("온라인 다인전 · 4인 중 2위");
  const multi = list.locator("li", { hasText: "4인 중 2위" });
  await expect(multi.getByRole("button", { name: "게임 리뷰" })).toHaveCount(0); // no 기보 for 4 players
  await multi.getByRole("button", { name: "결과 상세" }).click();
  await expect(multi.locator(".profile-result-card")).toContainText("요트");
  await expect(multi.locator(".profile-result-card")).toContainText("총점");
  await expect(list.locator("li", { hasText: "상대 기권" }).getByRole("button", { name: "게임 리뷰" })).toBeVisible();
});

test("대표 업적은 프로필 머리에, 테마 컬렉션은 아이템 그림과 수집률로 보인다", async ({ page }) => {
  await open(page);
  const pins = page.locator(".profile-hero .profile-pins li");
  await expect(pins).toHaveCount(2, { timeout: 15_000 });
  await expect(pins.first()).toContainText("경기 100회 완료");
  await page.getByRole("tab", { name: "업적" }).click();
  const ach = page.getByRole("region", { name: "업적" });
  await expect(ach.getByRole("progressbar", { name: "업적 달성률" })).toHaveAttribute("aria-valuenow", "6");
  await expect(ach.getByRole("link", { name: /업적 전체 보기/ })).toHaveAttribute("href", "#achievements");
  await page.getByRole("tab", { name: "꾸미기" }).click();
  await expect(page.locator(".profile-theme")).toHaveCount(6); // the nearest themes first, the rest on request
  await page.getByRole("button", { name: "전체 보기" }).click();
  expect(await page.locator(".profile-theme").count()).toBeGreaterThan(6);
  const lightning = page.locator(".profile-theme", { hasText: "번개" });
  await expect(lightning).toHaveClass(/complete/); // dice.thunder + board.storm + emote.bolt
  await expect(lightning.locator(".profile-theme-items li.owned")).toHaveCount(3);
  await expect(page.locator(".profile-theme", { hasText: "우주" }).locator(".profile-theme-items li.missing")).toHaveCount(2);
});

test("계정 관리는 별도 설정 영역: 프로필에는 없고 #account에 로그아웃·계정 삭제가 있다", async ({ page }) => {
  await open(page);
  const profile = page.locator("section.profile");
  await expect(profile.locator(".profile-grid")).toBeVisible({ timeout: 15_000 });
  await expect(profile.getByRole("button", { name: "계정 삭제" })).toHaveCount(0);
  await expect(profile.getByRole("button", { name: "로그아웃", exact: true })).toHaveCount(0);
  await profile.getByRole("link", { name: "설정", exact: true }).click();
  await expect(page).toHaveURL(/#account$/);
  const settings = page.locator("section.profile");
  await expect(settings.getByRole("button", { name: "로그아웃", exact: true })).toBeVisible();
  await expect(settings.getByRole("button", { name: "모든 기기에서 로그아웃" })).toBeVisible();
  await expect(settings.getByRole("button", { name: "계정 삭제" })).toBeVisible();
  await expect(settings.locator(".profile-grid")).toHaveCount(0);
  await settings.getByRole("button", { name: "계정 삭제" }).click();
  await expect(page.getByRole("dialog")).toContainText("되돌릴 수 없어요"); // confirmation kept
});

test("전체 기록에서 뒤로 오거나 리뷰를 닫으면 프로필 위치가 그대로다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await open(page);
  // Diagnostics for an intermittent CI failure (fresh visit restored to the old spot): every popstate with the
  // history state and time, attached to the failure message below.
  await page.evaluate(() => {
    const log: string[] = ((window as unknown as { __nav: string[] }).__nav = []);
    const t0 = Date.now();
    const note = (what: string) => log.push(`${Date.now() - t0}ms ${what} idx=${history.state?.idx} ov=${history.state?.overlay} ${location.hash} y=${Math.round(scrollY)}`);
    addEventListener("popstate", () => note("pop"));
    addEventListener("hashchange", () => note("hash"));
    // DEVOPS-8: who wrote the scroll memory and who moved the page (stack top), so a failure names the writer instead of only the state.
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, k: string, v: string) {
      if (k === "yachtlab.scroll-memory.v1") { try { const e = JSON.parse(v).profile; note(`mem y=${e?.y} entry=${e?.entry}`); } catch { /* not json */ } }
      return setItem.call(this, k, v);
    };
    const scrollTo = window.scrollTo.bind(window) as (...a: unknown[]) => void;
    (window as unknown as { scrollTo: (...a: unknown[]) => void }).scrollTo = (...a: unknown[]) => {
      const first = (new Error().stack ?? "").split("\n").slice(2, 4).map((l) => l.trim().replace(/^at /, "").replace(/\(?https?:\/\/[^)]*\/assets\//, "(")).join(" < ");
      note(`scrollTo ${JSON.stringify(a)} by ${first}`);
      scrollTo(...a);
    };
    for (const m of ["pushState", "replaceState", "back"] as const) {
      const orig = history[m].bind(history) as (...a: unknown[]) => void;
      (history as unknown as Record<string, unknown>)[m] = (...a: unknown[]) => { note(m); orig(...a); };
    }
  });
  await expect(recent(page).locator("li").first()).toBeVisible({ timeout: 15_000 });
  const link = recent(page).getByRole("link", { name: /전체 기록/ });
  // a fixed position just above the link (wheel scrolling is smooth and may still be moving when measured)
  await link.evaluate((e) => window.scrollTo({ top: e.getBoundingClientRect().top + scrollY - 300, behavior: "instant" }));
  await page.waitForTimeout(300);
  const y = await page.evaluate(() => Math.round(scrollY));
  expect(y).toBeGreaterThan(200);
  await link.click();
  await expect(page).toHaveURL(/#records$/);
  await page.goBack();
  await expect(page).toHaveURL(/#profile$/);
  // the server records come back late on a slow runner; the restore waits for them (scroll-memory `ready`)
  await expect(recent(page).locator("li", { hasText: "상대 기권" })).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => page.evaluate(() => Math.round(scrollY)), { timeout: 10_000 }).toBeGreaterThan(y - 4);
  await page.waitForTimeout(600); // the restore lets go 0.3 s after the spot is held and the page stops growing
  expect(await page.evaluate(() => Math.round(scrollY))).toBeLessThan(y + 4);
  // review dialog: open and close, the page stays where it was
  const row = recent(page).locator("li", { hasText: "상대 기권" });
  await row.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => Math.round(scrollY));
  await row.getByRole("button", { name: "게임 리뷰" }).click();
  const dialog = page.getByRole("dialog", { name: "게임 리뷰" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(before);
  // The app steps the history back over the closed review's entry on the next tick (nav-history.ts); on a loaded
  // runner that traversal can land after the next hash change. Let it finish before navigating.
  await expect.poll(() => page.evaluate(() => history.state?.overlay === undefined)).toBe(true);
  // a fresh visit from the menu still starts at the top
  // Wait for the menu page to be shown before going back to the profile: two hash changes in a row on a loaded
  // runner are delivered together, the app sees a profile -> profile "move" and never scrolls to the top (seen in CI).
  await page.evaluate(() => (location.hash = "#home"));
  await expect(page.locator("section.profile")).toHaveCount(0);
  await page.evaluate(() => (location.hash = "#profile"));
  await expect(page.locator("section.profile .profile-grid")).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(400);
  // On a failure the message carries the scroll memory and history state, which is what the restore decides from.
  const state = await page.evaluate(() => JSON.stringify({ y: scrollY, idx: history.state?.idx, hash: location.hash, memory: sessionStorage.getItem("yachtlab.scroll-memory.v1") }));
  const nav = await page.evaluate(() => (window as unknown as { __nav?: string[] }).__nav?.join(" | "));
  expect(await page.evaluate(() => scrollY), `fresh profile visit must start at the top: ${state} nav=${nav}`).toBeLessThan(5);
});

const SIZES = [[320, 568], [360, 740], [390, 844], [430, 932], [568, 320], [844, 390], [768, 1024], [1024, 768], [1440, 900]] as const;
for (const [w, h] of SIZES) {
  test(`전적 숫자 한 줄·가로 넘침 없음 ${w}x${h}`, async ({ page }, info) => {
    test.skip(info.project.name === "mobile", "sizes are explicit");
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    await expect(page.getByRole("region", { name: "대전 전적" }).locator(".profile-kpis")).toBeVisible({ timeout: 15_000 });
    const wrapped = await page.locator(".profile-kpis dd, .solo-kpis dd, .profile-wdl-rate b, .profile-wdl-text").evaluateAll((els) =>
      els.filter((e) => { const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.3; return e.getBoundingClientRect().height > lh * 1.6; }).map((e) => e.textContent));
    expect(wrapped).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    // the opponent has its own line (not squeezed by the review button) and a short nickname is never cut
    const friend = recent(page).locator(".profile-opponent", { hasText: "vs 친구" });
    await expect(friend).toBeVisible();
    expect(await friend.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    expect(await page.locator(".profile-name").evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    const outside = () => page.locator(".profile-card *").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length);
    expect(await outside()).toBe(0);
    for (const tab of ["꾸미기", "업적"]) {
      await page.getByRole("tab", { name: tab }).click();
      await expect(page.getByRole("tabpanel", { name: tab }).locator(".profile-card").first()).toBeVisible();
      expect(await outside(), tab).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tab).toBe(true);
    }
    const groups = await page.locator(".profile-ach-groups b").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height > parseFloat(getComputedStyle(e).fontSize) * 2.2).length);
    expect(groups).toBe(0);
    await page.getByRole("tab", { name: "경기 기록" }).click();
    if (process.env.PROFILE_SHOTS) {
      // item pictures load when they come near the screen: scroll through once like a player would
      for (let y = 0; y < (await page.evaluate(() => document.documentElement.scrollHeight)); y += h / 2) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(120); }
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(300);
    }
    if (process.env.PROFILE_SHOTS) await page.screenshot({ path: `${process.env.PROFILE_SHOTS}/profile-${w}x${h}.png`, fullPage: true });
  });
}


test("탭: 화살표로 옮기고, 업적 화면에서 뒤로 오면 보던 탭, 메뉴에서 새로 들어오면 경기 기록", async ({ page }) => {
  await open(page);
  const tab = (name: string) => page.getByRole("tab", { name });
  await expect(tab("경기 기록")).toHaveAttribute("aria-selected", "true", { timeout: 15_000 });
  await tab("경기 기록").focus();
  await page.keyboard.press("ArrowRight");
  await expect(tab("꾸미기")).toBeFocused();
  await expect(page.getByRole("region", { name: "장착 중인 꾸미기" })).toBeVisible();
  await tab("업적").click();
  await page.getByRole("region", { name: "업적" }).getByRole("link", { name: /업적 전체 보기/ }).click();
  await expect(page.locator("section.profile")).toHaveCount(0);
  await page.goBack();
  await expect(tab("업적")).toHaveAttribute("aria-selected", "true");
  await page.evaluate(() => (location.hash = "#home"));
  await expect(page.locator("section.profile")).toHaveCount(0);
  await page.evaluate(() => (location.hash = "#profile"));
  await expect(tab("경기 기록")).toHaveAttribute("aria-selected", "true");
});
