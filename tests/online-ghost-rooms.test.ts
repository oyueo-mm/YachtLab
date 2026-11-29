import { describe, expect, it } from "vitest";
import { seededDiceSource } from "../src/online";
import type { RoomRecord } from "../src/online/room";
import type { ServerMessage } from "../src/online/wire";
import { RoomHost, type HostSocket, type HostStorage } from "../worker/src/host";
import { readConfig } from "../worker/src/config";

/**
 * BUG-ROOM (NEXT-2 §2.3): saved seats are checked against the room (D-320), can be given up from the list, and a
 * match nobody moves in is removed after PLAYING_IDLE_MS instead of living until the 48-hour hard stop (D-321).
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
}

function setup(vars: Record<string, string> = {}) {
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
  const deleted: string[] = [];
  const config = readConfig({ TURN_TIMEOUT_MS: "0", LOBBY_IDLE_MS: "60000", FINISHED_IDLE_MS: "60000", ...vars });
  const host = new RoomHost(storage, () => open, config, () => clock.t, seededDiceSource(7), { onDeleted: (c) => void deleted.push(c) });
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
  return { host, clock, open, deleted, connect, drop, alarm: () => alarm };
}

describe("BUG-ROOM 유령 방 정리", () => {
  it("저장된 좌석 확인: 유효한 좌석은 active, 엉뚱한 토큰은 gone이며 다른 좌석 정보는 드러나지 않는다", async () => {
    const { host } = setup();
    const a = await host.create("GHSTAA", "민수");
    if (!a.ok) throw Error("create failed");
    expect(await host.seat(a.token, false)).toEqual({ seat: "active", status: "lobby", left: false, resume: true });
    expect(await host.seat("x".repeat(40), false)).toEqual({ seat: "gone", status: "lobby", left: false });
    expect(await host.seat(undefined, false)).toEqual({ seat: "gone", status: "lobby", left: false });
  });

  it("대기실 좌석은 목록에서 나갈 수 있고, 마지막 사람이 나가면 방이 즉시 정리된다", async () => {
    const { host, deleted } = setup();
    const a = await host.create("GHSTBB", "민수");
    const b = await host.join("지민");
    if (!a.ok || !b.ok) throw Error("join failed");
    expect(await host.seat(b.token, true)).toEqual({ seat: "gone", status: "lobby", left: true });
    expect(host.summary()?.players).toEqual(["민수"]);
    // the freed token no longer works, and asking again does not leave twice
    expect(await host.seat(b.token, true)).toEqual({ seat: "gone", status: "lobby", left: false });
    expect(await host.seat(a.token, true)).toEqual({ seat: "gone", status: "lobby", left: true });
    expect(host.summary()).toBeNull();
    expect(deleted).toEqual(["GHSTBB"]);
    expect(await host.seat(a.token, false)).toBeNull();
  });

  it("진행 중인 경기는 목록에서 몰래 기권되지 않는다(들어가서 기권해야 함)", async () => {
    const { host, connect } = setup();
    const a = await host.create("GHSTCC", "민수");
    const b = await host.join("지민");
    if (!a.ok || !b.ok) throw Error("join failed");
    const wa = await connect(a.token);
    await connect(b.token);
    await host.message(wa, JSON.stringify({ t: "cmd", id: "go", action: { type: "start" } }));
    expect(host.summary()?.status).toBe("playing");
    expect(await host.seat(b.token, true)).toEqual({ seat: "active", status: "playing", left: false, resume: true });
    expect(host.summary()?.status).toBe("playing");
  });

  it("끝난 방은 목록에서 나가면(bye) 좌석이 사라지고, 모두 나가면 방이 정리된다", async () => {
    const { host, connect, deleted } = setup();
    const a = await host.create("GHSTDD", "민수");
    const b = await host.join("지민");
    if (!a.ok || !b.ok) throw Error("join failed");
    const wa = await connect(a.token);
    const wb = await connect(b.token);
    await host.message(wa, JSON.stringify({ t: "cmd", id: "go", action: { type: "start" } }));
    await host.message(wa, JSON.stringify({ t: "cmd", id: "r", action: { type: "resign" } }));
    expect(host.summary()?.status).toBe("finished");
    expect(await host.seat(a.token, true)).toEqual({ seat: "gone", status: "finished", left: true });
    expect(wa.closed).toBe(4002);
    expect(await host.seat(b.token, false)).toEqual({ seat: "active", status: "finished", left: false, resume: false });
    expect(await host.seat(b.token, true)).toMatchObject({ seat: "gone", left: true });
    expect(wb.closed).toBe(4004);
    expect(deleted).toEqual(["GHSTDD"]);
  });

  it("D-321: 아무도 움직이지 않은 경기(제한 시간 없음, 화면은 열려 있음)는 PLAYING_IDLE_MS 뒤 정리되고, 움직이면 연장된다", async () => {
    const { host, connect, clock, deleted, alarm } = setup({ PLAYING_IDLE_MS: "600000" });
    const a = await host.create("GHSTEE", "민수");
    const b = await host.join("지민");
    if (!a.ok || !b.ok) throw Error("join failed");
    const wa = await connect(a.token);
    await connect(b.token);
    await host.message(wa, JSON.stringify({ t: "cmd", id: "go", action: { type: "start" } }));
    expect(alarm()).toBeLessThanOrEqual(clock.t + 600_000);
    clock.t += 500_000;
    await host.alarm();
    // a move resets the idle clock
    await host.message(wa, JSON.stringify({ t: "cmd", id: "r1", action: { type: "roll", keep: [] } }));
    clock.t += 500_000;
    await host.alarm();
    expect(deleted).toEqual([]);
    expect(host.summary()?.status).toBe("playing");
    clock.t += 100_001;
    await host.alarm();
    expect(deleted).toEqual(["GHSTEE"]);
    expect(host.summary()).toBeNull();
    expect(wa.closed).toBe(4004);
  });
});
