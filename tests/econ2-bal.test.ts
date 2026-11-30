import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { ECONOMY, QUESTS } from "../src/economy/live/config";
import { OFFLINE } from "../src/economy/live/offline";
import { applyMatch, applyOffline, newEconState, questBonusAt, questReward, type EconState, type RewardInput } from "../src/economy/live/rewards";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { ADMIN_REWARD_POLICY_AR1, GRANT_SOURCES, RewardGrants, type GrantRequest } from "../worker/src/grants";
import { replayOffline } from "../worker/src/offline-play";
import { categories, type Card } from "../src/engine";

/**
 * ECONOMY-2 BAL (OWNER adopted 2026-11-29): M3i-W30@3 daily match bonus and quest slots, OFF-O3 difficulty
 * rewards, AR-1 admin reward caps. Amounts come from the config so the tests follow later tuning.
 */
const U = "u_" + "b".repeat(22);
const T0 = Date.UTC(2026, 10, 24, 3, 0, 0); // 12:00 KST
const DAY = 86_400_000;
const old = { userId: U, createdAt: T0 - 30 * DAY };
const full: Card = Object.fromEntries(categories.map((c) => [c, 10])) as Card;
const match = (n: number, over: Partial<RewardInput> = {}): RewardInput => ({ matchId: "m_" + n, kind: "random", outcome: "loss", endReason: "completed", score: 150, card: { ...full, yacht: 0, full: 0, small: 0, large: 0 }, endedAt: T0 + n * 1000, opponentUserId: "u_o" + n, ...over });
const B = ECONOMY.dailyMatchBonus;
const quiet = (s: EconState): EconState => ({ ...s, daily: s.daily.map((q) => ({ ...q, done: true })), weekly: s.weekly.map((q) => ({ ...q, done: true })), dailyAll: true, weeklyAll: true });

describe("일일 경기 보너스 (D-333)", () => {
  it("첫 5경기는 경기 행에 순번별 온라인 보너스(@4: 12·8·6·4·2)를 합치고, 5번째에 완료 보너스 한 번(dmb:<day>), 6번째부터 없음", () => {
    let s = quiet(newEconState(U, T0));
    const rows: number[] = [];
    const extra: string[] = [];
    for (let i = 1; i <= 7; i++) {
      const r = applyMatch(s, match(i), old);
      s = r.state;
      rows.push(r.grants.find((g) => g.key === "m:m_" + i)!.coins);
      extra.push(...r.grants.filter((g) => g.kind === "daily-bonus").map((g) => g.key));
    }
    // 150 points, loss: 4 + 7 (score part)
    expect(rows).toEqual([...B.online.map((x) => 11 + x), 11, 11]);
    expect(extra).toEqual([`dmb:${s.day}`]);
    expect(s.dmb).toEqual({ day: s.day, count: B.matches, paid: true });
  });

  it("오프라인은 순번별 오프라인 금액, 온라인과 같은 하루 5경기를 나눠 쓰고, 다음 날 다시 시작", () => {
    let s = quiet(newEconState(U, T0));
    s = applyMatch(s, match(1), old).state;
    s = applyMatch(s, match(2), old).state;
    const got: number[] = [];
    for (let i = 0; i < 4; i++) {
      const r = applyOffline(s, { matchId: "t_" + i, mode: "solo", won: false, endedAt: T0 + 10_000 + i }, { userId: U });
      s = r.state;
      got.push(r.grants.find((g) => g.key === "o:t_" + i)!.coins);
      if (i === 2) expect(r.grants.find((g) => g.kind === "daily-bonus")).toMatchObject({ coins: B.completion.offline, gems: 0 }); // 5th = offline
    }
    const c = OFFLINE.match.solo.complete;
    expect(got).toEqual([c + B.offline[2], c + B.offline[3], c + B.offline[4], c]);
    const tomorrow = applyMatch(quiet(s), match(9, { endedAt: T0 + DAY }), old);
    expect(tomorrow.grants.find((g) => g.key === "m:m_9")!.coins).toBe(11 + B.online[0]);
    expect(tomorrow.state.dmb).toMatchObject({ count: 1, paid: false });
  });

  it("보상 없는 경기(본인 기권, 오프라인 상한 초과)는 보너스 진행에 들어가지 않는다", () => {
    let s = quiet(newEconState(U, T0));
    s = applyMatch(s, match(1, { endReason: "resign" }), old).state;
    expect(s.dmb?.count ?? 0).toBe(0);
    for (let i = 0; i < OFFLINE.dailyCap + 2; i++) s = applyOffline(s, { matchId: "t_c" + i, mode: "solo", won: false, endedAt: T0 + i }, { userId: U }).state;
    expect(s.dmb).toMatchObject({ count: B.matches, paid: true });
  });

  it("원장에 경기당 한 행만 남고, 같은 경기를 다시 보내도 보너스가 두 번 나가지 않는다", () => {
    const db = memory();
    const econ = new EconomyStore(db);
    econ.init();
    econ.welcome(U, T0, null);
    const before = econ.balance().coins;
    const r = econ.applyOffline(U, { matchId: "t_once", mode: "solo", won: false, endedAt: T0 }, T0);
    const again = econ.applyOffline(U, { matchId: "t_once", mode: "solo", won: false, endedAt: T0 }, T0 + 1);
    void r;
    void again;
    const snap = econ.snapshot(U, T0 + 2, 50);
    expect(snap.ledger.filter((l) => l.id === "o:t_once")).toHaveLength(1);
    // a member account's first rewarded match also carries the first-matches bonus (@4, D-564)
    expect(econ.balance().coins - before).toBe(OFFLINE.match.solo.complete + B.offline[0] + ECONOMY.firstMatches[0] + questCoins(snap.ledger));
    expect(econ.verify().ok).toBe(true);
  });
});

describe("퀘스트 확장 (M3i-W30@3)", () => {
  it("일일 4칸(쉬움·보통·어려움·보통, 서로 다른 퀘스트), 보너스는 3개 완료 시", () => {
    for (let k = 0; k < 30; k++) {
      const s = newEconState("u_" + String(k).padStart(22, "q"), T0 + k * DAY);
      const ids = s.daily.map((q) => q.id);
      expect(new Set(ids).size).toBe(4);
      expect(s.daily.map((q) => QUESTS.find((d) => d.id === q.id)!.difficulty)).toEqual([...ECONOMY.quests.dailySlots]);
    }
    expect(questBonusAt("daily", 4)).toBe(3);
    expect(questBonusAt("daily", 3)).toBe(3); // a legacy 3-slot day needs all three
    expect(questBonusAt("weekly", 3)).toBe(3);
    expect([0, 1, 2, 3].map((i) => questReward("daily", i).coins)).toEqual([...ECONOMY.quests.dailyCoins]);
  });

  it("4칸 중 3개를 완료하면 일일 보너스(15코인·보석 1)가 한 번만", () => {
    let s = newEconState(U, T0);
    s = { ...s, daily: [{ id: "d.play1", progress: 0, done: false }, { id: "d.win1", progress: 0, done: false }, { id: "d.play3", progress: 0, done: false }, { id: "d.win2", progress: 0, done: false }] };
    const kinds: string[] = [];
    for (let i = 1; i <= 4; i++) {
      const r = applyMatch(s, match(i, { outcome: "win" }), old);
      s = r.state;
      kinds.push(...r.grants.filter((g) => g.kind === "quest-bonus").map((g) => g.key));
    }
    expect(kinds).toEqual([`qb:daily:${s.day}`]);
  });

  it("새 퀘스트는 오프라인에서도 진행되는 경기 수·플레이 일수만 (D-332: 쉬움·보통 칸)", () => {
    for (const id of ["d.any2", "d.any4", "w.days5", "w.any25"]) {
      const q = QUESTS.find((d) => d.id === id)!;
      expect(["play", "days"]).toContain(q.metric);
      expect(q.difficulty).toBeLessThanOrEqual(1);
    }
  });
});

describe("OFF-O3 난이도 보상 (D-331)", () => {
  const ai = (s: EconState, id: string, difficulty: 0 | 1 | 2 | 3 | 4 | undefined, won = true, at = T0) => applyOffline(s, { matchId: id, mode: "ai", won, endedAt: at, difficulty }, { userId: U });

  it("승리 보너스는 난이도별, 오늘 첫 승리·처음 승리는 난이도마다 한 번(ofd·ofe)", () => {
    let s = quiet(newEconState(U, T0));
    const r = ai(s, "t_a", 4);
    s = r.state;
    expect(r.grants.find((g) => g.key === "o:t_a")!.coins).toBe(OFFLINE.match.ai.complete + OFFLINE.aiWin[4] + B.offline[0]);
    expect(r.grants.find((g) => g.key === `ofd:${s.day}:4`)!.coins).toBe(OFFLINE.firstWinDaily[4]);
    expect(r.grants.find((g) => g.key === "ofe:4")!.coins).toBe(OFFLINE.firstWinEver[4]);
    const r2 = ai(s, "t_b", 4);
    s = r2.state;
    expect(r2.grants.filter((g) => g.kind === "event")).toEqual([]);
    const r3 = ai(quiet(s), "t_c", 4, true, T0 + DAY);
    expect(r3.grants.map((g) => g.key)).toContain(`ofd:${r3.state.day}:4`);
    expect(r3.grants.map((g) => g.key)).not.toContain("ofe:4");
  });

  it("난이도 없음(이전 기기)·1인·로컬은 매우 쉬움으로, 패배는 승리 보상 없음", () => {
    const s = quiet(newEconState(U, T0));
    const none = ai(s, "t_n", undefined);
    expect(none.grants.find((g) => g.key === "o:t_n")!.coins).toBe(OFFLINE.match.ai.complete + OFFLINE.aiWin[0] + B.offline[0]);
    expect(none.grants.filter((g) => g.kind === "event")).toEqual([]);
    const lost = ai(s, "t_l", 4, false);
    expect(lost.grants.filter((g) => g.kind === "event")).toEqual([]);
    expect(lost.grants.find((g) => g.key === "o:t_l")!.coins).toBe(OFFLINE.match.ai.complete + B.offline[0]);
    const solo = applyOffline(s, { matchId: "t_s", mode: "solo", won: true, endedAt: T0, difficulty: 4 }, { userId: U });
    expect(solo.grants.filter((g) => g.kind === "event")).toEqual([]);
  });

  it("상한(하루 10경기)을 넘긴 승리는 난이도 보상도 없다", () => {
    let s = quiet(newEconState(U, T0));
    for (let i = 0; i < OFFLINE.dailyCap; i++) s = applyOffline(s, { matchId: "t_f" + i, mode: "solo", won: false, endedAt: T0 }, { userId: U }).state;
    const over = ai(s, "t_over", 4);
    expect(over.reason).toBe("offline-cap");
    expect(over.grants.filter((g) => g.kind === "match" || g.kind === "event")).toEqual([]);
  });

  it("서버 재생은 난이도를 0–4 정수로만 받는다 (AI 경기 외에는 0)", () => {
    const sub = (difficulty: unknown, mode = "ai") => ({ ticketId: "t_x", mode, players: 2, actions: [{ type: "roll" }], difficulty });
    for (const bad of [5, -1, 1.5, "3", null]) expect(replayOffline(1, sub(bad))).toMatchObject({ ok: false, message: "난이도를 확인해 주세요." });
    // a valid difficulty passes the check and fails later only because the game is unfinished
    expect(replayOffline(1, sub(3))).toMatchObject({ ok: false, message: "끝나지 않은 경기예요." });
    expect(replayOffline(1, sub("bogus", "solo"))).toMatchObject({ ok: false, message: "끝나지 않은 경기예요." });
  });
});

describe("AR-1 운영 지급 상한", () => {
  const setup = () => {
    const db = memory();
    const econ = new EconomyStore(db);
    econ.init();
    econ.welcome(U, T0, null);
    const grants = new RewardGrants(db, econ, { enabled: new Set(GRANT_SOURCES) });
    grants.init();
    return { econ, grants };
  };
  const op = (n: number, over: Partial<GrantRequest> = {}): GrantRequest => ({ txId: "op:rw_" + String(n).padStart(16, "a"), source: "operator", coins: 100, gems: 0, policyVersion: "AR-1", label: "운영 선물", actor: "admin:ops1", delivery: "direct", ...over });

  it("1회 한도: 운영 2,000코인·100보석, 교환 코드 1,000·50, 제안 채택 2,000·50", () => {
    const { grants } = setup();
    expect(grants.issue(U, op(1, { coins: 2001 }), T0, { operator: true })).toMatchObject({ code: "LIMIT" });
    expect(grants.issue(U, op(2, { coins: 0, gems: 101 }), T0, { operator: true })).toMatchObject({ code: "LIMIT" });
    expect(grants.issue(U, op(3, { coins: 2000, gems: 100 }), T0, { operator: true }).ok).toBe(true);
    expect(grants.issue(U, op(4, { source: "redeem-code", txId: "code:c1", coins: 1001, actor: "system" }), T0)).toMatchObject({ code: "LIMIT" });
    expect(grants.issue(U, op(5, { source: "suggestion", txId: "sug:s1", coins: 0, gems: 51 }), T0, { operator: true })).toMatchObject({ code: "LIMIT" });
    expect(ADMIN_REWARD_POLICY_AR1.massGift).toEqual({ coins: 300, gems: 10 });
  });

  it("30일 한도: 운영 5,000코인·10건, 회수된 지급은 세지 않고, 30일이 지나면 다시 가능", () => {
    const { grants } = setup();
    for (let i = 0; i < 2; i++) expect(grants.issue(U, op(10 + i, { coins: 2000 }), T0 + i, { operator: true }).ok).toBe(true);
    expect(grants.issue(U, op(20, { coins: 1001 }), T0 + 5, { operator: true })).toMatchObject({ code: "MONTHLY_LIMIT" });
    expect(grants.issue(U, op(21, { coins: 1000 }), T0 + 6, { operator: true }).ok).toBe(true);
    expect(grants.issue(U, op(22, { coins: 0, gems: 1 }), T0 + 7, { operator: true }).ok).toBe(true);
    expect(grants.issue(U, op(30, { coins: 100 }), T0 + 31 * DAY, { operator: true }).ok).toBe(true);
    const fresh = setup().grants;
    for (let i = 0; i < 10; i++) expect(fresh.issue(U, op(40 + i, { coins: 1 }), T0 + i, { operator: true }).ok).toBe(true);
    expect(fresh.issue(U, op(60, { coins: 1 }), T0 + 20, { operator: true })).toMatchObject({ code: "MONTHLY_LIMIT" });
  });

  it("다른 정책 버전(테스트·이전 초안)은 AR-1 금액 검사를 받지 않고 GRANT_LIMITS만 적용", () => {
    const { grants } = setup();
    expect(grants.issue(U, op(70, { coins: 2500, policyVersion: "policy-1" }), T0, { operator: true }).ok).toBe(true);
  });
});

function questCoins(ledger: { kind: string; coins: number }[]) {
  return ledger.filter((l) => l.kind === "quest" || l.kind === "quest-bonus").reduce((a, l) => a + l.coins, 0);
}

function memory(): EconSql {
  const db = new DatabaseSync(":memory:");
  let depth = 0;
  return {
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*select/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
    transaction<T>(fn: () => T): T {
      const name = `sp${depth++}`;
      db.exec(`SAVEPOINT ${name}`);
      try {
        const r = fn();
        db.exec(`RELEASE ${name}`);
        return r;
      } catch (e) {
        db.exec(`ROLLBACK TO ${name}`);
        db.exec(`RELEASE ${name}`);
        throw e;
      } finally {
        depth--;
      }
    },
  };
}

describe("퀘스트 탭 오늘의 경기 보너스 카드", () => {
  it("오늘의 진행 판수와 금액을 보이고, 다른 날 기록은 0판으로, 완료하면 받음 표시", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { DailyMatchBonus } = await import("../src/shell/quests/QuestsPage");
    const s = newEconState(U, T0);
    const html = (state: EconState) => renderToStaticMarkup(createElement(DailyMatchBonus, { state: state as never }));
    const mid = html({ ...s, dmb: { day: s.day, count: 2, paid: false } });
    expect(mid).toContain(`2/${B.matches}판`);
    expect(mid).toContain(`aria-valuenow="2"`);
    expect(mid).toContain(`온라인 +${B.online[2]}`);
    expect(mid).not.toContain("받음");
    expect(html({ ...s, dmb: { day: s.day - 1, count: 5, paid: true } })).toContain(`0/${B.matches}판`);
    expect(html({ ...s, dmb: { day: s.day, count: 5, paid: true } })).toContain("받음");
  });
});
