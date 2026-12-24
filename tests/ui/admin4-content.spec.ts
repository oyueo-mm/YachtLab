import { expect, test, type Page } from "@playwright/test";
import { serveAdminUi } from "../../worker/src/admin/origin";
import { ADMIN_UI } from "../../worker/src/admin/ui.generated";
import { adminNav } from "./admin-nav";

/**
 * ADMIN-4F/4G screens (교환 코드 · 공지사항 · 신고·제재 · 이의제기) against a MOCKED server: no Worker, no account, no
 * production data. Writes are recorded, never executed. Checks the pre-submit policy guidance, confirmations,
 * text-only rendering of member/operator text and no horizontal overflow on a phone.
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
const ADMIN = "a1." + "y".repeat(43);
const XSS = '<img src=x onerror="window.__xss=1"><b>굵게</b>';
const NOW = Date.now();
const U = "u_BBBBBBBBBBBBBBBBBBBBBB";

async function mock(page: Page, writes: boolean, posts: { path: string; body: unknown }[] = []) {
  await page.addInitScript(([s, server]) => { if (location.origin === server) sessionStorage.setItem("yachtlab.admin.member.v1", s); }, [SESSION, SERVER] as const);
  await page.route(SERVER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" } });
    const p = url.pathname;
    if (p.startsWith("/admin")) { const res = serveAdminUi(new Request(url), url, ADMIN_UI)!; return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }); }
    if (p === "/api/admin/passkey/login-options") return json(200, { enrolled: false, enrollOpen: false });
    if (p === "/api/admin/session") return json(200, { token: ADMIN, role: "owner", permissions: ["stats.read", "users.read", "audit.read", "reports.read", "reports.write", "notices.write", "rewards.write", "codes.write", "sanctions.write", "suggestions.write", "approve"], writes, selfApprove: false, freshMs: 600000 });
    if (req.method() === "POST") {
      posts.push({ path: p, body: req.postDataJSON() });
      if (p === "/api/admin/codes") return json(200, { ok: true, actionId: "ac_cccccccccccccccc", code: "AUTOCODE12" });
      return json(200, { ok: true });
    }
    if (p === "/api/admin/overview") return json(200, { activity: { timezone: "UTC", since: "2026-11-28", indexedMembers: 3, days: [{ day: "2026-11-28", dau: 2, wau: 2, mau: 2, signups: 1, deleted: 0, returns: {} }] }, live: { waiting: 0, playing: { random: 0, friend: 0, ai: 0 } }, usage: { roomsToday: 4, dailyRoomLimit: 300 }, flags: { adminWrites: writes, feedback: true }, concurrentVisitors: null });
    if (p === "/api/admin/stats") return json(200, { days: 30, economy: { issued: { coins: 0, gems: 0 }, spent: null, spentSince: null, daily: [] } });
    if (p === "/api/admin/stats/play") return json(200, { status: "off", trust: "client-reported" });
    if (p === "/api/admin/audit") return json(200, { entries: [], next: null });
    if (p === "/api/me") return json(200, { profile: { userId: "u_AAAAAAAAAAAAAAAAAAAAAA", provider: "google", nickname: "운영자", createdAt: Date.UTC(2026, 10, 1) } });
    if (p === "/api/admin/actions") return json(200, { actions: [] });
    if (p === "/api/admin/reports") return json(200, { reports: [{ id: "rp_aaaaaaaaaaaaaaaa", reporter: "u_CCCCCCCCCCCCCCCCCCCCCC", target_type: "user", target_id: U, reason: "harassment", detail: XSS, match_id: null, status: "open", created_at: NOW - 3600_000 }] });
    if (p === "/api/admin/reports/rp_aaaaaaaaaaaaaaaa") return json(200, { report: { id: "rp_aaaaaaaaaaaaaaaa", reporter: "u_CCCCCCCCCCCCCCCCCCCCCC", target_type: "user", target_id: U, reason: "harassment", detail: XSS, match_id: null, status: "open", note: "" }, evidence: null, suggestion: null, history: [{ id: "sn_aaaaaaaaaaaaaaaa", user_id: U, kind: "suspend", reason: "반복 욕설", starts_at: NOW - 86_400_000, until: null, status: "active" }] });
    if (p === "/api/admin/sanctions") return json(200, { sanctions: [{ id: "sn_aaaaaaaaaaaaaaaa", user_id: U, kind: "suspend", reason: "반복 욕설", starts_at: NOW - 86_400_000, until: null, status: "active" }, { id: "sn_bbbbbbbbbbbbbbbb", user_id: U, kind: "restrict", reason: "도배", starts_at: NOW - 86_400_000, until: NOW + 2.5 * 86_400_000, status: "active" }] });
    if (p === "/api/admin/appeals") return json(200, { appeals: [{ id: "ap_aaaaaaaaaaaaaaaa", sanction_id: "sn_aaaaaaaaaaaaaaaa", user_id: U, text: XSS, status: "submitted", answer: "", created_at: NOW - 600_000, updated_at: NOW - 600_000, sanction_kind: "suspend", sanction_reason: "반복 욕설", sanction_status: "active" }] });
    if (p === "/api/admin/suggestions") return json(200, { total: 0, page: 0, pageSize: 20, items: [] });
    if (p === "/api/admin/codes") return json(200, { codes: [
      { id: "cd_aaaaaaaaaaaaaaaa", code: "WINTER2026", title: "겨울 이벤트", coins: 100, gems: 0, starts_at: NOW - 86_400_000, ends_at: Number.MAX_SAFE_INTEGER, max_total: 100, per_account: 1, joined_before: null, status: "active", used: 40 },
      { id: "cd_bbbbbbbbbbbbbbbb", code: "DRAFTCODE1", title: "초안 코드", coins: 0, gems: 5, starts_at: NOW, ends_at: NOW + 86_400_000, max_total: 0, per_account: 2, joined_before: null, status: "draft", used: 0 },
    ] });
    if (/^\/api\/admin\/codes\/cd_[a-z]+\/redemptions$/.test(p)) return json(200, { redemptions: [{ id: "rd_1", user_id: U, n: 1, status: "done", at: NOW - 1000 }] });
    if (p === "/api/admin/notices") return json(200, { notices: [{ id: "nt_aaaaaaaaaaaaaaaa", kind: "maintenance", title: "정기 점검", body: XSS, important: true, publishAt: NOW - 3600_000, endAt: null, status: "published", updatedAt: NOW - 3600_000 }] });
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
}
async function open(page: Page, label: string) {
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
  await adminNav(page, label);
}
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

test("교환 코드: 둘 다 무제한은 제출 전에 막고, 발행 가능량·상태·사용 이력을 보여 준다", async ({ page }) => {
  const posts: { path: string; body: unknown }[] = [];
  await mock(page, true, posts);
  await open(page, "교환 코드");
  await expect(page.getByRole("heading", { name: "교환 코드", level: 1 })).toBeVisible();
  await expect(page.getByRole("row", { name: /WINTER2026/ })).toContainText("사용 중");
  await expect(page.getByRole("row", { name: /WINTER2026/ })).toContainText("40 / 100");
  await expect(page.getByRole("row", { name: /DRAFTCODE1/ })).toContainText("초안");

  await page.getByRole("textbox", { name: /^코드 이름/ }).fill("테스트 코드");
  await page.getByRole("textbox", { name: /^코인/ }).fill("50");
  await page.getByRole("radiogroup", { name: "전체 사용 횟수" }).getByRole("radio", { name: "무제한" }).click();
  await page.getByRole("radiogroup", { name: "계정별 사용 횟수" }).getByRole("radio", { name: "무제한" }).click();
  await expect(page.getByText("허용되지 않는 조합이에요")).toBeVisible();
  await expect(page.getByRole("button", { name: "코드 초안 만들기" })).toBeDisabled();
  await page.getByRole("radiogroup", { name: "계정별 사용 횟수" }).getByRole("radio", { name: "횟수 지정" }).click();
  await expect(page.getByText("허용되지 않는 조합이에요")).toHaveCount(0);
  await expect(page.getByText("승인 때 총 발행량 입력")).toBeVisible();
  await page.getByRole("button", { name: "코드 초안 만들기" }).click();
  await expect(page.getByText("AUTOCODE12")).toBeVisible();
  expect(posts).toEqual([{ path: "/api/admin/codes", body: expect.objectContaining({ title: "테스트 코드", coins: 50, gems: 0, maxTotal: "unlimited", perAccount: 1, endsAt: null }) }]);

  await page.getByRole("row", { name: /WINTER2026/ }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("60회")).toBeVisible(); // 남은 횟수
  await expect(drawer.getByRole("cell", { name: "지급 완료" })).toBeVisible();
  await drawer.getByRole("button", { name: "비활성화" }).click();
  await expect(page.getByRole("dialog", { name: "코드를 비활성화할까요?" })).toBeVisible();
  await page.getByRole("dialog", { name: "코드를 비활성화할까요?" }).getByRole("button", { name: "취소" }).click();
  expect(posts.some((x) => x.path.endsWith("/deactivate"))).toBe(false);
});

test("공지사항: 미리보기는 텍스트로, 게시는 확인 뒤에만 보낸다", async ({ page }) => {
  const posts: { path: string; body: unknown }[] = [];
  await mock(page, true, posts);
  await open(page, "공지사항");
  await expect(page.getByRole("row", { name: /정기 점검/ })).toContainText("게시 중");
  await page.getByRole("textbox", { name: /^제목/ }).fill("새 이벤트");
  await page.getByRole("textbox", { name: /^내용/ }).fill(XSS);
  await page.locator(".ui-check", { hasText: "중요 공지" }).click();
  await expect(page.getByText("앱 상단 배너", { exact: true })).toBeVisible();
  await expect(page.locator(".ui-pre", { hasText: "<b>굵게</b>" })).toBeVisible();
  await page.getByRole("button", { name: "게시", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "공지를 게시할까요?" });
  await expect(dlg).toContainText("상단 배너");
  expect(posts).toHaveLength(0);
  await dlg.getByRole("button", { name: "지금 게시" }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toEqual({ path: "/api/admin/notices", body: expect.objectContaining({ title: "새 이벤트", status: "published", important: true, endAt: null }) });
  await page.getByRole("row", { name: /정기 점검/ }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "게시 종료" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});

test("신고·제재와 이의제기: 상세 서랍, 무기한 표시, 최종 처리 확인", async ({ page }) => {
  const posts: { path: string; body: unknown }[] = [];
  await mock(page, true, posts);
  await open(page, "신고·제재");
  await page.getByRole("row", { name: /괴롭힘/ }).click();
  const drawer = page.getByRole("dialog", { name: "신고 검토" });
  await expect(drawer.locator(".ui-pre", { hasText: "<b>굵게</b>" })).toBeVisible();
  await expect(drawer.getByText("무기한")).toBeVisible();
  await drawer.getByRole("button", { name: "기각" }).click();
  await page.getByRole("dialog", { name: "신고를 기각할까요?" }).getByRole("button", { name: "기각" }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toEqual({ path: "/api/admin/reports/rp_aaaaaaaaaaaaaaaa", body: { status: "dismissed", note: "" } });
  await page.keyboard.press("Escape");
  await page.getByRole("radio", { name: "제재 이력" }).click();
  await expect(page.getByText("3일 남음")).toBeVisible();

  await adminNav(page, "이의제기");
  await page.locator("#feed-appeals").getByRole("row", { name: /반복 욕설|이용 정지/ }).first().click(); // 같은 묶음의 신고·제재 화면도 이어져 있어요
  const ap = page.getByRole("dialog", { name: "이의제기 검토" });
  await expect(ap.getByRole("button", { name: "인용(제재 해제)" })).toBeDisabled(); // answer required first
  await ap.getByLabel(/답변/).fill("확인 결과 오인 신고였어요.");
  await ap.getByRole("button", { name: "인용(제재 해제)" }).click();
  await expect(page.getByRole("dialog", { name: "이의제기를 인용할까요?" })).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});

for (const [w, h] of [[390, 844], [844, 390]] as const) {
  test(`content screens ${w}x${h}: no horizontal overflow`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await mock(page, false);
    await open(page, "교환 코드");
    await expect(page.getByRole("button", { name: "코드 초안 만들기" })).toBeDisabled();
    await noOverflow(page);
    for (const m of ["공지사항", "신고·제재", "이의제기", "사용자 제안"]) {
      await adminNav(page, m);
      await expect(page.getByRole("heading", { name: m, level: 1 })).toBeVisible();
      await noOverflow(page);
    }
  });
}
