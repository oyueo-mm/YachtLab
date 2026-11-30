import { useEffect, useRef } from "react";
import { categories, names, score, type Card, type Category } from "./engine";

/** Taps on a pick that appeared less than this long ago are ignored (a tap meant for what was there before). */
export const QUICK_PICK_GUARD_MS = 350;

export type QuickPickOption = { c: Category; points: number };
export type QuickPickPlan = { mode: "score" | "zero"; options: QuickPickOption[] };

/**
 * What the phone quick-pick row offers for these dice. Pure rule, not strategy (the AI coach is separate):
 *  - "score": the open categories that score points, highest first (at most 3).
 *  - "zero": when no open category scores, the first open categories in sheet order (at most 3) that can
 *    take a 0 — so a new player sees what is still possible instead of an empty row.
 * Nothing is offered before the first roll, off-turn, or for categories already recorded.
 */
export function quickPickPlan(values: number[], card: Card, rolls: number, canScore: boolean): QuickPickPlan {
  if (!canScore || rolls === 0 || values.length !== 5) return { mode: "score", options: [] };
  const open = categories.filter((c) => card[c] === undefined).map((c, order) => ({ c, points: score(values, c), order }));
  const scoring = open.filter((o) => o.points > 0);
  if (scoring.length)
    return { mode: "score", options: scoring.sort((a, b) => b.points - a.points || a.order - b.order).slice(0, 3).map(({ c, points }) => ({ c, points })) };
  return { mode: "zero", options: open.slice(0, 3).map(({ c }) => ({ c, points: 0 })) };
}

/** The one-line note above the 0-point picks: re-roll if a roll is left, otherwise a 0 has to go somewhere. */
export function zeroPickHint(rolls: number): string {
  return rolls < 3 ? "점수 나는 족보 없음 · 다시 굴리거나 0점 기록" : "점수 나는 족보 없음 · 빈 족보에 0점 기록";
}

/**
 * Phones: the best open categories for the dice on the table, one tap to record (the full score
 * sheet stays one tap away). Shown only after a roll on the player's own turn; never records anything
 * by itself. Hidden on wider screens, where the scoreboard is always visible. When nothing scores,
 * the row lists open categories that can take a 0, under a note on what to do (see `quickPickPlan`).
 *
 * Mis-tap protection:
 *  - The row keeps its height even when empty (`reserve`), so the buttons below never jump when picks
 *    appear after a roll — a tap aimed at "점수 기록" cannot land on a pick that just slid in. The
 *    0-point variant fits its note and buttons in the same height.
 *  - A pick ignores taps for 350 ms after the options change (new dice).
 */
export function QuickPicks({ values, card, rolls, canScore, onScore, reserve = true }: { values: number[]; card: Card; rolls: number; canScore: boolean; onScore: (c: Category) => void; reserve?: boolean }) {
  const { mode, options } = quickPickPlan(values, card, rolls, canScore);
  const key = mode + "|" + options.map((o) => `${o.c}:${o.points}`).join() + "|" + rolls + "|" + values.join("");
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = performance.now();
  }, [key]);
  if (!options.length) return reserve ? <div className="quick-picks quick-picks-empty" aria-hidden="true" /> : null;
  const zero = mode === "zero";
  const hint = zero ? zeroPickHint(rolls) : "";
  return (
    <div className={"quick-picks" + (zero ? " quick-picks-zero" : "")} role="group" aria-label={zero ? "0점 기록 가능한 족보" : "추천 점수 바로 기록"}>
      {zero && (
        <span className="quick-picks-hint" role="status" title={hint}>
          {hint}
        </span>
      )}
      {options.map(({ c, points }) => (
        <button
          key={c}
          type="button"
          className={"quick-pick" + (zero ? " zero" : c === "yacht" ? " yacht" : "")}
          aria-label={`${names[c]} ${points}점 기록`}
          onClick={() => {
            if (performance.now() - shownAt.current < QUICK_PICK_GUARD_MS) return;
            onScore(c);
          }}
        >
          <span>{names[c].replace(/ \(\d\)$/, "")}</span>
          <strong>{points}</strong>
        </button>
      ))}
    </div>
  );
}

/** Phones: how far the player is from the upper-section bonus (63 → +35), shown in the score strip. */
export function BonusChip({ card }: { card: Card }) {
  const points = categories.slice(0, 6).reduce((sum, c) => sum + (card[c] ?? 0), 0);
  const done = categories.slice(0, 6).every((c) => card[c] !== undefined);
  const text = points >= 63 ? "보너스 +35" : done ? "보너스 실패" : `보너스까지 ${63 - points}`;
  return (
    <div className={"bonus-chip" + (points >= 63 ? " achieved" : "")} aria-label={`상단 ${points}점, ${text}`}>
      <span>상단 {points}/63</span>
      <strong>{text}</strong>
    </div>
  );
}
