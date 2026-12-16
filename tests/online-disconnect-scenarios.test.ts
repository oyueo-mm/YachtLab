import { describe, expect, it } from "vitest";
import { seededDiceSource } from "../src/online";
import type { RoomRecord } from "../src/online/room";
import { rebuildFromEvents } from "../src/online/server-engine";
import { RoomHost, LIFECYCLE, type HostSocket, type HostStorage } from "../worker/src/host";
import { readConfig } from "../worker/src/config";
import { categories } from "../src/engine";

/**
 * 온라인 대전 안정화(Issue #715): 연결이 끊기는 순서·시점별 회귀 시험.
 * 한 명의 연결이 끊겨도 남은 사람이 규칙대로 이어 가고, 유예·턴 제한·재접속·관전이 서로 엇갈리지 않는다.
 * 런타임 없이(가짜 소켓·가짜 시계) 방 호스트를 직접 구동한다.
 */
class Sock implements HostSocket {
  sent: Record<string, any>[] = [];
  closed: number | null = null;
  private a: string | null = null;
  send(d: string) {
    if (this.closed === null) this.sent.push(JSON.parse(d));
  }
  close(c = 1000) {
    this.closed = c;
  }
  serializeAttachment(v: unknown) {
    this.a = JSON.stringify(v);
  }
  deserializeAttachment() {
    return this.a === null ? null : JSON.parse(this.a);
  }
  last(t: string): Record<string, any> | undefined {
    return [...this.sent].reverse().find((m) => m.t === t);
  }
}

async function setup(opts: { turnTimeoutMs?: string } = {}) {
  const st = { record: null as string | null, alarm: null as number | null, cleared: false };
  const storage: HostStorage = {
    load: () => (st.record ? JSON.parse(st.record) : null),
    save: (r) => void (st.record = JSON.stringify(r)),
    getAlarm: () => st.alarm,
    setAlarm: (at) => void (st.alarm = at),
    deleteAlarm: () => void (st.alarm = null),
    clear: () => void ((st.record = null), (st.cleared = true)),
  };
  const clock = { t: 1_000_000 };
  const open: Sock[] = [];
  const make = () => new RoomHost(storage, () => open, readConfig({ TURN_TIMEOUT_MS: opts.turnTimeoutMs ?? "0" }), () => clock.t, seededDiceSource(3));
  let host = make();
  host.init();
  const made = await host.createMatched("ABCDEF", [{ name: "p0" }, { name: "p1" }], { kind: "random", public: true });
  if (!made.ok) throw Error(made.message);
  const tokens = made.seats.map((s) => s.token);
  const socks: Sock[] = [];
  const connect = async (i: number) => {
    const x = new Sock();
    open.push(x);
    host.accepted(x);
    await host.message(x, JSON.stringify({ t: "hello", token: tokens[i] }));
    socks[i] = x;
    return x;
  };
  await connect(0);
  await connect(1);
  const drop = async (i: number) => {
    open.splice(open.indexOf(socks[i]), 1);
    await host.closed(socks[i]);
  };
  /** Run the pending alarm if it is due at the current time (what the runtime does). */
  const fireIfDue = async () => {
    if (st.alarm !== null && st.alarm <= clock.t) await host.alarm();
  };
  const advance = async (ms: number) => {
    const end = clock.t + ms;
    // The runtime fires the alarm at its time, and the handler re-arms; follow that chain up to `end`.
    for (let guard = 0; guard < 50; guard++) {
      if (st.alarm === null || st.alarm > end) break;
      clock.t = Math.max(clock.t, st.alarm);
      await host.alarm();
    }
    clock.t = end;
  };
  const cmd = (i: number, action: Record<string, unknown>, id: string) => host.message(socks[i], JSON.stringify({ t: "cmd", id, action }));
  const turnOf = () => host.room!.match.turn?.playerId;
  const seatIndexOf = (playerId: string) => host.room!.match.players.findIndex((p) => p.playerId === playerId);
  return {
    st,
    clock,
    socks,
    tokens,
    connect,
    drop,
    advance,
    fireIfDue,
    cmd,
    turnOf,
    seatIndexOf,
    evict: () => {
      host = make();
      host.init();
    },
    get host() {
      return host;
    },
  };
}
const status = (r: Awaited<ReturnType<typeof setup>>) => r.host.room!.match.status;

describe("온라인 연결 끊김 시나리오 (Issue #715)", () => {
  it("둘 다 끊긴 채 유예가 지나도 기권 처리되지 않고, 한 명이 늦게 돌아오면 이미 유예가 끝난 상대 좌석이 곧바로 정리되어 남은 사람이 이긴다", async () => {
    const r = await setup(); // 턴 제한 없음: 알람이 아니면 상대 차례에서 영원히 멈춘다
    await r.drop(0);
    await r.drop(1);
    await r.advance(LIFECYCLE.reconnectGraceMs * 2);
    expect(status(r)).toBe("playing"); // 아무도 없을 때는 누구도 기권하지 않는다
    await r.connect(0); // p0만 돌아온다
    await r.advance(5_000);
    // p1은 유예 시간을 넘겨 자리를 비웠으니 p0가 계속할 수 있어야 한다.
    expect(status(r)).toBe("finished");
    expect(r.host.room!.match.log.find((e) => e.type === "playerForfeited")).toMatchObject({ reason: "left" });
    expect(r.host.room!.match.winners).toEqual([r.host.room!.match.players[0].playerId]);
    expect(() => rebuildFromEvents(r.host.room!.match.log)).not.toThrow();
  });

  it("내 차례에 끊겨도 유예 안에 돌아오면 같은 차례를 이어서 하고, 굴린 주사위는 바뀌지 않는다", async () => {
    const r = await setup();
    const first = r.seatIndexOf(r.turnOf()!);
    const other = 1 - first;
    await r.cmd(first, { type: "roll", keep: [] }, "r1");
    const diceBefore = JSON.stringify(r.host.room!.match.turn!.dice);
    await r.drop(first);
    await r.advance(LIFECYCLE.reconnectGraceMs - 10_000);
    const back = await r.connect(first);
    expect(status(r)).toBe("playing");
    expect(r.turnOf()).toBe(r.host.room!.match.players[first].playerId);
    expect(JSON.stringify(r.host.room!.match.turn!.dice)).toBe(diceBefore);
    expect(back.last("welcome")?.view.status).toBe("playing");
    // 같은 명령 id를 다시 보내도(응답 유실 재전송) 주사위를 다시 굴리지 않는다
    await r.cmd(first, { type: "roll", keep: [] }, "r1");
    expect(JSON.stringify(r.host.room!.match.turn!.dice)).toBe(diceBefore);
    void other;
  });

  it("상대 차례에 상대가 끊기면, 내 차례는 평소대로 진행되고 상대 차례가 오면 유예 뒤 기권 처리된다", async () => {
    const r = await setup();
    const me = r.seatIndexOf(r.turnOf()!);
    const them = 1 - me;
    await r.drop(them);
    await r.cmd(me, { type: "roll", keep: [] }, "m1");
    const card = r.host.room!.match.players[me].card;
    const category = categories.find((c) => card[c] === undefined)!;
    await r.cmd(me, { type: "score", category }, "m2");
    expect(r.socks[me].last("ack")).toMatchObject({ id: "m2", ok: true });
    expect(r.turnOf()).toBe(r.host.room!.match.players[them].playerId);
    expect(status(r)).toBe("playing");
    await r.advance(LIFECYCLE.reconnectGraceMs + 1_000);
    expect(status(r)).toBe("finished");
    expect(r.host.room!.match.winners).toEqual([r.host.room!.match.players[me].playerId]);
  });

  it("턴 제한이 있으면 끊긴 사람의 차례는 제한 시간에 'timeout'으로 기권 처리되고 유예 알람과 겹쳐도 기권은 한 번뿐이다", async () => {
    const r = await setup({ turnTimeoutMs: "60000" });
    const idle = r.seatIndexOf(r.turnOf()!);
    await r.drop(idle);
    await r.advance(60_000 + 1_000);
    expect(status(r)).toBe("finished");
    await r.advance(LIFECYCLE.reconnectGraceMs * 2);
    const forfeits = r.host.room!.match.log.filter((e) => e.type === "playerForfeited");
    expect(forfeits).toHaveLength(1);
    expect(forfeits[0]).toMatchObject({ reason: "timeout" });
    expect(() => rebuildFromEvents(r.host.room!.match.log)).not.toThrow();
  });

  it("끝난 경기의 결과 화면에서 한 명이 끊겨도 경기 결과는 바뀌지 않는다", async () => {
    const r = await setup();
    await r.drop(1);
    await r.advance(LIFECYCLE.reconnectGraceMs + 1_000);
    expect(status(r)).toBe("finished");
    const log = JSON.stringify(r.host.room!.match.log);
    await r.advance(LIFECYCLE.reconnectGraceMs * 3);
    expect(JSON.stringify(r.host.room?.match.log ?? [])).toBe(log);
  });

  it("호스트가 내려갔다 올라와도(Hibernation) 아무도 없던 시간의 유예가 이어지고, 한 명이 돌아오면 같은 규칙으로 정리된다", async () => {
    const r = await setup();
    await r.drop(0);
    await r.drop(1);
    r.evict(); // 소켓이 모두 닫혀 메모리 기록이 사라진 뒤
    await r.advance(LIFECYCLE.reconnectGraceMs * 2);
    expect(status(r)).toBe("playing");
    await r.connect(1);
    await r.advance(5_000);
    expect(status(r)).toBe("finished");
    expect(r.host.room!.match.winners).toEqual([r.host.room!.match.players[1].playerId]);
  });
});
