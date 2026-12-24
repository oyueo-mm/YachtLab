/**
 * DESIGN-REVIEW-1: isolation and example data of a comparison page (`?design=`). Loaded only by boot.ts, never on a normal page.
 *
 *  - storage: the same prefixed storage a test-lab seat uses (src/testlab/isolation.ts), emptied on every load. The account
 *    session, lab token, wallet key and saved games of this browser are not visible to the page.
 *  - network: every request except this site's own static files is answered here or refused. Sockets, event streams and beacons
 *    are refused too, so a comparison page cannot start a match, buy anything or be counted as a visit.
 *  - data: an example member (`?as=guest` for none). It fails closed: main.tsx does not start the app when this returns a reason.
 */
import { installLabIsolation } from "../testlab/isolation";
import { exampleRecords } from "./example-records";
import { labPrefix } from "../testlab/mode";
import { DEFAULT_LOADOUT, itemById, publicLook, type ItemDef } from "../economy/live/catalog";
import { ACHIEVEMENTS, QUESTS } from "../economy/live/config";
import type { Snapshot } from "../identity/economy-client";

const LAB = "design";
const USER = "u_" + "d".repeat(22);

/**
 * `?board=` and `?dice=` put a catalogue piece on the example member's table at its highest level, so every board and die can be tried in
 * the real game. Under an art candidate (`?pack=`) the live board stays at Lv.1, so its own moving pieces are not drawn over the candidate.
 */
export function exampleSnapshot(wear: { board?: string | null; dice?: string | null; pack?: boolean } = {}): Snapshot {
  const worn = [wear.board, wear.dice].map(itemById).filter((i) => i !== null && (i.category === "board" || i.category === "dice") && !i.retired) as ItemDef[];
  const inventory = ["dice.mint", "dice.sunset", "dice.royal", "board.felt", "board.navy"].filter((id) => !worn.some((i) => i.id === id)).map((id, n) => ({ id, level: 1, via: "coins", at: n + 1 }));
  for (const i of worn) if (i.acquisition !== "default") inventory.push({ id: i.id, level: wear.pack && i.category === "board" ? 1 : i.maxLevel, via: "coins", at: 9 });
  const loadout = { ...DEFAULT_LOADOUT, ...Object.fromEntries(worn.map((i) => [i.category, i.id])) };
  return {
    config: "M3i-W30@4",
    wallet: { coins: 5230, gems: 86 },
    inventory,
    slots: { emote: 4, chat: 6 },
    loadout,
    look: publicLook(loadout, new Map(inventory.map((i) => [i.id, i.level]))),
    state: { day: 1, week: 1, daily: quests("daily", [1, 0.5, 0]), weekly: quests("weekly", [1, 0.6, 0.25, 0]), dailyAll: false, weeklyAll: false, rerolls: 0, rewarded: 0, streak: 3, counters: COUNTERS, achievements: ACHIEVEMENTS.filter((a) => (COUNTERS[a.key] ?? 0) >= a.count).map((a) => a.id) },
    ledger: [],
  } as Snapshot;
}

const worn = () => {
  const q = new URLSearchParams(typeof location === "undefined" ? "" : location.search);
  return exampleSnapshot({ board: q.get("board"), dice: q.get("dice"), pack: q.has("pack") });
};

const COUNTERS: Record<string, number> = { match: 12, win: 7, yacht: 2, best: 231 };

/** Example quests of one period, each as far as `done` says. */
const quests = (period: "daily" | "weekly", done: number[]) =>
  QUESTS.filter((q) => q.period === period).filter((q, n, all) => all.findIndex((o) => o.metric === q.metric) === n).slice(0, done.length)
    .map((q, n) => ({ id: q.id, progress: Math.floor(q.count * done[n]), done: done[n] === 1 }));

const FRIENDS = {
  me: { code: "YDL2470", nickname: "Captain", settings: { presence: "friends", pinsVisibility: "friends" } },
  friends: [["Marina", "online"], ["Harbor", "playing"], ["Skipper", "offline"], ["Beacon", "offline"]].map(([nickname, status], n) => ({ code: `YDL100${n}`, nickname, status, since: Date.UTC(2026, 11, 1 + n) })),
  incoming: [{ code: "YDL2001", nickname: "Compass", at: Date.UTC(2026, 11, 21) }], outgoing: [], blocked: [], presence: "v2",
};

/** The switches the live server reports for what a player sees (2026-12-23); a screen without one of them would hide an entry the live one has. */
const FEATURES = { signIn: true, economy: true, quickMatch: true, publicSpectate: true, createSettings: true, dynamicRooms: true, daily: true, retention: true, guestWallet: true, feedback: true, mailbox: true, notices: true, socialV2: true, ads: false };

/** The example member's attendance: two days claimed, today still open. */
const rewards = () => ({
  status: {
    enabled: true, policy: "C5-CORE@1", serverTime: Date.now(), day: 3, week: 1,
    attendance: { claimedToday: false, claimed: 2, cycle: 0, total: 2, rewards: [10, 10, 15, 15, 20, 20, 30].map((coins) => ({ coins, gems: 0 })), nextResetAt: Date.now() + 6 * 3600_000 },
    activity: { current: 3, best: 5, activeToday: false, broken: false, restPerWeek: 1, restLeft: 1, milestones: [] },
    weeklyStreak: { current: 1, best: 2, tiers: [], paidCoins: 0, nextResetAt: Date.now() + 4 * 86_400_000 },
  },
  inbox: [], history: [], redeem: true, wallet: { coins: 5230, gems: 86 },
});

/** The example server's answer for one API path (null: not part of the example). */
export function exampleAnswer(path: string): unknown {
  if (path === "/api/features") return FEATURES;
  if (path === "/api/spectate/rooms") return { rooms: [[["Marina", 148], ["Harbor", 131], 9], [["Skipper", 76], ["Beacon", 92], 5], [["Compass", 24], ["Pilot", 31], 2]].map(([a, b, round], n) => ({ code: `EXAMPLE${n}`, kind: "random", round, rounds: 12, spectators: 3 - n, max: 20, players: [a, b].map((p) => ({ name: (p as [string, number])[0], score: (p as [string, number])[1], look: publicLook(DEFAULT_LOADOUT, new Map()) })) })) };
  if (path === "/api/me") return { profile: { userId: USER, provider: "google", nickname: "Captain", createdAt: Date.UTC(2026, 10, 1) } };
  if (path === "/api/me/friends") return FRIENDS;
  if (path === "/api/me/inbox") return { requests: 1, invites: [] };
  if (path === "/api/me/rewards") return rewards();
  if (path === "/api/me/records") return { records: exampleRecords() };
  if (path === "/api/me/shop/draw") return { snapshot: worn(), draw: { now: Date.now(), history: [] } };
  if (path === "/api/me/economy" || path === "/api/me/loadout") return { snapshot: worn() };
  return null;
}

function installNetwork() {
  const real = window.fetch.bind(window);
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const offline: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    if (url.protocol === "data:" || url.protocol === "blob:") return real(input, init);
    if (url.origin === location.origin && !url.pathname.startsWith("/api/") && method === "GET") return real(input, init);
    const answer = exampleAnswer(url.pathname);
    return answer ? json(200, answer) : json(404, { error: { code: "NOT_FOUND", message: "-" } });
  };
  class Refused {
    constructor() {
      throw new DOMException("design comparison page", "SecurityError");
    }
  }
  const set = (target: object, name: string, value: unknown) => {
    Object.defineProperty(target, name, { configurable: true, writable: true, value });
    return (target as Record<string, unknown>)[name] === value;
  };
  return set(window, "fetch", offline) && set(window, "WebSocket", Refused) && set(window, "EventSource", Refused) && set(window, "XMLHttpRequest", Refused) && set(navigator, "sendBeacon", () => false);
}

/** Returns null when the page is isolated and seeded, else why it must not start. The sides of a comparison keep separate storage (`side`). */
export function startDesignFrame(side: number): string | null {
  const slot = { lab: LAB, slot: side };
  try {
    for (const store of [localStorage, sessionStorage]) Object.keys(store).filter((k) => k.startsWith(labPrefix(slot.lab, slot.slot))).forEach((k) => store.removeItem(k));
    const failed = installLabIsolation(slot);
    if (failed) return failed;
    if (!installNetwork()) return "network";
    localStorage.setItem("yachtlab.visited.v1", "1");
    localStorage.setItem("yachtlab.coach.v1", JSON.stringify(Object.fromEntries(["shop", "draw", "inventory", "quests", "achievements", "daily", "rewards"].map((id) => [id, 1]))));
    localStorage.setItem("yachtlab.review-tour.v1", JSON.stringify({ solo: "done", match: "done" }));
    if (new URLSearchParams(location.search).get("as") !== "guest") localStorage.setItem("yachtlab.session.v1", `s1.${USER}.${"d".repeat(43)}`);
    // Offline games read the look from this device: written before the game is evaluated, so the first board drawn is already the asked one.
    localStorage.setItem("yachtlab.own-look.v1", JSON.stringify({ account: USER, look: worn().look }));
  } catch {
    return "storage";
  }
  return null;
}
