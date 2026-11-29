import { useSyncExternalStore } from "react";
import { comboDiceIds, grandCombos } from "./combo";
import { names, score, type Category, type Die } from "./engine";

/**
 * Score celebration events. The game screens announce a score right before committing it
 * (so the dice that were on the table are known); the dice area plays the effect. The effect is
 * presentation only: the engine has already scored the move, nothing here can change a value,
 * and a rapid second score never replays or doubles an earlier one.
 *
 * NEXT-2 §7 (D-390): an announced moment is an immutable snapshot of the record — who recorded it,
 * the category, the recorded points and the five faces at that moment. The dice area draws the
 * moment from this snapshot (faces, and the recorder's table look via `owner`), never from the live
 * table, which may already belong to the next turn. One record (its `event` key) is shown once.
 */
export type ScoreFx = {
  key: number;
  category: Category;
  label: string;
  points: number;
  /** Dice (by id) that make the combination. Empty when nothing is celebrated. */
  ids: number[];
  grand: boolean;
  /** Face values by die id at the time of scoring. */
  values: Record<number, number>;
  /** Total effect length, ms. */
  ms: number;
  /** performance.now() when announced (stale events are ignored). */
  at: number;
  /** Unique key of the record (online: match + event seq; offline: game + action index). */
  event: string;
  /** Who recorded it (player id online, seat offline); the table keeps this player's look meanwhile. */
  owner: string | null;
  /** The five faces at the time of the record, in die-id order. */
  dice: number[];
};
/** Identity of a record, given by the screen that announces it. */
export type ScoreMeta = { event?: string; owner?: string | null; points?: number };

let current: ScoreFx | null = null;
let counter = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
const emit = () => listeners.forEach((fn) => fn());

export const FX_MS = 1050;
export const FX_GRAND_MS = 1450;

/** Build the effect for scoring `category` with these dice (pure; used by tests). */
export function buildScoreFx(dice: readonly Pick<Die, "id" | "value">[], category: Category, key = 0, meta: ScoreMeta = {}): ScoreFx {
  // The recorded points win (server / engine authority); the faces only decide which dice rise.
  const points = meta.points ?? score(dice.map((d) => d.value), category);
  const ids = points > 0 ? comboDiceIds(dice, category) : [];
  const grand = points > 0 && grandCombos.includes(category);
  const byId = [...dice].sort((a, b) => a.id - b.id);
  return {
    key, category, label: names[category], points, ids, grand,
    values: Object.fromEntries(dice.map((d) => [d.id, d.value])),
    ms: grand ? FX_GRAND_MS : FX_MS,
    at: typeof performance !== "undefined" ? performance.now() : 0,
    event: meta.event ?? `local-${key}`,
    owner: meta.owner ?? null,
    dice: byId.map((d) => d.value),
  };
}

/** Records already shown (bounded): a repeated view, a re-render or a reconnect never replays one. */
const seen: string[] = [];
const SEEN_MAX = 64;

/**
 * Announce a record. Returns null (and shows nothing) when this record was already announced.
 * A newer record replaces the one on screen (the queue never grows).
 */
export function announceScore(dice: readonly Pick<Die, "id" | "value">[], category: Category, meta: ScoreMeta = {}): ScoreFx | null {
  if (meta.event) {
    if (seen.includes(meta.event)) return null;
    seen.push(meta.event);
    if (seen.length > SEEN_MAX) seen.shift();
  }
  const fx = buildScoreFx(dice, category, ++counter, meta);
  current = fx;
  if (typeof window !== "undefined") {
    const w = window as unknown as { __yachtlabFx?: ScoreFx[] };
    (w.__yachtlabFx ??= []).push(fx);
    if (w.__yachtlabFx.length > 30) w.__yachtlabFx.shift();
  }
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (current?.key === fx.key) {
      current = null;
      emit();
    }
  }, fx.ms + 400);
  emit();
  return fx;
}
export const clearScoreFx = () => {
  clearTimeout(timer);
  if (current) {
    current = null;
    emit();
  }
};
export const getScoreFx = () => current;
/** The moment is over as soon as a new throw starts (the dice on the table are no longer the record's). */
export const endScoreFx = (key: number) => {
  if (current?.key === key) clearScoreFx();
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const useScoreFx = () => useSyncExternalStore(subscribe, getScoreFx, getScoreFx);
/** Whose table look the screen keeps while a record moment is on (null when none). */
export const useMomentOwner = () => useScoreFx()?.owner ?? null;
