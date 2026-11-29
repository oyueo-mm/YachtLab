import { categories, total, type Action, type Card } from "../engine";
import { createGameFor, transitionMulti, type MultiGame } from "../multi-engine";

/**
 * REC-SYNC (D-263): the account copy of a device game's 기보 — just the seed and the actions, so the same engine
 * rebuilds every frame on any device (an AI game, a 1인 플레이 game or a local multi-player game). About 0.5 KB a game.
 *
 * Runtime-free (no DOM, no storage): the Worker imports it to check an upload, the page to rebuild a replay.
 * A kibo is a PERSONAL record like the device record it belongs to: client-reported, never a basis for coins,
 * ratings or achievements (those come only from server-verified matches and server tickets).
 *
 * Actions are one short token each, joined by ",":  r = roll · h<ids> = hold (e.g. h024, "h" = none) ·
 * o<5 ids> = dice order · s<category index, base 36> = score.
 */
export type KiboPlayer = { name: string; type: "human" | "ai"; algorithm?: string };
export type Kibo = {
  v: 1;
  /** Seed of the game (the engine's dice come only from it and the actions). */
  seed: number;
  /** Old replays (v1) used one dice stream for both seats. */
  legacy?: true;
  players: KiboPlayer[];
  /** ISO time the replay was created on its device. */
  createdAt: string;
  actions: string;
};

export const KIBO_MAX_ACTIONS = 4096;
export const KIBO_MAX_BYTES = 24_000;
const NAME = 80;

export function encodeAction(a: Action): string {
  if (a.type === "roll") return "r";
  if (a.type === "hold") return "h" + a.ids.join("");
  if (a.type === "order") return "o" + a.ids.join("");
  return "s" + categories.indexOf(a.category).toString(36);
}
export function decodeAction(t: string): Action | null {
  if (t === "r") return { type: "roll" };
  const kind = t[0], rest = t.slice(1);
  if (kind === "h" || kind === "o") {
    if (!/^[0-4]{0,5}$/.test(rest)) return null;
    const ids = [...rest].map(Number);
    if (new Set(ids).size !== ids.length || (kind === "o" && ids.length !== 5)) return null;
    return { type: kind === "h" ? "hold" : "order", ids };
  }
  if (kind === "s" && /^[0-9a-z]$/.test(rest)) {
    const category = categories[parseInt(rest, 36)];
    return category ? { type: "score", category } : null;
  }
  return null;
}

/** Strict shape check (uploads and downloads). Returns null for anything unexpected. */
export function sanitizeKibo(raw: unknown): Kibo | null {
  if (typeof raw !== "object" || raw === null) return null;
  const k = raw as Record<string, unknown>;
  if (k.v !== 1 || !Number.isInteger(k.seed) || (k.seed as number) < 0 || (k.seed as number) > 0xffffffff) return null;
  if (k.legacy !== undefined && k.legacy !== true) return null;
  if (!Array.isArray(k.players) || k.players.length < 1 || k.players.length > 20) return null;
  const players: KiboPlayer[] = [];
  for (const p of k.players as unknown[]) {
    if (typeof p !== "object" || p === null) return null;
    const q = p as Record<string, unknown>;
    if (typeof q.name !== "string" || !q.name || q.name.length > NAME || (q.type !== "human" && q.type !== "ai")) return null;
    if (q.algorithm !== undefined && (typeof q.algorithm !== "string" || !/^[A-Za-z0-9 ._:()+-]{1,60}$/.test(q.algorithm))) return null;
    players.push({ name: q.name, type: q.type, ...(typeof q.algorithm === "string" ? { algorithm: q.algorithm } : {}) });
  }
  if (typeof k.createdAt !== "string" || k.createdAt.length > 40 || !Number.isFinite(Date.parse(k.createdAt))) return null;
  if (typeof k.actions !== "string" || k.actions.length > KIBO_MAX_ACTIONS * 7 || !/^[a-z0-9,]*$/.test(k.actions)) return null;
  return { v: 1, seed: k.seed as number, ...(k.legacy ? { legacy: true as const } : {}), players, createdAt: k.createdAt, actions: k.actions };
}

/** Replay a kibo with the game engine. Null when an action is illegal or the game does not finish. */
export function playKibo(kibo: Kibo): { actions: Action[]; final: MultiGame } | null {
  const tokens = kibo.actions ? kibo.actions.split(",") : [];
  if (tokens.length > KIBO_MAX_ACTIONS) return null;
  if (kibo.legacy && kibo.players.length !== 2) return null;
  try {
    let state = createGameFor(kibo.players.length, kibo.seed, !!kibo.legacy);
    const actions: Action[] = [];
    for (const t of tokens) {
      const a = decodeAction(t);
      if (!a) return null;
      state = transitionMulti(state, a);
      actions.push(a);
    }
    return state.done ? { actions, final: state } : null;
  } catch {
    return null;
  }
}

const sameCard = (a: Card, b: Card) => categories.every((c) => a[c] === b[c]);

/** What a stored record says about its game; the kibo must reproduce it exactly. */
export type KiboClaim =
  | { kind: "ai"; card: Card; score: number; opponentScore: number }
  | { kind: "solo"; card: Card; score: number }
  | { kind: "local"; scores: number[] };

/** Does the kibo reproduce the record it is stored with? (Consistency of a personal record, not trust.) */
export function kiboMatches(kibo: Kibo, claim: KiboClaim): boolean {
  const played = playKibo(kibo);
  if (!played) return false;
  const cards = played.final.cards;
  if (claim.kind === "solo") return cards.length === 1 && kibo.players[0].type === "human" && sameCard(cards[0], claim.card) && total(cards[0]) === claim.score;
  if (claim.kind === "local") return cards.length === claim.scores.length && cards.length >= 2 && kibo.players.every((p) => p.type === "human") && cards.every((c, i) => total(c) === claim.scores[i]);
  if (cards.length !== 2) return false;
  const humans = kibo.players.map((p, i) => (p.type === "human" ? i : -1)).filter((i) => i >= 0);
  if (humans.length !== 1 || kibo.players[1 - humans[0]].type !== "ai") return false;
  const me = humans[0];
  return sameCard(cards[me], claim.card) && total(cards[me]) === claim.score && total(cards[1 - me]) === claim.opponentScore;
}
