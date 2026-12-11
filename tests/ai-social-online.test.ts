import { describe, expect, it } from "vitest";
import { OnlineReactionFeed } from "../src/ai-social/online-events";
import { defaultSettings } from "../src/settings";
import type { PlayerView } from "../src/online/server-engine";

const view = (events: unknown[], status = "playing"): PlayerView =>
  ({
    matchId: "m1", status, round: 1,
    players: [
      { playerId: "h", name: "나", seat: 0, status: "active", card: {}, upper: 0, bonus: 0, total: 10 },
      { playerId: "a", name: "AI", seat: 1, status: "active", card: {}, upper: 0, bonus: 0, total: 20 },
    ],
    events,
  }) as unknown as PlayerView;

describe("AI 반응(온라인)", () => {
  it("기본 설정은 보통(켜짐)", () => expect(defaultSettings.aiReactions).toBe("normal"));
  it("굴림·기록을 공개 사건으로만 바꾸고 같은 사건은 두 번 주지 않는다", () => {
    const feed = new OnlineReactionFeed();
    const events = [
      { seq: 1, type: "diceRolled", playerId: "a", kept: [], dice: [6, 6, 6, 6, 6], roll: 1 },
      { seq: 2, type: "categoryScored", playerId: "a", category: "yacht", points: 50, dice: [6, 6, 6, 6, 6] },
    ];
    const out = feed.ingest(view(events));
    expect(out.map((e) => e.t)).toEqual(["roll", "score"]);
    expect(out[0]).toMatchObject({ seat: 1, rollNo: 1 });
    expect(out[1]).toMatchObject({ seat: 1, category: "yacht", points: 50 });
    expect(feed.ingest(view(events))).toEqual([]);
  });
  it("중간 입장(prime)은 지난 사건에 반응하지 않고, 끝난 경기는 end를 한 번만 준다", () => {
    const feed = new OnlineReactionFeed();
    const events = [{ seq: 1, type: "diceRolled", playerId: "a", kept: [], dice: [1, 2, 3, 4, 5], roll: 1 }];
    feed.prime(view(events));
    expect(feed.ingest(view(events))).toEqual([]);
    const done = feed.ingest(view(events, "finished"));
    expect(done).toEqual([{ t: "end", totals: [10, 20], winner: 1 }]);
    expect(feed.ingest(view(events, "finished"))).toEqual([]);
  });
});
