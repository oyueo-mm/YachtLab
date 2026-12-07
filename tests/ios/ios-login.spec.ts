import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/**
 * IOS-AUTH-1 (D-1000~D-1002): the Google sign-in redirect flow in an iPhone engine, against two real local servers:
 *   - the "Worker" on 127.0.0.1 (start → sets a SameSite=Lax state cookie, callback → needs that cookie, exchange → checks
 *     the client state hash, like worker/src/accounts-api.ts), and
 *   - the "Google" on localhost (another SITE than 127.0.0.1), so the return trip is a cross-site top-level redirect —
 *     the case Safari's tracking prevention treats strictly.
 * No Secure/__Host- cookie (plain http); the production cookie attributes are covered by the Worker tests. Real
 * Google, Private Relay, the home-screen app and in-app browsers of other apps are real-device checks.
 */
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);
const CODE = "u_" + "a".repeat(22) + "." + "c".repeat(43);
const b64url = (b: Buffer) => b.toString("base64url");

type Fake = { /** the browser refuses the state cookie ("모든 쿠키 차단"): the Worker answers without one */ noCookie: boolean; api: string; google: string; hits: { start: number; exchange: number; callbackWithoutCookie: number }; exchanged: string[]; close(): void };
async function listen(handler: (req: IncomingMessage, res: ServerResponse) => void, host: string): Promise<{ server: Server; port: number }> {
  const server = createServer(handler);
  await new Promise<void>((r) => server.listen(0, host, r));
  return { server, port: (server.address() as { port: number }).port };
}
async function startFake(): Promise<Fake> {
  const hits = { start: 0, exchange: 0, callbackWithoutCookie: 0 };
  const exchanged: string[] = [];
  const pending = new Map<string, { cs: string; ret: string }>();
  let googlePort = 0;
  const flags = { noCookie: false };
  let apiPort = 0;
  const cors = (req: IncomingMessage) => ({ "access-control-allow-origin": (req.headers.origin as string) ?? "*", "access-control-allow-headers": "content-type, authorization", "access-control-allow-methods": "GET, POST", vary: "origin" });
  const json = (req: IncomingMessage, res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json", ...cors(req) });
    res.end(JSON.stringify(body));
  };
  const google = await listen((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname !== "/auth") return void res.writeHead(404).end();
    const back = new URL(url.searchParams.get("redirect_uri")!);
    back.searchParams.set("code", "google-code");
    back.searchParams.set("state", url.searchParams.get("state")!);
    res.writeHead(302, { location: back.toString() }).end();
  }, "localhost");
  googlePort = google.port;
  const api = await listen((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (req.method === "OPTIONS") return void res.writeHead(204, cors(req)).end();
    if (url.pathname === "/api/features") return json(req, res, 200, { signIn: true });
    if (url.pathname === "/api/auth/config") return json(req, res, 200, { google: true });
    if (url.pathname === "/auth/google/start") {
      hits.start++;
      const state = Math.random().toString(36).slice(2);
      pending.set(state, { cs: url.searchParams.get("cs") ?? "", ret: url.searchParams.get("ret") ?? "" });
      const to = new URL(`http://localhost:${googlePort}/auth`);
      to.searchParams.set("state", state);
      to.searchParams.set("redirect_uri", `http://127.0.0.1:${apiPort}/auth/google/callback`);
      return void res.writeHead(302, { location: to.toString(), ...(flags.noCookie ? {} : { "set-cookie": `yl_state=${state}; Path=/; Max-Age=600; HttpOnly; SameSite=Lax` }), "cache-control": "no-store" }).end();
    }
    if (url.pathname === "/auth/google/callback") {
      const state = url.searchParams.get("state") ?? "";
      const cookie = /(?:^|;\s*)yl_state=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
      const login = pending.get(state);
      // production: the build knows the server; this local page needs it in the query (the real `ret` never has one)
      const target = (login?.ret || "http://127.0.0.1:5181/YachtLab/") + "?online-server=" + encodeURIComponent(`http://127.0.0.1:${apiPort}`);
      if (!cookie || cookie !== state || !login) {
        hits.callbackWithoutCookie++;
        return void res.writeHead(303, { location: target + "#login-error=state", "cache-control": "no-store" }).end();
      }
      return void res.writeHead(303, { location: target + "#login=" + CODE, "cache-control": "no-store", "set-cookie": "yl_state=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax" }).end();
    }
    if (url.pathname === "/api/auth/exchange" && req.method === "POST") {
      hits.exchange++;
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const { code, clientState } = JSON.parse(body) as { code: string; clientState: string };
        const hash = b64url(createHash("sha256").update(clientState).digest());
        exchanged.push(hash);
        const ok = code === CODE && [...pending.values()].some((p) => p.cs === hash);
        return ok ? json(req, res, 200, { session: SESSION, profile: { userId: "u_" + "a".repeat(22), provider: "google", nickname: null, createdAt: Date.now() } }) : json(req, res, 401, { error: { code: "LOGIN_EXPIRED", message: "로그인이 만료되었어요. 다시 로그인해 주세요." } });
      });
      return;
    }
    if (url.pathname === "/api/me") return json(req, res, 200, { profile: { userId: "u_" + "a".repeat(22), provider: "google", nickname: null, createdAt: Date.now() } });
    json(req, res, 404, { error: { code: "NOT_FOUND", message: "없음" } });
  }, "127.0.0.1");
  apiPort = api.port;
  return { get noCookie() { return flags.noCookie; }, set noCookie(v: boolean) { flags.noCookie = v; }, api: `http://127.0.0.1:${api.port}`, google: `http://localhost:${google.port}`, hits, exchanged, close: () => { api.server.close(); google.server.close(); } };
}

let fake: Fake;
test.beforeAll(async () => { fake = await startFake(); });
test.afterAll(() => fake?.close());
test.beforeEach(() => { fake.noCookie = false; fake.hits.start = fake.hits.exchange = fake.hits.callbackWithoutCookie = 0; fake.exchanged.length = 0; });

const accountPage = (page: Page) => page.goto(`?online-server=${encodeURIComponent(fake.api)}#account`);
const stored = (page: Page) => page.evaluate(() => ({ session: localStorage.getItem("yachtlab.session.v1"), pending: localStorage.getItem("yachtlab.login.pending"), state: sessionStorage.getItem("yachtlab.login.state") }));

test("iPhone Safari: Google 로그인이 시작→(다른 사이트의 Google)→콜백→교환까지 끝나고 세션이 남는다", async ({ page }) => {
  page.on("dialog", (d) => void d.accept()); // 만 14세 확인
  await accountPage(page);
  await page.getByRole("button", { name: "Google로 로그인" }).click();
  await expect.poll(() => stored(page).then((s) => s.session), { timeout: 20_000 }).toBe(SESSION);
  const s = await stored(page);
  expect(s.pending).toBeNull(); // 교환이 끝나면 임시 상태는 남지 않는다
  expect(s.state).toBeNull();
  expect(fake.hits).toEqual({ start: 1, exchange: 1, callbackWithoutCookie: 0 });
  expect(page.url()).toContain("#profile");
  expect(page.url()).not.toContain("login=");
});

test("iPhone Safari: 돌아온 탭에 sessionStorage가 없어도(새 탭·탭 복원) 10분 안의 임시 상태로 로그인이 끝난다", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  // the return trip lands in a context that has no sessionStorage of the starting tab
  await page.addInitScript(() => { if (location.hash.startsWith("#login=")) sessionStorage.clear(); });
  await accountPage(page);
  await page.getByRole("button", { name: "Google로 로그인" }).click();
  await expect.poll(() => stored(page).then((s) => s.session), { timeout: 20_000 }).toBe(SESSION);
  expect(fake.hits.exchange).toBe(1);
});

test("Worker가 state 오류로 돌려보내면 원인과 해결 방법이 보인다", async ({ page }) => {
  await page.goto(`?online-server=${encodeURIComponent(fake.api)}#login-error=state`);
  await expect(page.locator(".profile-message")).toContainText("쿠키");
  await expect(page.locator(".profile-message")).toContainText("오류 state");
  expect((await stored(page)).session).toBeNull();
});

test("로그인 쿠키가 돌아오지 않으면(쿠키 차단 등) 서버가 거부하고 화면은 원인을 알려 준다", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  fake.noCookie = true; // like "모든 쿠키 차단": nothing the Worker sets on the way out comes back with Google's redirect
  await accountPage(page);
  await page.getByRole("button", { name: "Google로 로그인" }).click();
  await expect(page.locator(".profile-message")).toContainText("오류 state", { timeout: 20_000 });
  expect(fake.hits).toEqual({ start: 1, exchange: 0, callbackWithoutCookie: 1 });
  const s = await stored(page);
  expect(s.session).toBeNull();
  expect(s.pending).toBeNull();
  expect(s.state).toBeNull();
});

const KAKAO = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.9.0";
const BARE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";

test.describe("카카오톡 안의 브라우저", () => {
  test.use({ userAgent: KAKAO });
  test("Google로 보내지 않고 기본 브라우저로 여는 안내를 보여 준다", async ({ page }) => {
    await accountPage(page);
    await expect(page.getByText("이 앱 안의 브라우저에서는 Google 로그인이 막혀 있어요")).toBeVisible();
    await expect(page.getByRole("link", { name: "기본 브라우저로 열기" })).toHaveAttribute("href", /^kakaotalk:\/\/web\/openExternal\?url=/);
    await expect(page.getByRole("button", { name: "링크 복사" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Google로 로그인" })).toHaveCount(0);
    expect(fake.hits.start).toBe(0);
  });
});

test.describe("Safari 표식 없는 다른 앱의 WKWebView", () => {
  test.use({ userAgent: BARE });
  test("링크 복사 안내를 보여 주고 Google로 보내지 않는다", async ({ page }) => {
    await accountPage(page);
    await expect(page.getByText("이 앱 안의 브라우저에서는 Google 로그인이 막혀 있어요")).toBeVisible();
    await expect(page.getByRole("link", { name: "기본 브라우저로 열기" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "링크 복사" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Google로 로그인" })).toHaveCount(0);
    expect(fake.hits.start).toBe(0);
  });
});
