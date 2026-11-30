import { describe, expect, it } from "vitest";
import { categories } from "../src/engine";
import { applyCommand, createOnlineMatch, viewFor } from "../src/online/server-engine";
import type { OnlineAction } from "../src/online/protocol";
import { fromOnline } from "../src/review/sources";

/**
 * SPECTATE-2: a spectator reviews the same public event log with the same review adapter — no `me`, both
 * players by name — and only once the match has ended. The log a spectator receives (viewFor with no viewer)
 * is the players' log without the private `by` fields.
 */
function play(stopAfter = Infinity) {
  let seed = 7;
  const dice = { rollDie: () => 1 + ((seed = (seed * 48271) % 2147483647) % 6) };
  let now = 1_000;
  let state = createOnlineMatch({ matchId: "watch-m", seats: 2, turnTimeoutMs: null }, now);
  let n = 0;
  const run = (playerId: string, action: OnlineAction) => {
    const result = applyCommand(state, { playerId, commandId: "c" + n++, action }, { now: (now += 10), dice });
    if (!result.ok) throw Error(result.error.message);
    state = result.state;
  };
  run("pa", { type: "join", name: "민수" });
  run("pb", { type: "join", name: "지민" });
  run("pa", { type: "start" });
  for (let turns = 0; state.status === "playing" && turns < stopAfter; turns++) {
    const id = state.turn!.playerId;
    run(id, { type: "roll", keep: [] });
    run(id, { type: "roll", keep: [0, 1] });
    const card = state.players.find((p) => p.playerId === id)!.card;
    run(id, { type: "score", category: categories.find((c) => card[c] === undefined)! });
  }
  return { state, now };
}

describe("SPECTATE-2 관전자 게임 리뷰", () => {
  it("경기 종료 후 관전자 시점의 공개 기록으로 중립 리뷰를 만든다 (참가자 리뷰와 같은 장면)", () => {
    const { state, now } = play();
    const watched = viewFor(state, null, now, 0);
    expect(watched.you).toBeNull();
    const observer = fromOnline(watched, watched.events, undefined, true);
    const player = fromOnline(viewFor(state, "pa", now, 0), state.log);
    if (typeof observer === "string" || typeof player === "string") throw Error(String(observer));
    expect(observer.me).toBeUndefined();
    expect(observer.players).toEqual(["민수", "지민"]);
    expect(observer.scores).toEqual(player.scores);
    expect(observer.winners).toEqual(player.winners);
    expect(observer.steps).toEqual(player.steps);
    expect(player.me).toBe(0);
  });

  it("경기 중에는 관전자 리뷰를 만들지 않고, 일부만 받은 기록은 안내 문구를 돌려준다", () => {
    const live = play(5);
    expect(fromOnline(viewFor(live.state, null, live.now, 0), live.state.log, undefined, true)).toBe("경기가 끝나면 리뷰할 수 있어요.");
    const { state, now } = play();
    const watched = viewFor(state, null, now, 0);
    expect(typeof fromOnline(watched, watched.events.slice(4), undefined, true)).toBe("string");
    // without the observer flag a seatless view still has no review (unchanged behaviour)
    expect(fromOnline(watched, watched.events)).toBe("완료한 본인 경기에서 리뷰할 수 있어요.");
  });
});
