import { describe, expect, it } from "vitest";
import { seededDiceSource } from "../src/online";
import { OnlineRoom, type RoomConnection, type RoomRecord } from "../src/online/room";
import type { ServerMessage } from "../src/online/wire";
import { DEFAULT_LOADOUT, GUEST_LOOK, publicLook, type PublicLook } from "../src/economy/live/catalog";
import { SOCIAL_ITEMS } from "../src/social/catalog";

/** BUG-CHAT-EQUIP: a seat's look is re-read from the account (reconnect / "look" message), not frozen at join. */
class Conn implements RoomConnection {
  playerId: string | null = null;
  seenSeq = 0;
  bucket = { tokens: 100, at: 0 };
  sent: ServerMessage[] = [];
  send(m: ServerMessage) {
    this.sent.push(JSON.parse(JSON.stringify(m)));
  }
  close() {}
  last<T extends ServerMessage["t"]>(t: T) {
    return [...this.sent].reverse().find((m) => m.t === t) as Extract<ServerMessage, { t: T }> | undefined;
  }
}

const extraChat = SOCIAL_ITEMS.find((s) => s.kind === "chat" && s.acquisition !== "default")!;
const extraEmote = SOCIAL_ITEMS.find((s) => s.kind === "emote" && s.acquisition !== "default")!;
const equipped = (): PublicLook => {
  const owned = new Map([[extraChat.id, 1], [extraEmote.id, 1]]);
  return publicLook({ ...DEFAULT_LOADOUT, chats: [...DEFAULT_LOADOUT.chats, extraChat.id], emotes: [...DEFAULT_LOADOUT.emotes, extraEmote.id], dice: "dice.classic" }, owned);
};

async function setup(account: { look: PublicLook | null; fail?: boolean }) {
  let t = 1_000_000;
  const store = { record: null as RoomRecord | null };
  const room = OnlineRoom.create("ABCDEF", {
    now: () => t,
    dice: seededDiceSource(3),
    save: (r) => void (store.record = JSON.parse(JSON.stringify(r))),
    schedule: () => {},
    seatLook: async () => {
      if (account.fail) throw Error("down");
      return account.look;
    },
  });
  // seat joined with the default look (loadout changed after the room was made)
  const ja = await room.join("민수", { userId: "u1" }, GUEST_LOOK);
  const jb = await room.join("지민", { userId: "u2" }, GUEST_LOOK);
  if (!ja.ok || !jb.ok) throw Error("join");
  const a = new Conn(), b = new Conn();
  room.connect(a);
  room.connect(b);
  await room.message(a, JSON.stringify({ t: "hello", token: ja.token }));
  await room.message(b, JSON.stringify({ t: "hello", token: jb.token }));
  return { room, a, b, ja, store, advance: (ms: number) => (t += ms) };
}

describe("equipped chat / emotes reach the room", () => {
  it("a reconnect (hello) picks up lines equipped after the seat was taken, and they can be sent", async () => {
    const acc = { look: equipped() };
    const { room, a, b, ja } = await setup(acc);
    const welcome = a.last("welcome")!;
    expect(welcome.looks![ja.playerId].chats).toContain(extraChat.id);
    expect(welcome.looks![ja.playerId].emotes.map((e) => e.id)).toContain(extraEmote.id);
    // others are told too
    expect(b.last("looks")!.looks[ja.playerId].chats).toContain(extraChat.id);
    await room.message(a, JSON.stringify({ t: "say", id: extraChat.id }));
    expect(b.last("said")).toMatchObject({ from: ja.playerId, id: extraChat.id });
    expect(a.last("error")).toBeUndefined();
  });

  it("without a refresh the unequipped line is refused (ownership / equip policy kept)", async () => {
    const { room, a, ja } = await setup({ look: GUEST_LOOK });
    await room.message(a, JSON.stringify({ t: "say", id: extraChat.id }));
    expect(a.last("error")).toMatchObject({ code: "INVALID_SOCIAL" });
    expect(a.last("welcome")!.looks![ja.playerId].chats).not.toContain(extraChat.id);
  });

  it("a live `look` request re-reads the account without reconnecting (rate limited)", async () => {
    const acc = { look: GUEST_LOOK as PublicLook };
    const { room, a, b, ja, advance } = await setup(acc);
    acc.look = equipped();
    await room.message(a, JSON.stringify({ t: "look" }));
    expect(b.last("looks")!.looks[ja.playerId].chats).toContain(extraChat.id);
    // unequip again right away: the 1.5 s limit ignores the request, later it applies
    acc.look = GUEST_LOOK;
    await room.message(a, JSON.stringify({ t: "look" }));
    expect(b.last("looks")!.looks[ja.playerId].chats).toContain(extraChat.id);
    advance(2000);
    await room.message(a, JSON.stringify({ t: "look" }));
    expect(b.last("looks")!.looks[ja.playerId].chats).not.toContain(extraChat.id);
  });

  it("a failed account read keeps the stored look", async () => {
    const { a, ja } = await setup({ look: equipped(), fail: true });
    expect(a.last("welcome")!.looks![ja.playerId].chats).toEqual(GUEST_LOOK.chats);
  });

  it("mid-match only emotes and lines follow; dice / board stay as the match started", async () => {
    const acc = { look: GUEST_LOOK as PublicLook };
    const { room, a, b, ja } = await setup(acc);
    await room.message(a, JSON.stringify({ t: "cmd", id: "s", action: { type: "start" } }));
    acc.look = { ...equipped(), dice: "dice.gold" , board: "board.gold" } as PublicLook;
    await room.message(a, JSON.stringify({ t: "look" }));
    const seen = b.last("looks")!.looks[ja.playerId];
    expect(seen.chats).toContain(extraChat.id);
    expect(seen.dice).toBe(GUEST_LOOK.dice);
    expect(seen.board).toBe(GUEST_LOOK.board);
  });
});
