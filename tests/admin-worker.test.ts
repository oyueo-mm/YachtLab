import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";
import { fakeAdminReauth, fakeLogin, startFakeIdp, type FakeIdp } from "./helpers/fake-idp";
import { userIdFor } from "../worker/src/oidc";

/**
 * ADMIN-1 / FEEDBACK-1 end to end in the real Workers runtime (wrangler dev --local, persisted SQLite in
 * a temp dir): new Durable Objects + migration v5, admin sign-in from a member session, role checks,
 * two-person approval, alarm-driven delivery, claim through the economy ledger, suspension enforcement,
 * appeal, suggestion board, account deletion. Local only — no Cloudflare account, no production data.
 */
const ORIGIN = "http://127.0.0.1:5173";
let idp: FakeIdp;
let worker: LocalWorker;
const ids: Record<string, string> = {};

beforeAll(async () => {
  idp = await startFakeIdp();
  for (const who of ["owner-a", "owner-b", "viewer", "member"]) ids[who] = await userIdFor("google", who);
  worker = await startLocalWorker({
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    AUTH_SECRET: "s".repeat(40),
    APP_URL: ORIGIN + "/YachtLab/",
    TEST_OIDC_ISSUER: idp.issuer,
    ECONOMY: "on",
    ADMIN_ACCOUNTS: `${ids["owner-a"]}:owner,${ids["owner-b"]}:owner,${ids.viewer}:viewer`,
    ADMIN_WRITES: "on",
    // pinned: this flow checks the two-person path (production uses single-operator, covered in admin-passkey/admin-sec1)
    ADMIN_APPROVAL: "two-person",
    ADMIN_REWARD_POLICY: "e2e-policy",
    ADMIN_TOKEN: "t".repeat(40),
    ADMIN_TOKEN_ROUTES: "metrics",
    FEEDBACK_BOARD: "on",
    NOTICES: "on",
  });
}, 120_000);
afterAll(async () => {
  await worker?.stop();
  idp?.close();
});

async function call(token: string | null, path: string, body?: unknown) {
  const res = await fetch(worker.url + path, {
    method: body === undefined ? "GET" : "POST",
    // D-451: the admin API answers only its own origin (the Worker's /admin/ page); the game site is refused
    headers: { origin: path.startsWith("/api/admin") ? new URL(worker.url).origin : ORIGIN, ...(token ? { authorization: "Bearer " + token } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}
/** Real flow: Google re-authentication (fake IdP, select_account / max_age=0 / claims → auth_time) → ticket → admin session. */
const subs = new Map<string, string>();
const adminSession = async (member: string) => (await fakeAdminReauth(worker.url, idp, subs.get(member)!, member, new URL(worker.url).origin)).body?.token as string;

describe("admin console and engagement in the Workers runtime", () => {
  it("runs the whole operator flow without touching anything outside this local worker", async () => {
    const a = await fakeLogin(worker.url, idp, "owner-a", ORIGIN);
    const b = await fakeLogin(worker.url, idp, "owner-b", ORIGIN);
    const v = await fakeLogin(worker.url, idp, "viewer", ORIGIN);
    const m = await fakeLogin(worker.url, idp, "member", ORIGIN);
    for (const [s, sub] of [[a, "owner-a"], [b, "owner-b"], [v, "viewer"], [m, "member"]]) subs.set(s, sub);
    expect((await call(m, "/api/me/nickname", { nickname: "테스트회원" })).status).toBe(200);
    expect((await call(m, "/api/me/economy")).status).toBe(200);

    // non-admins: the admin API does not exist for them, and Google re-authentication gives them no ticket
    expect((await call(m, "/api/admin/session", {})).status).toBe(404);
    expect((await fakeAdminReauth(worker.url, idp, "member", m, new URL(worker.url).origin)).fragment).toBe("#admin-reauth-error=denied");
    // an admin needs the re-authentication: the member session alone is refused
    expect((await call(a, "/api/admin/session", {})).body.error.code).toBe("REAUTH_REQUIRED");
    const reauth = await fakeAdminReauth(worker.url, idp, "owner-a", a, new URL(worker.url).origin);
    expect(idp.lastAuth()).toMatchObject({ prompt: "select_account", maxAge: "0" });
    expect(JSON.parse(idp.lastAuth().claims!)).toEqual({ id_token: { auth_time: { essential: true } } });
    expect(reauth.body).toMatchObject({ role: "owner", reauth: "google" });
    // D-351: Google answering from its existing session (old auth_time) is refused with its own reason, for
    // admins and non-admins alike (the check runs before the admin lookup), and no ticket is issued
    idp.staleAuth(true);
    expect((await fakeAdminReauth(worker.url, idp, "owner-a", a, new URL(worker.url).origin, "198.51.100.71")).fragment).toBe("#admin-reauth-error=stale");
    expect((await fakeAdminReauth(worker.url, idp, "member", m, new URL(worker.url).origin, "198.51.100.71")).fragment).toBe("#admin-reauth-error=stale");
    idp.staleAuth(false);
    // a ticket cannot be used with another member's session
    const stolen = await fakeAdminReauth(worker.url, idp, "owner-b", a, new URL(worker.url).origin);
    expect(stolen.status).toBe(401);
    expect((await call(null, "/api/admin/overview")).status).toBe(404);
    const va = await adminSession(v);
    expect((await call(va, "/api/admin/overview")).status).toBe(200);
    expect((await call(va, "/api/admin/members")).status).toBe(403);

    const aa = await adminSession(a);
    const ba = await adminSession(b);
    const members = await call(aa, "/api/admin/members?nickname=" + encodeURIComponent("테스트"));
    expect(members.body.members.map((x: any) => x.userId)).toContain(ids.member);

    // notice → public list
    expect((await call(aa, "/api/admin/notices", { title: "점검 안내", body: "새벽 점검이 있어요", kind: "maintenance", important: true, status: "published" })).status).toBe(200);
    expect((await call(null, "/api/notices")).body.notices[0]).toMatchObject({ title: "점검 안내", important: true });
    // SEC-1 2차 INT-4: the public notices answer is reused in the isolate (no admin index read per request)
    for (let i = 0; i < 5; i++) expect((await call(null, "/api/notices")).body.notices[0]).toMatchObject({ title: "점검 안내" });

    // reward: draft (A) → approve (B) → alarm delivery. INT-1: the delivery is a C5 grant; since AR-1 (ECONOMY-2
    // BAL) production approves the operator source, so the campaign lands in the mailbox and pays once on claim
    // (tests/int1-admin-grants.test.ts covers a gate without the admin sources).
    const before = (await call(m, "/api/me/economy")).body.snapshot.wallet.coins as number;
    const draft = await call(aa, "/api/admin/rewards", { title: "점검 보상", coins: 77, expiresAt: Date.now() + 86_400_000, target: { type: "users", userIds: [ids.member] } });
    expect(draft.status).toBe(201);
    expect((await call(aa, `/api/admin/actions/${draft.body.actionId}/approve`, { confirm: draft.body.actionId })).body.error.code).toBe("SECOND_APPROVER");
    expect((await call(ba, `/api/admin/actions/${draft.body.actionId}/approve`, { confirm: draft.body.actionId })).body.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 3000)); // the delivery alarm runs
    const inbox = (await call(m, "/api/me/mailbox")).body;
    expect(inbox.unclaimed).toBe(1);
    const rewardItems = inbox.items.filter((i: any) => i.kind === "reward");
    expect(rewardItems).toHaveLength(1);
    expect((await call(m, "/api/me/economy")).body.snapshot.wallet.coins).toBe(before);
    expect((await call(m, `/api/me/mailbox/${rewardItems[0].id}/claim`, {})).status).toBe(200);
    expect((await call(m, `/api/me/mailbox/${rewardItems[0].id}/claim`, {})).status).toBe(409);
    expect((await call(m, "/api/me/economy")).body.snapshot.wallet.coins).toBe(before + 77);
    const view = await call(aa, `/api/admin/members/${ids.member}`);
    expect(view.body.ledger.ok).toBe(true);
    expect(JSON.stringify(view.body)).not.toContain("s1.");

    // suggestion board
    const post = await call(m, "/api/suggestions", { category: "feature", title: "랭킹 시즌", body: "시즌제 랭킹이 있으면 좋겠어요" });
    expect(post.status).toBe(201);
    expect((await call(null, "/api/suggestions")).body.items[0]).toMatchObject({ title: "랭킹 시즌", author: "테스트회원" });

    // suspension: approved by the second owner, enforced on member writes and online play, appealed and lifted
    const s = await call(aa, "/api/admin/sanctions", { userId: ids.member, kind: "suspend", reason: "테스트 정지 사유", days: 1 });
    await call(ba, `/api/admin/actions/${s.body.actionId}/approve`, { confirm: s.body.actionId });
    expect((await call(m, "/api/me/nickname", { nickname: "바뀐이름" })).body.error.code).toBe("SUSPENDED");
    expect((await call(m, "/api/ai/start", {})).body.error.code).toBe("SANCTIONED");
    const mine = await call(m, "/api/me/sanctions");
    const appeal = await call(m, "/api/me/appeals", { sanctionId: mine.body.sanctions[0].id, text: "테스트 이의제기 내용입니다." });
    expect(appeal.status).toBe(201);
    expect((await call(aa, `/api/admin/appeals/${appeal.body.id}`, { status: "accepted", answer: "해제합니다" })).body.lifted).toBe(true);
    expect((await call(m, "/api/me/nickname", { nickname: "바뀐이름" })).status).toBe(200);

    // legacy ADMIN_TOKEN: read-only allowlist (here "metrics" only), audited
    const legacy = (p: string, method = "GET") => fetch(worker.url + p, { method, headers: { authorization: "Bearer " + "t".repeat(40) } });
    expect((await legacy("/api/admin/metrics")).status).toBe(200);
    expect((await legacy("/api/admin/ledger/" + ids.member)).status).toBe(404);
    expect((await legacy("/api/admin/metrics", "POST")).status).toBe(404);
    expect((await legacy("/api/admin/overview")).status).toBe(404);
    const audit = await call(aa, "/api/admin/audit");
    expect(audit.body.entries.some((e: any) => e.actor === "token:ADMIN_TOKEN" && e.action === "legacy.metrics")).toBe(true);
    expect(audit.body.entries.map((e: any) => e.action)).toEqual(expect.arrayContaining(["action.execute", "member.view", "appeal.answer", "denied"]));

    // SEC-1 2차 INT-6: a suspension still in force follows the re-join (D-113)
    const s2 = await call(aa, "/api/admin/sanctions", { userId: ids.member, kind: "suspend", reason: "재가입 승계 시험", days: 1 });
    await call(ba, `/api/admin/actions/${s2.body.actionId}/approve`, { confirm: s2.body.actionId });
    expect((await call(m, "/api/me/nickname", { nickname: "또바뀐이름" })).body.error.code).toBe("SUSPENDED");

    // account deletion: leaves the index; the post stays anonymous
    expect((await call(m, "/api/me/delete", { confirm: "DELETE" })).status).toBe(200);
    expect((await call(aa, `/api/admin/members?userId=${ids.member}`)).body.total).toBe(0);
    expect((await call(null, `/api/suggestions/${post.body.id}`)).body.suggestion.author).toBe("탈퇴한 사용자");
    const again = await fakeLogin(worker.url, idp, "member", ORIGIN, "198.51.100.7");
    expect((await call(again, "/api/me/nickname", { nickname: "새이름" })).body.error.code).toBe("SUSPENDED");
    expect((await call(again, "/api/me/sanctions")).body.standing.suspended).toBe(true);
  }, 120_000);
});

/** node fetch rewrites Sec-Fetch-Mode; a navigation is sent with node:http so the headers are exactly a browser's. */
async function rawGet(url: string, headers: Record<string, string>) {
  const { request } = await import("node:http");
  return new Promise<Response>((resolve, reject) => {
    request(url, { headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode, headers: Object.entries(res.headers).map(([k, v]) => [k, String(v)]) as [string, string][] })));
    }).on("error", reject).end();
  });
}
/** D-451: the admin console and API live on the Worker's own origin; the shared game site cannot reach them. */
describe("admin-only origin (D-451)", () => {
  const self = () => new URL(worker.url).origin;
  it("the game site's origin gets the same 404 and no CORS on every admin route, preflights included", async () => {
    const m = await fakeLogin(worker.url, idp, "owner-a", ORIGIN, "198.51.100.90");
    for (const [path, init] of [
      ["/api/admin/session", { method: "POST", headers: { origin: ORIGIN, authorization: "Bearer " + m, "content-type": "application/json" }, body: "{}" }],
      ["/api/admin/passkey/login-options", { method: "POST", headers: { origin: ORIGIN, authorization: "Bearer " + m, "content-type": "application/json" }, body: "{}" }],
      ["/api/admin/me", { headers: { origin: ORIGIN } }],
      ["/api/admin/session", { method: "OPTIONS", headers: { origin: ORIGIN, "access-control-request-method": "POST", "access-control-request-headers": "authorization, content-type" } }],
      ["/api/admin/metrics", { headers: { "sec-fetch-site": "cross-site", authorization: "Bearer " + "t".repeat(40) } }],
      ["/api/admin/metrics", { headers: { "sec-fetch-site": "same-site", authorization: "Bearer " + "t".repeat(40) } }],
      ["/admin/", { headers: { origin: ORIGIN, "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors" } }],
      ["/admin/assets/x.js", { headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors", "sec-fetch-dest": "script" } }],
    ] as const) {
      const r = await fetch(worker.url + path, init as RequestInit);
      expect(r.status, path).toBe(404);
      expect(r.headers.get("access-control-allow-origin"), path).toBeNull();
    }
    // the same calls from the admin page itself work (admin = owner-a)
    expect((await fetch(worker.url + "/api/admin/passkey/login-options", { method: "POST", headers: { origin: self(), "sec-fetch-site": "same-origin", authorization: "Bearer " + m, "content-type": "application/json" }, body: "{}" })).status).toBe(200);
    // a non-browser client without Origin (ops scripts, legacy token) is unchanged
    expect((await fetch(worker.url + "/api/admin/metrics", { headers: { authorization: "Bearer " + "t".repeat(40) } })).status).toBe(200);
  });
  it("serves the admin page with a strict CSP, and its own origin may call only sign-in outside /api/admin", async () => {
    const page = await rawGet(worker.url + "/admin/", { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }); // a link from the game site
    expect(page.status).toBe(200);
    const csp = page.headers.get("content-security-policy")!;
    for (const d of ["default-src 'none'", "script-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'none'"]) expect(csp).toContain(d);
    expect(page.headers.get("x-frame-options")).toBe("DENY");
    expect(page.headers.get("cache-control")).toBe("no-store");
    const html = await page.text();
    const js = /src="\/admin\/(assets\/[^"]+\.js)"/.exec(html)![1];
    const asset = await fetch(worker.url + "/admin/" + js, { headers: { "sec-fetch-site": "same-origin" } });
    expect([asset.status, asset.headers.get("content-type")]).toEqual([200, "text/javascript; charset=utf-8"]);
    expect((await fetch(worker.url + "/admin", { redirect: "manual" })).headers.get("location")).toBe("/admin/");
    expect((await fetch(worker.url + "/api/auth/config", { headers: { origin: self() } })).status).toBe(200);
    expect((await fetch(worker.url + "/api/me", { headers: { origin: self() } })).status).toBe(403); // game APIs stay closed to the admin origin
  });
  it("a sign-in started on the admin page returns to the admin page, not to the game site", async () => {
    idp.next("owner-a");
    const cs = "admin-member-" + "z".repeat(30);
    const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cs))).toString("base64url");
    const start = await fetch(worker.url + "/auth/google/start?dest=admin&cs=" + hash, { redirect: "manual", headers: { "CF-Connecting-IP": "198.51.100.91" } });
    const cookie = start.headers.get("set-cookie")!.split(";")[0];
    const auth = await fetch(start.headers.get("location")!, { redirect: "manual" });
    const back = new URL((await fetch(auth.headers.get("location")!, { redirect: "manual", headers: { cookie } })).headers.get("location")!);
    expect(back.origin + back.pathname).toBe(self() + "/admin/");
    expect(back.hash.startsWith("#login=")).toBe(true);
    const ex = await fetch(worker.url + "/api/auth/exchange", { method: "POST", headers: { origin: self(), "content-type": "application/json" }, body: JSON.stringify({ code: decodeURIComponent(back.hash.slice(7)), clientState: cs }) });
    expect(ex.status).toBe(200);
  });
});
