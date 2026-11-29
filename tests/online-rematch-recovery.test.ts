import { describe, expect, it } from "vitest";
import { seededDiceSource } from "../src/online";
import type { RoomRecord } from "../src/online/room";
import type { ServerMessage } from "../src/online/wire";
import { RoomHost, type HostSocket, type HostStorage } from "../worker/src/host";
import { readConfig } from "../worker/src/config";

/**
 * ADDENDUM-3 BUG-REMATCH / ROOM-RECOVERY: a rematch request of a player who is gone never starts a match without
 * them, a stale request of an older match is refused, and the seat check tells a page whether to go back in.
 */
class FakeSocket implements HostSocket {
  sent: ServerMessage[] = [];
  closed: number | null = null;
  private attachment: string | null = null;
  send(data: string) {
    if (this.closed === null) this.sent.push(JSON.parse(data));
  }
  close(code = 1000) {
    this.closed = code;
  }
  serializeAttachment(value: unknown) {
    this.attachment = JSON.stringify(value);
  }
  deserializeAttachment() {
    return this.attachment === null ? null : JSON.parse(this.attachment);
  }
  last<T extends ServerMessage["t"]>(t: T) {
    return [...this.sent].reverse().find((m) => m.t === t) as Extract<ServerMessage, { t: T }> | undefined;
  }
}

function setup() {
  let record: string | null = null;
  let alarm: number | null = null;
  const storage: HostStorage = {
    load: () => (record ? (JSON.parse(record) as RoomRecord) : null),
    save: (r) => void (record = JSON.stringify(r)),
    getAlarm: () => alarm,
    setAlarm: (at) => void (alarm = at),
    deleteAlarm: () => void (alarm = null),
    clear: () => void (record = null),
  };
  const clock = { t: 5_000_000 };
  const open: FakeSocket[] = [];
  const config = readConfig({ TURN_TIMEOUT_MS: "0", LOBBY_IDLE_MS: "60000", FINISHED_IDLE_MS: "600000" });
  const host = new RoomHost(storage, () => open, config, () => clock.t, seededDiceSource(7), {});
  host.init();
  const connect = async (token: string) => {
    const ws = new FakeSocket();
    open.push(ws);
    host.accepted(ws);
    await host.message(ws, JSON.stringify({ t: "hello", token }));
    return ws;
  };
  const drop = async (ws: FakeSocket) => {
    open.splice(open.indexOf(ws), 1);
    await host.closed(ws);
  };
  const send = async (ws: FakeSocket, msg: object) => {
    clock.t += 1500; // past the rematch cooldown
    await host.message(ws, JSON.stringify(msg));
  };
  return { host, clock, connect, drop, send };
}

/** Two players, the first match finished (B resigned). */
async function finished() {
  const s = setup();
  const a = await s.host.create("RMTCHA", "민수");
  const b = await s.host.join("지민");
  if (!a.ok || !b.ok) throw Error("join failed");
  const wa = await s.connect(a.token);
  const wb = await s.connect(b.token);
  await s.send(wa, { t: "cmd", id: "start", action: { type: "start" } });
  await s.send(wb, { t: "cmd", id: "r1", action: { type: "resign" } });
  expect(s.host.room!.match.status).toBe("finished");
  return { ...s, a, b, wa, wb, first: s.host.room!.match.matchId };
}

describe("BUG-REMATCH 떠난 사람의 재대결 요청", () => {
  it("요청한 사람이 접속을 끊은 뒤 상대가 수락해도 새 경기가 시작되지 않고, 다시 들어오면 그때 시작된다", async () => {
    const { host, a, b, wa, wb, first, send, drop, connect } = await finished();
    await send(wa, { t: "rematch", op: "request" });
    await drop(wa);
    await send(wb, { t: "rematch", op: "request" });
    // the match would hold A's seat (and account) while A is not there
    expect(host.room!.match.matchId).toBe(first);
    expect(host.room!.match.status).toBe("finished");
    expect(wb.last("rematch")!.rematch.requests.sort()).toEqual([a.playerId, b.playerId].sort());
    expect(await host.seat(a.token, false)).toMatchObject({ seat: "active", status: "finished", resume: true });
    // A comes back (auto-return): both asked and both are here, the rematch starts now
    const back = await connect(a.token);
    expect(host.room!.match.status).toBe("playing");
    expect(host.room!.match.matchId).not.toBe(first);
    expect(back.last("view")!.view.matchId).toBe(host.room!.match.matchId);
  });

  it("방을 명시적으로 나가면(HTTP) 요청이 취소되고, 이후 수락은 경기를 만들지 않으며 좌석은 사라진다", async () => {
    const { host, a, wa, wb, first, send } = await finished();
    await send(wa, { t: "rematch", op: "request" });
    expect(await host.seat(a.token, true)).toMatchObject({ seat: "gone", left: true });
    expect(wb.last("rematch")!.rematch.blocked).toBe("상대가 방을 나갔어요.");
    expect(wb.last("rematch")!.rematch.requests).toEqual([]);
    await send(wb, { t: "rematch", op: "request" });
    expect(host.room!.match.matchId).toBe(first);
    expect(await host.seat(a.token, false)).toMatchObject({ seat: "gone" });
  });

  it("수락이 먼저 처리돼 재대결이 시작된 뒤의 나가기 요청은 진행 중인 경기를 몰래 버리지 않는다(일관된 결과)", async () => {
    const { host, a, wa, wb, send } = await finished();
    await send(wa, { t: "rematch", op: "request" });
    await send(wb, { t: "rematch", op: "request" });
    expect(host.room!.match.status).toBe("playing");
    expect(await host.seat(a.token, true)).toMatchObject({ seat: "active", status: "playing", left: false, resume: true });
  });

  it("이전 경기 id가 붙은 재대결 메시지는 새 경기에 적용되지 않는다", async () => {
    const { host, wa, wb, first, send } = await finished();
    await send(wa, { t: "rematch", op: "request", m: first });
    await send(wb, { t: "rematch", op: "request", m: first });
    const second = host.room!.match.matchId;
    expect(second).not.toBe(first);
    await send(wa, { t: "cmd", id: "r2", action: { type: "resign" } });
    expect(host.room!.match.status).toBe("finished");
    // a delayed / replayed request of the first match
    await send(wb, { t: "rematch", op: "request", m: first });
    expect(wb.last("error")?.code).toBe("REMATCH");
    expect(host.room!.rematchState().requests).toEqual([]);
  });

  it("좌석 확인의 resume: 대기실·진행 중은 true, 끝난 방은 내 재대결 요청이 있을 때만 true", async () => {
    const s = setup();
    const a = await s.host.create("RMTCHB", "민수");
    if (!a.ok) throw Error();
    expect(await s.host.seat(a.token, false)).toMatchObject({ status: "lobby", resume: true });
    const { host, a: a2, b, wa, send } = await finished();
    expect(await host.seat(a2.token, false)).toMatchObject({ status: "finished", resume: false });
    await send(wa, { t: "rematch", op: "request" });
    expect(await host.seat(a2.token, false)).toMatchObject({ status: "finished", resume: true });
    expect(await host.seat(b.token, false)).toMatchObject({ status: "finished", resume: false });
  });
});
