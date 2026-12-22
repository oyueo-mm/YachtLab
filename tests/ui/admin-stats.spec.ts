import { expect, test, type Page } from "@playwright/test";
import { serveAdminUi } from "../../worker/src/admin/origin";
import { ADMIN_UI } from "../../worker/src/admin/ui.generated";
import { economyStats, itemStats, matchStats, matchingStats, questStats, type DayCounters } from "../../worker/src/admin/stats";
import { adminNav } from "./admin-nav";

/**
 * ADMIN-4C·4D statistics screens against a MOCKED server (loopback, no Worker, no production data). The stats reply
 * is built by the real server aggregation (worker/src/admin/stats.ts) from day counters that start yesterday (UTC),
 * so the screens must show the earlier days as "집계 전", not 0, and never print NaN/Infinity.
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
const ADMIN = "a1." + "y".repeat(43);
// ANALYTICS-1: day rows are KST days (hourly counters summed into KST days)
const utcDay = (offset: number) => new Date(Date.now() + 9 * 3_600_000 - offset * 86_400_000).toISOString().slice(0, 10);

function statsReply(empty: boolean) {
  const days: DayCounters[] = empty ? [] : [
    { day: utcDay(1), "finished.random.completed": 6, "finished.random.forfeit": 1, "finished.ai.completed": 3, "duration.random.totalSec": 3600, "duration.ai.totalSec": 1500, "players.2": 10,
      "queue.join": 14, "match.random": 6, "queue.cancel": 1, "queue.leave": 1, "wait.n": 6, "wait.totalMs": 48000, "queue.hour.12": 9, "queue.hour.03": 5,
      "econ.coins": 1200, "econ.gems": 12, "econ.welcome": 2, "reward.random.win": 4, "balance.100-499": 3, "buy.common.coins": 2, "item.dice.basic": 2, "shop.draw": 3, "draw.hand.pair": 3,
      "quest.done": 5, "quest.allDaily": 1, "quest.id.d.play1": 5, "achievement.unlock": 1 },
    { day: utcDay(0), "finished.random.completed": 2, "queue.join": 2, "match.random": 1, "econ.coins": 300, "spend.coins": 150, "spend.gems": 0, "quest.done": 0 },
  ];
  const range = { from: utcDay(29), to: utcDay(0), days: 30, timezone: "Asia/Seoul" };
  return { days: 30, range, generatedAt: Date.now(), hourlySince: utcDay(1), quality: { exactDays: days.length, partialDays: 0, utcDays: 0, unknownDays: 30 - days.length, basis: days.length ? "kst" : "none" }, ledger: null, from: days[0]?.day ?? null, matches: matchStats(days), matching: matchingStats(days, { waiting: 0, waitMsToday: { n: 2, p50: 4000, p90: 9000 } }), economy: economyStats(days), items: itemStats(days), quests: questStats(days, empty ? null : 4) };
}

async function mock(page: Page, empty = false) {
  await page.addInitScript(([s, server]) => { if (location.origin === server) sessionStorage.setItem("yachtlab.admin.member.v1", s); }, [SESSION, SERVER] as const);
  await page.route(SERVER + "/**", async (route) => {
    const url = new URL(route.request().url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const p = url.pathname;
    if (p.startsWith("/admin")) { const res = serveAdminUi(new Request(url), url, ADMIN_UI)!; return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }); }
    if (p === "/api/auth/config") return json(200, { google: true });
    if (p === "/api/admin/passkey/login-options") return json(200, { enrolled: false, enrollOpen: false });
    if (p === "/api/admin/session") return json(200, { token: ADMIN, role: "owner", permissions: ["stats.read"], writes: false, selfApprove: false, freshMs: 600000 });
    if (p === "/api/admin/overview") return json(200, { activity: { timezone: "Asia/Seoul", since: null, indexedMembers: 0, days: [] }, live: null, usage: null });
    if (p === "/api/admin/stats") return json(200, statsReply(empty));
    if (p === "/api/admin/stats/play") return json(200, { status: "off", trust: "client-reported" });
    if (p === "/api/admin/actions") return json(200, { actions: [] });
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
}

const SCREENS: [string, string][] = [["경기 통계", "일별 종료 경기"], ["매칭 통계", "시간대별 매칭 수요"], ["경제 통계", "일별 코인 발행 · 소비"], ["상품 통계", "상품별 구매 순위"], ["퀘스트·업적", "퀘스트별 완료"]];

test("admin stats: five screens, KST day basis, 집계 전 before the first day, no NaN, no overflow", async ({ page }) => {
  await mock(page);
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
  for (const [menu, chart] of SCREENS) {
    await adminNav(page, menu);
    await expect(page.getByRole("heading", { name: chart })).toBeVisible();
    await expect(page.getByText(/KST 일 단위/).first()).toBeVisible();
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    if (process.env.ADMIN_STATS_SHOTS) await page.screenshot({ path: `${process.env.ADMIN_STATS_SHOTS}/${menu.replace(/[·\s]/g, "")}-${test.info().project.name}.png`, fullPage: true });
  }
  await adminNav(page, "경기 통계");
  await expect(page.locator(".ui-stat", { hasText: "종료 경기 ·" })).toContainText("12");
  await expect(page.locator(".ui-stat", { hasText: "경기 완료율" })).toContainText("91.7%");
  // 28 of the 30 days are before the first stored day: hatched, labelled, and "집계 전" in the table view
  await page.getByRole("figure", { name: /일별 종료 경기/ }).getByRole("button", { name: "표로 보기" }).click();
  await expect(page.getByRole("cell", { name: "집계 전" }).first()).toBeVisible();
  await adminNav(page, "매칭 통계");
  await expect(page.locator(".ui-stat", { hasText: "오늘 대기 p50" })).toContainText("표본 부족");
  await adminNav(page, "경제 통계");
  await expect(page.locator(".ui-stat", { hasText: "코인 소비" }).first()).toContainText("150");
  // ANALYTICS-1: the ledger reconciliation has not run → its card says so (not zeros)
  await expect(page.getByText(/아직 실행한 적 없음/)).toBeVisible();
  // KST period presets
  await expect(page.getByRole("radiogroup", { name: "기간(KST)" })).toBeVisible();
});

test("admin stats: a window with no stored day shows 집계 전, not zeros", async ({ page }) => {
  await mock(page, true);
  await page.goto(SERVER + "/admin/#/matches");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByText("이 기간에는 집계된 기록이 없어요")).toBeVisible();
  await expect(page.locator(".ui-stat", { hasText: "종료 경기 ·" })).toContainText("집계 시작 전");
  await expect(page.locator(".ui-stat", { hasText: "경기 완료율" })).toContainText("집계 시작 전");
});

test("admin stats: 이용자 구분 selector (전체·비로그인·로그인) with a side-by-side summary and no mixed totals", async ({ page }) => {
  await mock(page);
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
  await adminNav(page, "경기 통계");
  const group = page.getByRole("radiogroup", { name: "이용자 구분" });
  await expect(group).toBeVisible();
  await expect(page.getByText("이용자 구분 요약")).toBeVisible();
  await expect(page.getByText("합산 안 함").first()).toBeVisible();
  await group.getByRole("radio", { name: "비로그인", exact: true }).click();
  await expect(page.getByText("이 화면의 서버 기록은 회원 계정 기준이에요")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/NaN|Infinity/);
  await group.getByRole("radio", { name: "로그인", exact: true }).click();
  await expect(page.getByText("이 화면의 서버 기록은 회원 계정 기준이에요")).toHaveCount(0);
});
