import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { ECONOMY, TIER_PRICES, UPGRADE_COINS } from "../src/economy/live/config";
import { applyMatch, applyOffline, multiBonus, multiEligible, newEconState, scoreCoins, type EconState, type RewardInput } from "../src/economy/live/rewards";
import { DRAW_COST, DUPLICATE_COINS_BY_TIER, drawOdds } from "../src/economy/live/draw";
import { ITEMS, priceOf } from "../src/economy/live/catalog";
import { starterChoices, starterEligible } from "../src/economy/live/starter";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { FNS, type Mode } from "../scripts/economy/econ-multi-sim";
import { BAL3_MATCH, DMB_FRONT, DRAW_RULES, EARNS, PRICE_TABLES, SCORE_RULES, UPGRADE_RULES } from "../scripts/economy/econ3-sim";
import { categories, type Card } from "../src/engine";

/**
 * ECONOMY-3 @4 (BAL-HYBRID, OWNER adopted 2026-11-30): live code ↔ econ3-sim equivalence, member-only extras,
 * starter pick, tiered duplicate refund and purchase safety while the version changes.
 */
const U = "u_" + "h".repeat(22);
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 24, 3, 0, 0); // 12:00 KST
const full: Card = Object.fromEntries(categories.map((c) => [c, 10])) as Card;
const match = (n: number, over: Partial<RewardInput> = {}): RewardInput => ({ matchId: "h_" + n, kind: "random", outcome: "loss", endReason: "completed", score: 150, card: { ...full, yacht: 0, full: 0, small: 0, large: 0 }, endedAt: T0 + n * 1000, opponentUserId: "u_opp" + n, ...over });
const old = { userId: U, createdAt: T0 - 30 * DAY };
const member = { ...old, member: true };
const matchCoins = (g: { kind: string; coins: number; key: string }[], id: string) => g.filter((x) => x.key === `m:${id}`).reduce((a, x) => a + x.coins, 0);

function sql(): EconSql {
  const db = new DatabaseSync(":memory:");
  return {
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*select/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
    transaction<T>(fn: () => T): T {
      db.exec("BEGIN");
      try {
        const r = fn();
        db.exec("COMMIT");
        return r;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
const store = () => {
  const s = new EconomyStore(sql());
  s.init();
  return s;
};

describe("@4 설정 = econ3 BAL-HYBRID 채택안", () => {
  it("버전과 가격 R·GEM-15·강화 U-TIER·뽑기 D-250-T", () => {
    expect(ECONOMY.version).toBe("M3i-W30@4");
    const R = PRICE_TABLES.find((p) => p.id === "P-R")!;
    const U_TIER = UPGRADE_RULES.find((u) => u.id === "U-TIER")!;
    const D = DRAW_RULES.find((d) => d.id === "D-250-T")!;
    for (const t of ["common", "rare", "epic", "legendary", "mythic"] as const) {
      expect(TIER_PRICES[t].coins).toBe(R.coins[t]);
      expect(TIER_PRICES[t].gems).toBe(Math.floor(R.coins[t] / 15 / 5) * 5); // GEM-15, floored to 5
      expect(UPGRADE_COINS[t]).toEqual(U_TIER.ratio(t).map((r) => Math.floor((R.coins[t] * r) / 5) * 5));
      expect(DUPLICATE_COINS_BY_TIER[t]).toBe(D.refund(t));
    }
    expect(DRAW_COST).toBe(D.cost);
  });

  it("앞당긴 일일 경기 보너스·휴식·첫 경기·가입 보상이 BAL-HYBRID와 같다", () => {
    const h = EARNS.find((e) => e.id === "BAL-HYBRID")!;
    expect(ECONOMY.dailyMatchBonus.online).toEqual(DMB_FRONT.on);
    expect(ECONOMY.dailyMatchBonus.offline).toEqual(DMB_FRONT.off);
    expect(ECONOMY.dailyMatchBonus.completion).toEqual({ online: DMB_FRONT.completionOn, offline: DMB_FRONT.completionOff });
    expect(ECONOMY.restBonus).toEqual({ perDay: h.rest, maxDays: h.restMaxDays });
    expect(ECONOMY.firstMatches).toEqual(h.milestones);
    expect(ECONOMY.newUser.coins).toBe(200 + h.welcomeExtra);
    expect(h.dmb).toBe(DMB_FRONT);
  });

  it("경기당 코인(일일 보너스 제외) = econ3 SC-MIX12 (무승부 포함, 0~260점)", () => {
    const rule = SCORE_RULES.find((r) => r.id === "SC-MIX12")!;
    for (const kind of ["random", "friend", "ai"] as const)
      for (const outcome of ["win", "loss", "draw"] as const)
        for (let s = 0; s <= 260; s += 7) {
          // 6th match of the day: past the 5 daily-bonus positions, still inside the full tier
          let st: EconState = newEconState(U, T0);
          for (let i = 0; i < 5; i++) st = applyMatch(st, match(100 + i, { kind: "ai" }), old).state;
          const r = applyMatch(st, match(1, { kind, outcome, score: s }), old);
          const expected = rule.online(s, outcome === "win", kind, outcome === "draw");
          // the sim's friend / ai tables have no draw bonus, like the live one
          expect(matchCoins(r.grants, "h_1"), `${kind} ${outcome} ${s}`).toBe(expected);
          expect(BAL3_MATCH[kind].complete - 6 + Math.min(12, Math.floor(s / 20))).toBe(ECONOMY.match[kind].complete + scoreCoins(true, s));
        }
  });
});

describe("@4 점수 보상·감액 구간", () => {
  it("점수 20점당 1, 최대 12, 상대 기권 승리는 6", () => {
    expect(scoreCoins(true, 0)).toBe(0);
    expect(scoreCoins(true, 139)).toBe(6);
    expect(scoreCoins(true, 240)).toBe(12);
    expect(scoreCoins(true, 999)).toBe(12);
    expect(scoreCoins(true, -50)).toBe(0);
    expect(scoreCoins(false, 300)).toBe(ECONOMY.scoreCoins.forfeit);
  });

  it("감액 구간은 60점 이상만 지급하고, 60점 미만은 low-score로 기록·보상 경기 아님", () => {
    let st: EconState = newEconState(U, T0);
    for (let i = 0; i < ECONOMY.daily.fullMatches; i++) st = applyMatch(st, match(200 + i, { opponentUserId: "u_o" + i }), old).state;
    const low = applyMatch(st, match(1, { score: 59 }), member);
    expect(low.reason).toBe("low-score");
    expect(low.rewarded).toBe(false);
    expect(matchCoins(low.grants, "h_1")).toBe(0);
    const ok = applyMatch(st, match(2, { score: 60 }), old);
    expect(ok.reason).toBe("ok");
    expect(matchCoins(ok.grants, "h_2")).toBe(ECONOMY.daily.reducedCoins);
  });
});

describe("@4 회원 전용 추가 보상(휴식·첫 경기)", () => {
  it("첫 1~3번째 보상 경기 +50, 회원만, 그 뒤로는 없음", () => {
    let st: EconState = newEconState(U, T0);
    const labels: string[] = [];
    for (let i = 1; i <= 4; i++) {
      const r = applyMatch(st, match(i), member);
      labels.push(r.grants.find((g) => g.key === `m:h_${i}`)!.label);
      st = r.state;
    }
    expect(labels.slice(0, 3).every((l) => l.includes("첫 경기 보너스 +50"))).toBe(true);
    expect(labels[3]).not.toContain("첫 경기 보너스");
    const guest = applyMatch(newEconState(U, T0), match(1), { ...old, member: false });
    expect(guest.grants.some((g) => g.label.includes("첫 경기 보너스"))).toBe(false);
  });

  it("상한을 넘긴 경기·low-score 경기에는 첫 경기 보너스를 쓰지 않는다", () => {
    let st: EconState = newEconState(U, T0);
    st = { ...st, rewarded: ECONOMY.daily.reducedUntil };
    const over = applyMatch(st, match(1), member);
    expect(over.reason).toBe("daily-cap");
    expect(over.grants.some((g) => g.label.includes("첫 경기 보너스"))).toBe(false);
    expect(over.state.counters.match).toBe(1); // achievement counter moved, the bonus index did not pay
  });

  it("휴식 보너스: 쉰 날 1일당 15, 최대 2일, 하루 한 번, 회원만", () => {
    let st: EconState = newEconState(U, T0);
    st = { ...applyMatch(st, match(1), member).state, counters: { ...st.counters, match: 10 } };
    const back = applyMatch(st, match(2, { endedAt: T0 + 5 * DAY }), member); // 4 idle days → capped at 2
    expect(back.grants.find((g) => g.key === "m:h_2")!.label).toContain("휴식 보너스 +30");
    const again = applyMatch(back.state, match(3, { endedAt: T0 + 5 * DAY + 1000 }), member);
    expect(again.grants.some((g) => g.label.includes("휴식 보너스"))).toBe(false);
    const oneDay = applyMatch(st, match(4, { endedAt: T0 + 2 * DAY }), member);
    expect(oneDay.grants.find((g) => g.key === "m:h_4")!.label).toContain("휴식 보너스 +15");
    const nextDay = applyMatch(st, match(5, { endedAt: T0 + DAY }), member);
    expect(nextDay.grants.some((g) => g.label.includes("휴식 보너스"))).toBe(false);
    const guest = applyMatch(st, match(6, { endedAt: T0 + 5 * DAY }), { ...old, member: false });
    expect(guest.grants.some((g) => g.label.includes("휴식 보너스"))).toBe(false);
  });

  it("오프라인 검증 경기에도 회원 추가 보상은 경기 행 하나에 합쳐진다", () => {
    const r = applyOffline(newEconState(U, T0), { matchId: "t1", mode: "ai", won: false, endedAt: T0 }, { userId: U, member: true });
    const rows = r.grants.filter((g) => g.kind === "match");
    expect(rows).toHaveLength(1);
    expect(rows[0].label).toContain("첫 경기 보너스 +50");
  });

  it("같은 경기 결과를 다시 보내도 추가 보상은 한 번(저장소 멱등)", () => {
    const s = store();
    s.welcome(U, T0, null);
    const a = s.applyMatch(U, old.createdAt, match(1), T0);
    const before = s.snapshot(U, T0).wallet.coins;
    const b = s.applyMatch(U, old.createdAt, match(1), T0 + 10);
    expect(s.snapshot(U, T0).wallet.coins).toBe(before);
    expect(s.snapshot(U, T0).ledger.filter((l) => l.id === "m:h_1")).toHaveLength(1);
    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
  });
});

describe("@4 시작 상품 선택권", () => {
  it("고를 수 있는 상품은 코인 판매 중인 일반·고급 주사위·보드뿐", () => {
    const choices = starterChoices();
    expect(choices.length).toBeGreaterThan(0);
    for (const i of choices) {
      expect(["common", "rare"]).toContain(i.tier);
      expect(["dice", "board"]).toContain(i.category);
      expect(priceOf(i, "coins")).not.toBeNull();
    }
    const epic = ITEMS.find((i) => i.tier === "epic" && i.category === "dice");
    if (epic) expect(starterEligible(epic.id)).toBeNull();
    expect(starterEligible("dice.nope")).toBeNull();
  });

  it("계정당 한 번, 재시도는 같은 응답, 다른 상품은 STARTER_USED, 원장 0코인", () => {
    const s = store();
    s.welcome(U, T0, null);
    expect(s.snapshot(U, T0).starterUsed).toBe(false);
    const [a, b] = starterChoices();
    const coins = s.snapshot(U, T0).wallet.coins;
    const first = s.claimStarter(U, a.id, T0);
    expect(first.ok && !first.duplicate).toBe(true);
    const retry = s.claimStarter(U, a.id, T0 + 1);
    expect(retry.ok && retry.duplicate).toBe(true);
    const other = s.claimStarter(U, b.id, T0 + 2);
    expect(other.ok).toBe(false);
    if (!other.ok) expect(other.code).toBe("STARTER_USED");
    const snap = s.snapshot(U, T0);
    expect(snap.starterUsed).toBe(true);
    expect(snap.ledger.filter((l) => l.id === "starter")).toHaveLength(1);
    expect(snap.ledger.find((l) => l.id === "starter")).toMatchObject({ coins: 0, gems: 0 });
    // only achievement rows may have moved the balance
    const ach = snap.ledger.filter((l) => l.kind === "achievement").reduce((n, l) => n + l.coins, 0);
    expect(snap.wallet.coins).toBe(coins + ach);
  });

  it("이미 가진 상품은 고를 수 없고, 선택권은 남는다", () => {
    const s = store();
    s.welcome(U, T0, null);
    const [a, b] = starterChoices();
    expect(s.buy(U, a.id, "coins", "req-starter1", T0).ok).toBe(true);
    const r = s.claimStarter(U, a.id, T0);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("OWNED");
    expect(s.snapshot(U, T0).starterUsed).toBe(false);
    expect(s.claimStarter(U, b.id, T0).ok).toBe(true);
  });
});

describe("@4 가격 변경 중 구매 안전", () => {
  it("이전 정책 버전·가격으로 받은 견적은 차감 없이 409 코드", () => {
    const s = store();
    s.welcome(U, T0, null);
    const coins = s.snapshot(U, T0).wallet.coins;
    const item = starterChoices()[0];
    const policy = s.buy(U, item.id, "coins", "req-stale-aa", T0, { configVersion: "M3i-W30@3" });
    expect(policy.ok).toBe(false);
    if (!policy.ok) expect(policy.code).toBe("POLICY_CHANGED");
    const price = s.buy(U, item.id, "coins", "req-stale-bb", T0, { configVersion: ECONOMY.version, expectedPrice: 200 });
    expect(price.ok).toBe(false);
    if (!price.ok) expect(price.code).toBe("PRICE_CHANGED");
    expect(s.snapshot(U, T0).wallet.coins).toBe(coins);
    expect(s.snapshot(U, T0).ledger.some((l) => l.kind === "purchase")).toBe(false);
  });

  it("뽑기 확률 버전에 등급별 환급이 들어가 이전 확률 견적은 거절된다", () => {
    const s = store();
    s.welcome(U, T0, null);
    const v = drawOdds("standard").version;
    expect(v).not.toBe("odds1-old");
    const r = s.draw(U, "standard", "req-draw-old1", T0, { oddsVersion: "odds1-old", configVersion: ECONOMY.version, expectedPrice: DRAW_COST });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("ODDS_CHANGED");
  });
});

describe("@4 + EA-1: extras only behind the eligibility gate", () => {
  it("게스트 상대 경기에는 첫 경기 보너스가 없고 같은 상대 상한 경기에는 어떤 추가 보상도 없다", () => {
    const vsGuest = applyMatch(newEconState(U, T0), match(1, { vsGuest: true, opponentUserId: undefined }), member);
    expect(vsGuest.grants.some((g) => g.label.includes("첫 경기 보너스"))).toBe(false);
    const human = applyMatch(newEconState(U, T0), match(2), member);
    expect(human.grants.some((g) => g.label.includes("첫 경기 보너스"))).toBe(true);
    let st: EconState = newEconState(U, T0);
    for (let i = 0; i < ECONOMY.daily.sameOpponentRewarded!; i++) st = applyMatch(st, match(10 + i, { kind: "random", opponentUserId: "u_same" }), member).state;
    const capped = applyMatch(st, match(20, { kind: "random", opponentUserId: "u_same" }), member);
    expect(capped.reason).toBe("same-opponent-cap");
    expect(capped.grants.filter((g) => g.kind === "match")).toHaveLength(0);
  });

  it("자기 대전(연결된 게스트 키)은 보상·추가 보상·진행이 없다", () => {
    const r = applyMatch(newEconState(U, T0), match(1, { selfPlay: true } as Partial<RewardInput>), member);
    expect(r.reason).toBe("self-play");
    expect(r.grants).toHaveLength(0);
  });
});

describe("ECON-MULTI-1 다인전 보상 (승인 2026-11-30, EA-2 co.completed)", () => {
  const reco = FNS.find((f) => f.id === "MODE-T+RANKF")!;
  type Co = NonNullable<RewardInput["co"]>;
  /** n eligible players = me + (n - 1) finished members */
  const members = (k: number): Co => { const users = Array.from({ length: k }, (_, i) => "u_m" + i); return { users, guests: [], anon: 0, completed: { users, guests: [], anon: 0 } }; };
  const mixed = (m: number, g: number, anon = 0): Co => { const users = Array.from({ length: m }, (_, i) => "u_m" + i), guests = Array.from({ length: g }, (_, i) => "t" + i); return { users, guests, anon, completed: { users, guests, anon } }; };

  it("운영 함수 = 시뮬레이터 추천안(MODE-T+RANKF), 3~20명·전 순위·두 진행 방식", () => {
    for (const mode of ["turns", "simultaneous"] as const)
      for (let n = 3; n <= 20; n++)
        for (let rank = 1; rank <= n; rank++) {
          const sm: Mode = mode === "turns" ? "seq" : "sim";
          const expected = Math.min(24, reco.bonus(n, sm) + reco.rank!(n, rank, sm));
          expect(multiBonus({ players: n, rank, mode }, members(n - 1), {}), `${mode} n${n} r${rank}`).toBe(expected);
        }
  });

  it("2인은 보너스 없음, co.completed가 없으면 지급하지 않음, 꼴찌도 순위 풀의 대부분", () => {
    expect(multiBonus({ players: 2, rank: 1, mode: "turns" }, members(1), {})).toBe(0);
    expect(multiBonus({ players: 8, rank: 1, mode: "turns" }, { users: ["a", "b"], guests: [], anon: 0 }, {})).toBe(0);
    expect(multiEligible({ players: 8, rank: 1 }, undefined, {})).toBeNull();
    const top = multiBonus({ players: 20, rank: 1, mode: "turns" }, members(19), {}), last = multiBonus({ players: 20, rank: 20, mode: "turns" }, members(19), {});
    expect(top).toBe(24);
    expect(last).toBeGreaterThanOrEqual(top - 3);
  });

  it("적격 인원: 마친 좌석만, (한도를 켜면) 오늘 같은 상대 3경기 미만, 게스트 0.5명·최대 4명", () => {
    const F = { players: 10, rank: 1 };
    const m = ECONOMY.multi as { freshBelow: number | null };
    m.freshBelow = 3; // off since ECON-PAIR-3 (D-1130): switch it on to test the generic freshness logic
    try {
    expect(multiEligible(F, { users: ["a", "b", "c", "d", "e"], guests: [], anon: 0, completed: { users: ["a", "b"], guests: [], anon: 0 } }, {})).toBe(3); // 3 others left early
    expect(multiEligible(F, mixed(5, 4), {})).toBe(1 + 5 + 2);
    expect(multiEligible(F, mixed(1, 9), {})).toBe(1 + 1 + 2); // only 4 guests count
    expect(multiEligible(F, mixed(1, 0, 6), {})).toBe(1 + 1 + 2); // anonymous guest seats count the same way
    expect(multiEligible(F, mixed(4, 0), { u_m0: 3, u_m1: 5 })).toBe(1 + 2); // two members already stale today
    expect(multiEligible(F, mixed(4, 0), { u_m0: 9, u_m1: 4 })).toBe(1 + 2);
    expect(multiEligible(F, mixed(0, 4), { "guest:t0": 3, "guest:t1": 3 })).toBeNull(); // 2 fresh guests = 1 → 2 players
    } finally {
      m.freshBelow = null;
    }
    // ECON-PAIR-3: no freshness limit by default — repeated rooms with the same friends keep counting
    expect(ECONOMY.multi.freshBelow).toBeNull();
    expect(multiEligible(F, mixed(4, 0), { u_m0: 9, u_m1: 4 })).toBe(1 + 4);
  });

  it("경기에서 지급: 친구 3명 이상 완료 경기의 행에 합산, 하루 40코인 상한, 같은 상대가 오래된 경우 줄어듦", () => {
    let st: EconState = newEconState(U, T0);
    const base = { kind: "friend" as const, opponentUserId: undefined };
    const field = { players: 8, rank: 1, mode: "simultaneous" as const };
    const none = applyMatch(st, match(1, { ...base, field }), old);
    expect(none.grants.find((g) => g.key === "m:h_1")!.label).not.toContain("다인전 보너스");
    const one = applyMatch(st, match(2, { ...base, field, co: members(7) }), old);
    const want = multiBonus(field, members(7), {});
    expect(want).toBeGreaterThan(0);
    expect(one.grants.find((g) => g.key === "m:h_2")!.label).toContain(`다인전 보너스 +${want}`);
    const random = applyMatch(st, match(3, { kind: "random", field, co: members(7) }), old);
    expect(random.grants.some((g) => g.label.includes("다인전 보너스"))).toBe(false);
    let paid = 0;
    for (let i = 0; i < 9; i++) {
      // a different set of friends every room, so the same-opponent cap never bites
      const co = mixed(7, 0); co.users = co.users.map((u) => u + "_" + i); co.completed!.users = co.users;
      const r = applyMatch(st, match(30 + i, { ...base, field, co }), old);
      st = r.state;
      const m = /다인전 보너스 \+(\d+)/.exec(r.grants.find((x) => x.key === `m:h_${30 + i}`)?.label ?? "");
      paid += m ? Number(m[1]) : 0;
    }
    expect(paid).toBe(ECONOMY.multi.perDayMax);
    // the same seven friends again and again (ECON-PAIR-3: no freshness limit): every room keeps the bonus until the
    // daily 40 coins are used; beyond the friend cap (10 rooms) a room pays only the reduced amount
    let s2: EconState = newEconState(U, T0);
    const labels: boolean[] = [];
    let total = 0;
    for (let i = 0; i < ECONOMY.daily.friendRewarded; i++) {
      const r = applyMatch(s2, match(70 + i, { ...base, field, co: members(7) }), old);
      s2 = r.state;
      const lab = r.grants.find((x) => x.key === `m:h_${70 + i}`)?.label ?? "";
      labels.push(lab.includes("다인전 보너스"));
      total += Number(/다인전 보너스 \+(\d+)/.exec(lab)?.[1] ?? 0);
    }
    expect(labels.slice(0, 4)).toEqual([true, true, true, true]);
    expect(total).toBe(ECONOMY.multi.perDayMax);
    // beyond the friend cap the room pays the reduced amount and no multiplayer bonus (ECON-PAIR-3b)
    const over = applyMatch(s2, match(99, { ...base, field, co: members(7) }), old);
    expect(over.reason).toBe("ok");
    expect(over.grants.some((g) => g.label.includes("다인전 보너스"))).toBe(false);
    expect(over.grants.filter((g) => g.kind === "match").map((g) => g.coins)).toEqual([ECONOMY.daily.reducedCoins]);
  });
});
