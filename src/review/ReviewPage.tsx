import { PlayerTag } from "../play/Looks";
import { useEffect, useMemo, useRef, useState } from "react";
import { useBgmScene } from "../audio/useBgm";
import { ArrowLeft } from "lucide-react";
import { grades } from "./quality";
import { productReviewModel, reviewAlgorithmVersion, type ReviewMatch } from "./model";
import { reviewSummaries } from "./cache";
import type { ReviewAnalysisStatus, ReviewReport, ReviewTotals } from "./report";
import { useReviewAnalysis } from "./useAnalysis";
import type { ReviewSource } from "./sources";
import {
  goodGrades, gradeCounts, gradeOrder, metricHelp, mistakeGrades, seatInfo, signed, timeline, type Filter, type Grade, type SeatInfo,
} from "./view-model";
import { KeyMoments } from "./KeyMoments";
import { FlowPanel, SceneDistribution, SceneList, ScenePlayer, useScenePlayer, type Chart, type Mode } from "./ScenePlayer";
import "./review.css";

const fmt = (value: number) => value.toFixed(2);

export default function ReviewPage({ source, close, position }: { source: ReviewSource; close: () => void; position: { current: number } }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useBgmScene("review", 2);
  useEffect(() => {
    const previous = document.activeElement;
    const surface = dialog.current;
    surface?.showModal();
    return () => {
      surface?.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  return (
    <dialog ref={dialog} className="review-page" aria-labelledby="review-title" onCancel={(event) => { event.preventDefault(); close(); }}>
      <main className="review-content">
        <header className="review-heading">
          <button type="button" className="secondary" onClick={close}><ArrowLeft size={18} /> 돌아가기</button>
          <h1 id="review-title">게임 리뷰</h1>
        </header>
        {typeof source === "string" ? <p role="status">{source}</p> : <MatchAnalysis match={source} position={position} />}
      </main>
    </dialog>
  );
}

function AnalysisStatus({ status, fallback, cached, cancel, retry }: {
  status: ReviewAnalysisStatus; fallback: boolean; cached: boolean; cancel: () => void; retry: () => void;
}) {
  const running = status.state === "preparing" || status.state === "analyzing";
  const percent = status.state === "analyzing" && status.total ? Math.floor(100 * status.completed / status.total) : null;
  return <div className={"review-status state-" + status.state} aria-label="분석 상태">
    {running && <>
      <progress value={status.state === "analyzing" ? status.completed : undefined} max={status.total} aria-label="분석 진행률" />
      <span role="status">{status.state === "preparing" ? "분석 모델 준비 중" : `분석 중 ${status.completed}/${status.total} · ${percent}%`}</span>
      <button type="button" className="secondary" onClick={cancel}>분석 취소</button>
    </>}
    {status.state === "complete" && <span className="review-chip" role="status">{cached ? "저장된 분석" : "분석 완료"}</span>}
    {status.state === "failed" && <>
      <p role="alert">{status.message} <small>({status.completed}/{status.total}에서 중단)</small></p>
      <button type="button" className="secondary" onClick={retry}>분석 다시 시도</button>
    </>}
    {status.state === "cancelled" && <>
      <p role="status">분석을 취소했어요. <small>({status.completed}/{status.total})</small></p>
      <button type="button" className="secondary" onClick={retry}>분석 다시 시도</button>
    </>}
    {fallback && <p role="status" className="review-note">승리점수율 모델을 준비하지 못해 정확 종반만 평가해요.</p>}
  </div>;
}

function MatchAnalysis({ match, position }: { match: ReviewMatch; position: { current: number } }) {
  const { model: analysisModel, values, status, fallback, cached, cancel, retry } = useReviewAnalysis(match);
  const report = status.state === "complete" ? status.report : undefined;
  const seats = useMemo(() => seatInfo(match), [match]);
  const actions = useMemo(() => new Map(report?.players.flatMap(({ rounds }) =>
    rounds.flatMap(({ actions }) => actions.map((action) => [action.index, action] as const)))), [report]);
  const byIndex = useMemo(() => new Map(values?.map((row) => [row.index, row])), [values]);
  const rounds = useMemo(() => timeline(match, report), [match, report]);
  const solo = !!match.solo;
  const unit = solo ? "점" : "%p";
  const [mode, setMode] = useState<Mode>("simple");
  const player = useScenePlayer(match, position);
  const [filter, setFilter] = useState<Filter>("all");
  const [seatFilter, setSeatFilter] = useState<0 | 1 | "all">("all");
  const [focus, setFocus] = useState<0 | 1>(() => match.me ?? 0);
  const [chart, setChart] = useState<Chart>("value");
  const [localSummaries, setLocalSummaries] = useState<Awaited<ReturnType<typeof reviewSummaries>>>([]);
  useEffect(() => {
    if (match.device) void reviewSummaries().then(setLocalSummaries).catch(() => {});
  }, [match, values]);

  const statusBar = <AnalysisStatus status={status} fallback={fallback} cached={cached} cancel={cancel} retry={retry} />;
  if (!match.steps.length) return <>
    <Summary match={match} seats={seats} report={report} status={status} />
    {statusBar}
    <p>분석할 확정 행동이 없어요.</p>
  </>;

  const { selected, quiz } = player;
  const row = byIndex.get(selected);
  const detail = mode === "detail";
  const previous = localSummaries.filter((item) => item.model === analysisModel.version + ":" + reviewAlgorithmVersion &&
    JSON.stringify(item.players) === JSON.stringify(match.players)).sort((a, b) => a.at - b.at);
  const seatSwitch = !solo && <div className="review-seg" role="radiogroup" aria-label="기준 플레이어">
    {seats.map((seat) => <button key={seat.seat} type="button" role="radio" aria-checked={focus === seat.seat}
      className={"tone-" + seat.tone} onClick={() => setFocus(seat.seat)}><i className="review-dot" aria-hidden="true" />{seat.display}</button>)}
  </div>;
  const waiting = status.state === "preparing" || status.state === "analyzing" ? "분석이 끝나면 표시돼요." : "분석 결과가 없어요.";
  const shared = { match, seats, report, values, byIndex, actions, mode, waiting, state: player };
  const flow = <FlowPanel {...shared} chart={chart} setChart={setChart} focus={focus} seatSwitch={seatSwitch} />;
  const scene = <ScenePlayer {...shared} />;

  const modeSwitch = <div className="review-seg review-mode" role="radiogroup" aria-label="리뷰 보기">
    {([["simple", "간편 리뷰"], ["detail", "상세 분석"]] as const).map(([key, label]) =>
      <button key={key} type="button" role="radio" aria-checked={mode === key} onClick={() => { setMode(key); player.setQuiz(false); }}>{label}</button>)}
  </div>;

  // §5: key scenes sit right under the summary; a card opens that scene in the replay player below.
  const moments = <section className="review-moments" aria-label="주요 장면" data-review-anchor="moments">
    <header><h2>주요 장면</h2>{seatSwitch}</header>
    {report && values ? <KeyMoments match={match} report={report} values={values} seat={focus} unit={unit} open={(index) => player.open(index, "moment")} />
      : <p className="review-no-data">{waiting}</p>}
  </section>;

  return (
    <>
      <Summary match={match} seats={seats} report={report} status={status} />
      {statusBar}
      {modeSwitch}
      {!detail ? <>
        {moments}
        <div className="review-layout simple review-replay">
          <section className="review-flow" aria-label="경기 흐름" data-review-anchor="flow">
            <h2 className="review-section-title">경기 흐름</h2>
            {flow}
          </section>
          {scene}
        </div>
      </> : <>
        {report && <DetailTotals match={match} seats={seats} report={report} unit={unit} />}
        {moments}
        <div className="review-layout review-replay">
          {scene}
          <section className="review-summary" aria-label="경기 전체 분석" data-review-anchor="flow">
            <h2 className="review-section-title">턴별 상세 분석</h2>
            {flow}
            <SceneList match={match} seats={seats} report={report} rounds={rounds} state={player}
              filter={filter} setFilter={setFilter} seatFilter={seatFilter} setSeatFilter={setSeatFilter} />
          </section>
        </div>

        {!solo && <SceneDistribution match={match} seats={seats} byIndex={byIndex} state={player} />}

        <details className="review-legend-box">
          <summary>평가 기호</summary>
          <ul>{gradeOrder.map((symbol) => <li key={symbol}><span className={"review-grade " + grades[symbol].tone}>{symbol}</span>{grades[symbol].label}</li>)}</ul>
          <p>{solo ? "기준: 기대 최종점수(점)." : "기준: 승리점수율(승 1·무 0.5·패 0). 차이는 %p."} 운은 0~100점으로 바꾸지 않은 가치 차이예요.</p>
        </details>
        {previous.length >= 5 && <details>
          <summary>이 기기의 같은 대진 평균 가치 손실</summary>
          <ol>{previous.map((entry) => <li key={entry.key}>{new Date(entry.at).toLocaleDateString("ko-KR")} · {entry.meanLoss[focus] === null ? "기록 없음" : fmt(entry.meanLoss[focus]!) + unit}</li>)}</ol>
        </details>}
        {values && <details className="review-model">
          <summary>기술 정보 · 분석 엔진</summary>
          <p>{analysisModel.name} · {analysisModel.version} · {reviewAlgorithmVersion}</p>
          <p>{solo ? "DP Expert로 기대 최종점수를 계산해요." : analysisModel === productReviewModel ? "추정치는 이후 양측이 DP Expert 정책을 쓴다는 가정에 기반해요. 순차 대전에서 양측의 남은 칸이 1개 이하인 종반은 정확히 계산해요." : "지원되는 순차 대전 종반만 승리점수율을 계산해요."}</p>
          {!quiz && row?.preRollValue !== undefined && <p>첫 굴림 전 승리점수율 {fmt(row.preRollValue * 100)}%</p>}
          {!quiz && row?.actual.winOutcomes && <p>내 선택의 예상 승리 {fmt(row.actual.winOutcomes.win * 100)}% · 무승부 {fmt(row.actual.winOutcomes.tie * 100)}% · 패배 {fmt(row.actual.winOutcomes.loss * 100)}%</p>}
          {!quiz && row?.actual.winExpected !== undefined && <p>승리 우선으로 이번 굴림을 이어갔을 때 예상 최종점수 {fmt(row.actual.winExpected)}점</p>}
        </details>}
      </>}
    </>
  );
}

function Summary({ match, seats, report, status }: { match: ReviewMatch; seats: SeatInfo[]; report?: ReviewReport; status: ReviewAnalysisStatus }) {
  const draw = !match.solo && match.winners.length === 2;
  const outcome = match.solo ? "1인 플레이" : draw ? "무승부" : match.winners.length ? `${seats[match.winners[0]]?.display} 승리` : "경기 종료";
  const pending = status.state === "preparing" || status.state === "analyzing";
  const result = (seat: number) => match.solo ? undefined : draw ? "무승부" : match.winners.includes(seat as 0 | 1) ? "승리" : match.winners.length ? "패배" : undefined;
  return <section className={"review-match" + (match.solo ? " solo" : "")} aria-label="최종 결과">
    <p className="review-outcome">{outcome}</p>
    {seats.map((info) => <PlayerSummary key={info.seat} info={info} match={match} totals={report?.players[info.seat]?.totals}
      counts={report ? gradeCounts(report, info.seat) : undefined} pending={pending} result={result(info.seat)} />)}
    <p className="review-help">판단 정확도: {metricHelp.accuracy} 주사위 운: {metricHelp.luck(!!match.solo)}</p>
  </section>;
}

function PlayerSummary({ info, match, totals, counts, pending, result }: {
  info: SeatInfo; match: ReviewMatch; totals?: ReviewTotals; counts?: ReturnType<typeof gradeCounts>; pending: boolean; result?: string;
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
      <div>
        <dt>판단 정확도</dt>
        <dd>{!totals ? missing : totals.accuracy === null ? <span className="review-muted">미평가</span> : totals.accuracy.toFixed(1)}</dd>
      </div>
      <div>
        <dt>주사위 운</dt>
        <dd className={totals?.luck ? totals.luck > 0 ? "luck-plus" : "luck-minus" : undefined}>
          {!totals ? missing : totals.luck === null ? <span className="review-muted">미평가</span> : signed(totals.luck) + unit}</dd>
      </div>
    </dl>
    {counts && <p className="review-counts">좋은 판단 <b>{tally(goodGrades)}</b>회 · 아쉬운 판단 <b>{tally(mistakeGrades)}</b>회</p>}
  </div>;
}

/** 상세 분석: the per-player totals the simple view leaves out (same report values, same units). */
function DetailTotals({ match, seats, report, unit }: { match: ReviewMatch; seats: SeatInfo[]; report: ReviewReport; unit: string }) {
  return <section className="review-detail-totals" aria-label="상세 지표">
    <h2>상세 지표</h2>
    <div className="review-table-wrap"><table>
      <thead><tr><th scope="col">항목</th>{seats.map(({ seat, display, tone }) => <th scope="col" key={seat} className={"tone-" + tone}>
        <span className="review-dot" aria-hidden="true" />{display}</th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">판단 정확도</th>{seats.map(({ seat }) => {
          const t = report.players[seat]?.totals;
          return <td key={seat}>{!t || t.accuracy === null ? "미평가" : t.accuracy.toFixed(1)}
            {t && <small> 평가 {t.assessedActions}건{t.estimatedActions ? <> · <b className="review-flag estimate">추정</b> {t.estimatedActions}건</> : <> · <b className="review-flag exact">{match.solo ? "DP" : "정확"}</b></>}
              {t.unassessedActions > 0 && ` · 미평가 ${t.unassessedActions}`}</small>}</td>;
        })}</tr>
        <tr><th scope="row">누적 판단 손실</th>{seats.map(({ seat }) => {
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

