import { expect, test, type Page } from "@playwright/test";
import { serveAdminUi } from "../../worker/src/admin/origin";
import { ADMIN_UI } from "../../worker/src/admin/ui.generated";
import { adminNav } from "./admin-nav";

/**
 * ADMIN-2 (D-353/354): the admin passkey screens against a MOCKED server. The browser's WebAuthn prompt
 * is replaced by a stub (a loopback IP cannot be a WebAuthn relying party); the Worker-side verification
 * with real authenticator bytes is in tests/admin-passkey.test.ts. Checks: enrollment form when no
 * passkey exists, the code is sent only to the enrollment routes, sign-in with the passkey, the 내 패스키
 * screen (no deleting the last one), and that a cancelled prompt is a readable error.
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
const ADMIN = "a1." + "y".repeat(43);
const CH = "c".repeat(43);

async function mock(page: Page, state: { enrolled: boolean; cancel?: boolean }) {
  const calls: { path: string; body: any }[] = [];
  await page.addInitScript(([s, cancel]) => {
    sessionStorage.setItem("yachtlab.admin.member.v1", s as string); // the admin page's own sign-in (D-451)
    const buf = (t: string) => new TextEncoder().encode(t).buffer;
    const w = window as unknown as { PublicKeyCredential?: unknown; __pk: unknown[] };
    w.__pk = [];
    w.PublicKeyCredential = w.PublicKeyCredential ?? function () {};
    Object.defineProperty(navigator, "credentials", {
      value: {
        create: async (o: { publicKey: unknown }) => { w.__pk.push(["create", o.publicKey]); if (cancel) throw new DOMException("x", "NotAllowedError"); return { id: "cred1", type: "public-key", response: { clientDataJSON: buf("cd"), attestationObject: buf("ao") } }; },
        get: async (o: { publicKey: unknown }) => { w.__pk.push(["get", o.publicKey]); if (cancel) throw new DOMException("x", "NotAllowedError"); return { id: "cred1", type: "public-key", response: { clientDataJSON: buf("cd"), authenticatorData: buf("ad"), signature: buf("sg") } }; },
      },
    });
  }, [SESSION, !!state.cancel] as const);
  await page.route(SERVER + "/**", async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" } });
    const p = url.pathname;
    // D-451: the admin console is the Worker's own /admin/ page (the compiled bundle, served with its CSP)
    if (p.startsWith("/admin")) { const res = serveAdminUi(new Request(url), url, ADMIN_UI)!; return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }); }
    const body = r.postDataJSON?.() ?? null;
    calls.push({ path: p, body });
    const creation = { challenge: CH, rp: { id: "127.0.0.1", name: "YachtLab 관리자" }, user: { id: "dV9B", name: "yachtlab-admin-owner", displayName: "YachtLab 관리자 (owner)" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }], authenticatorSelection: { userVerification: "required" }, attestation: "none", timeout: 120000, excludeCredentials: [] };
    if (p === "/api/auth/config") return json(200, { google: true });
    if (p === "/api/features") return json(200, { signIn: true });
    if (p === "/api/admin/passkey/login-options") return json(200, state.enrolled ? { enrolled: true, enrollOpen: true, publicKey: { challenge: CH, rpId: "127.0.0.1", userVerification: "required", allowCredentials: [{ type: "public-key", id: "Y3JlZDE" }] } } : { enrolled: false, enrollOpen: true });
    if (p === "/api/admin/session") return body?.passkey ? json(200, { token: ADMIN, role: "owner", method: "passkey", permissions: ["stats.read", "audit.read"], writes: false, selfApprove: true, approval: "single-operator", freshMs: 600000, reauthAt: Date.now() }) : json(401, { error: { code: "REAUTH_REQUIRED", message: "재인증 필요" } });
    if (p === "/api/admin/passkey/enroll-options") return body?.code === "k".repeat(30) ? json(200, { publicKey: creation, resets: 0 }) : json(403, { error: { code: "ENROLL_CODE", message: "등록 코드가 맞지 않아요." } });
    if (p === "/api/admin/passkey/enroll") { state.enrolled = true; return json(200, { ok: true, revoked: 0 }); }
    if (p === "/api/admin/passkeys") return json(200, { passkeys: [{ id: "Y3JlZDE", name: "내 휴대폰", alg: "ES256", createdAt: Date.now(), lastUsed: Date.now() }], enrollOpen: true });
    if (p === "/api/admin/audit") return json(200, { entries: [], next: null });
    if (p === "/api/admin/overview") return json(200, { activity: { days: [] }, live: null, usage: {}, flags: {}, concurrentVisitors: null });
    if (p === "/api/admin/stats") return json(200, { days: 30, economy: { issued: { coins: 0, gems: 0 }, spent: null, spentSince: null, daily: [] } });
    if (p === "/api/admin/stats/play") return json(200, { status: "off", trust: "client-reported" });
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
  return calls;
}
const open = async (page: Page, label: string) => adminNav(page, label);

test("first passkey: wrong code is refused, the right code enrolls and signs in", async ({ page }) => {
  const calls = await mock(page, { enrolled: false });
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("heading", { name: "관리자 패스키 등록" })).toBeVisible();
  await page.getByLabel("등록 코드").fill("w".repeat(30));
  await page.getByRole("button", { name: "이 기기에 패스키 등록" }).click();
  await expect(page.getByRole("alert")).toContainText("등록 코드가 맞지 않아요");
  await page.getByLabel("등록 코드").fill("k".repeat(30));
  await page.getByLabel("기기 이름").fill("내 휴대폰");
  await page.getByRole("button", { name: "이 기기에 패스키 등록" }).click();
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toBeVisible();
  const enrolled = calls.find((c) => c.path === "/api/admin/passkey/enroll")!;
  expect(enrolled.body).toMatchObject({ name: "내 휴대폰", credential: { id: "cred1", clientDataJSON: "Y2Q", attestationObject: "YW8" } });
  // the code goes only to the two enrollment routes
  expect(calls.filter((c) => JSON.stringify(c.body ?? "").includes("k".repeat(30))).map((c) => c.path).sort()).toEqual(["/api/admin/passkey/enroll", "/api/admin/passkey/enroll-options"]);
  const session = calls.filter((c) => c.path === "/api/admin/session").at(-1)!;
  expect(session.body.passkey).toEqual({ id: "cred1", type: "public-key", clientDataJSON: "Y2Q", authenticatorData: "YWQ", signature: "c2c" });
  const pk = await page.evaluate(() => (window as unknown as { __pk: [string, any][] }).__pk.map(([k, o]) => [k, o.userVerification ?? o.authenticatorSelection?.userVerification, o.challenge.byteLength]));
  expect(pk).toEqual([["create", "required", 32], ["get", "required", 32]]);
  await open(page, "내 패스키");
  await expect(page.getByRole("cell", { name: "내 휴대폰" })).toBeVisible();
  await expect(page.getByRole("button", { name: "삭제" })).toBeDisabled(); // the last passkey stays
  if (await page.getByRole("button", { name: "메뉴 열기" }).isVisible()) await page.getByRole("button", { name: "메뉴 열기" }).click();
  await expect(page.locator(".adm-side-foot").getByRole("button", { name: "패스키 재인증" })).toBeVisible();
});

test("a cancelled passkey prompt is a readable error, not a session", async ({ page }) => {
  await mock(page, { enrolled: true, cancel: true });
  await page.goto(SERVER + "/admin/");
  await page.getByRole("button", { name: "관리자 세션 시작" }).click();
  await expect(page.getByRole("alert")).toContainText("패스키 확인을 취소했거나 시간이 지났어요");
  await expect(page.getByRole("heading", { name: "서비스 개요" })).toHaveCount(0);
});

test("the game site's #admin only links to the admin-only address (no console, no admin API call)", async ({ page }) => {
  const calls = await mock(page, { enrolled: false });
  await page.goto(`./?online-server=${SERVER}#admin`);
  await expect(page.getByRole("heading", { name: "관리자 화면" })).toBeVisible();
  await expect(page.getByRole("button", { name: "관리자 전용 주소로 이동" })).toBeVisible();
  await expect(page.locator("code", { hasText: SERVER + "/admin/" })).toBeVisible();
  await expect(page.getByRole("button", { name: "관리자 세션 시작" })).toHaveCount(0);
  expect(calls.filter((c) => c.path.startsWith("/api/admin"))).toEqual([]);
});
