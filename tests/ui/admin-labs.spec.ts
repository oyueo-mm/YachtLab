import { expect, test, type Page } from "@playwright/test";
import { serveAdminUi } from "../../worker/src/admin/origin";
import { ADMIN_UI } from "../../worker/src/admin/ui.generated";
import { adminNav } from "./admin-nav";

/**
 * LAB-INTEGRATED-1 (OWNER 12-22 §10): the labs run inside the console in a sandboxed frame of the game site, with
 * full-screen and new-window options; closing the panel removes the frame. Mocked loopback server and game site only.
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
const ADMIN = "a1." + "y".repeat(43);

async function open(page: Page, tickets: string[]) {
  await page.addInitScript(([s, server]) => { if (location.origin === server) sessionStorage.setItem("yachtlab.admin.member.v1", s); }, [SESSION, SERVER] as const);
  await page.route("https://yachtdicelab.app/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>lab</title><h1>game site lab</h1>" }));
  await page.route(SERVER + "/**", async (route) => {
    const url = new URL(route.request().url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const p = url.pathname;
    if (p.startsWith("/admin")) { const res = serveAdminUi(new Request(url), url, ADMIN_UI)!; return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }); }
    if (p === "/api/auth/config") return json(200, { google: true });
    if (p === "/api/admin/passkey/login-options") return json(200, { enrolled: false, enrollOpen: false });
    if (p === "/api/admin/session") return json(200, { token: ADMIN, role: "owner", permissions: ["stats.read", "lab.use"], writes: false, selfApprove: false, freshMs: 600000 });
    if (p === "/api/admin/overview") return json(200, { activity: { timezone: "KST", since: null, indexedMembers: 0, days: [] }, live: null, usage: null });
    if (p === "/api/admin/stats") return json(200, { days: 30, economy: { issued: { coins: 0, gems: 0 }, spent: null, spentSince: null, daily: [] } });
    if (p === "/api/admin/stats/play") return json(200, { status: "off", trust: "client-reported" });
    if (p === "/api/admin/lab/ticket") {
      const lab = (JSON.parse(route.request().postData() ?? "{}") as { route: string }).route;
      tickets.push(lab);
      return json(200, { ticket: "T" + tickets.length, route: lab, expiresInMs: 60000 });
    }
    if (["/api/admin/actions", "/api/admin/reports", "/api/admin/appeals", "/api/admin/suggestions"].includes(p)) return json(200, { actions: [], reports: [], appeals: [], items: [] });
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
  await adminNav(page, "연구실");
  await expect(page.getByRole("heading", { name: "연구실", level: 1 })).toBeVisible();
}

test("labs run inside the console in a sandboxed game-site frame; closing removes it", async ({ page }) => {
  const tickets: string[] = [];
  await open(page, tickets);
  await page.getByRole("button", { name: "실행", exact: true }).first().click();
  const frame = page.getByTestId("lab-frame");
  await expect(frame).toBeVisible();
  expect(await frame.getAttribute("src")).toBe("https://yachtdicelab.app/#lab-ticket=watch~T1");
  const sandbox = (await frame.getAttribute("sandbox")) ?? "";
  expect(sandbox).toContain("allow-scripts");
  expect(sandbox).not.toContain("allow-top-navigation");
  await expect(page.frameLocator('[data-testid="lab-frame"]').getByRole("heading", { name: "game site lab" })).toBeVisible();
  // the art centre opens the cosmetics lab route
  await page.getByRole("button", { name: "실행", exact: true }).last().click();
  await expect.poll(() => frame.getAttribute("src")).toBe("https://yachtdicelab.app/#lab-ticket=cosmetics-lab~T2");
  expect(tickets).toEqual(["watch", "cosmetics-lab"]);
  await page.getByTestId("lab-frame-panel").getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("lab-frame")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
