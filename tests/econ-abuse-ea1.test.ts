import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ECONOMY } from "../src/economy/live/config";
import { applyMatch, guestTag, newEconState, type RewardInput } from "../src/economy/live/rewards";
import { categories, type Card } from "../src/engine";

/** BUG-ECON-ABUSE EA-1: capped / self-play matches progress nothing; guest seats are capped by key tag. */
const U = "u_" + "x".repeat(22);
const T0 = Date.UTC(2026, 10, 24, 3, 0, 0);
const full: Card = Object.fromEntries(categories.map((c) => [c, 10])) as Card;
const acct = { userId: U, createdAt: T0 - 30 * 86_400_000 };
const m = (n: number, over: Partial<RewardInput> = {}): RewardInput => ({ matchId: "m_" + n, kind: "friend", outcome: "win", endReason: "completed", score: 150, card: full, endedAt: T0 + n * 1000, ...over });
const play = (inputs: RewardInput[]) => {
  let s = newEconState(U, T0);
  const out = inputs.map((i) => { const r = applyMatch(s, i, acct); s = r.state; return r; });
  return { s, out };
};

/** The same-opponent logic is generic; friend rooms reach it only below the friend cap, so these tests lower the cap (ECON-PAIR-2 raised it to 10 = the friend cap). */
const withCap = (cap: number | null, fn: () => void) => {
  const d = ECONOMY.daily as { sameOpponentRewarded: number | null };
  const before = d.sameOpponentRewarded;
  d.sameOpponentRewarded = cap;
  try { fn(); } finally { d.sameOpponentRewarded = before; }
};
const saved = { ...ECONOMY.abuse };
it("OWNER 채택(2026-11-30)으로 기본값은 모두 켜짐", () => expect(Object.values(saved).every((v) => v === true)).toBe(true));
const setAll = (v: boolean) => { for (const k of Object.keys(ECONOMY.abuse)) (ECONOMY.abuse as Record<string, boolean>)[k] = v; };

describe("EA-1 스위치가 꺼져 있으면 기존 규칙 그대로", () => {
  beforeAll(() => setAll(false));
  afterAll(() => Object.assign(ECONOMY.abuse as Record<string, boolean>, saved));
  it("스위치를 끄면 기존 규칙과 같고, 캡 경기도 퀘스트가 진행되며 친구전은 같은 상대 캡이 없다", () => {
        const { s, out } = play(Array.from({ length: 6 }, (_, i) => m(i, { opponentUserId: "u_" + "b".repeat(22) })));
    expect(out.every((o) => o.reason === "ok")).toBe(true);
    const capped = play(Array.from({ length: ECONOMY.daily.friendRewarded + 2 }, (_, i) => m(i)));
    expect(capped.out.at(-1)!.reason).toBe("friend-cap");
    expect(capped.s.counters.match).toBe(ECONOMY.daily.friendRewarded + 2);
    expect(s.counters.match).toBe(6);
  });
});

describe("EA-1 어뷰징 적격성 (스위치 모두 켬)", () => {
  beforeAll(() => setAll(true));
  afterAll(() => Object.assign(ECONOMY.abuse as Record<string, boolean>, saved));
  it("friend cap 이후 경기는 퀘스트·업적 카운터를 올리지 않는다", () => {
    const { s, out } = play(Array.from({ length: ECONOMY.daily.friendRewarded + 6 }, (_, i) => m(i, { opponentUserId: "u_" + String(i).padStart(22, "a") })));
    expect(out.at(-1)!.reason).toBe("friend-cap");
    expect(out.at(-1)!.grants).toEqual([]);
    expect(s.counters.match).toBe(ECONOMY.daily.friendRewarded);
  });
  it("같은 상대 한도 폐지(ECON-PAIR-3): 같은 친구와도 친구 한도(10)까지 보상·진행, 랜덤 재매칭은 하루 순번(30)까지, same-opponent-cap은 더 나오지 않는다", () => {
    expect(ECONOMY.daily.sameOpponentRewarded).toBeNull();
    const friend = play(Array.from({ length: 12 }, (_, i) => m(i, { opponentUserId: "u_" + "b".repeat(22) })));
    expect(friend.out.map((o) => o.reason)).toEqual([...Array(10).fill("ok"), "friend-cap", "friend-cap"]);
    expect(friend.s.counters.match).toBe(10);
    const random = play(Array.from({ length: 12 }, (_, i) => m(i, { kind: "random", opponentUserId: "u_" + "b".repeat(22) })));
    expect(random.out.map((o) => o.reason)).toEqual(Array(12).fill("ok"));
    expect(random.s.counters.match).toBe(12);
    // the 4th..10th match against one friend pays like any other rewarded match (no limit in between)
    expect(friend.out[9].grants.length).toBeGreaterThan(0);
    expect(friend.out.slice(3, 10).every((o) => o.rewarded && o.grants.some((g) => g.kind === "match" && g.coins > 0))).toBe(true);
    // self-play, the guest-seat cap and the friend cap still hold with the same-opponent limit gone
    expect(play([m(1, { selfPlay: true, opponentGuest: guestTag("g_" + "Z".repeat(22)), vsGuest: true })]).out[0].reason).toBe("self-play");
  });
  it("같은 상대 한도를 숫자로 켜면(코드 경로 보존) 그 횟수에서 same-opponent-cap", () => {
    withCap(3, () => {
      const random = play(Array.from({ length: 5 }, (_, i) => m(i, { kind: "random", opponentUserId: "u_" + "b".repeat(22) })));
      expect(random.out.map((o) => o.reason)).toEqual(["ok", "ok", "ok", "same-opponent-cap", "same-opponent-cap"]);
    });
  });
  it("게스트 좌석은 키 태그로 상대 캡이 걸리고, 새 게스트 키를 계속 만들어도 게스트 전체 캡에서 멈춘다", () => {
    const sameGuest = play(Array.from({ length: 6 }, (_, i) => m(i, { opponentGuest: guestTag("g_" + "A".repeat(22)), vsGuest: true })));
    // ECON-PAIR-2: the guest-seat cap (5/day) still stops one guest key before the same-opponent cap (10)
    expect(sameGuest.out.filter((o) => o.reason === "ok")).toHaveLength(ECONOMY.daily.guestOpponentRewarded);
    expect(sameGuest.out.at(-1)!.reason).toBe("guest-opponent-cap");
    const fresh = play(Array.from({ length: 9 }, (_, i) => m(i, { opponentGuest: guestTag("g_" + String(i).repeat(22)), vsGuest: true })));
    expect(fresh.out.filter((o) => o.reason === "ok")).toHaveLength(ECONOMY.daily.guestOpponentRewarded);
    expect(fresh.out.at(-1)!.reason).toBe("guest-opponent-cap");
    expect(fresh.s.counters.match).toBe(ECONOMY.daily.guestOpponentRewarded);
  });
  it("태그 없는 게스트 상대(vsGuest)도 게스트 전체 캡을 쓴다", () => {
    const { out } = play(Array.from({ length: 7 }, (_, i) => m(i, { kind: "random", vsGuest: true })));
    expect(out.filter((o) => o.reason === "ok")).toHaveLength(ECONOMY.daily.guestOpponentRewarded);
  });
  it("자기 게스트 키와의 대전은 아무것도 지급·집계하지 않는다", () => {
    const { s, out } = play([m(1, { selfPlay: true, opponentGuest: guestTag("g_" + "Z".repeat(22)), vsGuest: true })]);
    expect(out[0].reason).toBe("self-play");
    expect(out[0].grants).toEqual([]);
    expect(s.counters.match ?? 0).toBe(0);
    expect(s.rewarded).toBe(0);
    expect(s.daily.every((q) => q.progress === 0)).toBe(true);
  });
  it("상대 기권 승리는 승리 퀘스트·업적·연승에 쓰이지 않는다", () => {
    const { s } = play([m(1, { kind: "random", endReason: "resign", outcome: "win", opponentUserId: "u_" + "c".repeat(22), card: { ...full, yacht: 0, small: 0, large: 0, full: 0 } })]);
    expect(s.counters.win ?? 0).toBe(0);
    expect(s.streak).toBe(0);
  });
  it("정상 경기·AI 경기는 영향이 없다", () => {
    const { out } = play([m(1, { kind: "random", opponentUserId: "u_" + "d".repeat(22) }), m(2, { kind: "ai" })]);
    expect(out.map((o) => o.reason)).toEqual(["ok", "ok"]);
    expect(out[0].grants.length).toBeGreaterThan(0);
  });
  it("guestTag는 안정적이고 id를 드러내지 않는다", () => {
    expect(guestTag("g_abc")).toBe(guestTag("g_abc"));
    expect(guestTag("g_abc")).not.toContain("abc");
  });

  it("EA-2 다인전: 모든 이름 있는 상대가 이미 3경기면 보상·진행 없음, 새 상대가 한 명이라도 있으면 지급", () => withCap(3, () => {
    const users = ["u_" + "e".repeat(22), "u_" + "f".repeat(22), "u_" + "g".repeat(22)];
    const room = (i: number, co: { users: string[]; guests: string[]; anon: number }) => m(i, { kind: "friend", co, field: { players: 4, rank: 2 }, opponentScore: undefined });
    const same = play(Array.from({ length: 5 }, (_, i) => room(i, { users, guests: [], anon: 0 })));
    expect(same.out.map((o) => o.reason)).toEqual(["ok", "ok", "ok", "same-opponent-cap", "same-opponent-cap"]);
    expect(same.s.counters.match).toBe(3);
    const fresh = play([...Array.from({ length: 3 }, (_, i) => room(i, { users, guests: [], anon: 0 })), room(9, { users: [users[0], "u_" + "h".repeat(22), users[2]], guests: [], anon: 0 })]);
    expect(fresh.out.at(-1)!.reason).toBe("ok");
  }));
  it("EA-2 다인전: 게스트 좌석만 있는 방은 게스트 합계 5/일, 회원이 섞이면 해당 없음", () => {
    const room = (i: number, co: { users: string[]; guests: string[]; anon: number }) => m(i, { kind: "friend", co, field: { players: 4, rank: 1 } });
    const guestsOnly = play(Array.from({ length: 8 }, (_, i) => room(i, { users: [], guests: [guestTag("g_a" + i), guestTag("g_b" + i)], anon: 1 })));
    expect(guestsOnly.out.filter((o) => o.reason === "ok")).toHaveLength(ECONOMY.daily.guestOpponentRewarded);
    expect(guestsOnly.out.at(-1)!.reason).toBe("guest-opponent-cap");
    const mixed = play(Array.from({ length: 8 }, (_, i) => room(i, { users: ["u_" + String(i).repeat(22)], guests: [guestTag("g_c" + i)], anon: 0 })));
    expect(mixed.out.every((o) => o.reason === "ok")).toBe(true);
  });
  it("EA-2 다인전: 매판 새 게스트 키가 있어도 회원 상대가 모두 3경기면 막힌다(M-2)", () => withCap(3, () => {
    const users = ["u_" + "e".repeat(22), "u_" + "f".repeat(22)];
    const { out } = play(Array.from({ length: 8 }, (_, i) => m(i, { kind: "friend", co: { users, guests: [guestTag("g_new" + i)], anon: 0 }, field: { players: 4, rank: 1 } })));
    expect(out.map((o) => o.reason)).toEqual(["ok", "ok", "ok", "same-opponent-cap", "same-opponent-cap", "same-opponent-cap", "same-opponent-cap", "same-opponent-cap"]);
  }));
  it("EA-2 다인전: 자기 대전(selfPlay)은 다인전에서도 아무것도 지급하지 않는다", () => {
    const { out } = play([m(1, { kind: "friend", selfPlay: true, co: { users: ["u_" + "e".repeat(22)], guests: [guestTag("g_own")], anon: 0 }, field: { players: 3, rank: 1 } })]);
    expect(out[0].reason).toBe("self-play");
    expect(out[0].grants).toEqual([]);
  });
});
