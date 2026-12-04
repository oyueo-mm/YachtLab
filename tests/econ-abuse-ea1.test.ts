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
    expect(capped.out.at(-1)!.reason).toBe("ok"); // ECON-PAIR-3b: beyond the friend cap a completed match pays the reduced amount
    expect(capped.s.counters.match).toBe(ECONOMY.daily.friendRewarded + 2);
    expect(s.counters.match).toBe(6);
  });
});

describe("EA-1 어뷰징 적격성 (스위치 모두 켬)", () => {
  beforeAll(() => setAll(true));
  afterAll(() => Object.assign(ECONOMY.abuse as Record<string, boolean>, saved));
  it("friend cap 이후(ECON-PAIR-3b): 정상 완료 경기는 축소 보상 3코인이고 진행도를 올린다, 상대 기권은 보상·진행 없음", () => {
    const { s, out } = play(Array.from({ length: ECONOMY.daily.friendRewarded + 6 }, (_, i) => m(i, { opponentUserId: "u_" + String(i).padStart(22, "a") })));
    expect(out.slice(0, 10).every((o) => o.reason === "ok" && o.grants.some((g) => g.kind === "match" && g.coins > 3))).toBe(true);
    for (const o of out.slice(10)) {
      expect(o.reason).toBe("ok");
      expect(o.grants.filter((g) => g.kind === "match").map((g) => g.coins)).toEqual([ECONOMY.daily.reducedCoins]); // no win bonus, no boosts, no daily bonus
    }
    expect(s.counters.match).toBe(ECONOMY.daily.friendRewarded + 6);
    // an opponent's forfeit beyond the cap, and a self-play match, still pay and progress nothing
    const filled = Array.from({ length: ECONOMY.daily.friendRewarded }, (_, i) => m(i, { opponentUserId: "u_" + String(i).padStart(22, "a") }));
    const forfeit = play([...filled, m(50, { outcome: "win", endReason: "resign", opponentUserId: "u_" + "q".repeat(22) })]);
    expect(forfeit.out.at(-1)!.reason).toBe("friend-cap");
    expect(forfeit.out.at(-1)!.grants).toEqual([]);
    expect(forfeit.s.counters.match).toBe(ECONOMY.daily.friendRewarded);
    // a day with every daily position used pays nothing more, but the match still counts (daily-cap)
    const day = play(Array.from({ length: ECONOMY.daily.reducedUntil + 3 }, (_, i) => m(i, { opponentUserId: "u_" + String(i).padStart(22, "a") })));
    expect(day.out.at(-1)!.reason).toBe("daily-cap");
  });
  it("같은 상대 한도(ECON-PAIR-3): 친구 대전은 같은 상대 한도 없음(친구 10경기 초과분은 축소 보상), 랜덤 매칭만 같은 상대 10회(same-opponent-cap)", () => {
    expect(ECONOMY.daily.sameOpponentRewarded).toBe(10);
    const friend = play(Array.from({ length: 12 }, (_, i) => m(i, { opponentUserId: "u_" + "b".repeat(22) })));
    expect(friend.out.map((o) => o.reason)).toEqual(Array(12).fill("ok")); // 11th/12th: reduced 3 coins (ECON-PAIR-3b)
    expect(friend.s.counters.match).toBe(12);
    expect(friend.out.slice(3, 10).every((o) => o.rewarded && o.grants.some((g) => g.kind === "match" && g.coins > 0))).toBe(true);
    const random = play(Array.from({ length: 12 }, (_, i) => m(i, { kind: "random", opponentUserId: "u_" + "b".repeat(22) })));
    expect(random.out.map((o) => o.reason)).toEqual([...Array(10).fill("ok"), "same-opponent-cap", "same-opponent-cap"]);
    expect(random.s.counters.match).toBe(10);
    // friend matches are not limited per opponent even when the number is lowered: only the friend cap applies
    withCap(3, () => {
      const f = play(Array.from({ length: 6 }, (_, i) => m(i, { opponentUserId: "u_" + "b".repeat(22) })));
      expect(f.out.map((o) => o.reason)).toEqual(Array(6).fill("ok"));
    });
    // self-play, the guest-seat cap and the friend cap still hold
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

  it("EA-2 다인전(ECON-PAIR-3): 같은 상대들과 반복해도 보상·진행은 친구 한도(10)까지, 같은 상대 한도 없음", () => withCap(3, () => {
    const users = ["u_" + "e".repeat(22), "u_" + "f".repeat(22), "u_" + "g".repeat(22)];
    const room = (i: number, co: { users: string[]; guests: string[]; anon: number }) => m(i, { kind: "friend", co, field: { players: 4, rank: 2 }, opponentScore: undefined });
    const same = play(Array.from({ length: 5 }, (_, i) => room(i, { users, guests: [], anon: 0 })));
    expect(same.out.map((o) => o.reason)).toEqual(Array(5).fill("ok"));
    expect(same.s.counters.match).toBe(5);
  }));
  it("EA-2 다인전: 게스트 좌석만 있는 방은 게스트 합계 5/일, 회원이 섞이면 해당 없음", () => {
    const room = (i: number, co: { users: string[]; guests: string[]; anon: number }) => m(i, { kind: "friend", co, field: { players: 4, rank: 1 } });
    const guestsOnly = play(Array.from({ length: 8 }, (_, i) => room(i, { users: [], guests: [guestTag("g_a" + i), guestTag("g_b" + i)], anon: 1 })));
    expect(guestsOnly.out.filter((o) => o.reason === "ok")).toHaveLength(ECONOMY.daily.guestOpponentRewarded);
    expect(guestsOnly.out.at(-1)!.reason).toBe("guest-opponent-cap");
    const mixed = play(Array.from({ length: 8 }, (_, i) => room(i, { users: ["u_" + String(i).repeat(22)], guests: [guestTag("g_c" + i)], anon: 0 })));
    expect(mixed.out.every((o) => o.reason === "ok")).toBe(true);
  });
  it("EA-2 다인전(ECON-PAIR-3): 회원 상대가 섞인 방은 게스트 키가 새로워도 헛도는 한도 없이 친구 한도로만 묶인다", () => {
    const users = ["u_" + "e".repeat(22), "u_" + "f".repeat(22)];
    const { out } = play(Array.from({ length: 12 }, (_, i) => m(i, { kind: "friend", co: { users, guests: [guestTag("g_new" + i)], anon: 0 }, field: { players: 4, rank: 1 } })));
    expect(out.map((o) => o.reason)).toEqual(Array(12).fill("ok"));
  });
  it("EA-2 다인전: 자기 대전(selfPlay)은 다인전에서도 아무것도 지급하지 않는다", () => {
    const { out } = play([m(1, { kind: "friend", selfPlay: true, co: { users: ["u_" + "e".repeat(22)], guests: [guestTag("g_own")], anon: 0 }, field: { players: 3, rank: 1 } })]);
    expect(out[0].reason).toBe("self-play");
    expect(out[0].grants).toEqual([]);
  });
});
