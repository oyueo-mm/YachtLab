import { PlayerTag } from "../../play/Looks";
import { grades } from "../quality";
import type { ReviewMatch } from "../model";
import type { ReviewAnalysisStatus, ReviewReport, ReviewTotals } from "../report";
import { TermHelp } from "../edu/TermHelp";
import { ReviewShareButton, shareFactsOf } from "../share/ReviewShare";
import { goodGrades, gradeCounts, gradeOrder, mistakeGrades, signed, type Grade, type SeatInfo } from "../view-model";
import { verdict } from "./verdict";
import "./summary.css";
import { tr } from "../../i18n/tm";

/**
 * REV-UI (REVIEW-2 §2·§3): match summary at the top of the review, the one-line verdict and the detailed per-player
 * totals. Values come from the review report only; nothing is re-estimated here.
 * Tutorial anchors (REV-EDU): `summary` on the section, `accuracy`/`luck` on the primary card's metric blocks
 * (1인: the only card; 대전: my card, or seat 0 when the viewer's seat is unknown). The primary card comes first.
 */
const fmt = (value: number) => value.toFixed(2);

/** Symmetric luck axis shared by every card of the match: at least ±20, rounded up to a step of 10/25/50. */
export function luckScale(values: readonly (number | null | undefined)[]) {
  const peak = Math.max(20, ...values.map((value) => Math.abs(value ?? 0)));
  const step = peak <= 50 ? 10 : peak <= 150 ? 25 : 50;
  return Math.ceil(peak / step) * step;
}

export function Summary({ match, seats, report, status }: { match: ReviewMatch; seats: SeatInfo[]; report?: ReviewReport; status: ReviewAnalysisStatus }) {
  const draw = !match.solo && match.winners.length === 2;
  const outcome = match.solo ? tr("1인 플레이") : draw ? tr("무승부") : match.winners.length ? tr("{display} 승리", { display: seats[match.winners[0]]?.display }) : tr("경기 종료");
  const pending = status.state === "preparing" || status.state === "analyzing";
  const result = (seat: number) => match.solo ? undefined : draw ? tr("무승부") : match.winners.includes(seat as 0 | 1) ? tr("승리") : match.winners.length ? tr("패배") : undefined;
  const primary = match.me ?? 0;
  const ordered = [...seats].sort((a, b) => Number(b.seat === primary) - Number(a.seat === primary));
  const scale = luckScale(seats.map(({ seat }) => report?.players[seat]?.totals.luck));
  return <section className={"review-match" + (match.solo ? " solo" : "")} aria-label={tr("최종 결과")} data-review-anchor="summary">
    <p className="review-outcome">{outcome}</p>
    {ordered.map((info) => <PlayerSummary key={info.seat} info={info} match={match} totals={report?.players[info.seat]?.totals}
      counts={report ? gradeCounts(report, info.seat) : undefined} pending={pending} result={result(info.seat)} primary={info.seat === primary} scale={scale} />)}
    {(match.solo || match.me !== undefined) && <div className="review-share-row"><ReviewShareButton facts={shareFactsOf(report?.players[primary]?.totals, !!match.solo)} /></div>}
  </section>;
}

/** §3 one-line verdict for my seat (or each seat when the viewer's seat is unknown, e.g. a local 1:1 on one device). */
export function Verdict({ match, seats, report }: { match: ReviewMatch; seats: SeatInfo[]; report?: ReviewReport }) {
  if (!report) return null;
  const shown = match.solo || match.me !== undefined ? seats.filter(({ seat }) => seat === (match.me ?? 0)) : seats;
  return <div className="review-verdict" role="note" aria-label={tr("한 줄 평가")} data-review-anchor="verdict">
    {shown.map((info) => {
      const { text, estimated } = verdict(match, report, info.seat);
      return <p key={info.seat} className={"tone-" + info.tone}>
        {shown.length > 1 && <b className="review-verdict-who"><i className="review-dot" aria-hidden="true" />{info.display}</b>}
        <span>{text}</span>{estimated && <small>{tr("AI 분석 추정 포함")}</small>}
      </p>;
    })}
  </div>;
}

export function AccuracyBar({ value }: { value: number }) {
  return <span className="review-meter accuracy" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></span>;
}

/** Diverging bar from the neutral point 0: gold to the right (유리), slate to the left (불리). */
export function LuckBar({ value, scale, unit }: { value: number; scale: number; unit: string }) {
  const share = Math.min(1, Math.abs(value) / scale) * 50;
  return <span className="review-meter luck" aria-hidden="true">
    <i className={value >= 0 ? "luck-plus" : "luck-minus"} style={value >= 0 ? { left: "50%", width: `${share}%` } : { right: "50%", width: `${share}%` }} />
    <b className="review-meter-zero" />
    <span className="review-meter-scale"><span>−{scale}</span><span>0</span><span>+{scale}{unit}</span></span>
  </span>;
}

function PlayerSummary({ info, match, totals, counts, pending, result, primary, scale }: {
  info: SeatInfo; match: ReviewMatch; totals?: ReviewTotals; counts?: ReturnType<typeof gradeCounts>; pending: boolean; result?: string;
  primary: boolean; scale: number;
}) {
  const missing = pending ? tr("분석 중") : "—";
  const unit = match.solo ? tr("점") : "%p";
  const tally = (grades: readonly Grade[]) => counts ? grades.reduce((sum, grade) => sum + counts[grade], 0) : 0;
  return <div className={"review-player tone-" + info.tone} data-tone={info.tone}>
    <div className="review-player-head">
      <div className="review-player-id">
        <PlayerTag name={info.display} look={match.looks?.[info.seat]} tone={info.tone} me={info.me} compact />
        <span className="review-role">{info.role}{info.me ? tr(" · 나") : ""}</span>
      </div>
      <div className="review-final-line">
        {result && <span className={"review-result " + (result === "승리" ? "win" : result === "패배" ? "loss" : "draw")}>{result}</span>}
        <strong className="review-final" aria-label={tr("최종 점수 {p0}점", { p0: match.scores[info.seat] })}>{match.scores[info.seat]}<small>{tr("점")}</small></strong>
      </div>
    </div>
    <dl className="review-metrics">
      <div className="review-metric" data-review-anchor={primary ? "accuracy" : undefined}>
        <dt>{tr("판단 정확도")} <TermHelp term="accuracy" solo={!!match.solo} /></dt>
        <dd>{!totals ? missing : totals.accuracy === null ? <span className="review-muted">{tr("미평가")}</span> : <>{totals.accuracy.toFixed(1)}<small>/100</small></>}</dd>
        {totals?.accuracy != null && <AccuracyBar value={totals.accuracy} />}
      </div>
      <div className="review-metric" data-review-anchor={primary ? "luck" : undefined}>
        <dt>{tr("주사위 운")} <TermHelp term="luck" solo={!!match.solo} /></dt>
        <dd className={totals?.luck ? totals.luck > 0 ? "luck-plus" : "luck-minus" : undefined}>
          {!totals ? missing : totals.luck === null ? <span className="review-muted">{tr("미평가")}</span> : signed(totals.luck) + unit}</dd>
        {totals?.luck != null && <LuckBar value={totals.luck} scale={scale} unit={unit} />}
      </div>
    </dl>
    {counts && <p className="review-counts"><span>{tr("좋은 판단")} <b>{tally(goodGrades)}</b>{tr("회")}</span><span>{tr("아쉬운 판단")} <b>{tally(mistakeGrades)}</b>{tr("회")}</span></p>}
  </div>;
}

/** 상세 분석: the per-player totals the simple view leaves out (same report values, same units). */
export function DetailTotals({ match, seats, report, unit }: { match: ReviewMatch; seats: SeatInfo[]; report: ReviewReport; unit: string }) {
  return <section className="review-detail-totals" aria-label={tr("상세 지표")}>
    <h2>{tr("상세 지표")}</h2>
    <div className="review-table-wrap"><table>
      <thead><tr><th scope="col">{tr("항목")}</th>{seats.map(({ seat, display, tone }) => <th scope="col" key={seat} className={"tone-" + tone}>
        <span className="review-dot" aria-hidden="true" />{display}</th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">{tr("판단 정확도")} <TermHelp term="accuracy" solo={!!match.solo} /></th>{seats.map(({ seat }) => {
          const t = report.players[seat]?.totals;
          return <td key={seat}>{!t || t.accuracy === null ? tr("미평가") : t.accuracy.toFixed(1)}
            {t && <small> {tr("평가")} {t.assessedActions}{tr("건")}{t.estimatedActions ? <> · <b className="review-flag estimate">{tr("추정")}</b> {t.estimatedActions}{tr("건")}</> : <> · <b className="review-flag exact">{match.solo ? "DP" : tr("정확")}</b></>}
              {t.unassessedActions > 0 && tr(" · 미평가 {unassessedActions}", { unassessedActions: t.unassessedActions })}</small>}</td>;
        })}</tr>
        <tr><th scope="row">{tr("누적 판단 손실")} <TermHelp term="loss" solo={!!match.solo} /></th>{seats.map(({ seat }) => {
          const loss = report.players[seat]?.totals.loss ?? null;
          return <td key={seat}>{loss === null ? tr("미평가") : (loss <= 1e-8 ? "0" : "−" + fmt(loss)) + unit}</td>;
        })}</tr>
        {(["luck", "firstLuck", "rerollLuck"] as const).map((key) => <tr key={key}>
          <th scope="row">{{ luck: tr("주사위 운 합계"), firstLuck: tr("첫 굴림 운"), rerollLuck: tr("재굴림 운") }[key]}</th>
          {seats.map(({ seat }) => {
            const t = report.players[seat]?.totals;
            const v = t?.[key] ?? null;
            return <td key={seat}>{v === null ? "—" : signed(v) + unit}{key === "luck" && t && t.estimatedRolls > 0 && <small> <b className="review-flag estimate">{tr("추정")}</b> {t.estimatedRolls}/{t.assessedRolls}</small>}</td>;
          })}
        </tr>)}
        <tr><th scope="row">{tr("평가 기호")}</th>{seats.map(({ seat, display }) => {
          const counts = gradeCounts(report, seat);
          return <td key={seat}><ul className="review-grade-counts" aria-label={tr("{display} 평가 기호 분포", { display })}>
            {gradeOrder.filter((symbol) => counts[symbol] > 0).map((symbol) => <li key={symbol}>
              <span className={"review-grade " + grades[symbol].tone} title={grades[symbol].label}>{symbol}</span>{counts[symbol]}</li>)}
          </ul></td>;
        })}</tr>
      </tbody>
    </table></div>
  </section>;
}

