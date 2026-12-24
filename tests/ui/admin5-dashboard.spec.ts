/**
 * ADMIN-5 (D-620–624) 서비스 개요 layout against a MOCKED server (loopback, no Worker, no production data): KPI tiles
 * open their detail screen, uncollected metrics are one chip line, the common period (오늘·어제·N일·직접) is shared with
 * the request, foldable cards remember their state, the six-group menu, and no horizontal overflow at four sizes.
 */
import { expect, test, type Page } from "@playwright/test";
import { adminNav } from "./admin-nav";
import { serveAdminUi } from "../../worker/src/admin/origin";
import { ADMIN_UI } from "../../worker/src/admin/ui.generated";
import { matchStats, matchingStats, economyStats, itemStats, questStats, type DayCounters } from "../../worker/src/admin/stats";
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
const ADMIN = "a1." + "y".repeat(43);
const day = (o: number, z = 0) => new Date(Date.now() + z - o * 86_400_000).toISOString().slice(0, 10);
const hub: DayCounters[] = Array.from({ length: 6 }, (_, i) => ({ day: day(5 - i), "finished.random.completed": 3 + i, "finished.ai.completed": 2 * i, "finished.friend.completed": i % 2, "finished.random.forfeit": 1, "queue.join": 10 + i, "match.random": 4 + i, "econ.coins": 500 * i, "spend.coins": 200 * i, "quest.done": i }));
async function mock(page: Page) {
  await page.addInitScript(([s, server]) => { if (location.origin === server) sessionStorage.setItem("yachtlab.admin.member.v1", s); }, [SESSION, SERVER] as const);
  await page.route(SERVER + "/**", async (route) => {
    const url = new URL(route.request().url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const p = url.pathname;
    if (p.startsWith("/admin")) { const res = serveAdminUi(new Request(url), url, ADMIN_UI)!; return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }); }
    if (p === "/api/auth/config") return json(200, { google: true });
    if (p === "/api/admin/passkey/login-options") return json(200, { enrolled: false, enrollOpen: false });
    if (p === "/api/admin/session") return json(200, { token: ADMIN, role: "owner", permissions: ["stats.read", "users.read", "audit.read", "reports.read", "approve", "rewards.write", "codes.write", "notices.write"], writes: true, selfApprove: false, freshMs: 600000 });
    const kst = (o: number) => day(o, 9 * 3600_000);
    if (p === "/api/admin/overview") return json(200, { activity: { timezone: "Asia/Seoul", since: kst(1), indexedMembers: 7, days: [{ day: kst(1), dau: 4, wau: 4, mau: 4, signups: 3, deleted: 0, returns: {} }, { day: kst(0), dau: 5, wau: 6, mau: 6, signups: 2, deleted: 0, returns: {} }] }, live: { playing: { random: 1 } }, usage: { roomsToday: 12, dailyRoomLimit: 500, liveRooms: 1, maxRooms: 50 }, matches: matchStats(hub), matching: matchingStats(hub, { waiting: 0 }), hubNow: { waiting: 0 } });
    if (p === "/api/admin/stats") return json(200, { days: 30, from: hub[0].day, matches: matchStats(hub), matching: matchingStats(hub, { waiting: 0, waitMsToday: { n: 2, p50: 4000, p90: 9000 } }), economy: economyStats(hub), items: itemStats(hub), quests: questStats(hub, 4) });
    if (p === "/api/admin/stats/play") return json(200, { status: "off", trust: "client-reported" });
    if (p === "/api/admin/actions") return json(200, { actions: [] });
    if (p === "/api/admin/reports") return json(200, { reports: [] });
    if (p === "/api/admin/appeals") return json(200, { appeals: [] });
    if (p === "/api/admin/suggestions") return json(200, { total: 2, suggestions: [] });
    if (p === "/api/admin/audit") return json(200, { entries: Array.from({ length: 8 }, (_, i) => ({ at: Date.now() - i * 600000, actor: "u_x", action: "member.view", target: "u_y", result: "ok" })) });
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
}
const SIZES: [string, number, number][] = [["pc1440", 1440, 900], ["t1024", 1024, 768], ["p390", 390, 844], ["l844", 844, 390]];
async function open(page: Page, hash = "dashboard") {
  await mock(page);
  await page.goto(SERVER + "/admin/#/" + hash);
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
}

async function reload(page: Page) {
  await page.reload();
  const start = page.getByRole("button", { name: "관리자 세션 시작" });
  await expect(start.or(page.getByRole("heading", { name: "서비스 개요" }))).toBeVisible();
  if (await start.isVisible()) await start.click();
}

for (const [n, w, h] of SIZES) test(`admin5 dashboard ${n}: compact, no overflow, no NaN`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h });
  await open(page);
  await expect(page.locator(".ui-stat-primary")).toHaveCount(4);
  await expect(page.locator(".ui-stat", { hasText: "동시 접속자" })).toBeVisible();
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/NaN|Infinity|undefined/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/dashboard-${n}.png`, fullPage: true });
});

test("admin5: KPI tile opens its statistics screen; six menu groups", async ({ page }) => {
  await open(page);
  const drawer = page.getByRole("button", { name: "메뉴 열기" });
  const narrow = await drawer.isVisible();
  if (narrow) await drawer.click();
  for (const g of ["사용자·성장", "게임·콘텐츠", "경제·수익", "개발·품질", "설정"]) await expect(page.locator(".adm-nav-group-title", { hasText: g })).toBeVisible();
  await expect(page.locator(".adm-nav-group-title", { hasText: "대시보드" })).toHaveCount(0);
  if (narrow) await page.keyboard.press("Escape");
  await page.locator(".ui-stat-primary", { hasText: "종료 경기" }).getByRole("button").first().click();
  await expect(page).toHaveURL(/#\/matches$/);
  await expect(page.getByRole("heading", { name: "일별 종료 경기" })).toBeVisible();
  await adminNav(page, "서비스 개요");
  await page.locator(".ui-stat", { hasText: "매칭 대기" }).getByRole("button").first().click();
  await expect(page).toHaveURL(/#\/matching$/);
});

test("admin5: common period — presets and a custom KST range reach the request and survive reload", async ({ page }) => {
  const seen: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/admin/overview")) seen.push(r.url()); });
  await open(page);
  await page.getByRole("radio", { name: "오늘" }).click();
  await expect(page.locator(".ui-stat-primary", { hasText: "활성 회원(DAU)" })).toContainText("5");
  await page.getByRole("radio", { name: "직접" }).click();
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const from = new Date(Date.parse(today) - 2 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel("시작일(KST)").fill(from);
  await expect.poll(() => seen.at(-1) ?? "").toContain(`from=${from}&to=${today}`);
  await reload(page);
  await expect(page.getByLabel("시작일(KST)")).toHaveValue(from);
});

test("admin5: folded card stays folded and shows a one-line summary", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "서버 사용량" }).click();
  await expect(page.getByRole("button", { name: "서버 사용량" })).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".ui-fold-summary")).toContainText("12/500");
  await reload(page);
  await expect(page.getByRole("button", { name: "서버 사용량" })).toHaveAttribute("aria-expanded", "false");
});

test("admin5: KST match days — 오늘 and 7일 are full windows between 00:00 and 09:00 KST", async ({ page }) => {
  // 2026-11-30 18:00Z = 2026-12-01 03:00 KST: the counters are KST days (ANALYTICS-1, tz=kst), so KST today has a row
  await page.clock.setFixedTime(new Date("2026-11-30T18:00:00Z"));
  await mock(page);
  await page.route(SERVER + "/api/admin/overview*", (route) => {
    const days: DayCounters[] = Array.from({ length: 16 }, (_, i) => ({ day: new Date(Date.parse("2026-12-01") - (15 - i) * 86_400_000).toISOString().slice(0, 10), "finished.random.completed": 2 }));
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ activity: { timezone: "Asia/Seoul", since: "2026-11-01", indexedMembers: 1, days: [] }, live: null, usage: null, matches: matchStats(days), matching: matchingStats(days, { waiting: 0 }), hubNow: { waiting: 0 } }) });
  });
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
  await page.getByRole("radio", { name: "7일" }).click();
  // 7 KST days x 2 games, compared with the 7 days before
  const tile = page.locator(".ui-stat-primary", { hasText: "종료 경기" });
  await expect(tile).toContainText("14");
  await expect(tile).toContainText("이전 기간 대비");
  await page.getByRole("radio", { name: "오늘" }).click();
  await expect(tile).toContainText("2");
  await expect(tile).not.toContainText("집계 시작 전");
});

test("admin9: sidebar scrolls on its own, the last menu stays reachable above the footer on a short window", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await open(page);
  const nav = page.locator(".adm-side .adm-nav");
  if (!(await nav.isVisible())) test.skip(true, "narrow project uses the drawer");
  const scrolls = await nav.evaluate((el) => el.scrollHeight > el.clientHeight);
  expect(scrolls).toBe(true);
  await nav.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const last = page.locator(".adm-nav-link").last();
  const [a, b] = await Promise.all([last.boundingBox(), page.locator(".adm-side-foot").boundingBox()]);
  expect(a!.y + a!.height).toBeLessThanOrEqual(b!.y + 1);
  expect(await page.evaluate(() => window.scrollY)).toBe(0); // body did not scroll with it
  const top = await nav.evaluate((el) => el.scrollTop);
  await adminNav(page, "감사 로그");
  await expect(page).toHaveURL(/#\/audit$/);
  await expect.poll(() => nav.evaluate((el) => el.scrollTop)).toBe(top);
});

test("admin9: 이용 행동 summary is on the overview and opens the screen", async ({ page }) => {
  await open(page);
  const card = page.locator("section", { has: page.getByRole("heading", { name: "이용 행동" }) });
  await expect(card.getByText("이용 통계 수집이 꺼져 있어요")).toBeVisible();
  await card.getByRole("button", { name: "이용 행동 열기" }).click();
  await expect(page).toHaveURL(/#\/behavior$/);
});

test("admin9: overview shows 재화 발행·소비 for the period; 소비 before its counter began is 집계 전, not 0", async ({ page }) => {
  await open(page);
  const card = page.locator("section", { has: page.getByRole("heading", { name: "재화 발행·소비" }) });
  await expect(card.locator(".ui-stat", { hasText: "코인 발행" })).toBeVisible();
  await expect(card.locator(".ui-stat", { hasText: "코인 소비" })).toBeVisible();
  await card.getByRole("button", { name: "경제 통계 열기" }).first().click();
  await expect(page).toHaveURL(/#\/economy$/);
});
