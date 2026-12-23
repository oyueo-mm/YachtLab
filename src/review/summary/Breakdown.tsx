import type { Assessment, ReviewMatch } from "../model";
import type { ReviewReport } from "../report";
import { signed, type SeatInfo } from "../view-model";
import { resultBreakdown, type BreakdownStep, type Contribution } from "./breakdown";
import { tr } from "../../i18n/tm";
import { live } from "../../i18n/live";


/**
 * REV-VIZ (REVIEW-2 §4). 1인: horizontal waterfall (start → loss → luck → final score). 대전: contribution bars around
 * 0 between the start and the result (contract §2.2: intermediate sums leave 0~100, so no fixed 0~100 waterfall).
 * Rows rather than columns so labels stay readable from 320px phones to PC.
 */
const unavailableText = live(() => ({
  unfinished: tr("끝까지 진행되지 않은 경기라 결과 분해를 표시하지 않아요."),
  "no-start": tr("첫 굴림 전 값이 없어 결과 분해를 표시하지 않아요."),
  "no-analysis": tr("분석된 장면이 없어 결과 분해를 표시하지 않아요."),
  fallback: tr("이 경기는 승리점수율 분석을 끝내지 못해 결과 분해를 보여드릴 수 없어요."),
} as const));

const rowHelp: Partial<Record<Contribution["key"], string>> = live(() => ({
  modelGap: tr("AI 분석 모델이 차례가 바뀔 때 상황을 조금 다르게 평가해 생긴 차이예요."),
  outside: tr("상대의 기록과 판단, 동시 진행 중 상대의 행동, 모델 차이가 함께 들어 있어요."),
  forfeit: tr("마지막으로 분석한 장면 뒤 기권으로 결과가 정해졌어요."),
  automatic: tr("시간 초과로 자동 기록된 장면은 평가하지 않지만 가치 변화는 실제로 있어요."),
  oppAutomatic: tr("상대가 시간 초과로 자동 기록해 생긴 가치 변화예요."),
  unexplained: tr("분석 값이 없는 장면의 변화예요."),
}));

export function Breakdown({ match, report, values, seats, focus, setFocus }: {
  match: ReviewMatch; report?: ReviewReport; values?: readonly Assessment[]; seats: SeatInfo[]; focus: 0 | 1; setFocus: (seat: 0 | 1) => void;
}) {
  const solo = !!match.solo;
  const seat = solo ? 0 : focus;
  const view = report ? resultBreakdown(match, report, seat, values ?? []) : undefined;
  return <section className="review-breakdown" aria-label={tr("경기 결과 분해")} data-review-anchor="breakdown">
    <header>
      <h2>{tr("경기 결과 분해")}</h2>
      {!solo && <div className="review-seg" role="radiogroup" aria-label={tr("결과 분해 기준 플레이어")}>
        {seats.map((info) => <button key={info.seat} type="button" role="radio" aria-checked={seat === info.seat}
          className={"tone-" + info.tone} onClick={() => setFocus(info.seat)}><i className="review-dot" aria-hidden="true" />{info.display}</button>)}
      </div>}
    </header>
    {!view ? <p className="review-no-data">{tr("분석이 끝나면 표시돼요.")}</p>
      : view.state === "unavailable" ? <p className="review-muted">{unavailableText[view.reason]}</p>
      : view.kind === "solo" ? <>
        <p className="review-note">{tr("경기 시작 때 기대한 최종 점수에서 판단 손실과 주사위 운을 거쳐 최종 점수가 돼요.")}</p>
        <Waterfall steps={view.steps} />
        {view.steps.some(({ key }) => key === "other") && <p className="review-note">{tr("분석 값이 없는 장면의 변화")} {signed(view.residual)}{tr("점은 따로 표시했어요.")}</p>}
        {roundingGap(view.steps) && <p className="review-note">{tr("반올림 때문에 합이 조금 다를 수 있어요.")}</p>}
      </> : <>
        <p className="review-note">{tr("승리점수율(승리 1·무승부 0.5) 기준이에요. 시작에서 각 항목을 더하면 결과가 돼요. 상대 항목은 내 쪽에서 본 값이라 상대의 손실은 +, 상대의 행운은 −로 나타나요.")}</p>
        <p className="review-duel-ends">
          <span>{view.simultaneous ? tr("내 첫 차례") : tr("경기 시작")} <b>{view.start.toFixed(1)}%</b></span>
          <span aria-hidden="true">→</span>
          <span>{tr("결과")} <b>{view.end}%</b> <small>({view.outcome})</small></span>
        </p>
        <Contributions rows={view.rows} />
        {view.rows.filter(({ key }) => rowHelp[key]).map(({ key, label }) => <p key={key} className="review-note"><b>{label}</b>: {rowHelp[key]}</p>)}
        {view.estimated && <p className="review-note">{tr("중반 값은 AI 분석 모델의 추정이라 실제와 차이가 있을 수 있어요.")}</p>}
      </>}
  </section>;
}

/** Display values are rounded to 2 decimals; say so when the shown deltas do not add up to the shown final. */
function roundingGap(steps: BreakdownStep[]) {
  const shown = (value: number) => Number(value.toFixed(2));
  const total = steps.filter(({ kind }) => kind === "delta").reduce((sum, { value }) => sum + shown(value), shown(steps[0].value));
  return Math.abs(total - shown(steps[steps.length - 1].value)) > 0.001;
}

function Waterfall({ steps }: { steps: BreakdownStep[] }) {
  const levels = steps.flatMap(({ from, to }) => [from, to]);
  const lo = Math.min(0, ...levels), hi = Math.max(0, ...levels);
  const span = hi - lo || 1;
  const at = (value: number) => (value - lo) / span * 100;
  return <ol className="review-waterfall" aria-label={tr("결과 분해 단계")}>
    {steps.map((step) => {
      const left = at(Math.min(step.from, step.to)), width = Math.max(0.6, Math.abs(at(step.to) - at(step.from)));
      const tone = step.kind === "total" ? "total" : step.key === "other" ? "other" : step.key === "loss" ? "loss" : step.value >= 0 ? "luck-plus" : "luck-minus";
      const text = step.kind === "total" ? tr("{p0}점", { p0: step.value.toFixed(2) }) : tr("{p0}점", { p0: signed(step.value) });
      return <li key={step.key} className={"review-wf-row " + tone}>
        <span className="review-wf-label">{step.label}</span>
        <span className="review-wf-track" aria-hidden="true">
          {lo < 0 && <b className="review-wf-zero" style={{ left: `${at(0)}%` }} />}
          <i style={{ left: `${left}%`, width: `${width}%` }} />
        </span>
        <strong className="review-wf-value">{text}</strong>
      </li>;
    })}
  </ol>;
}

function Contributions({ rows }: { rows: Contribution[] }) {
  const peak = Math.max(1, ...rows.map(({ value }) => Math.abs(value)));
  return <ol className="review-waterfall contributions" aria-label={tr("결과 분해 항목")}>
    {rows.map((row) => {
      const share = Math.max(0.6, Math.abs(row.value) / peak * 50);
      const tone = row.group === "other" ? "other" : row.key === "loss" || row.key === "automatic" || row.key === "oppLoss" ? "loss" : row.value >= 0 ? "luck-plus" : "luck-minus";
      return <li key={row.key} className={`review-wf-row ${tone} group-${row.group}`}>
        <span className="review-wf-label">{row.label}</span>
        <span className="review-wf-track" aria-hidden="true">
          <b className="review-wf-zero" style={{ left: "50%" }} />
          <i style={row.value >= 0 ? { left: "50%", width: `${share}%` } : { left: `${50 - share}%`, width: `${share}%` }} />
        </span>
        <strong className="review-wf-value">{signed(row.value)}%p</strong>
      </li>;
    })}
  </ol>;
}
