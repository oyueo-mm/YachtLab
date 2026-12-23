import { useMemo } from "react";
import { DieIcon } from "../../Dice";
import type { Assessment, ReviewMatch } from "../../review/model";
import type { ReviewReport } from "../../review/report";
import { grades } from "../../review/quality";
import { choiceLabel, decisionText, rollText, signed, winSeries, type SeatInfo } from "../../review/view-model";
import { t } from "../../i18n";
import { tr } from "../../i18n/tm";

const W = 1000, H = 400;

/**
 * Review, candidate C: the whole match is one tide. Red above the middle line is my chance to win, blue below it is theirs. A finger on the
 * tide moves through the match, and the move under it (dice, what was kept, what was better) stands right below, always in the same place.
 */
export default function ReviewC({ match, seats, report, values, selected, move }: { match: ReviewMatch; seats: SeatInfo[]; report: ReviewReport; values: readonly Assessment[]; selected: number; move: (index: number) => void }) {
  const me = match.me ?? 0, last = Math.max(1, match.steps.length - 1);
  const tide = useMemo(() => winSeries(match, values, me), [match, values, me]);
  const actions = useMemo(() => new Map(report.players.flatMap((p) => p.rounds.flatMap((r) => r.actions.map((a) => [a.index, a] as const)))), [report]);
  const x = (i: number) => (i / last) * W, y = (v: number) => H - (v / 100) * H;
  const line = [`M0 ${H / 2}`, ...tide.map((p) => `L${x(p.x).toFixed(1)} ${y(p.value).toFixed(1)}`), `L${W} ${H / 2}`].join(" ") + "Z";
  const { before, action } = match.steps[selected];
  const now = actions.get(selected), judged = now?.evaluation.state === "assessed" ? now.evaluation : null;
  const same = !!judged && choiceLabel(judged.recommended, before) === choiceLabel(action, before);
  const at = [...tide].reverse().find((p) => p.x <= selected)?.value ?? 50;
  const kept = new Set(action.type === "score" ? before.dice.map((d) => d.id) : action.ids);
  const starts = Array.from({ length: 12 }, (_, r) => match.steps.findIndex((s) => s.before.round === match.steps[0].before.round + r)).filter((i) => i >= 0);
  const turns = report.players.flatMap((p) => p.highlights.mistakes.map((m) => ({ index: m.index, seat: p.seat, loss: m.loss })));
  return (
    <div className="review-c">
      <div className="rc-duel">
        {seats.map((s) => { const sum = report.players[s.seat].totals; return (
          <div key={s.seat} className={s.seat === me ? "me" : "opp"}><b>{s.display}</b><strong>{match.scores[s.seat]}</strong><span>{t("review.accuracy")} {sum.accuracy?.toFixed(1) ?? "—"}</span><span>{t("review.luck")} {sum.luck === null ? "—" : signed(sum.luck, 1) + "%p"}</span></div>
        ); })}
      </div>
      <div className="rc-tide">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs><clipPath id="rc-up"><rect width={W} height={H / 2} /></clipPath><clipPath id="rc-down"><rect y={H / 2} width={W} height={H / 2} /></clipPath></defs>
          {starts.map((i, n) => n % 2 === 1 && <rect key={i} className="rc-round" x={x(i)} width={(starts[n + 1] === undefined ? W : x(starts[n + 1])) - x(i)} height={H} />)}
          <path d={line} className="up" clipPath="url(#rc-up)" /><path d={line} className="down" clipPath="url(#rc-down)" />
          <line x1="0" x2={W} y1={H / 2} y2={H / 2} /><line className="rc-now" x1={x(selected)} x2={x(selected)} y1="0" y2={H} />
        </svg>
        <output style={{ left: `${(selected / last) * 100}%` }} data-side={selected / last > 0.8 ? "left" : undefined}>{Math.round(at)}%</output>
        {turns.map((m) => <i key={m.index} className={m.seat === me ? "me" : "opp"} style={{ left: `${(m.index / last) * 100}%` }} title={`-${m.loss.toFixed(1)}%p`} />)}
        <input type="range" min={0} max={last} value={selected} onChange={(e) => move(Number(e.target.value))} aria-label={tr("경기 흐름")} aria-valuetext={`${before.round} ${tr("라운드")} ${Math.round(at)}%`} />
      </div>
      <nav className="rc-rounds" aria-label={tr("라운드")}>{starts.map((i, n) => <button key={i} type="button" aria-pressed={before.round === match.steps[i].before.round} onClick={() => move(i)}>{n + 1}</button>)}</nav>
      <article className={"rc-move " + (before.player === me ? "me" : "opp")} aria-live="polite">
        <header><b>{seats[before.player]?.display}</b><span>{before.rolls}/3</span>{judged && <em className={grades[judged.grade].tone}>{judged.grade} {grades[judged.grade].label}</em>}</header>
        <div className="rc-dice">{before.dice.map((d) => <DieIcon key={d.id} value={d.value} className={kept.has(d.id) ? "kept" : ""} />)}</div>
        <dl>
          <div><dt>{tr("실제 선택")}</dt><dd>{choiceLabel(action, before)}</dd></div>
          {judged && !same && <div className="better"><dt>{tr("추천")}</dt><dd>{choiceLabel(judged.recommended, before)}</dd></div>}
        </dl>
        <p>{decisionText(now?.evaluation, false, same)} {now?.rolls.map(rollText).join(" ")}</p>
      </article>
    </div>
  );
}
