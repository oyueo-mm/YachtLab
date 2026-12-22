import { useEffect } from "react";
import { bonus, categories, names, score, total, upper, type Category, type Game } from "../../engine";
import { CategoryIcon } from "../../Scoreboard";
import { CategoryGuide } from "../../CategoryHelp";
import { ScoreTotal } from "../../ui/GameMoments";
import { tr } from "../../i18n/tm";

type Props = {
  state: Game; labels: [string, string]; select?: (c: Category) => void; selected: Category | null; onConfirm?: () => void; onClear?: () => void;
  previewCategory: Category | null; selectPlayer: 0 | 1; round?: number; cols: (0 | 1)[];
};

/**
 * Score sheet, candidate C: not a table but a board of twelve plates. Each category is one press target; its number is the largest thing
 * on it. Yellow is what the dice are worth right now, navy is written down, and the other player's result sits small in the corner. The
 * two totals face each other above the plates. Same rules, same order, same record action as the live sheet.
 */
export default function ScoreChart({ state, labels, select, selected, onConfirm, onClear, previewCategory, selectPlayer, round, cols }: Props) {
  const [me, opp] = cols;
  const mine = state.cards[me], theirs = state.cards[opp];
  const dice = state.dice.map((d) => d.value);
  // The roll button shows the rolls left as pips (table-c.css).
  useEffect(() => {
    document.documentElement.dataset.rollsLeft = String(3 - state.rolls);
  }, [state.rolls]);
  const plate = (c: Category) => {
    const can = !!select && me === selectPlayer && state.player === me && state.rolls > 0 && !state.done && mine[c] === undefined;
    const now = can ? score(dice, c) : undefined;
    const value = mine[c] ?? now;
    const kind = mine[c] !== undefined ? "done" : can ? (now ? "open" : "zero") : "idle";
    const inner = (
      <>
        <CategoryIcon category={c} />
        <span className="sc-name">{names[c]}</span>
        <span className="sc-value">{value ?? ""}</span>
        <span className="sc-opp" data-set={theirs[c] !== undefined || undefined}>{theirs[c] ?? "·"}</span>
      </>
    );
    const cls = `sc-plate ${kind}${selected === c ? " picked" : ""}${previewCategory === c ? " ai" : ""}`;
    return can ? (
      <button key={c} type="button" className={cls} data-category={c} aria-pressed={selected === c} onClick={() => select?.(c)}
        aria-label={tr("{p0} {p1}점 {p2}", { p0: names[c], p1: now!, p2: onConfirm ? tr("선택") : tr("기록") })}>{inner}</button>
    ) : <div key={c} className={cls} data-category={c}>{inner}</div>;
  };
  const points = Math.min(63, upper(mine));
  return (
    <section className="scoreboard score-chart" aria-label={tr("점수판")}>
      <header className="sc-totals">
        {cols.map((i, n) => (
          <div key={i} className={n === 0 ? "me" : "opp"} aria-current={state.player === i && !state.done ? "true" : undefined}>
            <span>{labels[i]}</span><strong><ScoreTotal value={total(state.cards[i])} /></strong>
          </div>
        ))}
        {round !== undefined && <span className="sc-round" aria-label={tr("라운드 {p0} / 12", { p0: Math.min(12, round) })}><b>{Math.min(12, round)}</b>/12</span>}
      </header>
      <div className="sc-half upper">{categories.slice(0, 6).map(plate)}</div>
      <div className="sc-bonus" role="progressbar" aria-label={tr("상단 보너스 진행도")} aria-valuemin={0} aria-valuemax={63} aria-valuenow={points}>
        <i style={{ width: `${(points / 63) * 100}%` }} /><span>{tr("상단 보너스")} +35</span><b>{bonus(mine) ? tr("달성!") : `${upper(mine)}/63`}</b><CategoryGuide />
      </div>
      <div className="sc-half lower">{categories.slice(6).map(plate)}</div>
      {selected && select && onConfirm && state.player === selectPlayer && state.rolls > 0 && mine[selected] === undefined && (
        <div className="score-confirm-bar" role="group" aria-label={tr("점수 기록 확인")}>
          <div className="score-confirm-info"><span>{tr("선택한 점수")}</span><strong>{names[selected]} · {score(dice, selected)}{tr("점")}</strong></div>
          <div className="score-confirm-actions"><button type="button" className="score-confirm-cancel" onClick={onClear}>{tr("취소")}</button><button type="button" className="primary score-confirm-button" onClick={onConfirm}>{tr("기록")}</button></div>
        </div>
      )}
    </section>
  );
}
