import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CHATS, DEFAULT_EMOTES, SOCIAL_LIMITS } from "../src/social/catalog";
import { ECHO_TIMEOUT_MS, FEED_MS, SLOW_ECHO_MS, TableChatCore, type ChatEnv } from "../src/social/table-chat-core";

/** SOCIAL-LATENCY-1 (D-800): the sender's side of chat / emotes — optimistic display, no blocking, rollback. */
const ids = [...DEFAULT_EMOTES, ...DEFAULT_CHATS];
let sounds: string[];
let hide: boolean;
const make = (me: string | null = "me") => {
  const env: ChatEnv = {
    now: () => Date.now(),
    sound: (from, id) => void sounds.push(from + "/" + id),
    hideOthers: () => hide,
    later: (fn, ms) => {
      const t = setTimeout(fn, ms);
      return () => clearTimeout(t);
    },
  };
  return new TableChatCore(env, me);
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  sounds = [];
  hide = false;
});
afterEach(() => vi.useRealTimers());

describe("보내는 사람 화면: 낙관적 표시", () => {
  it("탭하는 즉시 내 화면에 보이고(서버 응답 전), 소리도 한 번만 난다. 서버 에코는 확인만 한다", () => {
    const c = make();
    expect(c.send(ids[0], () => true)).toBe(true);
    expect(c.getSnapshot().feed).toMatchObject([{ from: "me", id: ids[0], unconfirmed: true }]);
    expect(sounds).toEqual(["me/" + ids[0]]);
    vi.advanceTimersByTime(300); // a slow round trip
    c.received("me", ids[0]);
    const { feed, history } = c.getSnapshot();
    expect(feed).toHaveLength(1);
    expect(feed[0].unconfirmed).toBeUndefined();
    expect(history).toHaveLength(1);
    expect(sounds).toHaveLength(1);
  });

  it("에코가 1초 넘게 늦어도 소리·말풍선이 두 번 나오지 않는다", () => {
    const c = make();
    c.send(ids[0], () => true);
    vi.advanceTimersByTime(3000);
    c.received("me", ids[0]);
    expect(sounds).toHaveLength(1);
    expect(c.getSnapshot().history).toHaveLength(1);
  });

  it("상대 메시지는 에코(받을 때)만 보이고, 숨기기가 켜져 있으면 안 보인다", () => {
    const c = make();
    c.received("other", ids[1]);
    expect(c.getSnapshot().feed).toMatchObject([{ from: "other", id: ids[1] }]);
    hide = true;
    c.received("other2", ids[2]);
    expect(c.getSnapshot().feed.map((e) => e.from)).toEqual(["other"]);
  });

  it("좌석 id가 없으면(관전 등) 화면에 지어내지 않고 서버 에코에서만 보인다", () => {
    const c = make(null);
    c.send(ids[0], () => true);
    expect(c.getSnapshot().feed).toEqual([]);
  });
});

describe("연속 입력이 막히지 않는다", () => {
  it("에코를 기다리는 중에도 다른 반응을 이어서 보낼 수 있다 (예전: 첫 에코 전 두 번째 탭은 버려짐)", () => {
    const c = make();
    const sent: string[] = [];
    for (const id of ids.slice(0, 4)) {
      expect(c.send(id, (x) => (sent.push(x), true))).toBe(true);
      vi.advanceTimersByTime(120);
    }
    expect(sent).toEqual(ids.slice(0, 4));
    expect(c.getSnapshot().history.map((e) => e.id)).toEqual([...ids.slice(0, 4)].reverse());
    // the echoes arrive later, in send order, and only confirm
    for (const id of ids.slice(0, 4)) c.received("me", id);
    expect(c.getSnapshot().history.every((e) => !e.unconfirmed)).toBe(true);
    expect(sounds).toHaveLength(4);
  });

  it("서버와 같은 도배 제한을 먼저 적용: 연속 burst개까지, 그다음은 보내지 않고 기다릴 시간을 알려 준다", () => {
    const c = make();
    const sent: string[] = [];
    const ok = ids.slice(0, SOCIAL_LIMITS.burst + 1).map((id) => c.send(id, (x) => (sent.push(x), true)));
    expect(ok.filter(Boolean)).toHaveLength(SOCIAL_LIMITS.burst);
    expect(sent).toHaveLength(SOCIAL_LIMITS.burst);
    expect(c.getSnapshot().feedback?.text).toMatch(/초 뒤에 보낼 수 있어요/);
    expect(c.getSnapshot().waitUntil).toBeGreaterThan(Date.now());
    // the refused tap left nothing on screen
    expect(c.getSnapshot().history).toHaveLength(SOCIAL_LIMITS.burst);
  });

  it("같은 항목 연타는 1.5초 안에는 보내지 않는다", () => {
    const c = make();
    expect(c.send(ids[0], () => true)).toBe(true);
    vi.advanceTimersByTime(500);
    expect(c.send(ids[0], () => true)).toBe(false);
    vi.advanceTimersByTime(1100);
    expect(c.send(ids[0], () => true)).toBe(true);
  });

  it("연결이 끊겨 전송이 안 되면 표시하지 않고 이유를 알려 준다", () => {
    const c = make();
    expect(c.send(ids[0], () => false)).toBe(false);
    expect(c.getSnapshot().feed).toEqual([]);
    expect(c.getSnapshot().feedback?.tone).toBe("error");
  });
});

describe("보냈지만 전달되지 않은 경우는 화면에서 거둔다", () => {
  it("서버가 거절(도배/미장착): 내 말풍선을 지우고 다른 보낸 것은 그대로 둔다", () => {
    const c = make();
    c.send(ids[0], () => true);
    vi.advanceTimersByTime(100);
    c.send(ids[1], () => true);
    c.refused("INVALID_SOCIAL", "장착하지 않은 메시지는 보낼 수 없어요.", undefined, ids[0]);
    expect(c.getSnapshot().history.map((e) => e.id)).toEqual([ids[1]]);
    expect(c.getSnapshot().feedback).toMatchObject({ tone: "error" });
    // the later echo of the other one still confirms it
    c.received("me", ids[1]);
    expect(c.getSnapshot().history[0].unconfirmed).toBeUndefined();
  });

  it("도배 거절은 내 쪽 제한 계산도 서버 판정에 맞추고 기다릴 시간을 보여 준다", () => {
    const c = make();
    c.send(ids[0], () => true);
    c.refused("SOCIAL_RATE_LIMITED", "", 2000, ids[0]);
    expect(c.getSnapshot().history).toEqual([]);
    expect(c.send(ids[1], () => true)).toBe(false); // bucket emptied until it refills
  });

  it("에코가 끝내 안 오면 ECHO_TIMEOUT_MS 뒤에 거두고 알린다", () => {
    const c = make();
    c.send(ids[0], () => true);
    vi.advanceTimersByTime(SLOW_ECHO_MS + 1);
    expect(c.getSnapshot().pending).toMatchObject({ id: ids[0] }); // slow network hint, not a lock
    expect(c.send(ids[1], () => true)).toBe(true);
    vi.advanceTimersByTime(ECHO_TIMEOUT_MS);
    expect(c.getSnapshot().history.map((e) => e.id)).not.toContain(ids[0]);
    expect(c.getSnapshot().pending).toBeNull();
    expect(c.getSnapshot().feedback?.text).toMatch(/보내지 못했어요/);
  });

  it("새 소켓(재접속)이면 아직 확인 안 된 것을 거두고, 제한 계산을 새로 시작한다", () => {
    const c = make();
    c.send(ids[0], () => true);
    c.reset();
    expect(c.getSnapshot().history).toEqual([]);
    expect(c.getSnapshot().feedback?.text).toMatch(/연결이 바뀌어/);
    for (let i = 0; i < SOCIAL_LIMITS.burst; i++) expect(c.send(ids[i], () => true)).toBe(true);
  });

  it("확인된 메시지는 시간이 지나면 화면에서 사라지고 기록에는 남는다", () => {
    const c = make();
    c.send(ids[0], () => true);
    c.received("me", ids[0]);
    vi.advanceTimersByTime(FEED_MS + 1);
    expect(c.getSnapshot().feed).toEqual([]);
    expect(c.getSnapshot().history).toHaveLength(1);
  });
});
