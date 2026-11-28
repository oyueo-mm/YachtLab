import { returningVisitorState } from "./visitor";
import { expect, test, type Browser, type BrowserContext, type Request } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";

/**
 * INT-1 SOCIAL_V2 kill switch, client side: the SOC-1 v2 UI (direct challenge, sent invites, presence setting,
 * server pins) shows only when /api/features says `socialV2: true`. The local Worker runs with SOCIAL_V2="on"
 * so the server would offer everything; a page that gets /api/features WITHOUT the key (an older Worker)
 * hides all of it and never calls the v2 routes. FAKE local sign-in, never production.
 */
const ORIGIN = "http://127.0.0.1:5173";
let worker: LocalWorker;
let idp: FakeIdp;
const contexts: BrowserContext[] = [];
let alice = "";
let bob = "";
test.beforeAll(async ({}, info) => {
  if (info.project.name === "mobile") return;
  test.setTimeout(120_000);
  idp = await startFakeIdp();
  worker = await startLocalWorker({ ALLOWED_ORIGINS: ORIGIN, TURN_TIMEOUT_MS: "0", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on", SOCIAL_V2: "on" });
  const call = (s: string, path: string, body?: unknown) => fetch(worker.url + path, { method: body === undefined ? "GET" : "POST", headers: { origin: ORIGIN, "content-type": "application/json", authorization: "Bearer " + s }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json() as Promise<Record<string, any>>);
  alice = await fakeLogin(worker.url, idp, "flag-ui-a", ORIGIN);
  bob = await fakeLogin(worker.url, idp, "flag-ui-b", ORIGIN);
  await call(alice, "/api/me/nickname", { nickname: "앨리스" });
  await call(bob, "/api/me/nickname", { nickname: "밥" });
  const aCode = (await call(alice, "/api/me/friends")).me.code;
  const bCode = (await call(bob, "/api/me/friends")).me.code;
  await call(alice, "/api/me/friends/request", { code: bCode });
  await call(bob, "/api/me/friends/accept", { code: aCode });
  // Bob has a pending direct challenge to Alice (shown in his "보낸 대전 신청" list when v2 is on)
  expect((await call(bob, "/api/me/friends/challenge", { code: aCode })).status).toBe("sent");
});
test.afterEach(async () => {
  await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined)));
});
test.afterAll(async () => {
  await worker?.stop();
  idp?.close();
});
const at = (hash: string) => `?online-server=${encodeURIComponent(worker.url)}#${hash}`;
const V2_ROUTES = /\/api\/me\/(presence|profile\/pins|friends\/settings|friends\/challenge|invites\/cancel)/;

async function member(browser: Browser, session: string, stripFlag: boolean) {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 1280, height: 900 }, baseURL: ORIGIN + "/YachtLab/", reducedMotion: "reduce" });
  await ctx.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session);
  // An older Worker: the same /api/features answer without the `socialV2` key.
  if (stripFlag)
    await ctx.route("**/api/features", async (route) => {
      const res = await route.fetch();
      const { socialV2: _gone, ...rest } = (await res.json()) as Record<string, unknown>;
      await route.fulfill({ response: res, json: rest });
    });
  contexts.push(ctx);
  const v2Calls: string[] = [];
  ctx.on("request", (r: Request) => V2_ROUTES.test(r.url()) && v2Calls.push(r.method() + " " + new URL(r.url()).pathname));
  return { page: await ctx.newPage(), v2Calls };
}

test("socialV2: true → 대전 신청·보낸 신청·접속 상태 숨기기·서버 대표 업적이 보인다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "데스크톱 한 번");
  const { page: a } = await member(browser, alice, false);
  await a.goto(at("friends"));
  const row = a.getByRole("list", { name: "친구 목록" }).locator("li", { hasText: "밥" });
  await expect(row.getByRole("button", { name: "밥에게 대전 신청" })).toBeVisible();
  await expect(a.getByText("접속 상태 숨기기")).toBeVisible();
  const { page: b, v2Calls } = await member(browser, bob, false);
  await b.goto(at("friends"));
  await expect(b.getByRole("list", { name: "보낸 대전 신청" })).toContainText("앨리스");
  await b.goto(at("profile"));
  await expect.poll(() => v2Calls.some((c) => c === "GET /api/me/profile/pins")).toBe(true);
});

test("socialV2 키가 없는 서버(구형 Worker) → SOC-1 v2 화면은 모두 숨고 v2 경로를 부르지 않는다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "데스크톱 한 번");
  const { page: a, v2Calls: aCalls } = await member(browser, alice, true);
  await a.goto(at("friends"));
  const row = a.getByRole("list", { name: "친구 목록" }).locator("li", { hasText: "밥" });
  await expect(row).toBeVisible();
  await expect(row.getByRole("button", { name: "밥 프로필" })).toBeVisible();
  await expect(row.getByRole("button", { name: "밥에게 대전 신청" })).toHaveCount(0);
  await expect(a.getByText("접속 상태 숨기기")).toHaveCount(0);
  const { page: b, v2Calls: bCalls } = await member(browser, bob, true);
  await b.goto(at("friends"));
  await expect(b.getByRole("list", { name: "친구 목록" })).toContainText("앨리스");
  await expect(b.getByRole("list", { name: "보낸 대전 신청" })).toHaveCount(0);
  await b.goto(at("profile"));
  await expect(b.getByRole("heading", { level: 1 })).toBeVisible();
  // leaving the page (pagehide) sends no presence goodbye either
  await a.goto("about:blank");
  await b.goto("about:blank");
  await b.waitForTimeout(500);
  expect([...aCalls, ...bCalls]).toEqual([]);
});
