import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { STRAIGHT_STEP_S, playSfx } from "./sound";
import { emitFx } from "./fx-bus";
import { useSettings } from "./settings";
import { DieIcon } from "./Dice";
import { isDiceBusy } from "./dice-motion";
import { useDiceBusy } from "./useDiceBusy";
import type { FxEventType } from "./fx-bus";
import type { Sfx } from "./sound";
import type { Card } from "./engine";
import { tr } from "./i18n/tm";

/** Five dice showing the same face after at least one roll (presentation only; nothing is scored). */
export const isYachtDice = (dice: readonly { value: number }[], rolls: number) => rolls > 0 && dice.length === 5 && dice.every((d) => d.value === dice[0].value);

/** Whether the yacht row should be highlighted for this player (dice landed, row still open). */
export function useYachtReady(dice: readonly { value: number }[], rolls: number, open: boolean) {
  const busy = useDiceBusy();
  return open && !busy && isYachtDice(dice, rolls);
}

/** Five dice forming 1–5 or 2–6 after at least one roll (presentation only). */
export function largeStraightOf(dice: readonly { value: number }[], rolls: number): number[] | null {
  if (rolls === 0 || dice.length !== 5) return null;
  const values = [...dice.map((d) => d.value)].sort((a, b) => a - b);
  const ok = values.every((v, i) => i === 0 || v === values[i - 1] + 1);
  return ok ? values : null;
}
export const STRAIGHT_MS = 1100;

/** The triple and the pair of a full house (null when the faces are not one). */
export function fullHouseGroups(dice: readonly number[]): { triple: number; pair: number } | null {
  if (dice.length !== 5) return null;
  const count = new Map<number, number>();
  for (const v of dice) count.set(v, (count.get(v) ?? 0) + 1);
  const entries = [...count.entries()];
  const triple = entries.find(([, n]) => n === 3)?.[0];
  const pair = entries.find(([, n]) => n === 2)?.[0];
  return triple !== undefined && pair !== undefined ? { triple, pair } : null;
}
export const FULL_MS = 950;

/** Four dice in a row (1-2-3-4, 2-3-4-5 or 3-4-5-6) after at least one roll; the highest run (presentation only). */
export function smallStraightOf(dice: readonly { value: number }[], rolls: number): number[] | null {
  if (rolls === 0 || dice.length !== 5) return null;
  const has = new Set(dice.map((d) => d.value));
  for (const start of [3, 2, 1]) if ([0, 1, 2, 3].every((n) => has.has(start + n))) return [0, 1, 2, 3].map((n) => start + n);
  return null;
}
export const SMALL_MS = 750;

/**
 * FX-2: the automatic combo moments, strongest first. Each has its own picture, motion and sound, not one
 * effect at different strengths: yacht (5) a burst over the whole table, large straight (4) five faces
 * lighting up in order with a rising run, full house (3) the triple and the pair coming in from both sides
 * and joining with a two-note chord, small straight (2) a short sheen sweeping along four faces with a
 * quick slide up.
 */
export type ComboKind = "yacht" | "large" | "full" | "small";
export const COMBO_LEVEL: Record<ComboKind, number> = { yacht: 5, large: 4, full: 3, small: 2 };
const COMBO_ORDER: readonly ComboKind[] = ["yacht", "large", "full", "small"];
export type Combo =
  | { kind: "yacht"; sig: string; value: number }
  | { kind: "large" | "small"; sig: string; values: number[] }
  | { kind: "full"; sig: string; triple: number; pair: number };

/**
 * The combo to show for these dice: the strongest one the dice actually make (COMBO-FX-2). The owner's
 * sheet no longer matters: a combo whose row is already recorded is still celebrated when a new throw makes
 * it (scoring, rewards and quests are untouched). A large straight is also a small one, and the large wins.
 * `card` is kept for callers and ignored.
 */
export function comboOf(dice: readonly { value: number }[], rolls: number, _card?: Card | null): Combo | null {
  for (const kind of COMBO_ORDER) {
    if (kind === "yacht" && isYachtDice(dice, rolls)) return { kind, sig: `yacht:${dice[0].value}`, value: dice[0].value };
    if (kind === "large") {
      const values = largeStraightOf(dice, rolls);
      if (values) return { kind, sig: `large:${values[0]}`, values };
    }
    if (kind === "full" && rolls > 0) {
      const g = fullHouseGroups(dice.map((d) => d.value));
      if (g) return { kind, sig: `full:${g.triple}${g.pair}`, ...g };
    }
    if (kind === "small") {
      const values = smallStraightOf(dice, rolls);
      if (values) return { kind, sig: `small:${values[0]}`, values };
    }
  }
  return null;
}

/**
 * Combos already shown in this turn (by signature). A re-roll that lands on the same combo again (the same
 * run, the same triple and pair) is not shown twice; a different or stronger one is. Cleared by the first
 * throw of a turn. Module-wide so that a remount inside a turn (stage switch, layout change) keeps it.
 */
const turnShown = new Set<string>();
/** The throw being drawn (one table on screen at a time), kept across a remount of the moment layer. */
let pending: { event: number; at: number; done: boolean; dice: { value: number }[]; rolls: number; card?: Card | null } | null = null;
const PENDING_MS = 15_000;
/** Tests: clear between cases on the same page. */
export const resetComboLedger = () => turnShown.clear();

const MS: Record<ComboKind, number> = { yacht: 1700, large: STRAIGHT_MS, full: FULL_MS, small: SMALL_MS };
const FX: Record<ComboKind, FxEventType> = { yacht: "yacht", large: "straight", full: "full", small: "small" };
const SFX: Record<ComboKind, Sfx> = { yacht: "yachtHit", large: "straightHit", full: "fullHit", small: "smallHit" };
type Active = Combo & { key: number };
type Logged = { key: number; kind: ComboKind; sig: string };
const record = (entry: Active) => {
  if (typeof window === "undefined") return;
  const w = window as unknown as { __yachtlabCombo?: Logged[]; __yachtlabYacht?: unknown[]; __yachtlabStraight?: unknown[]; __yachtlabFull?: unknown[]; __yachtlabSmall?: unknown[] };
  (w.__yachtlabCombo ??= []).push({ key: entry.key, kind: entry.kind, sig: entry.sig });
  if (entry.kind === "yacht") (w.__yachtlabYacht ??= []).push({ key: entry.key, value: entry.value });
  if (entry.kind === "large") (w.__yachtlabStraight ??= []).push({ key: entry.key, values: entry.values });
  if (entry.kind === "full") (w.__yachtlabFull ??= []).push({ key: entry.key, triple: entry.triple, pair: entry.pair, event: "landing" });
  if (entry.kind === "small") (w.__yachtlabSmall ??= []).push({ key: entry.key, values: entry.values });
};

/**
 * The combo moment of a throw (FX-2): once the dice have visibly stopped, the strongest open combo plays
 * once (keyed by the roll event, so a refresh, a reconnect or a re-render never replays it; a screen opened
 * on dice that already landed does not play). It never intercepts input (pointer-events: none), never
 * delays a roll, a hold or a record, and ends at once when the next throw starts. Shown on every screen that
 * shows these dice: both players, every mode, and spectators. "효과 줄이기" / reduced motion keep a still label;
 * sound follows the sound settings (and the screen's own soundEnabled).
 */
/**
 * A throw as its own event described it (online: the server's diceRolled event). The screen can draw that
 * throw in the same render as what came after it (a record, the next turn) when both arrive before a frame;
 * this keeps the throw's own faces, roll number and sheet. `at` (performance.now) tells one throw from
 * another across screens.
 */
export type ThrowAt = { event: number; at: number; dice: readonly number[]; rolls: number; card?: Card | null };
const freshThrow = (t: ThrowAt | null | undefined, rollEvent: number): t is ThrowAt => !!t && t.event === rollEvent && performance.now() - t.at < PENDING_MS;

export function ComboMoments({ dice, rolls, rollEvent, card, throwAt, soundEnabled = true }: { dice: readonly { value: number }[]; rolls: number; rollEvent: number; card?: Card | null; throwAt?: ThrowAt | null; soundEnabled?: boolean }) {
  const busy = useDiceBusy();
  const { reducedEffects } = useSettings();
  // A screen opened on dice that already landed plays nothing; a remount while a throw is being drawn (the
  // table taking over from the 2.5D row, a layout change) still plays that throw's moment once it lands.
  // A throw described by its event that this screen has not played yet also counts (the moment layer can
  // mount in the very render that starts the throw).
  const unplayed = (pending && pending.event === rollEvent && !pending.done && performance.now() - pending.at < PENDING_MS) || (freshThrow(throwAt, rollEvent) && !(pending && pending.at === throwAt.at && pending.done));
  const shownFor = useRef(unplayed ? NaN : rollEvent);
  const mountEvent = useRef(rollEvent);
  const [active, setActive] = useState<Active | null>(null);
  // The throw as it was when it started (its faces are decided then, its sheet is the one before it): a fast
  // player (or the server AI) can record it, and the turn can pass, while it is still being drawn; that must
  // not hide or change the moment of the throw itself.
  useLayoutEffect(() => {
    if (freshThrow(throwAt, rollEvent)) {
      // the throw's own event: its faces, roll number and sheet, whatever this render already shows after it
      mountEvent.current = NaN;
      if (pending?.at !== throwAt.at) pending = { event: rollEvent, at: throwAt.at, done: false, dice: throwAt.dice.map((value) => ({ value })), rolls: throwAt.rolls, card: throwAt.card };
      return;
    }
    if (rollEvent === mountEvent.current) return; // the event this screen opened on is not a new throw
    mountEvent.current = NaN;
    pending = { event: rollEvent, at: performance.now(), done: false, dice: dice.map((d) => ({ value: d.value })), rolls, card };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollEvent, throwAt]);
  useEffect(() => {
    if (rollEvent === shownFor.current) return;
    // a new throw ends the moment at once; the renderer starts motion in a layout effect before this
    if (isDiceBusy()) return setActive(null);
    shownFor.current = rollEvent;
    const at = pending && pending.event === rollEvent && !pending.done ? pending : null;
    if (!at || at.rolls === 0) return;
    at.done = true;
    if (at.rolls === 1) turnShown.clear();
    const combo = comboOf(at.dice, at.rolls, at.card);
    if (!combo || turnShown.has(combo.sig)) return setActive(null);
    turnShown.add(combo.sig);
    const entry = { ...combo, key: rollEvent } as Active;
    record(entry);
    setActive(entry);
    emitFx({ type: FX[combo.kind] });
    if (soundEnabled) playSfx(SFX[combo.kind]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, rollEvent]);
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setActive(null), MS[active.kind]);
    return () => window.clearTimeout(timer);
  }, [active]);
  if (!active) return null;
  const still = reducedEffects ? " static" : "";
  if (active.kind === "yacht")
    return (
      <div key={active.key} className="yacht-flash" role="status" aria-live="polite" data-level={5}>
        <span>
          <Sparkles size={18} aria-hidden="true" /> {tr("요트!")}
        </span>
      </div>
    );
  if (active.kind === "large")
    return (
      <div key={active.key} className={"straight-flash" + still} role="status" aria-live="polite" data-level={4}>
        <div className="straight-row" aria-hidden="true">
          {active.values.map((v, i) => (
            <span key={v} className="straight-die" style={{ animationDelay: `${i * STRAIGHT_STEP_S}s` }}>
              <DieIcon value={v} />
            </span>
          ))}
        </div>
        <span className="straight-label">{tr("라지 스트레이트")}</span>
      </div>
    );
  if (active.kind === "full")
    return (
      <div key={active.key} className={"full-flash" + still} role="status" aria-live="polite" data-level={3} data-triple={active.triple} data-pair={active.pair}>
        <div className="full-row" aria-hidden="true">
          <span className="full-group triple">{[0, 1, 2].map((i) => <span key={i} className="full-die"><DieIcon value={active.triple} /></span>)}</span>
          <span className="full-join" />
          <span className="full-group pair">{[0, 1].map((i) => <span key={i} className="full-die"><DieIcon value={active.pair} /></span>)}</span>
        </div>
        <span className="full-label">{tr("풀 하우스")}</span>
      </div>
    );
  return (
    <div key={active.key} className={"small-flash" + still} role="status" aria-live="polite" data-level={2}>
      <div className="small-row" aria-hidden="true">
        {active.values.map((v) => (
          <span key={v} className="small-die">
            <DieIcon value={v} />
          </span>
        ))}
        <span className="small-sheen" />
      </div>
      <span className="small-label">{tr("스몰 스트레이트")}</span>
    </div>
  );
}
