/**
 * DEV-DASHBOARD-1 (D-930): the five development screens against a MOCKED server (loopback, no GitHub, no Worker).
 * The snapshot is the REAL one built from this checkout's task records and MASTER-ROADMAP; only the GitHub "live" part
 * is a fixture shaped like the Worker's reply. Checks: every screen renders from data, nothing is NaN/undefined, no
 * horizontal overflow at four sizes, the OWNER list de-duplicates, links open github.com only.
 */
import { expect, test, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { adminNav } from "./admin-nav";
import { serveAdminUi } from "../../worker/src/admin/origin";
import { ADMIN_UI } from "../../worker/src/admin/ui.generated";
// @ts-expect-error plain ESM script without types
import { buildSnapshot } from "../../scripts/dev/dev-snapshot.mjs";
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
const ADMIN = "a1." + "y".repeat(43);
const snapshot = buildSnapshot(resolve(import.meta.dirname, "../.."));
const run = (id: number, name: string, o: Record<string, unknown> = {}) => ({ id, name, status: "completed", conclusion: "success", sha: "abcdef0", branch: "main", event: "push", url: "https://github.com/oyueo-mm/YachtLab/actions/runs/" + id, at: new Date(Date.now() - id * 3_600_000).toISOString(), ...o });
const first = snapshot.tasks.find((t: { prs: number[]; status: string }) => t.prs.length && t.status !== "done");
const live = {
  main: { sha: "abcdef0123456", short: "abcdef0", url: "https://github.com/oyueo-mm/YachtLab/commit/abcdef0", subject: "Merge pull request #413", at: new Date(Date.now() - 3_600_000).toISOString(), ci: run(1, "Test and deploy YachtLab") },
  prs: {
    open: [{ number: first?.prs[0] ?? 414, title: "test(ui): 자동 UI 품질 검증", draft: false, sha: "1111111", branch: "b", updatedAt: new Date().toISOString(), url: "https://github.com/oyueo-mm/YachtLab/pull/414", author: "x", autoMerge: false, ci: { status: "completed", conclusion: "success", url: "https://github.com/oyueo-mm/YachtLab/actions/runs/5" } }],
    recent: [{ number: 413, title: "mobile regress 2", merged: true, at: new Date(Date.now() - 7_200_000).toISOString(), url: "https://github.com/oyueo-mm/YachtLab/pull/413", mergeSha: "d771cbe" }],
  },
  deploy: {
    frontends: [{ id: "pages", label: "게임 화면(GitHub Pages)", url: "u", build: "abcdef0-m1", sha: "abcdef0", matchesMain: true }, { id: "site", label: "공식 주소", url: "u", error: "GitHub 응답 오류(HTTP 500)" }],
    worker: { source: "GitHub Actions 배포 기록(Cloudflare 활성 버전을 직접 조회한 값이 아님)", lastSuccess: run(2, "Deploy YachtLab Online Worker (manual)", { sha: "0000000" }), behindMain: true, latestAuto: run(3, "Deploy YachtLab Online Worker (automatic)", { conclusion: "failure" }), latestManual: run(2, "x") },
    site: run(4, "Deploy YachtDiceLab site"), awaitingApproval: [run(9, "Deploy YachtLab Online Worker (manual)", { status: "waiting", conclusion: null })],
    failure: { run: run(3, "Deploy YachtLab Online Worker (automatic)", { conclusion: "failure" }), jobs: [{ name: "deploy", url: "https://github.com/oyueo-mm/YachtLab/actions/runs/3/job/1", step: "Release" }] },
    history: [run(1, "Test and deploy YachtLab"), run(2, "Deploy YachtLab Online Worker (manual)", { sha: "0000000" }), run(3, "Deploy YachtLab Online Worker (automatic)", { conclusion: "failure" })],
  },
  quality: { visualQa: run(7, "Visual QA matrix"), liveCheck: null, liveCheckAfterDeploy: null },
  rateRemaining: 4890,
};
async function mock(page: Page, fail: { snapshot?: boolean; live?: boolean } = {}) {
  await page.addInitScript(([s, server]) => { if (location.origin === server) sessionStorage.setItem("yachtlab.admin.member.v1", s); }, [SESSION, SERVER] as const);
  await page.route(SERVER + "/**", async (route) => {
    const url = new URL(route.request().url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const p = url.pathname;
    if (p.startsWith("/admin")) { const res = serveAdminUi(new Request(url), url, ADMIN_UI)!; return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }); }
    if (p === "/api/auth/config") return json(200, { google: true });
    if (p === "/api/admin/passkey/login-options") return json(200, { enrolled: false, enrollOpen: false });
    if (p === "/api/admin/session") return json(200, { token: ADMIN, role: "viewer", permissions: ["stats.read"], writes: false, approval: "two-person", expiresAt: Date.now() + 3_600_000, maxAt: Date.now() + 14_400_000 });
    const env = (part: string, data: unknown) => ({ part, authenticated: false, ttlMs: 600_000, ageMs: 1000, stale: false, at: Date.now() - 1000, data });
    if (p === "/api/admin/dev/snapshot" && fail.snapshot) return json(502, { error: { code: "UPSTREAM", message: "작업 기록 스냅샷 파일이 아직 없어요(dev-snapshot 브랜치 미생성)" } });
    if (p === "/api/admin/dev/live" && fail.live) return json(502, { error: { code: "UPSTREAM", message: "GitHub 사용량 한도 또는 권한 부족(HTTP 403)" } });
    if (p === "/api/admin/dev/snapshot") return json(200, env("snapshot", snapshot));
    if (p === "/api/admin/dev/live") return json(200, env("live", live));
    if (p === "/api/admin/actions") return json(200, { actions: [] });
    if (p === "/api/admin/reports") return json(200, { reports: [] });
    if (p === "/api/admin/appeals") return json(200, { appeals: [] });
    if (p === "/api/admin/suggestions") return json(200, { total: 0, suggestions: [] });
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
}
async function open(page: Page, hash: string, heading: string, fail: { snapshot?: boolean; live?: boolean } = {}) {
  await mock(page, fail);
  await page.goto(SERVER + "/admin/#/" + hash);
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
}
const SIZES: [string, number, number][] = [["pc1440", 1440, 900], ["t1024", 1024, 768], ["p390", 390, 844], ["l844", 844, 390]];
const SCREENS: [string, string][] = [["dev", "개발 현황"], ["owner", "OWNER 할 일"], ["roadmap", "개발 로드맵"], ["deploy", "배포·버전"], ["quality", "품질 검증"]];

for (const [hash, heading] of SCREENS) for (const [n, w, h] of SIZES) test(`dev dashboard ${hash} ${n}: renders real records, no overflow`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h });
  await open(page, hash, heading);
  await expect(page.locator("main")).not.toContainText(/NaN|Infinity|undefined|\[object/);
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  if (hash === "dev") await expect(page.locator("tbody tr").first()).toBeVisible();
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/${hash}-${n}.png`, fullPage: true });
});

test("owner list: approval link opens github.com only; no duplicate request text", async ({ page }) => {
  await open(page, "owner", "OWNER 할 일");
  await expect(page.getByText("승인 대기").first()).toBeVisible();
  const texts = await page.locator(".dev-todo b").allInnerTexts();
  expect(new Set(texts).size).toBe(texts.length);
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: /승인 페이지 열기/ }).first().click();
  expect((await popup).url()).toMatch(/^https:\/\/github\.com\/oyueo-mm\/YachtLab\//);
});

test("menu: development group sits under its own section; deploy screen separates 배포 from 운영 검증", async ({ page }) => {
  await open(page, "dev", "개발 현황");
  const drawer = page.getByRole("button", { name: "메뉴 열기" });
  if (await drawer.isVisible()) await drawer.click();
  for (const s of ["서비스 운영", "개발 및 품질 관리", "시스템 관리"]) await expect(page.locator(".adm-nav-section", { hasText: s })).toBeVisible();
  if (await drawer.isVisible()) await page.keyboard.press("Escape");
  await adminNav(page, "배포·버전");
  await expect(page.getByRole("heading", { name: "배포·버전", level: 1 })).toBeVisible();
  await expect(page.getByText("라이브 검사 기록 없음")).toBeVisible();
  await expect(page.getByText("main보다 뒤", { exact: false }).first()).toBeVisible();
});

test("stage filter and search narrow the task list", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "dev", "개발 현황");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const all = await page.locator("tbody tr").count();
  await page.getByLabel("작업 검색").fill("ADMIN-5");
  await expect(page.getByText("조건에 맞는 작업이 없어요.")).toBeVisible(); // ADMIN-5 is done: hidden by the default 진행 중 filter
  await page.getByRole("button", { name: /단계/ }).first().click();
  await page.getByRole("option", { name: "전체" }).click();
  await expect(page.locator("tbody tr").first()).toContainText("ADMIN-5");
  expect(all).toBeGreaterThan(5);
});

test("partial failure: no record snapshot → every screen still opens, says why, and shows the GitHub data", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "owner", "OWNER 할 일", { snapshot: true });
  await expect(page.getByText("작업 기록을 불러오지 못했어요")).toBeVisible();
  await expect(page.getByText("스냅샷 파일이 아직 없어요")).toBeVisible();
  await expect(page.getByText(/Worker 배포 승인 대기/)).toBeVisible(); // from GitHub, not from the snapshot
  for (const [label, heading] of [["개발 로드맵", "개발 로드맵"], ["품질 검증", "품질 검증"], ["개발 현황", "개발 현황"], ["배포·버전", "배포·버전"]]) {
    await adminNav(page, label);
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/NaN|undefined|HTTP 404/);
  }
});

test("partial failure: GitHub down → the record screens still show the records", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "dev", "개발 현황", { live: true });
  await expect(page.getByText("GitHub 상태를 불러오지 못했어요")).toBeVisible();
  await expect(page.locator("tbody tr").first()).toBeVisible();
});
