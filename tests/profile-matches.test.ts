import { describe, expect, it } from "vitest";
import { buildFeed, endReasonText, recordKind, reviewable, type FeedItem } from "../src/shell/profile-matches";
import type { MatchRecord } from "../src/identity/records";
import type { SoloRecord } from "../src/solo/records";

const base: MatchRecord = {
  recordId: "m_000001", mode: "online", rules: "yacht12@1", source: "server", verification: "server-verified",
  startedAt: 1_700_000_000_000, endedAt: 1_700_000_900_000, name: "나", score: 200, card: {}, outcome: "win", endReason: "completed",
  opponent: { name: "상대", kind: "member", score: 180 }, kind: "random",
};
const m = (over: Partial<MatchRecord>): FeedItem => ({ type: "match", record: { ...base, ...over } });
const solo: SoloRecord = { recordId: "s_abcdefgh", rules: "yacht12@1", source: "device", verification: "client-reported", startedAt: 1_700_000_000_000, endedAt: 1_700_002_000_000, score: 220, card: {} };

describe("PROFILE 경기 유형", () => {
  it("온라인 빠른·친구·AI·다인전, AI 대전, 1인 플레이를 구분한다", () => {
    expect(recordKind(m({ kind: "random" }))).toBe("quick");
    expect(recordKind(m({ kind: "friend" }))).toBe("friend");
    expect(recordKind(m({ kind: "ai", opponent: { name: "AI · 보통", kind: "ai", score: 1 } }))).toBe("online-ai");
    expect(recordKind(m({ field: { players: 4, rank: 2, mode: "turns" } }))).toBe("online-multi");
    expect(recordKind(m({ mode: "ai", kind: undefined, source: "device" }))).toBe("ai");
    expect(recordKind({ type: "solo", record: solo })).toBe("solo");
    expect(recordKind(m({ kind: undefined }))).toBe("online");
  });
});

describe("PROFILE 종료 사유", () => {
  it("2인 경기: 결과로 누가 기권·시간 초과·이탈했는지 말한다", () => {
    expect(endReasonText(base)).toBeNull();
    expect(endReasonText({ ...base, endReason: "resign", outcome: "win" })).toBe("상대 기권");
    expect(endReasonText({ ...base, endReason: "resign", outcome: "loss" })).toBe("기권");
    expect(endReasonText({ ...base, endReason: "timeout", outcome: "loss" })).toBe("시간 초과");
    expect(endReasonText({ ...base, endReason: "timeout", outcome: "win" })).toBe("상대 시간 초과");
    expect(endReasonText({ ...base, endReason: "left", outcome: "win" })).toBe("상대 연결 끊김");
  });
  it("다인전: 자기 기권만 기권, 짧은 카드는 다른 플레이어 이탈", () => {
    const field = { players: 3, rank: 1, mode: "turns" as const };
    expect(endReasonText({ ...base, field, endReason: "resign", outcome: "loss" })).toBe("기권");
    expect(endReasonText({ ...base, field, endReason: "resign", outcome: "win" })).toBe("다른 플레이어 이탈");
    expect(endReasonText({ ...base, field, endReason: "timeout", outcome: "loss" })).toBe("시간 초과");
    expect(endReasonText({ ...base, endReason: "surrender" as never })).toBeNull();
  });
});

describe("PROFILE 리뷰 가능 여부와 목록", () => {
  it("기보가 있을 수 있는 경기만 리뷰, 나머지는 결과 상세", () => {
    expect(reviewable(m({}))).toBe(true);
    expect(reviewable(m({ field: { players: 3, rank: 1, mode: "turns" } }))).toBe(false);
    expect(reviewable(m({ mode: "ai", endReason: "completed" }))).toBe(true);
    expect(reviewable(m({ mode: "ai", endReason: "resign" }))).toBe(false);
    expect(reviewable({ type: "solo", record: solo })).toBe(false);
    expect(reviewable({ type: "solo", record: { ...solo, replayId: "x" } })).toBe(true);
  });
  it("온라인·AI·1인 기록을 최신순으로 합치고 개수를 자른다", () => {
    const feed = buildFeed([base, { ...base, recordId: "m_000002", endedAt: 1_700_003_000_000 }], [solo], 2);
    expect(feed.map((f) => f.record.recordId)).toEqual(["m_000002", "s_abcdefgh"]);
  });
});
