import { describe, expect, it } from "vitest";
import { seededDiceSource } from "../src/online";
import type { RoomRecord } from "../src/online/room";
import { RoomHost, type HostSocket, type HostStorage } from "../worker/src/host";
import { readConfig } from "../worker/src/config";

/**
 * FRIEND-ROOM-1 (OWNER 12-22 §4): a friend room keeps its code while people come and go before the match (the host may
 * change its size in the waiting room), a match is built with exactly the players who start it, and there is no ready
 * step: the host starts with the connected participants. Same fake-socket harness as lobby-watch / online-multi.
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
function harness(seats: number, opts: { turnTimeoutMs?: string } = {}) {
  const st = { record: null as string | null, writes: 0, bytes: 0 };
  const storage: HostStorage = {
    load: () => (st.record ? (JSON.parse(st.record) as RoomRecord) : null),
    save: (r) => {
      st.record = JSON.stringify(r);
      st.writes++;
      st.bytes = st.record.length;
    },
    getAlarm: () => null,
    setAlarm: () => void st.writes++,
    deleteAlarm: () => undefined,
    clear: () => void (st.record = null),
  };
  let t = 1_000_000;
  const open: Sock[] = [];
  const delivered: { userId: string; record: any }[] = [];
  const allowed: number[] = [];
  const host = new RoomHost(storage, () => open, readConfig({ TURN_TIMEOUT_MS: opts.turnTimeoutMs ?? "120000" }), () => t, seededDiceSource(seats * 7 + 1), {
    deliverRecord: async (userId, record) => (delivered.push({ userId, record }), true),
    allowMatch: (_code, weight) => (allowed.push(weight ?? 1), null),
  });
  host.init();
  const players: { sock: Sock; id: string; token: string; name: string }[] = [];
  const join = async (name: string, member = false) => {
    const r = players.length === 0 ? await host.create("ABCDEF", name, member ? { userId: "u_" + name.padEnd(22, "x") } : null, null, seats) : await host.join(name, member ? { userId: "u_" + name.padEnd(22, "x") } : null);
    if (!r.ok) throw Error(JSON.stringify(r.error));
    const sock = new Sock();
    open.push(sock);
    host.accepted(sock);
    await host.message(sock, JSON.stringify({ t: "hello", token: r.token }));
    const p = { sock, id: r.playerId, token: r.token, name };
    players.push(p);
    return p;
  };
  let n = 0;
  const send = (p: { sock: Sock }, msg: unknown) => host.message(p.sock, JSON.stringify(msg));
  const cmd = async (p: { sock: Sock }, action: unknown) => {
    const id = "c" + ++n;
    await send(p, { t: "cmd", id, action });
    return p.sock.sent.find((m) => m.t === "ack" && m.id === id)!;
  };
    /** The socket of this player goes away (closed tab, lost network). */
  const drop = async (p: { sock: Sock }) => {
    open.splice(open.indexOf(p.sock), 1);
    p.sock.close(1006);
    await host.closed(p.sock);
  };
  /** The same seat comes back on a new socket. */
  const back = async (p: { sock: Sock; token: string }) => {
    const sock = new Sock();
    open.push(sock);
    host.accepted(sock);
    await host.message(sock, JSON.stringify({ t: "hello", token: p.token }));
    p.sock = sock;
    return sock;
  };
  return { host, st, players, join, send, cmd, drop, back, delivered, allowed, advance: (ms: number) => (t += ms), now: () => t };
}



const view = (p: { sock: Sock }) => (p.sock.last("view") ?? p.sock.last("welcome"))!.view;
const lobbyOf = (p: { sock: Sock }) => (p.sock.last("lobby") ?? p.sock.last("welcome"))!.lobby;

async function playOut(h: ReturnType<typeof harness>, ps: { sock: Sock; id: string }[]) {
  for (let guard = 0; guard < 400; guard++) {
    const v = view(ps[0]);
    if (v.status === "finished") return;
    const turn = v.turn?.playerId;
    const p = ps.find((x) => x.id === turn)!;
    h.advance(2_000);
    const mine = view(p);
    if (mine.legal?.canRoll && (mine.turn?.rolls ?? 0) === 0) await h.cmd(p, { type: "roll", keep: [] });
    const best = view(p).legal.scores.sort((x: any, y: any) => y.points - x.points)[0];
    await h.cmd(p, { type: "score", category: best.category });
  }
  throw Error("match did not finish");
}

describe("FRIEND-ROOM-1 동적 친구 방", () => {
  it("같은 코드로 2~4명이 들고 나며, 방장이 대기실에서 인원을 늘리고 줄인다(들어온 사람보다 적게는 안 됨)", async () => {
    const h = harness(4);
    const host = await h.join("방장");
    const b = await h.join("둘");
    expect(lobbyOf(host)).toMatchObject({ maxPlayers: 4, readyFree: true, capacity: { min: 2, max: 20 } });
    const c = await h.join("셋");
    await h.join("넷");
    const full = await h.host.join("다섯", null);
    expect(full.ok).toBe(false);
    // not the host
    await h.send(b, { t: "seats", n: 6 });
    expect(b.sock.last("error")!.code).toBe("LOBBY");
    // below the people in the room
    await h.send(host, { t: "seats", n: 3 });
    expect(host.sock.last("error")!.message).toBe("인원을 확인해 주세요.");
    h.advance(400);
    await h.send(host, { t: "seats", n: 6 });
    expect(lobbyOf(c)).toMatchObject({ maxPlayers: 6, capacity: { min: 4, max: 20 } });
    expect(view(c).seats).toBe(6);
    // the same seats, ids and tokens after the resize
    expect(view(c).players.map((p: any) => p.playerId)).toEqual(h.players.map((p) => p.id));
    expect(h.host.summary()).toMatchObject({ code: "ABCDEF", seats: 6, players: ["방장", "둘", "셋", "넷"] });
    const fifth = await h.join("다섯");
    expect(view(fifth).players).toHaveLength(5);
    // someone leaves: the same room takes the next one
    const bye = await h.cmd(fifth, { type: "leave" });
    expect(bye.ok).toBe(true);
    h.advance(400);
    await h.send(host, { t: "seats", n: 4 });
    expect(lobbyOf(host).maxPlayers).toBe(4);
    expect(view(b).seats).toBe(4);
    // bad values never reach the room
    h.advance(400);
    await h.send(host, { t: "seats", n: 21 });
    expect(host.sock.last("error")!.code).toBe("LOBBY");
  });

  it("준비 없이 방장이 시작하고, 경기 좌석 수는 실제 참가자 수다(4인 방의 2명 = 1:1 경기)", async () => {
    const h = harness(4);
    const host = await h.join("방장");
    const b = await h.join("둘");
    const start = await h.cmd(host, { type: "start" });
    expect(start.ok).toBe(true);
    const v = view(b);
    expect(v.status).toBe("playing");
    expect(v.seats).toBe(2);
    expect(v.players.map((p: any) => p.playerId)).toEqual([host.id, b.id]);
    // the lobby still says how large the room is
    expect(lobbyOf(b).maxPlayers).toBe(4);
    // a second start (double tap, another tab) is a duplicate, never a second match or budget unit
    const again = await h.cmd(host, { type: "start" });
    expect(again.ok).toBe(true);
    expect(again.duplicate).toBe(true);
    expect(h.allowed).toEqual([]);
    // a join after the start is refused; a size change too
    expect((await h.host.join("늦음", null)).ok).toBe(false);
    await h.send(host, { t: "seats", n: 6 });
    expect(host.sock.last("error")!.code).toBe("LOBBY");
  });

  it("3명이면 3인 경기, 방장이 아닌 사람은 시작할 수 없다", async () => {
    const h = harness(4);
    const host = await h.join("방장");
    const b = await h.join("둘");
    const c = await h.join("셋");
    expect((await h.cmd(b, { type: "start" })).error.code).toBe("NOT_HOST");
    expect((await h.cmd(host, { type: "start" })).ok).toBe(true);
    expect(view(c).seats).toBe(3);
    expect(view(c).players).toHaveLength(3);
    // 3 players → one more unit of the daily budget than the room creation (as before)
    expect(h.allowed).toEqual([1]);
  });

  it("연결이 끊긴 참가자는 이번 경기를 관전하고(빈 좌석으로 시작하지 않음), 대기실 복귀 때 다시 참가자가 된다", async () => {
    const h = harness(4);
    const host = await h.join("방장");
    const b = await h.join("둘");
    const c = await h.join("셋");
    await h.drop(c);
    expect((await h.cmd(host, { type: "start" })).ok).toBe(true);
    expect(view(b).players.map((p: any) => p.playerId)).toEqual([host.id, b.id]);
    expect(view(b).seats).toBe(2);
    // c comes back during the match: a watching member of the room (spectator projection, no commands)
    const sock = await h.back(c);
    const w = sock.last("welcome")!;
    expect(w.role).toBe("watcher");
    expect(w.view.you).toBeNull();
    await playOut(h, [host, b]);
    h.advance(1000);
    await h.send(host, { t: "return" });
    expect(view(c).status).toBe("lobby");
    expect(view(c).seats).toBe(4);
    expect(view(c).players.map((p: any) => p.playerId).sort()).toEqual([host.id, b.id, c.id].sort());
    expect(lobbyOf(c).maxPlayers).toBe(4);
    expect((await h.cmd(host, { type: "start" })).ok).toBe(true);
    expect(view(c).players).toHaveLength(3);
  });

  it("연결된 참가자가 2명이 안 되면 시작하지 않는다(끊긴 사람은 접속 표시로 보인다)", async () => {
    const h = harness(4);
    const host = await h.join("방장");
    const b = await h.join("둘");
    await h.drop(b);
    const r = await h.cmd(host, { type: "start" });
    expect(r.error.code).toBe("NOT_ENOUGH_PLAYERS");
    expect(r.error.message).toBe("최소 2명이 필요해요.");
    expect(host.sock.last("presence")!.online).not.toContain(b.id);
    expect(view(host).status).toBe("lobby");
    await h.back(b);
    expect((await h.cmd(host, { type: "start" })).ok).toBe(true);
  });

  it("방장이 대기실을 나가면 다음 사람이 방장이 되어 바로 시작한다", async () => {
    const h = harness(4);
    const host = await h.join("방장");
    const b = await h.join("둘");
    const c = await h.join("셋");
    expect((await h.cmd(host, { type: "leave" })).ok).toBe(true);
    expect(lobbyOf(b).hostId).toBe(b.id);
    expect(lobbyOf(b).maxPlayers).toBe(4);
    expect((await h.cmd(b, { type: "start" })).ok).toBe(true);
    expect(view(c).players.map((p: any) => p.playerId)).toEqual([b.id, c.id]);
  });

  it("재대결은 같은 인원의 경기, 방 크기는 그대로", async () => {
    const h = harness(4);
    const host = await h.join("방장");
    const b = await h.join("둘");
    expect((await h.cmd(host, { type: "start" })).ok).toBe(true);
    await playOut(h, [host, b]);
    const m = view(host).matchId;
    h.advance(2000);
    await h.send(host, { t: "rematch", op: "request", m });
    await h.send(b, { t: "rematch", op: "request", m });
    expect(view(b).status).toBe("playing");
    expect(view(b).seats).toBe(2);
    expect(lobbyOf(b).maxPlayers).toBe(4);
  });

  it("이전 기록(capacity 없음)은 대기실 좌석 수를 방 크기로 쓰고, 경기 뒤 대기실 복귀 때도 유지한다", async () => {
    const h = harness(3);
    const host = await h.join("방장");
    const b = await h.join("둘");
    const rec = JSON.parse(h.st.record!) as RoomRecord;
    delete rec.capacity;
    h.st.record = JSON.stringify(rec);
    h.host.init();
    await h.back(host);
    await h.back(b);
    expect(lobbyOf(host).maxPlayers).toBe(3);
    expect((await h.cmd(host, { type: "start" })).ok).toBe(true);
    expect(view(b).seats).toBe(2);
    expect((JSON.parse(h.st.record!) as RoomRecord).capacity).toBe(3);
    await playOut(h, [host, b]);
    h.advance(1000);
    await h.send(host, { t: "return" });
    expect(view(b).seats).toBe(3);
  });
});
