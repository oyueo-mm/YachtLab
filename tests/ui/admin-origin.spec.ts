import { expect, test, type Page, type Route } from "@playwright/test";
import { handleAdminRoute } from "../../worker/src/admin/api";
import { isAdminSurface, sameOriginRequest, serveAdminUi } from "../../worker/src/admin/origin";
import { ADMIN_UI } from "../../worker/src/admin/ui.generated";
import { reply, uid, world } from "../helpers/admin-fakes";
import { adminNav } from "./admin-nav";

/**
 * D-451 / D-353 in a real browser, isolated: the admin page exactly as the Worker serves it (the compiled
 * bundle, its CSP), on its own origin, with Chromium's virtual authenticator doing real WebAuthn. API calls
 * are answered in this test process by the real admin router over in-memory stores (no Worker, no account,
 * no production data). The origin rule is the Worker's own function, applied to the browser's real headers.
 */
const ADMIN = "https://admin.yachtlab.test";
const GAME = "https://game.yachtlab.test";
const OWNER = uid("A");
const CODE = "enroll-code-" + "k".repeat(24);

type Seen = { path: string; method: string; origin: string | undefined; site: string | undefined; status: number; acao: string | null };
async function serve(page: Page, hooks: { beforeAddOptions?: () => Promise<void> } = {}) {
  const seen: Seen[] = [];
  const w = world({ ADMIN_ACCOUNTS: `${OWNER}:owner`, ADMIN_PASSKEY_ENROLL: CODE, ADMIN_WRITES: "off" });
  const member = w.account(OWNER).session;
  const handler = async (route: Route) => {
    const r = route.request();
    const url = new URL(r.url());
    const request = new Request(url, { method: r.method(), headers: r.headers(), body: ["GET", "HEAD"].includes(r.method()) ? undefined : (r.postData() ?? undefined) });
    let res: Response;
    if (isAdminSurface(url.pathname) && (r.method() === "OPTIONS" || !sameOriginRequest(request, url))) res = reply(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
    else if (url.pathname.startsWith("/admin")) res = serveAdminUi(request, url, ADMIN_UI)!;
    else if (url.pathname === "/api/auth/config") res = reply(200, { google: true });
    else if (url.pathname.startsWith("/api/admin/")) {
      const b = w.backends();
      b.settings = { ...b.settings, passkey: { rpId: url.hostname, origin: url.origin, enrollCode: CODE } };
      res = await handleAdminRoute(request, url, b, reply);
    } else res = reply(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
    if (url.pathname === "/api/admin/passkey/add-options" && res.status === 200) await hooks.beforeAddOptions?.();
    if (url.pathname.startsWith("/api/admin")) seen.push({ path: url.pathname, method: r.method(), origin: r.headers()["origin"], site: r.headers()["sec-fetch-site"], status: res.status, acao: res.headers.get("access-control-allow-origin") });
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
  };
  await page.route(ADMIN + "/**", handler);
  await page.route(GAME + "/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>game</title>" }));
  return { w, member, seen };
}

test("admin page on its own origin: enroll, sign in, add and remove a passkey with a real (virtual) authenticator", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "one browser run is enough; the layout is covered elsewhere");
  const opts = { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } as const;
  let cdp: Awaited<ReturnType<typeof context.newCDPSession>>;
  let first = "";
  // the second passkey is made on ANOTHER device: after the step-up with device 1, device 2 replaces it
  const { w, member } = await serve(page, {
    beforeAddOptions: async () => {
      await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId: first });
      await cdp.send("WebAuthn.addVirtualAuthenticator", { options: opts });
    },
  });
  cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  first = (await cdp.send("WebAuthn.addVirtualAuthenticator", { options: opts })).authenticatorId;
  const csp: string[] = [];
  page.on("console", (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(m.text()); });
  // the member session of THIS origin (as the admin page's own Google sign-in leaves it)
  await page.addInitScript(([s, origin]) => { if (location.origin === origin) sessionStorage.setItem("yachtlab.admin.member.v1", s); }, [member, ADMIN] as const);

  await page.goto(ADMIN + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await page.getByLabel("등록 코드").fill(CODE);
  await page.getByLabel("기기 이름").fill("가상 인증기 1");
  await page.getByRole("button", { name: "이 기기에 패스키 등록" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
  expect(w.admin.pkList(OWNER).map((k) => k.name)).toEqual(["가상 인증기 1"]);

  await adminNav(page, "내 패스키");
  await page.getByLabel("새 기기 이름").fill("가상 인증기 2");
  await page.getByLabel("새 기기 이름").press("Tab");
  await page.getByRole("button", { name: "이 기기에 패스키 추가" }).click();
  await expect(page.getByRole("status").filter({ hasText: "패스키를 추가했어요" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "가상 인증기 2" })).toBeVisible();
  await page.getByRole("row", { name: /가상 인증기 1/ }).getByRole("button", { name: "삭제" }).click();
  await page.getByRole("dialog", { name: "패스키 삭제" }).getByRole("button", { name: "삭제" }).click();
  await expect(page.getByRole("status").filter({ hasText: "패스키를 삭제했어요" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "가상 인증기 1" })).toHaveCount(0);

  const log = (w.admin.auditLog({ action: "passkey" }).entries as { action: string; result: string }[]).map((e) => `${e.action}:${e.result}`).reverse();
  expect(log).toEqual(["passkey.enroll:ok", "passkey.assert:ok", "passkey.stepup:ok", "passkey.enroll:ok", "passkey.stepup:ok", "passkey.revoke:ok"]);
  expect(csp).toEqual([]); // the page runs entirely under its CSP
});

test("the browser marks the game site's admin calls as cross-origin, and the Worker's rule refuses them", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "browser header behaviour, one run");
  const { member, seen } = await serve(page);
  await page.goto(GAME + "/");
  const results = await page.evaluate(async ([admin, s]) => {
    const out: string[] = [];
    for (const [path, init] of [["/api/admin/passkey/login-options", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + s }, body: "{}" }], ["/api/admin/me", {}], ["/api/admin/session", { method: "POST", body: "{}" }]] as const)
      out.push(await fetch(admin + path, init as RequestInit).then((r) => "read " + r.status, () => "blocked"));
    return out;
  }, [ADMIN, member] as const);
  // Chromium sends the game origin on each call (or its preflight), and every answer is the plain 404 without CORS
  expect(seen.length).toBeGreaterThanOrEqual(3);
  expect(seen.every((r) => r.origin === GAME && r.status === 404 && r.acao === null)).toBe(true);
  // (Playwright answers CORS preflights of routed requests itself, so even the preflighted POST reaches the rule here;
  // the real Worker refuses its OPTIONS first — tests/admin-worker.test.ts.)
  // the page could never use an answer (it only ever sees refusals)
  expect(results.every((r) => r === "blocked" || r === "read 404")).toBe(true);
});
