import { describe, expect, it } from "vitest";
import { applyCommand, auditEventLog, createOnlineMatch, rebuildFromEvents, scriptedDiceSource, seededDiceSource, viewFor, type CommandEnvelope, type DiceSource, type OnlineAction, type OnlineMatchState } from "../src/online";
import { legal13, open13, total13, type Card13 } from "../src/rules/yahtzee13";

let n = 0;
const cmd = (playerId: string, action: OnlineAction): CommandEnvelope => ({ commandId: `k${++n}`, playerId, action });
const run = (state: OnlineMatchState, c: CommandEnvelope, dice: DiceSource) => {
  const r = applyCommand(state, c, { now: 1000, dice });
  if (!r.ok) throw Error(`${r.error.code}: ${r.error.message}`);
  return r.state;
};
const code = (state: OnlineMatchState, c: CommandEnvelope, dice: DiceSource = seededDiceSource(1)) => {
  const r = applyCommand(state, c, { now: 1000, dice });
  return r.ok ? "ok" : r.error.code;
};
const start = (rules: "yahtzee13" | undefined, dice: DiceSource) => {
  let s = createOnlineMatch({ matchId: "m13", seats: 2, ...(rules ? { rules } : {}) }, 0);
  for (const id of ["a", "b"]) s = run(s, cmd(id, { type: "join", name: id.toUpperCase() }), dice);
  return run(s, cmd("a", { type: "start" }), dice);
};

describe("온라인 13칸 서버 규칙(yahtzee13)", () => {
  it("12칸 경기 로그에는 rules 키가 없고, 13칸 경기 로그에만 있다", () => {
    expect(createOnlineMatch({ matchId: "m12", seats: 2 }, 0).log[0]).not.toHaveProperty("rules");
    expect(createOnlineMatch({ matchId: "m13", seats: 2, rules: "yahtzee13" }, 0).log[0]).toMatchObject({ rules: "yahtzee13" });
    expect(() => createOnlineMatch({ matchId: "x", seats: 2, rules: "other" as never }, 0)).toThrow();
  });
  it("13칸 점수 칸만 받고(12칸 칸 이름 거절), 12칸 경기는 13칸 칸을 거절한다", () => {
    const dice = scriptedDiceSource([1, 1, 1, 1, 1]);
    const s13 = run(start("yahtzee13", dice), cmd("a", { type: "roll", keep: [] }), dice);
    expect(code(s13, cmd("a", { type: "score", category: "choice" as never }))).toBe("INVALID_COMMAND");
    const dice12 = scriptedDiceSource([1, 1, 1, 1, 1]);
    const s12 = run(start(undefined, dice12), cmd("a", { type: "roll", keep: [] }), dice12);
    expect(code(s12, cmd("a", { type: "score", category: "three" as never }))).toBe("INVALID_COMMAND");
  });
  it("야추 50 뒤 추가 야추는 +100, 조커 규칙이 칸을 제한하고 점수는 서버가 계산한다", () => {
    // a: yahtzee of 6s → score yahtzee; b: anything; a: yahtzee of 6s again → joker, bonus +100
    const faces = [6, 6, 6, 6, 6, /*b*/ 1, 2, 3, 4, 6, /*a*/ 6, 6, 6, 6, 6];
    const dice = scriptedDiceSource(faces);
    let s = start("yahtzee13", dice);
    s = run(s, cmd("a", { type: "roll", keep: [] }), dice);
    s = run(s, cmd("a", { type: "score", category: "yahtzee" as never }), dice);
    expect(s.players[0].card).toMatchObject({ yahtzee: 50 });
    s = run(s, cmd("b", { type: "roll", keep: [] }), dice);
    s = run(s, cmd("b", { type: "score", category: "chance" as never }), dice);
    s = run(s, cmd("a", { type: "roll", keep: [] }), dice);
    // sixes box is open → the joker must use it; the lower boxes are not allowed yet
    expect(code(s, cmd("a", { type: "score", category: "full" as never }))).toBe("CATEGORY_NOT_ALLOWED");
    const view = viewFor(s, "a");
    expect(view.legal!.scores.map((o) => o.category)).toEqual(["sixes"]);
    s = run(s, cmd("a", { type: "score", category: "sixes" as never }), dice);
    const card = s.players[0].card as Card13;
    expect(card.sixes).toBe(30);
    expect(card.yahtzeeBonus).toBe(1);
    expect(total13(card)).toBe(50 + 30 + 100);
    expect(viewFor(s, "a").players[0].total).toBe(180);
  });
  it("끝까지 두면 순위·승자가 13칸 합계로 정해지고 로그 감사·재구성이 같은 상태를 낸다", () => {
    const dice = seededDiceSource(5);
    let s = start("yahtzee13", dice);
    let guard = 0;
    while (s.status === "playing" && guard++ < 200) {
      const id = s.turn!.playerId;
      s = run(s, cmd(id, { type: "roll", keep: [] }), dice);
      const me = s.players.find((p) => p.playerId === id)!;
      const options = legal13(me.card as Card13, s.turn!.dice);
      s = run(s, cmd(id, { type: "score", category: options[0] as never }), dice);
    }
    expect(s.status).toBe("finished");
    for (const p of s.players) expect(open13(p.card as Card13)).toHaveLength(0);
    const totals = s.players.map((p) => total13(p.card as Card13));
    expect(s.standings!.map((x) => x.points).sort()).toEqual([...totals].sort());
    const best = Math.max(...totals);
    expect(s.winners).toEqual(s.players.filter((p) => total13(p.card as Card13) === best).map((p) => p.playerId));
    expect(auditEventLog(s.log).ok).toBe(true);
    expect(rebuildFromEvents(s.log)).toEqual(s);
    expect(s.round ?? s.log.length).toBeDefined();
  });
});

describe("명령 해석은 경기 규칙을 따른다", () => {
  it("13칸 규칙에서만 13칸 칸 이름을 받는다", async () => {
    const { parseCommand } = await import("../src/online");
    const raw = (category: string) => ({ commandId: "a", action: { type: "score", category } });
    expect(parseCommand(raw("chance"), "p")).toMatchObject({ ok: false });
    expect(parseCommand(raw("chance"), "p", "yahtzee13")).toMatchObject({ ok: true });
    expect(parseCommand(raw("choice"), "p", "yahtzee13")).toMatchObject({ ok: false });
  });
});

describe("13칸 기록은 보상 대상이 아니다(12칸 지급은 그대로)", () => {
  it("rules가 없거나 yacht12@1이면 지급이 같고, 다른 규칙이면 지급·집계가 없다", async () => {
    const { applyMatch, newEconState } = await import("../src/economy/live/rewards");
    const { categories } = await import("../src/engine");
    const T0 = Date.UTC(2026, 10, 24, 3, 0, 0);
    const card = Object.fromEntries(categories.map((c) => [c, 10])) as never;
    const base = { matchId: "m_1", kind: "random" as const, outcome: "win" as const, endReason: "completed" as const, score: 150, card, endedAt: T0 };
    const acct = { userId: "u_" + "x".repeat(22), createdAt: T0 - 30 * 86_400_000 };
    const s = newEconState(acct.userId, T0);
    const none = applyMatch(s, base, acct);
    const yacht12 = applyMatch(s, { ...base, rules: "yacht12@1" }, acct);
    expect(none.rewarded).toBe(true);
    expect(yacht12.grants).toEqual(none.grants);
    expect(yacht12.state).toEqual(none.state);
    const other = applyMatch(s, { ...base, rules: "yahtzee13@1" }, acct);
    expect(other.grants).toEqual([]);
    expect(other.rewarded).toBe(false);
    expect(other.reason).toBe("other-rules");
  });
});

describe("리텐션 집계도 다른 규칙의 기록을 제외한다", () => {
  it("other-rules·포기·너무 짧은 경기는 접속일·연승에 세지 않는다", async () => {
    const { countableSettlement } = await import("../worker/src/retention");
    expect(countableSettlement("other-rules")).toBe(false);
    expect(countableSettlement("own-forfeit")).toBe(false);
    expect(countableSettlement("too-short")).toBe(false);
    expect(countableSettlement("ok")).toBe(true);
  });
});
