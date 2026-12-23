import { expect, type Page } from "@playwright/test";
import { serveAdminUi } from "../../../worker/src/admin/origin";
import { ADMIN_UI } from "../../../worker/src/admin/ui.generated";
import { adminNav } from "../admin-nav";

/** Shared mocked admin server for the analytics screens (no Worker, no account). `routes` maps an API path to its JSON body. */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
const ADMIN = "a1." + "y".repeat(43);
const CH = "c".repeat(43);

export async function mockAdmin(page: Page, routes: Record<string, unknown>) {
  await page.addInitScript(([s]) => {
    sessionStorage.setItem("yachtlab.admin.member.v1", s as string);
    const buf = (t: string) => new TextEncoder().encode(t).buffer;
    const w = window as unknown as { PublicKeyCredential?: unknown };
    w.PublicKeyCredential = w.PublicKeyCredential ?? function () {};
    Object.defineProperty(navigator, "credentials", {
      value: { get: async () => ({ id: "cred1", type: "public-key", response: { clientDataJSON: buf("cd"), authenticatorData: buf("ad"), signature: buf("sg"), userHandle: null }, getClientExtensionResults: () => ({}) }) },
    });
  }, [SESSION] as const);
  await page.route(SERVER + "/**", async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" } });
    const p = url.pathname;
    if (p.startsWith("/admin")) { const res = serveAdminUi(new Request(url), url, ADMIN_UI)!; return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }); }
    if (p === "/api/auth/config") return json(200, { google: true });
    if (p === "/api/features") return json(200, { signIn: true, economy: true });
    if (p === "/api/admin/passkey/login-options") return json(200, { enrolled: true, enrollOpen: false, publicKey: { challenge: CH, rpId: "127.0.0.1", userVerification: "required", allowCredentials: [{ type: "public-key", id: "Y3JlZDE" }] } });
    if (p === "/api/admin/session") return json(200, { token: ADMIN, role: "owner", method: "passkey", permissions: ["stats.read"] });
    if (p in routes) return json(200, routes[p]);
    if (p === "/api/admin/overview") return json(200, { activity: { timezone: "Asia/Seoul", since: "2026-11-29", indexedMembers: 3, days: [] }, live: null, usage: null, flags: {}, concurrentVisitors: null });
    if (p === "/api/admin/stats") return json(200, { days: 30, economy: { issued: { coins: 0, gems: 0 }, spent: null, spentSince: null, daily: [] } });
    if (p === "/api/admin/stats/play") return json(200, { status: "off", trust: "client-reported" });
    if (p === "/api/me") return json(200, { profile: { userId: "u_AAAAAAAAAAAAAAAAAAAAAA", provider: "google", nickname: "운영자", createdAt: Date.UTC(2026, 10, 1) } });
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
}
export async function startAdmin(page: Page, menu: string, heading: string) {
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
  await adminNav(page, menu);
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
}
