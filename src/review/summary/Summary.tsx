import { PlayerTag } from "../../play/Looks";
import { grades } from "../quality";
import type { ReviewMatch } from "../model";
import type { ReviewAnalysisStatus, ReviewReport, ReviewTotals } from "../report";
import { TermHelp } from "../edu/TermHelp";
import { goodGrades, gradeCounts, gradeOrder, metricHelp, mistakeGrades, signed, type Grade, type SeatInfo } from "../view-model";

/**
 * REV-UI (REVIEW-2 §2): match summary at the top of the review and the detailed per-player totals.
 * Values come from the review report only; nothing is re-estimated here.
 * Tutorial anchors (REV-EDU): `summary` on the section, `accuracy`/`luck` on the primary card's metric blocks
 * (1인: the only card; 대전: my card, or seat 0 when the viewer's seat is unknown).
 */
const fmt = (value: number) => value.toFixed(2);

export function Summary({ match, seats, report, status }: { match: ReviewMatch; seats: SeatInfo[]; report?: ReviewReport; status: ReviewAnalysisStatus }) {
  const draw = !match.solo && match.winners.length === 2;
  const outcome = match.solo ? "1인 플레이" : draw ? "무승부" : match.winners.length ? `${seats[match.winners[0]]?.display} 승리` : "경기 종료";
  const pending = status.state === "preparing" || status.state === "analyzing";
  const result = (seat: number) => match.solo ? undefined : draw ? "무승부" : match.winners.includes(seat as 0 | 1) ? "승리" : match.winners.length ? "패배" : undefined;
  const primary = match.me ?? 0;
  return <section className={"review-match" + (match.solo ? " solo" : "")} aria-label="최종 결과" data-review-anchor="summary">
    <p className="review-outcome">{outcome}</p>
    {seats.map((info) => <PlayerSummary key={info.seat} info={info} match={match} totals={report?.players[info.seat]?.totals}
      counts={report ? gradeCounts(report, info.seat) : undefined} pending={pending} result={result(info.seat)} primary={info.seat === primary} />)}
    <p className="review-help">판단 정확도: {metricHelp.accuracy} 주사위 운: {metricHelp.luck(!!match.solo)}</p>
  </section>;
}

function PlayerSummary({ info, match, totals, counts, pending, result, primary }: {
  info: SeatInfo; match: ReviewMatch; totals?: ReviewTotals; counts?: ReturnType<typeof gradeCounts>; pending: boolean; result?: string; primary: boolean;
}) {
  const missing = pending ? "분석 중" : "—";
  const unit = match.solo ? "점" : "%p";
  const tally = (grades: readonly Grade[]) => counts ? grades.reduce((sum, grade) => sum + counts[grade], 0) : 0;
  return <div className={"review-player tone-" + info.tone} data-tone={info.tone}>
    <div className="review-player-id">
      <PlayerTag name={info.display} look={match.looks?.[info.seat]} tone={info.tone} me={info.me} compact />
      <span className="review-role">{info.role}{info.me ? " · 나" : ""}</span>
    </div>
    <div className="review-final-line">
      {result && <span className={"review-result " + (result === "승리" ? "win" : result === "패배" ? "loss" : "draw")}>{result}</span>}
      <strong className="review-final">{match.scores[info.seat]}<small>점</small></strong>
    </div>
    <dl className="review-metrics">
      <div data-review-anchor={primary ? "accuracy" : undefined}>
        <dt>판단 정확도 <TermHelp term="accuracy" solo={!!match.solo} /></dt>
        <dd>{!totals ? missing : totals.accuracy === null ? <span className="review-muted">미평가</span> : totals.accuracy.toFixed(1)}</dd>
      </div>
      <div data-review-anchor={primary ? "luck" : undefined}>
        <dt>주사위 운 <TermHelp term="luck" solo={!!match.solo} /></dt>
        <dd className={totals?.luck ? totals.luck > 0 ? "luck-plus" : "luck-minus" : undefined}>
          {!totals ? missing : totals.luck === null ? <span className="review-muted">미평가</span> : signed(totals.luck) + unit}</dd>
      </div>
    </dl>
    {counts && <p className="review-counts">좋은 판단 <b>{tally(goodGrades)}</b>회 · 아쉬운 판단 <b>{tally(mistakeGrades)}</b>회</p>}
  </div>;
}

/** 상세 분석: the per-player totals the simple view leaves out (same report values, same units). */
export function DetailTotals({ match, seats, report, unit }: { match: ReviewMatch; seats: SeatInfo[]; report: ReviewReport; unit: string }) {
  return <section className="review-detail-totals" aria-label="상세 지표">
    <h2>상세 지표</h2>
    <div className="review-table-wrap"><table>
      <thead><tr><th scope="col">항목</th>{seats.map(({ seat, display, tone }) => <th scope="col" key={seat} className={"tone-" + tone}>
        <span className="review-dot" aria-hidden="true" />{display}</th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">판단 정확도 <TermHelp term="accuracy" solo={!!match.solo} /></th>{seats.map(({ seat }) => {
          const t = report.players[seat]?.totals;
          return <td key={seat}>{!t || t.accuracy === null ? "미평가" : t.accuracy.toFixed(1)}
            {t && <small> 평가 {t.assessedActions}건{t.estimatedActions ? <> · <b className="review-flag estimate">추정</b> {t.estimatedActions}건</> : <> · <b className="review-flag exact">{match.solo ? "DP" : "정확"}</b></>}
              {t.unassessedActions > 0 && ` · 미평가 ${t.unassessedActions}`}</small>}</td>;
        })}</tr>
        <tr><th scope="row">누적 판단 손실 <TermHelp term="loss" solo={!!match.solo} /></th>{seats.map(({ seat }) => {
          const loss = report.players[seat]?.totals.loss ?? null;
          return <td key={seat}>{loss === null ? "미평가" : (loss <= 1e-8 ? "0" : "−" + fmt(loss)) + unit}</td>;
        })}</tr>
        {(["luck", "firstLuck", "rerollLuck"] as const).map((key) => <tr key={key}>
          <th scope="row">{{ luck: "주사위 운 합계", firstLuck: "첫 굴림 운", rerollLuck: "재굴림 운" }[key]}</th>
          {seats.map(({ seat }) => {
            const t = report.players[seat]?.totals;
            const v = t?.[key] ?? null;
            return <td key={seat}>{v === null ? "—" : signed(v) + unit}{key === "luck" && t && t.estimatedRolls > 0 && <small> <b className="review-flag estimate">추정</b> {t.estimatedRolls}/{t.assessedRolls}</small>}</td>;
          })}
        </tr>)}
        <tr><th scope="row">평가 기호</th>{seats.map(({ seat, display }) => {
          const counts = gradeCounts(report, seat);
          return <td key={seat}><ul className="review-grade-counts" aria-label={`${display} 평가 기호 분포`}>
            {gradeOrder.filter((symbol) => counts[symbol] > 0).map((symbol) => <li key={symbol}>
              <span className={"review-grade " + grades[symbol].tone} title={grades[symbol].label}>{symbol}</span>{counts[symbol]}</li>)}
          </ul></td>;
        })}</tr>
      </tbody>
    </table></div>
  </section>;
}

