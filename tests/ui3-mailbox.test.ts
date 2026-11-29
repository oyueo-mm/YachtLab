import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { handleEngagementRoute, suggestionNotice } from "../worker/src/admin/api";
import { MemberOps } from "../worker/src/admin/member";
import { DAY_MS } from "../worker/src/admin/store";
import { reply, req, sqlite, uid, world } from "./helpers/admin-fakes";
import { buildEntries } from "../src/engagement/MailboxPage";
import { mailboxAvailable } from "../src/shell/entries";

/** UI-3 통합 보관함 (D-380~389): read state is member state, separate from the C5 claim state. */
const U = uid("U");
const eng = async (w: ReturnType<typeof world>, path: string, token: string | null, body?: unknown) => {
  const r = await handleEngagementRoute(req(path, token, body), new URL("https://w.example" + path), w.backends(), reply);
  return { status: r!.status, body: (await r!.json()) as Record<string, any> };
};

describe("member read state (mail_read)", () => {
  it("is idempotent, accepts only n:/m: ids, at most 100 per call, and prunes after 180 days", () => {
    const m = new MemberOps(sqlite());
    m.init();
    m.init(); // additive schema: a second init is harmless
    const now = Date.UTC(2026, 10, 29);
    expect(m.markRead(["n:nt_aaaaaaaaaaaaaaaa", "m:op:rw_bbbbbbbbbbbbbbbb", "x:bad", "n:<script>", 7, "n:" + "a".repeat(81)], now)).toBe(2);
    expect(m.markRead(["n:nt_aaaaaaaaaaaaaaaa"], now + 1)).toBe(0); // already read: nothing new, first time kept
    expect(m.markRead("n:nt_aaaaaaaaaaaaaaaa", now)).toBe(0); // not an array
    expect(m.readIds().sort()).toEqual(["m:op:rw_bbbbbbbbbbbbbbbb", "n:nt_aaaaaaaaaaaaaaaa"]);
    const many = Array.from({ length: 150 }, (_, i) => `n:nt_${String(i).padStart(16, "0")}`);
    expect(m.markRead(many, now)).toBe(100);
    m.markRead(["n:nt_cccccccccccccccc"], now + 181 * DAY_MS); // the prune runs inside markRead
    expect(m.readIds()).toEqual(["n:nt_cccccccccccccccc"]);
  });

  it("POST /api/me/mailbox/read needs sign-in, works while suspended, and GET returns the read ids", async () => {
    const w = world();
    const member = w.account(U);
    expect((await eng(w, "/api/me/mailbox/read", null, { ids: ["n:nt_aaaaaaaaaaaaaaaa"] })).status).toBe(401);
    expect((await eng(w, "/api/me/mailbox/read", member.session, { ids: ["n:nt_aaaaaaaaaaaaaaaa", "bad"] })).body).toEqual({ ok: true, marked: 1 });
    expect((await eng(w, "/api/me/mailbox/read", member.session, { ids: ["n:nt_aaaaaaaaaaaaaaaa"] })).body).toEqual({ ok: true, marked: 0 });
    const box = await eng(w, "/api/me/mailbox", member.session);
    expect(box.body).toMatchObject({ items: [], unclaimed: 0, read: ["n:nt_aaaaaaaaaaaaaaaa"] });
    member.account.member.applySanction({ id: "s1", kind: "suspend", reason: "test", until: w.clock() + DAY_MS }, w.clock());
    expect((await eng(w, "/api/me/mailbox/read", member.session, { ids: ["m:sn:s1"] })).body).toEqual({ ok: true, marked: 1 });
    // read state never touches the economy
    expect(member.account.econ.verify()).toMatchObject({ ok: true });
  });
});

describe("suggestion answers / status changes in GET /api/me/mailbox (pulled from the board)", () => {
  it("maps each (suggestion, status, answer) to one unread notice, never a sug: id; a board without the op adds nothing", async () => {
    const w = world();
    const member = w.account(U);
    // the current board has no authorUpdates (FEEDBACK NEXT-2 adds it): the GET still answers, without extra items
    expect((await eng(w, "/api/me/mailbox", member.session)).body.items).toEqual([]);
    const at = w.clock() - 1000;
    (w.board as unknown as Record<string, unknown>).authorUpdates = (userId: string, since: number) => {
      expect(userId).toBe(U);
      expect(since).toBe(w.clock() - 30 * DAY_MS);
      return [{ id: "sg_aaaaaaaaaaaaaaaa", title: "다크 모드", status: "adopted", answeredAt: at, updatedAt: at, adopted: true }, { id: "../bad", title: "x", status: "done", answeredAt: null, updatedAt: at }];
    };
    const box = await eng(w, "/api/me/mailbox", member.session);
    expect(box.body.items).toEqual([expect.objectContaining({ id: `sgu:sg_aaaaaaaaaaaaaaaa:adopted:${at}`, kind: "suggestion-update", title: "제안이 '채택' 상태가 됐어요", coins: 0, gems: 0 })]);
    expect(box.body.items[0].body).toContain("「다크 모드」");
    // never the adoption-reward kind: admin-feedback / admin-sec1 find that item by kind "suggestion"
    expect(box.body.items.filter((i: any) => i.kind === "suggestion")).toEqual([]);
    expect(suggestionNotice({ id: "sg_bbbbbbbbbbbbbbbb", title: "t", status: "reviewing", answeredAt: 5, updatedAt: 5 })!.title).toBe("제안에 운영진 답변이 달렸어요");
    expect(suggestionNotice({ id: "sg_bbbbbbbbbbbbbbbb", title: "t", status: "reviewing", answeredAt: 5, updatedAt: 5 })!.id.startsWith("sug:")).toBe(false);
    // read ids for these fit the mail_read id pattern
    expect((await eng(w, "/api/me/mailbox/read", member.session, { ids: ["m:" + box.body.items[0].id] })).body.marked).toBe(1);
  });
});

describe("보관함 entries", () => {
  const now = Date.now();
  const gift = (txId: string, status: string, extra: Partial<{ expiresAt: number | null; createdAt: number }> = {}) =>
    ({ txId, source: "operator", coins: 50, gems: 0, items: [], label: "점검 보상", status, createdAt: now - 1000, expiresAt: now + 7 * DAY_MS, ...extra });
  it("folds a reward note into its gift, keeps claimable gifts and important notices first, drops revoked notes", () => {
    const view = {
      status: {} as never, redeem: true, wallet: { coins: 0, gems: 0 },
      inbox: [gift("op:rw_aaaaaaaaaaaaaaaa", "inboxed")],
      history: [gift("op:rw_bbbbbbbbbbbbbbbb", "expired", { expiresAt: now - DAY_MS }), gift("op:rw_cccccccccccccccc", "expired", { expiresAt: now - 40 * DAY_MS }), gift("x", "claimed")],
    };
    const box = {
      unclaimed: 1,
      items: [
        { id: "op:rw_aaaaaaaaaaaaaaaa", kind: "reward", title: "점검 보상", body: "불편을 드려 죄송해요", expiresAt: null, at: now - 1000 },
        { id: "op:rw_dddddddddddddddd", kind: "reward", title: "지난 보상", body: "", expiresAt: null, at: now - 5000 },
        { id: "sug:sg_aaaaaaaaaaaaaaaa", kind: "suggestion", title: "제안이 채택됐어요", body: "", expiresAt: null, at: now },
        { id: "sn:gone", kind: "sanction", title: "취소됨", body: "", expiresAt: null, at: now, revoked: true },
      ],
    };
    const notices = [
      { id: "nt_a", kind: "update", title: "업데이트", body: "", important: false, publishAt: now + 10 },
      { id: "nt_b", kind: "maintenance", title: "점검", body: "", important: true, publishAt: now - 10_000 },
    ];
    const list = buildEntries(notices, box, view as never);
    expect(list.map((e) => e.key)).toEqual(["g:op:rw_aaaaaaaaaaaaaaaa", "n:nt_b", "n:nt_a", "m:sug:sg_aaaaaaaaaaaaaaaa", "g:op:rw_bbbbbbbbbbbbbbbb"]);
    expect(list[0]).toMatchObject({ type: "gift", message: { body: "불편을 드려 죄송해요" } });
  });

  it("the header 보관함 shows for notices (everyone) or, for members, gifts / messages", () => {
    expect(mailboxAvailable(null, true)).toBe(false);
    expect(mailboxAvailable({}, true)).toBe(false);
    expect(mailboxAvailable({ retention: true }, false)).toBe(false);
    expect(mailboxAvailable({ retention: true }, true)).toBe(true);
    expect(mailboxAvailable({ mailbox: true }, true)).toBe(true);
    expect(mailboxAvailable({ notices: true }, false)).toBe(true);
  });

  it("one crediting path: the page claims through the C5 reward routes only", () => {
    const page = readFileSync("src/engagement/MailboxPage.tsx", "utf8");
    expect(page).not.toMatch(/mailbox\/\$\{[^}]+\}\/claim/);
    expect(page).not.toContain("/api/me/redeem\"");
    expect(page).toContain("claimReward(");
    expect(page).not.toContain("dangerouslySetInnerHTML");
  });
});
