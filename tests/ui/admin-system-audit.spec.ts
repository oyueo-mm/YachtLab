import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { serveAdminUi } from "../../worker/src/admin/origin";
import { ADMIN_UI } from "../../worker/src/admin/ui.generated";
import { adminNav } from "./admin-nav";

/**
 * ADMIN-4H: 시스템 상태 (readable feature names, display only, usage against limits) and 감사 로그 (server-side
 * action/actor filters, page-local result filter, saved filter, detail drawer, CSV with formula guarding).
 * Mocked loopback server only.
 */
const SERVER = "http://127.0.0.1:8798";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
const ADMIN = "a1." + "y".repeat(43);
const ACTOR = "u_AAAAAAAAAAAAAAAAAAAAAA";
const NOW = Date.now();
const entry = (seq: number, action: string, result: string, detail: unknown = {}, target = "") => ({ seq, at: NOW - seq * 60_000, actor: ACTOR, role: "owner", action, target, result, detail });

async function mock(page: Page, auditCalls: string[]) {
  await page.addInitScript(([s, server]) => { if (location.origin === server) sessionStorage.setItem("yachtlab.admin.member.v1", s); }, [SESSION, SERVER] as const);
  await page.route(SERVER + "/**", async (route) => {
    const url = new URL(route.request().url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const p = url.pathname;
    if (p.startsWith("/admin")) { const res = serveAdminUi(new Request(url), url, ADMIN_UI)!; return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }); }
    if (p === "/api/auth/config") return json(200, { google: true });
    if (p === "/api/admin/passkey/login-options") return json(200, { enrolled: false, enrollOpen: false });
    if (p === "/api/admin/session") return json(200, { token: ADMIN, role: "owner", permissions: ["stats.read", "audit.read"], writes: false, selfApprove: false, freshMs: 600000 });
    if (p === "/api/admin/overview") return json(200, { activity: { timezone: "KST", since: null, indexedMembers: 0, days: [] }, live: null, usage: null });
    if (p === "/api/admin/stats") return json(200, { days: 30, economy: { issued: { coins: 0, gems: 0 }, spent: null, spentSince: null, daily: [] } });
    if (p === "/api/admin/stats/play") return json(200, { status: "off", trust: "client-reported" });
    if (p === "/api/admin/system") return json(200, {
      worker: { ok: true, at: NOW },
      flags: { signIn: true, economy: true, diceDraw: false, adminWrites: true, approval: "single-operator", feedback: true, attachments: false, friendResidueCleanup: "dry-run" },
      usage: { roomsToday: 290, dailyRoomLimit: 300, liveRooms: 3, maxRooms: 200 },
      hubNow: { waiting: 2, publicRooms: 1, activeRandom: 0, waitMsToday: { n: 2, p50: 1000, p90: 4000 } },
      system: { errors: null, errorsSince: null, daily: null, cleanup: {}, missing: ["전체 요청량·CPU·지연(Cloudflare 대시보드의 Workers 분석에서 확인)"] },
      adminEvents: [entry(1, "session.create", "ok", { method: "passkey" })],
    });
    if (p === "/api/admin/audit") {
      auditCalls.push(url.search);
      const before = Number(url.searchParams.get("before") ?? 0);
      if (before) return json(200, { entries: [entry(60, "member.view", "ok", {}, "u_CCCCCCCCCCCCCCCCCCCCCC")], next: null });
      return json(200, { entries: [entry(1, "session.create", "ok"), entry(2, "denied", "forbidden", { need: "approve" }, "/api/admin/actions"), entry(3, "code.create", "failed", { note: "=HYPERLINK(\"http://x\")" }, "=1+1")], next: 3 });
    }
    if (["/api/admin/actions", "/api/admin/reports", "/api/admin/appeals", "/api/admin/suggestions"].includes(p)) return json(200, { actions: [], reports: [], appeals: [], items: [] });
    // The continuous scroll preloads neighbouring screens whose reads are not mocked here. The server's "없는 주소입니다."
    // 404 is also how a lost admin session is answered (admin-client.ts), so it would sign this page out mid-test.
    if (p.startsWith("/api/admin/")) return json(503, { error: { code: "NOT_MOCKED", message: "시험 목에 없는 응답입니다." } });
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
}
async function open(page: Page, calls: string[]) {
  await mock(page, calls);
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
}
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

test("시스템 상태: readable feature names (no toggles), raw values in detail, usage meters", async ({ page }) => {
  await open(page, []);
  await adminNav(page, "시스템 상태");
  const flags = page.getByRole("region", { name: "기능 상태" });
  await expect(flags.getByRole("row", { name: /경제 시스템.*켜짐/ })).toBeVisible();
  await expect(flags.getByRole("row", { name: /주사위 뽑기.*꺼짐/ })).toBeVisible();
  await expect(flags.getByRole("row", { name: /친구 잔여 데이터 정리.*점검만/ })).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect(page.locator("main input[type=checkbox]")).toHaveCount(0);
  await flags.getByRole("row", { name: /관리자 쓰기/ }).click();
  const drawer = page.getByRole("dialog", { name: "관리자 쓰기" });
  await expect(drawer).toContainText("adminWrites");
  await expect(drawer).toContainText("ADMIN_WRITES");
  await drawer.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByRole("meter", { name: "오늘 만든 방" })).toHaveAttribute("aria-valuetext", /290 \/ 300/);
  await expect(page.locator(".ui-meter", { hasText: "오늘 만든 방" })).toContainText("한도 임박");
  await expect(page.getByText("표본 부족").first()).toBeVisible();
  await expect(page.locator(".ui-stat", { hasText: "서버 오류" })).toContainText("집계 시작 전");
  await expect(page.getByRole("region", { name: "최근 관리 이벤트" })).toContainText("관리자 로그인");
  await noOverflow(page);
});

test("감사 로그: server filters, page filter, saved filter, detail, CSV guarded", async ({ page }) => {
  const calls: string[] = [];
  await open(page, calls);
  await adminNav(page, "감사 로그");
  const table = page.getByRole("region", { name: "감사 로그" });
  await expect(table.getByRole("row")).toHaveCount(4);
  await expect(table).toContainText("권한 거부");
  // server-side action prefix filter
  await page.getByRole("button", { name: /작업 종류/ }).click();
  await page.getByRole("option", { name: "교환 코드" }).click();
  await expect.poll(() => calls.at(-1)).toBe("?action=code");
  // actor filter: invalid → not sent; valid → sent
  const actor = page.getByRole("textbox", { name: "관리자 ID" });
  await actor.fill("u_short");
  await actor.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "24자" })).toBeVisible();
  expect(calls.some((c) => c.includes("actor="))).toBe(false);
  await actor.fill(ACTOR);
  await actor.press("Enter");
  await expect.poll(() => calls.at(-1)).toBe(`?action=code&actor=${ACTOR}`);
  // the action filter survives a reload (saved), the actor id does not (not a UI preference)
  await page.reload();
  const start = page.getByRole("button", { name: "관리자 세션 시작" });
  await start.or(page.getByRole("heading", { name: "감사 로그" })).first().waitFor();
  if (await start.isVisible()) await start.click();
  if (!(await page.getByRole("heading", { name: "감사 로그" }).isVisible())) await adminNav(page, "감사 로그");
  await expect.poll(() => calls.at(-1)).toBe("?action=code");
  await page.getByRole("button", { name: "필터 초기화" }).click();
  await expect.poll(() => calls.at(-1)).toBe("");
  // page-local result filter
  await page.getByRole("button", { name: /결과\(이 페이지\)/ }).click();
  await page.getByRole("option", { name: "거부·권한 없음" }).click();
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(page.getByText("이 페이지 3건 중 1건")).toBeVisible();
  await page.getByRole("button", { name: /결과\(이 페이지\)/ }).click();
  await page.getByRole("option", { name: "모든 결과" }).click();
  // detail drawer
  await table.getByRole("row", { name: /권한 거부/ }).click();
  const drawer = page.getByRole("dialog", { name: "권한 거부" });
  await expect(drawer).toContainText("/api/admin/actions");
  await expect(drawer).toContainText('"need": "approve"');
  await drawer.getByRole("button", { name: "닫기" }).click();
  // CSV: current page rows only, formula cells prefixed with '
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "CSV 내보내기" }).click()]);
  const csv = await readFile((await dl.path())!, "utf8");
  expect(csv.split("\r\n")).toHaveLength(4);
  expect(csv).toContain(`"'=1+1"`);
  expect(csv).not.toMatch(/(^|,)=/m);
  // cursor paging
  await page.getByRole("button", { name: "다음 페이지" }).click();
  await expect.poll(() => calls.at(-1)).toBe("?before=3");
  await expect(table).toContainText("회원 상세 조회");
  await noOverflow(page);
});

for (const [w, h] of [[390, 844], [844, 390], [1024, 768], [1440, 900]] as const) {
  test(`system & audit fit ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page, []);
    await adminNav(page, "시스템 상태");
    await expect(page.getByRole("heading", { name: "시스템 상태" })).toBeVisible();
    await noOverflow(page);
    await adminNav(page, "감사 로그");
    await expect(page.getByRole("region", { name: "감사 로그" })).toBeVisible();
    await noOverflow(page);
  });
}
