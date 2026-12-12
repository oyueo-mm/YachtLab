import { describe, expect, it } from "vitest";
import { seededDiceSource } from "../src/online";
import type { RoomRecord } from "../src/online/room";
import { RoomHost, type HostSocket, type HostStorage } from "../worker/src/host";
import { readConfig } from "../worker/src/config";

/** D-1291: server AI matches are retired. A stored legacy AI room stays readable but nothing plays the AI seat. */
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
function storage() {
  const st = { record: null as string | null, alarm: null as number | null };
  const s: HostStorage = {
    load: () => (st.record ? (JSON.parse(st.record) as RoomRecord) : null),
    save: (r) => void (st.record = JSON.stringify(r)),
    getAlarm: () => st.alarm,
    setAlarm: (at) => void (st.alarm = at),
    deleteAlarm: () => void (st.alarm = null),
    clear: () => void (st.record = null),
  };
  return { st, s };
}

describe("서버 AI 대전 폐기(D-1291)", () => {
  it("저장된 옛 AI 방은 열리지만 서버가 AI 좌석을 대신 두지 않는다", async () => {
    const { st, s } = storage();
    const open: Sock[] = [];
    const t = 1_000_000;
    const first = new RoomHost(s, () => open, readConfig({ TURN_TIMEOUT_MS: "0" }), () => t, seededDiceSource(11));
    first.init();
    const made = await first.createMatched("ABCDEF", [{ name: "민수", identity: { userId: "u_" + "m".repeat(22) } }, { name: "지민", identity: { userId: "u_" + "j".repeat(22) } }], { kind: "random", public: false });
    if (!made.ok) throw Error(made.message);
    // make the first seat look like a legacy server AI seat (what an old AI room had stored)
    const stored = JSON.parse(st.record!);
    stored.ai = { playerId: made.seats[0].playerId, level: "보통" };
    st.record = JSON.stringify(stored);
    const host = new RoomHost(s, () => open, readConfig({ TURN_TIMEOUT_MS: "0" }), () => t, seededDiceSource(11));
    host.init();
    const sock = new Sock();
    open.push(sock);
    host.accepted(sock);
    await host.message(sock, JSON.stringify({ t: "hello", token: made.seats[1].token }));
    expect(sock.last("welcome")!.ai).toMatchObject({ playerId: made.seats[0].playerId, level: "보통" });
    const version = host.room!.match.version;
    expect(host.room!.match.turn!.playerId).toBe(made.seats[0].playerId);
    await new Promise((r) => setTimeout(r, 80));
    expect(host.room!.match.version).toBe(version); // no server-side move was made for the AI seat
    expect(host.room!.match.status).toBe("playing");
  });
});
