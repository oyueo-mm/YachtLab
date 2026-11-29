import { describe, expect, it } from "vitest";
import { BoardCore, GUEST_LIMITS, GUEST_RETENTION_MS, cleanRepro } from "../worker/src/feedback/board";
import { handleGuestBugRoute, type GuestBugBackends } from "../worker/src/feedback/guest-route";
import { sqlite, uid } from "./helpers/admin-fakes";

/**
 * NEXT-2 FEEDBACK (D-355–D-359): 기타 category, reproduction info allow-list, signed-out private bug intake,
 * author updates for the 보관함. Real SQLite (node:sqlite), no Worker, no production data.
 */
const U = uid("U"), W = uid("W");
const C1 = "a".repeat(24), C2 = "b".repeat(24);
const t0 = Date.UTC(2026, 10, 29);
const MIN = 60_000;
const board = () => {
  const b = new BoardCore(sqlite());
  b.init();
  return b;
};
const bug = (n: number | string) => ({ title: "버그 제보 " + n, body: "재현 방법을 자세히 적어요 " + n });

describe("reproduction info", () => {
  it("keeps only allow-listed, pattern-checked fields", () => {
    expect(cleanRepro({ browser: "Chrome 131", os: "Android 15", screen: "844x390@3x", build: "a1b2c3d", page: "#play", mode: "ai", error: "ROOM_NOT_FOUND" }))
      .toEqual({ browser: "Chrome 131", os: "Android 15", screen: "844x390@3x", build: "a1b2c3d", page: "#play", mode: "ai", error: "ROOM_NOT_FOUND" });
    // tokens, e-mail, URLs with queries, free text and unknown keys are dropped
    expect(cleanRepro({
      page: "#play?session=s1.u_x", browser: "Mozilla/5.0 (Linux; Android 15) user@example.com", error: "s1.u_AAAAAAAAAAAAAAAAAAAAAA.xxx",
      screen: "javascript:1", build: "a b", mode: "anything", token: "s1.abc", email: "a@b.c", url: "https://x.y/?t=1",
    })).toBeNull();
    expect(cleanRepro("string")).toBeNull();
    expect(cleanRepro([1])).toBeNull();
    expect(cleanRepro({ page: "#" + "a".repeat(40) })).toBeNull();
  });
});

describe("member posts", () => {
  it("accepts the 기타 category as a public post and keeps repro info author/admin-only", () => {
    const b = board();
    const etc = b.create({ userId: U, nickname: "작성자" }, { category: "etc", title: "기타 건의", body: "이런 점이 있으면 좋겠어요" }, t0);
    expect(etc.ok).toBe(true);
    const bugPost = b.create({ userId: U, nickname: "작성자" }, { category: "bug", ...bug(1), repro: { browser: "Safari 18", screen: "390x844@3x", token: "s1.x" } }, t0 + 3 * MIN);
    if (!etc.ok || !bugPost.ok) throw Error();
    expect(b.list({ viewer: W }).items.map((i) => i.category).sort()).toEqual(["bug", "etc"]);
    expect(b.get(bugPost.id, W)!.repro).toBeUndefined();
    expect(b.list({ viewer: W }).items.every((i) => i.repro === undefined)).toBe(true);
    expect(b.get(bugPost.id, U)!.repro).toEqual({ browser: "Safari 18", screen: "390x844@3x" });
    expect(b.get(bugPost.id, null, true)!.repro).toEqual({ browser: "Safari 18", screen: "390x844@3x" });
    // repro is attached to bug reports only
    const ui = b.create({ userId: U, nickname: "작성자" }, { category: "uiux", title: "버튼 위치", body: "버튼 위치가 불편해요", repro: { browser: "Safari 18" } }, t0 + 6 * MIN);
    if (!ui.ok) throw Error();
    expect(b.get(ui.id, U)!.repro).toBeUndefined();
  });

  it("migrates an existing board additively (old rows survive, new columns NULL)", () => {
    const sql = sqlite();
    sql.exec("CREATE TABLE suggestions (id TEXT PRIMARY KEY, author_id TEXT, author_name TEXT NOT NULL, category TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, votes INTEGER NOT NULL DEFAULT 0, private INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, reports INTEGER NOT NULL DEFAULT 0, answer TEXT, answered_at INTEGER, adopt_reason TEXT, credit INTEGER NOT NULL DEFAULT 0, reward_action TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)");
    sql.exec("INSERT INTO suggestions (id, author_id, author_name, category, title, body, status, private, created_at, updated_at) VALUES ('sg_0000000000000001', ?, '옛글', 'feature', '예전 제안', '예전 제안 내용입니다', 'received', 0, ?, ?)", U, t0, t0);
    const b = new BoardCore(sql);
    b.init();
    b.init(); // idempotent
    expect(b.get("sg_0000000000000001", W)).toMatchObject({ title: "예전 제안" });
    expect(b.get("sg_0000000000000001", null, true)).toMatchObject({ guest: false });
  });
});

describe("guest bug intake", () => {
  it("stores a private, author-less bug report that only admins can see", () => {
    const b = board();
    const r = b.createGuest({ ...bug(1), repro: { os: "iOS 18.1", page: "#online" } }, C1, t0);
    if (!r.ok) throw Error(r.message);
    expect(b.list({ viewer: null }).total).toBe(0);
    expect(b.list({ viewer: W }).total).toBe(0);
    expect(b.get(r.id, null)).toBeNull(); // a NULL author never matches a signed-out viewer
    expect(b.get(r.id, W)).toBeNull();
    const seen = b.get(r.id, null, true)!;
    expect(seen).toMatchObject({ category: "bug", private: true, guest: true, author: "비회원 제보", repro: { os: "iOS 18.1", page: "#online" } });
    expect(b.list({ viewer: null, admin: true }).total).toBe(1);
    expect(b.vote(r.id, W, true, t0)).toMatchObject({ code: "NOT_FOUND" });
    expect(b.report(r.id, W, "spam", t0)).toMatchObject({ code: "NOT_FOUND" });
    expect(b.rewardTarget(r.id)).toMatchObject({ ok: false });
    expect(b.contributors()).toEqual([]);
  });

  it("validates input and rejects a malformed client key", () => {
    const b = board();
    expect(b.createGuest(bug(1), "1.2.3.4", t0)).toMatchObject({ code: "INVALID" });
    expect(b.createGuest({ title: "짧", body: "내용은 충분히 깁니다" }, C1, t0)).toMatchObject({ code: "INVALID" });
    expect(b.createGuest({ title: "제목 충분", body: "짧음" }, C1, t0)).toMatchObject({ code: "INVALID" });
    expect(b.createGuest({ title: "링크 제보", body: "javascript:alert(1) 을 눌렀어요" }, C1, t0)).toMatchObject({ code: "LINK" });
    expect(b.createGuest({ ...bug(1), attachments: [] }, C1, t0)).toMatchObject({ code: "ATTACHMENTS_OFF" });
    expect(b.createGuest({ title: "길이 제한", body: "가".repeat(5000) }, C1, t0)).toMatchObject({ ok: true });
    const long = b.list({ viewer: null, admin: true }).items[0];
    expect(b.get(long.id, null, true)!.body!.length).toBe(GUEST_LIMITS.bodyMax);
  });

  it("limits per client (gap, per day), duplicates and the service-wide daily cap", () => {
    const b = board();
    expect(b.createGuest(bug(1), C1, t0).ok).toBe(true);
    expect(b.createGuest(bug(2), C1, t0 + MIN)).toMatchObject({ code: "RATE_LIMITED" });
    expect(b.createGuest(bug(1), C2, t0 + MIN)).toMatchObject({ code: "DUPLICATE" });
    expect(b.createGuest(bug(2), C1, t0 + 3 * MIN).ok).toBe(true);
    expect(b.createGuest(bug(3), C1, t0 + 6 * MIN).ok).toBe(true);
    expect(b.createGuest(bug(4), C1, t0 + 9 * MIN)).toMatchObject({ code: "RATE_LIMITED" });
    // next day the client may report again (old limit keys are deleted)
    expect(b.createGuest(bug(5), C1, t0 + 86_400_000 + MIN).ok).toBe(true);
    // service-wide cap
    const c = board();
    for (let i = 0; i < GUEST_LIMITS.serviceDay; i++) expect(c.createGuest(bug(i), i.toString(16).padStart(24, "0"), t0 + i).ok).toBe(true);
    expect(c.createGuest(bug("x"), C2, t0 + 1000)).toMatchObject({ code: "BUSY" });
  });

  it("deletes guest reports after the retention period, member posts untouched", () => {
    const b = board();
    const g = b.createGuest(bug(1), C1, t0);
    const m = b.create({ userId: U, nickname: "회원" }, { category: "bug", ...bug(9) }, t0);
    if (!g.ok || !m.ok) throw Error();
    b.moderate(g.id, "admin", { status: "reviewing", answer: "확인 중이에요" }, t0 + MIN);
    expect(b.history(g.id)).toHaveLength(1);
    expect(b.createGuest(bug(2), C2, t0 + GUEST_RETENTION_MS - MIN).ok).toBe(true);
    expect(b.get(g.id, null, true)).not.toBeNull();
    expect(b.createGuest(bug(3), C2, t0 + GUEST_RETENTION_MS + MIN).ok).toBe(true);
    expect(b.get(g.id, null, true)).toBeNull();
    expect(b.history(g.id)).toHaveLength(0);
    expect(b.get(m.id, null, true)).not.toBeNull();
  });

  it("is untouched by account deletion of members", () => {
    const b = board();
    const g = b.createGuest(bug(1), C1, t0);
    if (!g.ok) throw Error();
    b.forget(U);
    expect(b.get(g.id, null, true)).toMatchObject({ guest: true, author: "비회원 제보" });
  });
});

describe("author updates (보관함 contract)", () => {
  it("lists the author's answered or status-changed posts since a time", () => {
    const b = board();
    const a = b.create({ userId: U, nickname: "작성자" }, { category: "feature", title: "기능 하나", body: "이 기능을 원해요 정말" }, t0);
    const c = b.create({ userId: U, nickname: "작성자" }, { category: "feature", title: "기능 둘", body: "이 기능도 원해요 정말" }, t0 + 3 * MIN);
    if (!a.ok || !c.ok) throw Error();
    expect(b.authorUpdates(U, 0)).toEqual([]);
    b.moderate(a.id, "admin", { status: "adopted", adoptReason: "좋은 제안", answer: "반영할게요" }, t0 + 10 * MIN);
    expect(b.authorUpdates(U, 0)).toEqual([expect.objectContaining({ id: a.id, status: "adopted", adopted: true })]);
    expect(b.authorUpdates(U, t0 + 10 * MIN)).toEqual([]);
    expect(b.authorUpdates(W, 0)).toEqual([]);
    expect(b.authorUpdates("bad", 0)).toEqual([]);
  });
});

describe("POST /api/bug-reports", () => {
  const backends = (over: Partial<GuestBugBackends> = {}) => {
    const b = board();
    const hits = new Map<string, number>();
    const be: GuestBugBackends = {
      enabled: true, client: C1, now: () => t0,
      limited: async (k, per) => { hits.set(k, (hits.get(k) ?? 0) + 1); return hits.get(k)! > per; },
      board: { op: async (name: string, ...args: unknown[]) => (b as unknown as Record<string, (...a: unknown[]) => unknown>)[name](...args) as never },
      ...over,
    };
    return { b, be };
  };
  const post = (body: unknown, method = "POST") => new Request("https://w.example/api/bug-reports", { method, body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined, headers: { "content-type": "application/json" } });
  const url = new URL("https://w.example/api/bug-reports");
  const send = (r: Request, be: GuestBugBackends) => handleGuestBugRoute(r, url, be, (status, body) => new Response(JSON.stringify(body), { status }));

  it("ignores other paths and is off with the board switch", async () => {
    const { be } = backends();
    expect(await handleGuestBugRoute(post(bug(1)), new URL("https://w.example/api/suggestions"), be, () => new Response())).toBeNull();
    expect((await send(post(bug(1)), { ...be, enabled: false }))!.status).toBe(404);
    expect((await send(post(null, "GET"), be))!.status).toBe(405);
  });
  it("creates a private report and replies with the receipt id only", async () => {
    const { b, be } = backends();
    const res = (await send(post({ ...bug(1), repro: { browser: "Firefox 133" } }), be))!;
    expect(res.status).toBe(201);
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["id"]);
    expect(b.get(body.id as string, null, true)).toMatchObject({ guest: true, repro: { browser: "Firefox 133" } });
  });
  it("refuses contact fields, bad JSON, oversize bodies and floods", async () => {
    const { be } = backends();
    expect((await send(post({ ...bug(1), email: "a@b.c" }), be))!.status).toBe(400);
    expect((await send(post("{not json"), be))!.status).toBe(400);
    expect((await send(post({ title: "큰 제보", body: "가".repeat(7000) }), be))!.status).toBe(400);
    const { be: be2 } = backends();
    expect((await send(post(bug(1)), be2))!.status).toBe(201);
    expect((await send(post(bug(2)), be2))!.status).toBe(429); // board gap
    expect((await send(post(bug(3)), be2))!.status).toBe(429);
    expect((await send(post(bug(4)), be2))!.status).toBe(429); // per-minute limiter
  });
});
