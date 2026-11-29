import { beforeEach, describe, expect, it } from "vitest";
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
});
import { DEFAULT_LOADOUT, GUEST_LOOK, publicLook } from "../src/economy/live/catalog";
import { SOCIAL_ITEMS } from "../src/social/catalog";
import { ownLook, setOwnLook } from "../src/play/own-look";

const chat = SOCIAL_ITEMS.find((s) => s.kind === "chat" && s.acquisition !== "default")!;
describe("own look without an account (guest wallet)", () => {
  beforeEach(() => {
    store.clear();
    setOwnLook(null);
  });
  it("a guest's equipped chat line shows on offline screens, and is dropped when there is no snapshot", () => {
    const look = publicLook({ ...DEFAULT_LOADOUT, chats: [...DEFAULT_LOADOUT.chats, chat.id] }, new Map([[chat.id, 1]]));
    setOwnLook(look);
    expect(ownLook().chats).toContain(chat.id);
    setOwnLook(null);
    expect(ownLook()).toEqual(GUEST_LOOK);
  });
});
