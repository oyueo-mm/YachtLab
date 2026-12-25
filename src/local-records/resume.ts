/**
 * RESUME-1: the unfinished AI game, one-device game and solo game of this browser, so a reload or a later visit
 * goes on where it stopped. One slot each. Written right after every action, before the result is drawn, so a reload
 * can never take a roll back; the game is rebuilt from its seed and actions, so the next roll is the same one too.
 *
 * Ownership is kept per game id: the page that resumes (or finishes, or discards) a game takes it over, and any
 * other page still holding an older copy may not play it any further.
 */
import type { HeldTicket } from "../offline/rewards";

export type ResumeSlot = "ai" | "pvp" | "solo";
export type Saved<T = unknown> = {
  v: 1;
  /** Wallet that was signed in when the game started ("guest" or the account). */
  owner: string;
  id: string;
  savedAt: number;
  /** Offline reward ticket the game was seeded with (kept claimed while the game can be resumed). */
  ticket: HeldTicket | null;
  data: T;
};

const SLOTS: ResumeSlot[] = ["ai", "pvp", "solo"];
const key = (slot: ResumeSlot) => `yachtlab.resume.v1.${slot}`;
const OWNERS = "yachtlab.resume.owners.v1";
/** A game left alone this long is dropped. */
export const RESUME_TTL = 7 * 86_400_000;
/** This page load. */
const PAGE = Math.random().toString(36).slice(2) + Date.now().toString(36);

function read<T>(k: string): T | null {
  try {
    const raw = localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function put(k: string, value: unknown): boolean {
  try {
    localStorage.setItem(k, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
function remove(k: string) {
  try {
    localStorage.removeItem(k);
  } catch {
    /* storage blocked: nothing was saved either */
  }
}

function peek(slot: ResumeSlot): Saved | null {
  const s = read<Saved>(key(slot));
  if (!s || s.v !== 1 || typeof s.id !== "string" || !s.data || !(Date.now() - s.savedAt < RESUME_TTL)) return null;
  return s;
}
export function savedGame<T>(slot: ResumeSlot, owner: string): Saved<T> | null {
  const s = peek(slot);
  return s && s.owner === owner ? (s as Saved<T>) : null;
}

/** Tickets that belong to a game which can still be resumed. */
export function parkedTicketIds(): Set<string> {
  return new Set(SLOTS.flatMap((slot) => peek(slot)?.ticket?.id ?? []));
}

/** True when another page has taken this game over since this page last wrote or resumed it. */
export function takenOver(id: string): boolean {
  const owner = read<[string, string][]>(OWNERS)?.find(([game]) => game === id)?.[1];
  return !!owner && owner !== PAGE;
}
export function takeOver(id: string) {
  put(OWNERS, [...(read<[string, string][]>(OWNERS) ?? []).filter(([game]) => game !== id), [id, PAGE]].slice(-20));
}

/**
 * Save the game after an action. False when it could not be stored: any older copy is removed then, so a reload
 * starts a new game instead of rewinding this one.
 */
export function saveGame<T>(slot: ResumeSlot, game: Omit<Saved<T>, "v" | "savedAt">): boolean {
  takeOver(game.id);
  if (put(key(slot), { v: 1, savedAt: Date.now(), ...game })) return true;
  forgetGame(slot, game.id);
  return false;
}

/** Remove the slot when it still holds this game. */
export function forgetGame(slot: ResumeSlot, id: string) {
  if (read<Saved>(key(slot))?.id === id) remove(key(slot));
}
