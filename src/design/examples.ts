import { SCENARIOS, playedGame, type Scenario } from "../match-result/fixtures";
import { seatTotal } from "../match-result/model";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


type Seq = Parameters<typeof playedGame>[0][number]["seq"];
const start = Date.UTC(2026, 10, 27, 3, 0);
const time = (minutes: number) => ({ startedAt: start, endedAt: start + minutes * 60_000 });
const full = (first: [number, number, number, number, number, number], rest: [number, number, number, number, number, number]): Seq => [
  ["choice", rest[0]], ["fours", first[3]], ["full", rest[2]], ["sixes", first[5]], ["deuces", first[1]], ["small", rest[3]],
  ["fives", first[4]], ["four", rest[1]], ["threes", first[2]], ["large", rest[4]], ["aces", first[0]], ["yacht", rest[5]],
];
const A = full([3, 6, 9, 12, 20, 18], [24, 22, 25, 15, 30, 0]);
const B = full([2, 8, 9, 16, 10, 24], [21, 0, 18, 15, 30, 0]);
const C = full([1, 4, 6, 12, 15, 12], [23, 18, 0, 15, 0, 0]);
const D = full([3, 6, 12, 8, 15, 24], [19, 14, 22, 0, 30, 50]);

const three = playedGame([{ id: "me", name: "Captain", you: true, seq: B }, { id: "a", name: "Marina", seq: A }, { id: "b", name: "Skipper", seq: C }]);
const four = playedGame([{ id: "me", name: "Captain", you: true, seq: A }, { id: "a", name: "Marina", seq: B }, { id: "b", name: "Skipper", seq: C }, { id: "c", name: "Harbor", seq: D }]);
const six = playedGame([{ id: "a", name: "Marina", seq: B }, { id: "b", name: "Skipper", seq: C }, { id: "me", name: "Captain", you: true, seq: full([2, 4, 6, 8, 10, 12], [18, 0, 0, 15, 0, 0]) }, { id: "c", name: "Harbor", seq: D }, { id: "d", name: "Pilot", seq: A }, { id: "e", name: "Bosun", seq: full([1, 4, 9, 8, 10, 18], [20, 0, 0, 15, 0, 0]) }]);
const pair = playedGame([{ id: "me", name: "Captain", you: true, seq: A }, { id: "a", name: "Marina", seq: D }, { id: "b", name: "Skipper", seq: C }, { id: "c", name: "Harbor", seq: B }]);
const even = playedGame([{ id: "me", name: "Captain", you: true, seq: [["choice", 24], ["full", 25], ["fours", 12], ["small", 15], ["four", 22], ["sixes", 18], ["large", 0], ["threes", 9]] }, { id: "a", name: "Marina", seq: [["sixes", 12], ["small", 0], ["choice", 26], ["fives", 20], ["large", 30], ["threes", 9], ["four", 12], ["fours", 16]] }]);
const totals = pair.seats.map(seatTotal);
const team = live(() => ({ ...pair, seats: pair.seats.map((s, i) => ({ ...s, name: `${i < 2 ? tr("A팀") : tr("B팀")} · ${s.name}`, teamPoints: i < 2 ? totals[0] + totals[1] : totals[2] + totals[3] })) }));

/** Example matches of the comparison pages that the shared fixtures do not have: three, four and six players, and two against two. */
export const EXAMPLES: Scenario[] = [
  ...SCENARIOS.filter((s) => s.id !== "draw"),
  { id: "draw", label: "draw", input: { mode: "friend", ...even, winners: ["me", "a"], ...time(14) } },
  { id: "three", label: "three", input: { mode: "friend", ...three, winners: ["a"], ...time(18) } },
  { id: "four", label: "four", input: { mode: "friend", ...four, winners: ["c"], ...time(24) } },
  { id: "six", label: "six", input: { mode: "friend", ...six, winners: ["c"], ...time(31) } },
  { id: "team", label: "team", input: { mode: "friend", ...team, winners: ["me", "a"], ...time(25) } },
];
