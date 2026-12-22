import { describe, expect, it } from "vitest";
import { createMultiGame } from "../src/multi-engine";
import { legal13, record13, score13, total13 } from "../src/rules/yahtzee13";
import { seatsOf, teamOf, teamStandings, teammate, winningTeams } from "../src/rules/team-mode";
import { rulesets } from "../src/rulesets";

describe("yahtzee-13@1", () => {
  it("기본 점수", () => {
    expect(score13([2, 2, 2, 5, 5], "full")).toBe(25);
    expect(score13([1, 2, 3, 4, 6], "small")).toBe(30);
    expect(score13([2, 3, 4, 5, 6], "large")).toBe(40);
    expect(score13([3, 3, 3, 1, 2], "three")).toBe(12);
    expect(score13([3, 3, 1, 1, 2], "three")).toBe(0);
    expect(score13([4, 4, 4, 4, 4], "yahtzee")).toBe(50);
    expect(score13([1, 2, 3, 4, 6], "chance")).toBe(16);
  });
  it("상단 보너스 63→35", () => {
    let c = {};
    for (const [cat, v] of [["aces", 1], ["deuces", 2], ["threes", 3], ["fours", 4], ["fives", 5], ["sixes", 6]] as const)
      c = record13(c, [v, v, v, 1, 2].map((x, i) => (i < 3 ? v : x === v ? (v % 6) + 1 : x)), cat);
    expect(total13(c)).toBe(3 * (1 + 2 + 3 + 4 + 5 + 6) + 35 - 0);
  });
  it("추가 야추 보너스 100과 조커", () => {
    let c = record13({}, [6, 6, 6, 6, 6], "yahtzee");
    expect(c.yahtzee).toBe(50);
    expect(legal13(c, [3, 3, 3, 3, 3])).toEqual(["threes"]);
    c = record13(c, [3, 3, 3, 3, 3], "threes");
    expect(c.yahtzeeBonus).toBe(1);
    // 같은 눈 상단이 차면 하단 빈 칸 전부, 풀하우스는 25 고정
    expect(legal13(c, [3, 3, 3, 3, 3])).not.toContain("aces");
    c = record13(c, [3, 3, 3, 3, 3], "full");
    expect(c.full).toBe(25);
    expect(total13(c)).toBe(50 + 15 + 25 + 200);
    expect(() => record13(c, [3, 3, 3, 3, 3], "aces")).toThrow();
  });
  it("야추 칸에 0을 넣으면 보너스 없음", () => {
    const c = record13(record13({}, [1, 2, 3, 4, 6], "yahtzee"), [5, 5, 5, 5, 5], "fives");
    expect(c.yahtzeeBonus ?? 0).toBe(0);
  });
  it("레지스트리는 아직 선택 불가", () => {
    expect(rulesets.find((r) => r.id === "yahtzee-13")?.available).toBe(false);
  });
});

describe("2:2 팀전", () => {
  it("좌석→팀 매핑", () => {
    expect([0, 1, 2, 3].map(teamOf)).toEqual([0, 1, 0, 1]);
    expect(teammate(0)).toBe(2);
    expect(seatsOf(1)).toEqual([1, 3]);
  });
  it("팀 합산·순위·무승부", () => {
    const g = createMultiGame(4, 1);
    g.cards = [{ choice: 20 }, { choice: 10 }, { choice: 5 }, { choice: 15 }];
    const s = teamStandings(g);
    expect(s[0]).toMatchObject({ team: 0, points: 25, rank: 1 });
    expect(s[1]).toMatchObject({ team: 1, points: 25, rank: 1 });
    g.cards[3] = { choice: 14 };
    g.done = true;
    expect(winningTeams(g)).toEqual([0]);
    expect(() => teamStandings({ cards: [{}, {}] })).toThrow();
  });
});

import { sanitizeLocalSetup } from "../src/setup";
describe("팀전 설정", () => {
  it("team은 4명일 때만 유지된다", () => {
    expect(sanitizeLocalSetup({ count: 4, team: true }).team).toBe(true);
    expect(sanitizeLocalSetup({ count: 3, team: true }).team).toBe(false);
    expect(sanitizeLocalSetup({ count: 4 }).team).toBe(false);
  });
});

import { standingsOf } from "../src/match-result/model";
describe("팀전 결과 순위", () => {
  it("팀 합계 순으로 순위를 매기고 같은 팀은 같은 순위", () => {
    const seat = (id: string, total: number, teamPoints: number) => ({ id, name: id, card: {}, total, teamPoints });
    const rows = standingsOf([seat("a1", 40, 90), seat("b1", 64, 80), seat("a2", 50, 90), seat("b2", 16, 80)], ["a1", "a2"]);
    expect(rows.map((r) => [r.seat.id, r.rank])).toEqual([["a2", 1], ["a1", 1], ["b1", 3], ["b2", 3]]);
  });
});

import { teamModeEnabled } from "../src/rules/team-flag";
describe("팀전 플래그", () => {
  it("저장값이 없으면 켜짐(우호적 기본값), 예외 시에도 켜짐", () => {
    expect(teamModeEnabled()).toBe(true);
  });
});

import { teamifyResult } from "../src/rules/team-mode";
describe("온라인 팀 결과", () => {
  it("팀 합계로 승자·이름·팀 점수를 바꾼다", () => {
    const seat = (id: string, total: number) => ({ id, name: id, card: {}, total });
    const r = teamifyResult({ mode: "online", seats: [seat("a1", 30), seat("b1", 64), seat("a2", 50), seat("b2", 10)], winners: ["b1"] } as never);
    expect(r.winners).toEqual(["a1", "a2"]);
    expect(r.seats[1].teamPoints).toBe(74);
    expect(r.seats[0].name).toContain("a1");
  });
});

import { createGame13, transition13, choices13, ROUNDS13 } from "../src/rules/game13";
describe("13칸 경기 상태기계", () => {
  it("13라운드를 끝까지 진행하면 종료되고 점수가 합산된다", () => {
    let g = createGame13(2, 7);
    let guard = 0;
    while (!g.done && guard++ < 200) {
      g = transition13(g, { type: "roll" });
      g = transition13(g, { type: "score", category: choices13(g)[0] });
    }
    expect(g.done).toBe(true);
    expect(g.cards.every((c) => Object.keys(c).filter((k) => k !== "yahtzeeBonus").length === ROUNDS13)).toBe(true);
    expect(g.winners.length).toBeGreaterThan(0);
  });
  it("굴리기 전에는 기록할 수 없고 4번째 굴림은 막힌다", () => {
    let g = createGame13(1, 1);
    expect(() => transition13(g, { type: "score", category: "chance" })).toThrow();
    for (let i = 0; i < 3; i++) g = transition13(g, { type: "roll" });
    expect(() => transition13(g, { type: "roll" })).toThrow();
  });
});

describe("13칸 로컬 설정", () => {
  it("rule13은 4명 이하에서만 유지되고 팀전과 동시 선택되지 않는다", () => {
    expect(sanitizeLocalSetup({ count: 2, rule13: true }).rule13).toBe(true);
    expect(sanitizeLocalSetup({ count: 5, rule13: true }).rule13).toBe(false);
    expect(sanitizeLocalSetup({ count: 4, rule13: true, team: true })).toMatchObject({ rule13: true, team: false });
    expect(sanitizeLocalSetup({ count: 2, ruleset: "yahtzee-13" }).ruleset).toBe("yacht-12");
  });
});

import { teamRecordOf } from "../src/online/room";
import { computeStats, shownOutcome, type MatchRecord } from "../src/identity/records";
import { sanitizeLocalMatchRecord } from "../src/local-records/records";
describe("팀전 전적", () => {
  const state = (status: string[]) => ({ seats: 4, players: [0, 1, 2, 3].map((seat) => ({ seat, playerId: "p" + seat, status: status[seat] || "active" })) }) as never;
  const totals = { p0: 100, p1: 150, p2: 80, p3: 20 };
  it("팀 합산으로 승패를 정하고 같으면 무승부", () => {
    expect(teamRecordOf(state([]), 0, true, totals)).toEqual({ side: "A", outcome: "win", points: 180, rival: 170 });
    expect(teamRecordOf(state([]), 3, true, totals)?.outcome).toBe("loss");
    expect(teamRecordOf(state([]), 0, true, { p0: 10, p1: 5, p2: 5, p3: 10 })?.outcome).toBe("draw");
    expect(teamRecordOf(state([]), 0, false, totals)).toBeNull();
  });
  it("기권자가 한 팀에만 있으면 그 팀이 패배", () => {
    expect(teamRecordOf(state(["", "", "forfeited", ""]), 1, true, totals)?.outcome).toBe("win");
    expect(teamRecordOf(state(["", "", "forfeited", ""]), 0, true, totals)?.outcome).toBe("loss");
    expect(teamRecordOf(state(["", "forfeited", "forfeited", ""]), 0, true, totals)?.outcome).toBe("win");
  });
  it("shownOutcome·통계는 팀 결과, 개인 outcome은 그대로", () => {
    const rec = { recordId: "r1_aaaa", mode: "online", rules: "yacht12@1", source: "server", verification: "server-verified", startedAt: 1, endedAt: 2, name: "a", score: 100, card: {}, outcome: "win", endReason: "completed", opponent: { name: "b", kind: "member", score: 90 }, team: { side: "B", outcome: "loss", points: 1, rival: 2 } } as unknown as MatchRecord;
    expect(shownOutcome(rec)).toBe("loss");
    expect(rec.outcome).toBe("win");
    const s = computeStats([rec]);
    expect([s.wins, s.losses]).toEqual([0, 1]);
  });
  it("로컬 팀전 기록은 팀 합산 승자를 기록한다", () => {
    const base = { recordId: "d_team1234", rules: "yacht12@1", source: "device", verification: "client-reported", startedAt: 1_700_000_000_000, endedAt: 1_700_000_100_000 };
    const players = [{ name: "a", score: 100 }, { name: "b", score: 150 }, { name: "c", score: 80 }, { name: "d", score: 20 }];
    expect(sanitizeLocalMatchRecord({ ...base, players, team: true, winners: [0, 2] })?.team).toBe(true);
    expect(sanitizeLocalMatchRecord({ ...base, players, team: true, winners: [1] })).toBeNull();
    expect(sanitizeLocalMatchRecord({ ...base, players, winners: [1] })).not.toBeNull();
    expect(sanitizeLocalMatchRecord({ ...base, players: players.slice(0, 3), team: true, winners: [1] })).toBeNull();
  });
});
