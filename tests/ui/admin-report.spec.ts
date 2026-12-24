import { expect, test } from "@playwright/test";
import { serveAdminUi } from "../../worker/src/admin/origin";
import { ADMIN_UI } from "../../worker/src/admin/ui.generated";
import { buildReport } from "../../worker/src/admin/report";
import { adminNav } from "./admin-nav";

/** ADMIN-REPORT-1: the 통계 내보내기 screen against a mocked server: preview = what is copied, 0 vs 미수집 words, downloads. */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
const ADMIN = "a1." + "y".repeat(43);

test("admin report: preview, status words, section filter, downloads, no overflow", async ({ page }) => {
  const queries: string[] = [];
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
    if (p === "/api/admin/stats") return json(200, { days: 30, economy: { issued: { coins: 0, gems: 0 }, spent: null, spentSince: null, daily: [] } });
    if (p === "/api/admin/stats/play") return json(200, { status: "off", trust: "client-reported" });
    if (p === "/api/admin/actions") return json(200, { actions: [] });
    if (p === "/api/admin/stats-tokens") return json(200, { tokens: [], limits: { max: 3, maxDays: 90, defaultDays: 30, perDay: 200, perMinute: 12 } });
    if (p === "/api/admin/report") {
      queries.push(url.search);
      const sections = (url.searchParams.get("sections") ?? "").split(",") as never[];
      const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
      return json(200, buildReport({
        now: Date.now(), sections, compare: url.searchParams.get("compare") !== "0", range: { from, to, days: 7 }, prev: { from, to },
        hub: [{ day: from, basis: "kst", "finished.random.completed": 30, "finished.random.forfeit": 2 }], hubPrev: null, hourlySince: null,
        act: [], actPrev: [], indexed: 0, actSince: null, ledger: null, ledgerPrev: null, play: { status: "off", rows: [] }, usage: null,
      }));
    }
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
  await adminNav(page, "통계 내보내기");
  await expect(page.getByRole("heading", { name: "통계 내보내기" })).toBeVisible();
  const preview = page.getByLabel("보고서 미리보기");
  await expect(preview).toHaveValue(/YachtDiceLab 운영 통계 보고서/);
  await expect(preview).toHaveValue(/수집 꺼짐/);
  await expect(preview).toHaveValue(/미수집/);
  await expect(preview).toHaveValue(/종료된 서버 경기\(온라인\) \| 32 \|/);
  // a section the operator unticked is neither requested nor previewed
  await page.getByRole("checkbox", { name: "경제" }).uncheck();
  await expect(preview).not.toHaveValue(/## 경제/);
  expect(queries[queries.length - 1]).not.toContain("economy");
  const [md] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Markdown" }).click()]);
  expect(md.suggestedFilename()).toMatch(/^yachtdicelab-report_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.md$/);
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "CSV" }).click()]);
  expect(csv.suggestedFilename()).toMatch(/\.csv$/);
  expect(await page.locator("main").innerText()).not.toMatch(/NaN|Infinity|undefined/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  // AUDIENCE-1: audience goes to the server; the content view and JSON compaction are choices on the screen
  expect(queries[queries.length - 1]).toContain("audience=all");
  await expect(page.getByRole("radiogroup", { name: "내용" })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "이용자 구분" })).toBeVisible();
  await page.getByRole("radiogroup", { name: "이용자 구분" }).getByRole("radio", { name: "비로그인", exact: true }).click();
  await expect.poll(() => queries[queries.length - 1]).toContain("audience=guest");
});
