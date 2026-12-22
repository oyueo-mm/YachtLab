import { lazy, Suspense } from "react";
import { ScoreTotal } from "./ui/GameMoments";
import { useJustAchieved } from "./use-just-achieved";
import "./bonus-moment.css";
import { useYachtReady } from "./yacht-moment";
import { Star, Shapes, Sigma } from "lucide-react";
import {
  bonus,
  categories,
  names,
  score,
  total,
  upper,
  type Category,
  type Card,
  type Game,
} from "./engine";
import { DieIcon } from "./Dice";
import { CategoryGuide, CategoryHelp } from "./CategoryHelp";
import type { PlayerTone } from "./play/Looks";
import { Tooltip } from "./ui/Tooltip";
import { tr } from "./i18n/tm";
import { designOn } from "./design/variant";

/** DESIGN-REVIEW-1: score chart of candidate C, only on a comparison page of the admin lab. */
const ScoreChart = designOn("c-table") ? lazy(() => import("./design/c/ScoreChart")) : null;
export function BonusProgress({ card }: { card: Card }) {
  const points = upper(card), remaining = Math.max(0, 63 - points), achieved = bonus(card) > 0, finished = categories.slice(0, 6).every((c) => card[c] !== undefined);
  // The cell and its bar light up for a moment when this card earns the bonus while the sheet is open.
  const just = useJustAchieved(achieved);
  return (
    <div className={"bonus-progress" + (achieved ? " achieved" : "") + (just ? " just" : "")}>
      <strong>{achieved ? "+35" : points + "/63"}</strong>
      <small>{achieved ? tr("달성!") : finished ? remaining + tr("점 부족") : remaining + tr("점 남음")}</small>
      <div className="bonus-track" role="progressbar" aria-label={tr("상단 보너스 진행도")} aria-valuemin={0} aria-valuemax={63} aria-valuenow={Math.min(63, points)}>
        <i style={{ width: Math.min(100, (points / 63) * 100) + "%" }} />
      </div>
    </div>
  );
}
export function CategoryIcon({ category }: { category: Category }) {
  const index = categories.indexOf(category);
  const patterns: Partial<Record<Category, number[]>> = {
    four: [4, 4, 4, 4],
    full: [2, 2, 3, 3, 3],
    small: [1, 2, 3, 4],
    large: [1, 2, 3, 4, 5],
    yacht: [6, 6, 6, 6, 6],
  };
  const values = index < 6 ? [index + 1] : patterns[category];
  return (
    <span
      className={`category-icon ${values && values.length > 1 ? "category-pattern" : ""}`}
      role="img"
      aria-label={
        values ? `${names[category]}: ${values.join(", ")}` : tr("초이스")
      }
    >
      {values ? (
        values.map((value, i) => (
          <DieIcon key={i} value={value} aria-hidden="true" />
        ))
      ) : (
        <Shapes size={17} aria-hidden="true" />
      )}
    </span>
  );
}
export function Scoreboard({
  state,
  labels = [tr("나"), "AI"],
  select,
  selected = null,
  onConfirm,
  onClear,
  previewCategory = null,
  selectPlayer = 0,
  round,
  tones,
  order,
}: {
  state: Game;
  labels?: [string, string];
  select?: (c: Category) => void;
  selected?: Category | null;
  onConfirm?: () => void;
  onClear?: () => void;
  previewCategory?: Category | null;
  selectPlayer?: 0 | 1;
  /** Shown in the title (PC: the separate round box above the board is gone). */
  round?: number;
  /** Seat colours (me red / opponent blue) for the column headers and score cells. */
  tones?: [PlayerTone, PlayerTone];
  /** Column order on screen (seat indices). Display only: seats, turns and records keep their indices.
   *  2-player games pass [me, opponent] so "나" is always the first column (NEXT-2 §3.3, D-363). */
  order?: [0 | 1, 0 | 1];
}) {
  const cols: (0 | 1)[] = order ?? [0, 1];
  // Five of a kind on the table: the current player's open yacht row lights up (nothing is recorded).
  const yachtReady = useYachtReady(state.dice, state.rolls, !state.done && state.cards[state.player]?.yacht === undefined);
  const rows = (c: Category) => (
    <Rows
      key={c}
      category={c}
      state={state}
      select={select}
      selected={selected}
      previewCategory={previewCategory}
      selectPlayer={selectPlayer}
      yachtReady={yachtReady}
      needsConfirmation={!!onConfirm}
      tones={tones}
      cols={cols}
    />
  );
  if (ScoreChart) return <Suspense fallback={null}><ScoreChart {...{ state, labels, select, selected, onConfirm, onClear, previewCategory, selectPlayer, round, cols }} /></Suspense>;
  return (
    <section className={"scoreboard panel" + (tones ? " toned" : "")} aria-label={tr("점수판")}>
      <div className="score-title">
        <h2>{tr("점수판")}</h2>
        {round !== undefined && (
          <span className="score-round" aria-label={tr("라운드 {p0} / 12", { p0: Math.min(12, round) })}>
            {state.done ? tr("경기 종료") : tr("{p0} / 12 라운드", { p0: Math.min(12, round) })}
          </span>
        )}
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col"><span className="score-head-full">{tr("카테고리")}</span><span className="score-head-half" aria-hidden="true">{tr("상단")}</span><CategoryGuide /></th>
            {cols.map((i) => (
              <th
                scope="col"
                key={i}
                className={(state.player === i && !state.done ? "current" : "") + (tones ? " tone-" + tones[i] : "")}
                aria-current={state.player === i && !state.done ? "true" : undefined}
              >
                <Tooltip text={labels[i]} describe={false}><span className="score-col-name">{labels[i]}</span></Tooltip>
                {state.player === i && !state.done && <span className="turn-badge">{tr("차례")}</span>}
              </th>
            ))}
          </tr>
        </thead>
        {/* Two row groups (upper + bonus, lower + total) so a short landscape screen can lay the sheet out
            in two halves side by side and show all 12 categories, the bonus and the total without
            scrolling (MOBILE-2, D-360). Everywhere else they stack and read as one table. */}
        <tbody className="score-upper">
          <tr className="section-row">
            <th colSpan={3}>
              {tr("상단")}
            </th>
          </tr>
          {categories.slice(0, 6).map((c) => rows(c))}
          <tr className="bonus-row">
            <th>
              <span className="category-cell">
                <span className="category-label">
                  <Star size={16} /> {tr("상단 보너스")} <small>+35</small>
                </span>
                <CategoryHelp topic="bonus" />
              </span>
            </th>
            {cols.map((i) => (<td key={i} className={(state.player===i&&!state.done?"current-score-cell":"")+(tones ? " tone-" + tones[i] : "")}><BonusProgress card={state.cards[i]}/></td>))}
          </tr>
        </tbody>
        <tbody className="score-lower">
          {/* The lower half's own column header, shown only when the halves sit side by side. */}
          <tr className="score-half-head" aria-hidden="true">
            <td>{tr("하단")}</td>
            {cols.map((i) => (
              <td key={i} className={(state.player === i && !state.done ? "current" : "") + (tones ? " tone-" + tones[i] : "")}>
                <span className="score-col-name">{labels[i]}</span>
              </td>
            ))}
          </tr>
          <tr className="section-row">
            <th colSpan={3}>
              {tr("하단")}
            </th>
          </tr>
          {categories.slice(6).map((c) => rows(c))}
          <tr className="total-row">
            <th>
              <Sigma size={17} /> {tr("총점")}
            </th>
            {cols.map((i) => (
              <td key={i} className={tones ? "tone-" + tones[i] : undefined}><ScoreTotal value={total(state.cards[i])} /></td>
            ))}
          </tr>
        </tbody>
      </table>
      {selected && select && onConfirm && state.player === selectPlayer && state.rolls > 0 && state.cards[selectPlayer][selected] === undefined && (
        <div className="score-confirm-bar" role="group" aria-label={tr("점수 기록 확인")}>
          <div className="score-confirm-info"><span>{tr("선택한 점수")}</span><strong>{names[selected]} · {score(state.dice.map((d) => d.value), selected)}{tr("점")}</strong></div>
          <div className="score-confirm-actions"><button type="button" className="score-confirm-cancel" onClick={onClear}>{tr("취소")}</button><button type="button" className="primary score-confirm-button" onClick={onConfirm}>{tr("점수 기록 확정")}</button></div>
        </div>
      )}
    </section>
  );
}
function Rows({
  category: c,
  state,
  select,
  selected,
  previewCategory,
  selectPlayer,
  yachtReady = false,
  needsConfirmation,
  tones,
  cols,
}: {
  category: Category;
  state: Game;
  select?: (c: Category) => void;
  selected?: Category | null;
  previewCategory?: Category | null;
  selectPlayer: 0 | 1;
  yachtReady?: boolean;
  needsConfirmation: boolean;
  tones?: [PlayerTone, PlayerTone];
  cols: (0 | 1)[];
}) {
  const tone = (i: number) => (tones ? " tone-" + tones[i] : "");
  return (
    <>
      <tr data-category={c} className={`${selected === c ? "score-row-selected " : ""}${previewCategory === c ? "score-row-ai-preview " : ""}${yachtReady && c === "yacht" ? "yacht-ready " : ""}`}>
        <th scope="row">
          <span className="category-cell">
          {select && state.player === selectPlayer && state.rolls > 0 && !state.done && state.cards[selectPlayer][c] === undefined ? (
            <button type="button" className="category-label score-category-select" aria-pressed={selected === c} onClick={() => select(c)}><CategoryIcon category={c} /><span>{names[c]}</span></button>
          ) : (
            <span className="category-label"><CategoryIcon category={c} /><span>{names[c]}</span></span>
          )}
          <CategoryHelp topic={c} />
          </span>
        </th>
        {cols.map((i) => {
          const card = state.cards[i];
          const can =
            Boolean(select) &&
            i === selectPlayer &&
            state.player === selectPlayer &&
            state.rolls > 0 &&
            !state.done &&
            card[c] === undefined;
          return (
            <td key={i} className={(state.player===i&&!state.done?"current-score-cell":"")+tone(i)}>
              {can ? (
                <button
                  className={"score-option" + (score(state.dice.map((d) => d.value), c) === 0 ? " is-zero" : "")}
                  aria-pressed={selected === c}
                  onClick={() => select?.(c)}
                  aria-label={tr("{p0} {p1}점 {p2}", { p0: names[c], p1: score(
                    state.dice.map((d) => d.value),
                    c,
                  ), p2: needsConfirmation ? tr("선택") : tr("기록") })}
                >
                  {score(
                    state.dice.map((d) => d.value),
                    c,
                  )}
                </button>
              ) : card[c] !== undefined ? (
                <span className="fixed-score" aria-label={tr("{p0}점 기록됨", { p0: card[c] })}>{card[c]}</span>
              ) : (
                <span className="empty-score">—</span>
              )}
            </td>
          );
        })}
      </tr>
    </>
  );
}
