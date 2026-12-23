import { reportMission } from "../economy/onboarding/report";
import { localeTag } from "../i18n/locale";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useBgmScene } from "../audio/useBgm";
import { ArrowLeft } from "lucide-react";
import { grades } from "./quality";
import { productReviewModel, reviewAlgorithmVersion, type ReviewMatch } from "./model";
import { reviewSummaries } from "./cache";
import type { ReviewAnalysisStatus } from "./report";
import { useReviewAnalysis } from "./useAnalysis";
import type { ReviewSource } from "./sources";
import { gradeOrder, seatInfo, timeline, type Filter } from "./view-model";
import { ReviewContext, type ReviewMode, type ReviewState } from "./review-context";
import { ReviewLayout } from "./ReviewLayout";
import { DetailTotals, Summary, Verdict } from "./summary/Summary";
import { KeyMoments } from "./KeyMoments";
import { FlowPanel, SceneDistribution, SceneList, ScenePlayer, useScenePlayer, type Chart } from "./ScenePlayer";
import { useReviewTour } from "./edu/ReviewTour";
import { TermHelp } from "./edu/TermHelp";
import { Breakdown } from "./summary/Breakdown";
import { designOn } from "../design/variant";
import "./review.css";
import { tr } from "../i18n/tm";

/** DESIGN-REVIEW-1: review of candidate C, only on a comparison page of the admin lab. */
const ReviewC = designOn("c-review") ? lazy(() => import("../design/c/ReviewC")) : null;

const fmt = (value: number) => value.toFixed(2);


export default function ReviewPage({ source, close, position }: { source: ReviewSource; close: () => void; position: { current: number } }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useBgmScene("review", 2);
  useEffect(() => reportMission("review"), []); // ONBOARDING-1 (once per account, signed in only)
  useEffect(() => {
    const previous = document.activeElement;
    const surface = dialog.current;
    surface?.showModal();
    // D-326: the review is a full-screen dialog with its own scroll. The page underneath stops scrolling while it is
    // open, so a desktop never shows two scrollbars and a phone's swipe never scrolls the page behind the review.
    const root = document.documentElement;
    root.classList.add("review-open");
    return () => {
      root.classList.remove("review-open");
      surface?.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  return (
    <dialog ref={dialog} className="review-page" aria-labelledby="review-title" onCancel={(event) => { event.preventDefault(); close(); }}>
      <main className="review-content">
        <header className="review-heading">
          <button type="button" className="secondary" onClick={close}><ArrowLeft size={18} /> {tr("돌아가기")}</button>
          <h1 id="review-title">{tr("게임 리뷰")}</h1>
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
  return <div className={"review-status state-" + status.state} aria-label={tr("분석 상태")}>
    {running && <>
      <progress value={status.state === "analyzing" ? status.completed : undefined} max={status.total} aria-label={tr("분석 진행률")} />
      <span role="status">{status.state === "preparing" ? tr("분석 모델 준비 중") : tr("분석 중 {completed}/{total} · {percent}%", { completed: status.completed, total: status.total, percent })}</span>
      <button type="button" className="secondary" onClick={cancel}>{tr("분석 취소")}</button>
    </>}
    {status.state === "complete" && <span className="review-chip" role="status">{cached ? tr("저장된 분석") : tr("분석 완료")}</span>}
    {status.state === "failed" && <>
      <p role="alert">{status.message} <small>({status.completed}/{status.total}{tr("에서 중단)")}</small></p>
      <button type="button" className="secondary" onClick={retry}>{tr("분석 다시 시도")}</button>
    </>}
    {status.state === "cancelled" && <>
      <p role="status">{tr("분석을 취소했어요.")} <small>({status.completed}/{status.total})</small></p>
      <button type="button" className="secondary" onClick={retry}>{tr("분석 다시 시도")}</button>
    </>}
    {fallback && <p role="status" className="review-note">{tr("승리점수율 모델을 준비하지 못해 정확 종반만 평가해요.")}</p>}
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
  const unit = solo ? tr("점") : "%p";
  const [mode, setMode] = useState<ReviewMode>("simple");
  // REV-SCENE: one selection/playback state drives the chart, key scenes, scene list and scoreboard.
  const player = useScenePlayer(match, position);
  const [filter, setFilter] = useState<Filter>("all");
  const [seatFilter, setSeatFilter] = useState<0 | 1 | "all">("all");
  const [focus, setFocus] = useState<0 | 1>(() => match.me ?? 0);
  const [chart, setChart] = useState<Chart>("value");
  const [localSummaries, setLocalSummaries] = useState<Awaited<ReturnType<typeof reviewSummaries>>>([]);
  useEffect(() => {
    if (match.device) void reviewSummaries().then(setLocalSummaries).catch(() => {});
  }, [match, values]);

  const switchMode = (next: ReviewMode) => { setMode(next); player.setQuiz(false); };
  // REVIEW-2 §9 (REV-EDU): first-review tutorial and the 사용법 button. Starting it shows 간편 리뷰 and stops auto play.
  const tour = useReviewTour({
    kind: solo ? "solo" : "match", ready: status.state === "complete", selected: player.selected,
    onStart: () => { switchMode("simple"); if (player.playing) player.togglePlay(); },
  });
  const statusBar = <AnalysisStatus status={status} fallback={fallback} cached={cached} cancel={cancel} retry={retry} />;
  if (!match.steps.length) return <>
    <Summary match={match} seats={seats} report={report} status={status} />
    {statusBar}
    <p>{tr("분석할 확정 행동이 없어요.")}</p>
  </>;

  if (ReviewC && !solo) return report && values ? <Suspense fallback={null}><ReviewC match={match} seats={seats} report={report} values={values} selected={player.selected} move={player.move} /></Suspense> : statusBar;

  const { selected, quiz } = player;
  const row = byIndex.get(selected);
  const detail = mode === "detail";
  const previous = localSummaries.filter((item) => item.model === analysisModel.version + ":" + reviewAlgorithmVersion &&
    JSON.stringify(item.players) === JSON.stringify(match.players)).sort((a, b) => a.at - b.at);
  const seatSwitch = !solo && <div className="review-seg" role="radiogroup" aria-label={tr("기준 플레이어")}>
    {seats.map((seat) => <button key={seat.seat} type="button" role="radio" aria-checked={focus === seat.seat}
      className={"tone-" + seat.tone} onClick={() => setFocus(seat.seat)}><i className="review-dot" aria-hidden="true" />{seat.display}</button>)}
  </div>;
  const waiting = status.state === "preparing" || status.state === "analyzing" ? tr("분석이 끝나면 표시돼요.") : tr("분석 결과가 없어요.");
  const shared = { match, seats, report, values, byIndex, actions, mode, waiting, state: player };
  const charts = <FlowPanel {...shared} chart={chart} setChart={setChart} focus={focus} seatSwitch={seatSwitch} />;

  const modeSwitch = <div className="review-seg review-mode" role="radiogroup" aria-label={tr("리뷰 보기")}>
    {([["simple", tr("간편 리뷰")], ["detail", tr("상세 분석")]] as const).map(([key, label]) =>
      <button key={key} type="button" role="radio" aria-checked={mode === key} onClick={() => switchMode(key)}>{label}</button>)}
  </div>;

  const flowPanel = !detail ? <section className="review-flow" aria-label={tr("경기 흐름")}>
    <h2 className="review-section-title">{tr("경기 흐름")}</h2>
    {charts}
  </section> : <section className="review-summary" aria-label={tr("경기 전체 분석")}>
    <h2 className="review-section-title">{tr("턴별 상세 분석")}</h2>
    {charts}
    <SceneList match={match} seats={seats} report={report} rounds={rounds} state={player}
      filter={filter} setFilter={setFilter} seatFilter={seatFilter} setSeatFilter={setSeatFilter} />
  </section>;

  // §5: key scenes right under the summary in both views; a card opens that scene in the replay player.
  const momentsPanel = <section className="review-moments" aria-label={tr("주요 장면")}>
    <header><h2>{tr("주요 장면")}</h2>{seatSwitch}</header>
    {report && values ? <KeyMoments match={match} report={report} values={values} seat={focus} unit={unit} open={(index) => player.open(index, "moment")} />
      : <p className="review-no-data">{waiting}</p>}
  </section>;

  const context: ReviewState = { match, report, values: values ?? undefined, status, seats, solo, unit, actions, mode, setMode: switchMode,
    selected, move: (index) => player.move(index), open: (index) => player.open(index), focus, setFocus };
  return <ReviewContext.Provider value={context}>
    <ReviewLayout mode={mode} solo={solo} pending={status.state === "preparing" || status.state === "analyzing"} slots={{
      toolbar: <>{modeSwitch}{tour.button}{tour.tour}</>,
      summary: <Summary match={match} seats={seats} report={report} status={status} />,
      status: statusBar,
      verdict: <Verdict match={match} seats={seats} report={report} />,
      breakdown: <>
        <Breakdown match={match} report={report} values={values ?? undefined} seats={seats} focus={focus} setFocus={setFocus} />
        {detail && report && <DetailTotals match={match} seats={seats} report={report} unit={unit} />}
      </>,
      moments: momentsPanel,
      flow: flowPanel,
      player: <ScenePlayer {...shared} />,
      detail: detail ? <>
        {!solo && <SceneDistribution match={match} seats={seats} byIndex={byIndex} state={player} />}
        <details className="review-legend-box">
          <summary>{tr("평가 기호")} <TermHelp term="grades" solo={solo} /></summary>
          <ul>{gradeOrder.map((symbol) => <li key={symbol}><span className={"review-grade " + grades[symbol].tone}>{symbol}</span>{grades[symbol].label}</li>)}</ul>
          <p>{solo ? tr("기준: 기대 최종점수(점).") : tr("기준: 승리점수율(승 1·무 0.5·패 0). 차이는 %p.")} {tr("운은 0~100점으로 바꾸지 않은 가치 차이예요.")}</p>
        </details>
        {previous.length >= 5 && <details>
          <summary>{tr("이 기기의 같은 대진 평균 가치 손실")}</summary>
          <ol>{previous.map((entry) => <li key={entry.key}>{new Date(entry.at).toLocaleDateString(localeTag())} · {entry.meanLoss[focus] === null ? tr("기록 없음") : fmt(entry.meanLoss[focus]!) + unit}</li>)}</ol>
        </details>}
        {values && <details className="review-model">
          <summary>{tr("기술 정보 · 분석 엔진")}</summary>
          <p>{analysisModel.name} · {analysisModel.version} · {reviewAlgorithmVersion}</p>
          <p>{solo ? tr("DP Expert로 기대 최종점수를 계산해요.") : analysisModel === productReviewModel ? tr("추정치는 이후 양측이 DP Expert 정책을 쓴다는 가정에 기반해요. 순차 대전에서 양측의 남은 칸이 1개 이하인 종반은 정확히 계산해요.") : tr("지원되는 순차 대전 종반만 승리점수율을 계산해요.")}</p>
          {!quiz && row?.preRollValue !== undefined && <p>{tr("첫 굴림 전 승리점수율")} {fmt(row.preRollValue * 100)}%</p>}
          {!quiz && row?.actual.winOutcomes && <p>{match.me === undefined && !solo ? tr("실제 선택") : tr("내 선택")}{tr("의 예상 승리")} {fmt(row.actual.winOutcomes.win * 100)}{tr("% · 무승부")} {fmt(row.actual.winOutcomes.tie * 100)}{tr("% · 패배")} {fmt(row.actual.winOutcomes.loss * 100)}%</p>}
          {!quiz && row?.actual.winExpected !== undefined && <p>{tr("승리 우선으로 이번 굴림을 이어갔을 때 예상 최종점수")} {fmt(row.actual.winExpected)}{tr("점")}</p>}
        </details>}
      </> : undefined,
    }} />
  </ReviewContext.Provider>;
}
