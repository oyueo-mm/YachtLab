import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { DieIcon } from "../Dice";
import { categories, createGame, names, score, total, transition, upper, type Game } from "../engine";
import { useReviewShortcuts } from "../ui/shortcuts";
import { actionName, type Assessment, type Position, type ReviewMatch, type Value } from "./model";
import type { ReviewedAction, ReviewedRoll, ReviewReport } from "./report";
import { DistributionChart, LossLuckChart, ProgressChart, type Series } from "./ReviewChart";
import { TermHelp } from "./edu/TermHelp";
import {
  choiceKey, choiceLabel, decisionText, distributionBins, expectedSeries, filterLabels, lossSeries, matches, metricHelp, rollText,
  roundBars, scoreOf, scoreSeries, signed, unassessedReason, winSeries, type Filter, type SeatInfo, type TimelineItem, type TimelineRound,
} from "./view-model";
import { announceScene, rollStage, sceneKind, sceneRationale, type SceneSource } from "./scene-model";
import { GradeBadge } from "./KeyMoments";
import { tr } from "../i18n/tm";

/**
 * REVIEW-2 §6 integrated replay: one selected scene drives the flow chart, the key-scene cards, the scene list
 * and the scoreboard of that moment. Dice are drawn with the 2D die faces of the board (no 3D physics).
 */

const fmt = (value: number) => value.toFixed(2);
const asGame = (position: Position): Game => ({ ...createGame(0), ...position });

export type Mode = "simple" | "detail";
export type Chart = "value" | "score" | "swing" | "loss";

/** Selection, playback and the "다시 도전" state shared by every replay surface. */
export function useScenePlayer(match: ReviewMatch, position: { current: number }) {
  const lastStep = Math.max(0, match.steps.length - 1);
  const [selected, setSelected] = useState(() => Math.min(lastStep, Math.max(0, position.current)));
  useEffect(() => { position.current = selected; }, [position, selected]);
  const [playing, setPlaying] = useState(false);
  const [quiz, setQuizState] = useState(false);
  const [alternative, setAlternative] = useState<string | null>(null);
  const player = useRef<HTMLElement>(null);

  const select = (index: number) => { setSelected(index); setAlternative(null); setQuizState(false); };
  const move = (index: number, source: SceneSource = "control") => {
    setPlaying(false);
    const target = Math.min(lastStep, Math.max(0, index));
    select(target);
    announceScene(target, source);
  };
  /** A key scene opens in the player; only scroll when the player's controls are not already on screen. */
  const open = (index: number, source: SceneSource = "moment") => {
    move(index, source);
    const surface = player.current;
    if (!surface) return;
    const box = surface.getBoundingClientRect();
    if (box.top < 0 || box.top > window.innerHeight * 0.55) surface.scrollIntoView({ block: "start", behavior: "auto" });
  };
  useEffect(() => {
    if (!playing || selected >= lastStep) return;
    const timer = window.setTimeout(() => {
      select(selected + 1);
      if (selected + 1 === lastStep) setPlaying(false);
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [lastStep, playing, selected]);
  const togglePlay = () => {
    if (match.steps.length < 2) return;
    if (!playing && selected === lastStep) select(0);
    setPlaying(!playing);
  };
  const setQuiz = (on: boolean) => { setQuizState(on); setAlternative(null); if (on) setPlaying(false); };
  useReviewShortcuts({
    prev: () => move(selected - 1), next: () => move(selected + 1), first: () => move(0), last: () => move(lastStep), toggle: togglePlay,
  }, !quiz && match.steps.length > 0);
  return { selected, lastStep, playing, togglePlay, move, open, quiz, setQuiz, alternative, setAlternative, player };
}
export type ScenePlayerState = ReturnType<typeof useScenePlayer>;

type Shared = {
  match: ReviewMatch; seats: SeatInfo[]; report?: ReviewReport; values?: Assessment[] | null; byIndex: Map<number, Assessment>;
  actions: Map<number, ReviewedAction>; mode: Mode; waiting: string; state: ScenePlayerState;
};

const roundStartsOf = (match: ReviewMatch) => [...new Set(match.steps.map(({ before }) => before.round))]
  .map((round) => ({ round, index: match.steps.findIndex(({ before }) => before.round === round) }));

/* ---------------------------------------------------------------- flow chart (§6.1) ---------------------------------------------------------------- */

export function FlowPanel({ match, seats, report, values, mode, waiting, state, chart, setChart, focus, seatSwitch }: Shared & {
  chart: Chart; setChart: (chart: Chart) => void; focus: 0 | 1; seatSwitch: ReactNode;
}) {
  const solo = !!match.solo;
  const unit = solo ? tr("점") : "%p";
  const detail = mode === "detail";
  const { selected } = state;
  const toChart = (index: number) => state.move(index, "chart");
  const roundStarts = roundStartsOf(match);
  const reference = (match.me ?? 0) as 0 | 1;
  const valueName = solo ? tr("기대 최종점수") : tr("승리점수율");
  const valueSeries: Series[] = !values ? [] : solo
    ? [{ key: "expected", label: tr("기대 최종점수"), tone: "me", points: expectedSeries(match, values) }]
    : [{ key: "win", label: seats[reference].display, tone: seats[reference].tone, points: winSeries(match, values, reference) }];
  const scoreLines: Series[] = seats.map(({ seat, display, tone }) => ({ key: "s" + seat, label: display, tone, points: scoreSeries(match, seat) }));
  const lossLines: Series[] = report ? seats.map(({ seat, display, tone }) => ({ key: "l" + seat, label: display, tone, points: lossSeries(report, seat) })) : [];
  const tabs = ([["value", valueName], ["score", tr("점수")], ...(detail ? [["swing", tr("손실·운")], ["loss", tr("누적 손실")]] : [])] as [Chart, string][]);
  const shown: Chart = !detail && (chart === "swing" || chart === "loss") ? "value" : chart;
  const step = match.steps[selected];
  return <>
    <div className="review-seg review-chart-tabs" role="radiogroup" aria-label={tr("그래프")}>
      {tabs.map(([key, label]) =>
        <button key={key} type="button" role="radio" aria-checked={shown === key} onClick={() => setChart(key)}>{label}</button>)}
    </div>
    {shown === "value" && (values ? <ProgressChart label={valueName} unit={solo ? tr("점") : "%"}
      series={valueSeries} steps={match.steps.length} rounds={roundStarts} selected={selected} change={toChart}
      domain={solo ? undefined : [0, 100]} midline={solo ? undefined : 50} /> : <p className="review-no-data">{waiting}</p>)}
    {shown === "score" && <ProgressChart label={tr("라운드별 점수")} unit={tr("점")} series={scoreLines} steps={match.steps.length}
      rounds={roundStarts} selected={selected} change={toChart} domain={[0, Math.max(50, ...scoreLines.flatMap(({ points }) => points.map(({ value }) => Math.ceil(value / 50) * 50)))]} />}
    {shown === "swing" && <>
      {seatSwitch}
      {report ? <LossLuckChart label={tr("{p0} 라운드별 판단 손실과 주사위 운", { p0: seats[focus]?.display ?? "" })} unit={unit}
        bars={roundBars(match, report, focus)} selectedRound={step.before.round} change={toChart} /> : <p className="review-no-data">{waiting}</p>}
    </>}
    {shown === "loss" && (report ? <ProgressChart label={tr("누적 판단 손실")} unit={unit} series={lossLines} steps={match.steps.length}
      rounds={roundStarts} selected={selected} change={toChart} /> : <p className="review-no-data">{waiting}</p>)}
    {shown === "value" && <p className="review-help">{metricHelp.value(solo)} {tr("그래프의 지점을 누르면 그 장면으로 이동해요.")} <TermHelp term={solo ? "expected" : "winCredit"} solo={solo} /></p>}
  </>;
}

/* ---------------------------------------------------------------- replay player (§6.2–6.5) ---------------------------------------------------------------- */

export function ScenePlayer({ match, seats, byIndex, actions, mode, waiting, state }: Shared) {
  const solo = !!match.solo;
  const unit = solo ? tr("점") : "%p";
  const detail = mode === "detail";
  const { selected, lastStep, playing, togglePlay, move, quiz, setQuiz, alternative, setAlternative } = state;
  const [boardOpen, setBoardOpen] = useState(detail);
  // 간편 리뷰 folds the scoreboard, 상세 분석 opens it; a manual toggle holds until the view changes.
  useEffect(() => setBoardOpen(detail), [detail]);
  const step = match.steps[selected];
  const game = asGame(step.before);
  const row = byIndex.get(selected);
  const reviewed = actions.get(selected);
  const evaluation = reviewed?.evaluation;
  const recommendation = evaluation?.state === "assessed" ? evaluation.recommended : undefined;
  const same = !!recommendation && choiceKey(recommendation, step.before) === choiceKey(step.action, step.before);
  const best = row && recommendation ? row.options.find((option) => choiceKey(option.action, step.before) === choiceKey(recommendation, step.before)) : undefined;
  const actor = seats[step.before.player] ?? seats[0];
  const optionValue = (option: Value) => solo ? option.expected : option.winCredit === undefined ? undefined : option.winCredit * 100;
  const explanation = decisionText(evaluation, solo, same);
  const rationale = quiz ? [] : sceneRationale(row, reviewed, step.before, step.action, solo);
  const valueName = solo ? tr("기대 최종점수") : tr("승리점수율");
  const kind = sceneKind(step.action);
  useSceneFloor(state.player, `${mode}:${quiz}:${boardOpen}`, selected);

  const chooseAlternative = (option: Value) => {
    if (quiz) {
      const top = best ? optionValue(best) : undefined, mine = optionValue(option);
      if (top !== undefined && mine !== undefined) {
        const gap = top - mine;
        setAlternative(gap <= 1e-8 ? tr("최선과 같은 평가예요.") : tr("최선과 {p0}{unit} 차이가 있어요.", { p0: fmt(gap), unit }));
      }
      return;
    }
    const isolated: Game = { ...game, rng: [crypto.getRandomValues(new Uint32Array(1))[0], crypto.getRandomValues(new Uint32Array(1))[0]] };
    if (option.action.type === "score") {
      const category = option.action.category;
      const scored = transition(isolated, { type: "score", category });
      setAlternative(tr("{p0} {p1}점, 기록 후 총점 {p2}점", { p0: actionName(option.action, step.before), p1: score(game.dice.map((die) => die.value), category), p2: total(scored.cards[game.player]) }));
    } else {
      const held = transition(isolated, { type: "hold", ids: option.action.ids });
      const rolled = transition(held, { type: "roll" });
      setAlternative(tr("가상 재굴림 결과 {p0}", { p0: rolled.dice.map((die) => die.value).join(" · ") }));
    }
  };

  const controls = <div className="review-actions review-scene-controls" role="group" aria-label={tr("행동 탐색")} data-review-anchor="controls">
    <button type="button" className="secondary" aria-label={tr("처음")} disabled={!selected} onClick={() => move(0)}><SkipBack size={17} /></button>
    <button type="button" className="secondary" aria-label={tr("이전")} disabled={!selected} onClick={() => move(selected - 1)}><ChevronLeft size={17} /></button>
    <button type="button" className="secondary" aria-label={playing ? tr("재생 중지") : tr("자동 재생")} disabled={match.steps.length < 2} onClick={togglePlay}>
      {playing ? <Pause size={17} /> : <Play size={17} />}</button>
    <span className="review-step-count" aria-live="polite"><b>{selected + 1}</b>/{match.steps.length}</span>
    <button type="button" className="secondary" aria-label={tr("다음")} disabled={selected === lastStep} onClick={() => move(selected + 1)}><ChevronRight size={17} /></button>
    <button type="button" className="secondary" aria-label={tr("마지막")} disabled={selected === lastStep} onClick={() => move(lastStep)}><SkipForward size={17} /></button>
  </div>;

  return <section ref={state.player} className="review-position review-scene" aria-label={tr("선택한 행동")} data-review-slot="player" data-review-anchor="player">
    <h2 className="review-section-title">{tr("경기 복기")}</h2>
    {controls}
    <header className={"review-current tone-" + actor.tone}>
      <span className="review-dot" aria-hidden="true" />
      <strong>{step.before.round}{tr("라운드 ·")} {rollStage(step.before.rolls)}</strong>
      <span>{actor.display}{solo ? "" : ` · ${actor.role}`}</span>
      <span className={"review-scene-kind " + step.action.type}>{kind}</span>
      {!quiz && (evaluation?.state === "assessed" ? <GradeBadge grade={evaluation.grade} />
        : <span className="review-grade none" aria-label={tr("미평가")}>·</span>)}
    </header>
    {quiz ? <>
      <p className="review-note">{tr("당시 점수판을 보고 선택해 보세요.")}</p>
      <div className="review-dice-line">{game.dice.map((die) => <DieIcon key={die.id} value={die.value} />)}</div>
    </> : <div className="review-scene-body" data-review-anchor="choices">
      <div className={"review-choices" + (same ? " same" : "")}>
        <ChoiceCard label={(match.me === undefined && !solo ? tr("실제 선택") : tr("내 선택")) + (same ? tr(" · AI 추천") : "")} kind="actual" choice={step.action} position={step.before}
          after={step.afterRoll} value={detail && evaluation?.state === "assessed" ? evaluation.actualValue : undefined} solo={solo} same={same} />
        {!same && (recommendation ? <ChoiceCard label={tr("AI 추천")} kind="suggested" choice={recommendation} position={step.before}
          value={detail && evaluation?.state === "assessed" ? evaluation.bestValue : undefined} solo={solo} />
          : <div className="review-choice empty"><strong>{tr("AI 추천")}</strong><small>{evaluation?.state === "unassessed" ? unassessedReason[evaluation.reason] : waiting}</small></div>)}
      </div>
      <div className="review-scene-why">
        <p className="review-explain" aria-label={tr("판단 설명")}>{explanation ?? waiting}</p>
        {rationale.length > 0 && <ul className="review-rationale" aria-label={tr("추천 근거")}>{rationale.map((line) => <li key={line}>{line}</li>)}</ul>}
      </div>
      {detail ? <div className="review-split">
        <div className="review-judgement" aria-label={tr("판단 평가")}>
          <h3>{tr("판단")} <TermHelp term="loss" solo={solo} /></h3>
          {evaluation?.state === "assessed" ? <>
            <p className="review-big">{evaluation.loss <= 1e-8 ? tr("손실 없음") : `−${fmt(evaluation.loss)}${unit}`}</p>
            <small>{tr("정확도")} {evaluation.accuracy.toFixed(1)} · <Exactness exact={evaluation.exactness === "exact"} solo={solo} /></small>
          </> : <p className="review-muted">{evaluation ? tr("미평가 · ") + unassessedReason[evaluation.reason] : waiting}
            {!solo && row?.exactness === "exact" && <> <Exactness exact solo={false} /></>}</p>}
        </div>
        <div className="review-luck" aria-label={tr("주사위 운")}>
          <h3>{tr("주사위 운")} <TermHelp term="luck" solo={solo} /></h3>
          {reviewed?.rolls.length ? reviewed.rolls.map((roll) => <RollLine key={roll.kind} roll={roll} unit={unit} solo={solo} detail />)
            : <p className="review-muted">{reviewed ? tr("이 행동에 평가된 굴림이 없어요.") : waiting}</p>}
        </div>
      </div> : <div className="review-luck simple" aria-label={tr("주사위 운")}>
        <h3>{tr("주사위 운")} <small>{tr("판단 평가와 별개예요")}</small></h3>
        {reviewed?.rolls.length ? reviewed.rolls.map((roll) => <RollLine key={roll.kind} roll={roll} unit={unit} solo={solo} />)
          : <p className="review-muted">{reviewed ? tr("이 행동에는 평가할 굴림이 없어요.") : waiting}</p>}
      </div>}
    </div>}
    <details className="review-scene-board" open={boardOpen || quiz}
      onToggle={(event) => { const open = event.currentTarget.open; if (!quiz && open !== boardOpen) setBoardOpen(open); }}>
      <summary>{tr("당시 점수판")} <small>{seats.map(({ seat, display }) => tr("{p0}{p1}점", { p0: solo ? "" : display + " ", p1: total(game.cards[seat]) })).join(" · ")}</small></summary>
      <Scoreboard seats={seats} game={game} step={step} recommendation={quiz ? undefined : recommendation} />
    </details>
    {detail && row && best && <details className="review-options" open={quiz || undefined}>
      <summary>{tr("대안 행동 · 선택별")} {valueName}</summary>
      <button type="button" className="secondary" onClick={() => setQuiz(!quiz)}>{quiz ? tr("분석으로 돌아가기") : tr("다시 도전")}</button>
      {alternative && <p role="status">{alternative}</p>}
      <ol>{(quiz ? [...row.options].sort((a, b) => actionName(a.action, step.before).localeCompare(actionName(b.action, step.before)))
        : [...row.options].sort((a, b) => (optionValue(b) ?? -Infinity) - (optionValue(a) ?? -Infinity))).map((option, i) =>
        <li key={i}><button type="button" className="text-button" onClick={() => chooseAlternative(option)}>{actionName(option.action, step.before)}</button>
          {!quiz && optionValue(option) !== undefined && <span>{solo ? tr("{p0}점", { p0: fmt(option.expected) }) : `${fmt(optionValue(option)!)}%`}</span>}
        </li>)}</ol>
    </details>}
  </section>;
}

/**
 * D-326: stepping through scenes must not move what sits below the replay player (the detail section on one column,
 * the page's scroll length). Scenes differ in height (one or two rolls, a longer explanation), so the player keeps
 * the tallest height it has shown for this view as its minimum. The floor resets when the view, the board/options
 * folding or the screen width changes, and is not used where the player is its own scroll box (landscape phones).
 */
function useSceneFloor(ref: RefObject<HTMLElement | null>, key: string, selected: number) {
  const floor = useRef({ key: "", height: 0 });
  const measure = useRef(() => {});
  measure.current = () => {
    const el = ref.current;
    if (!el) return;
    // what is folded (board, options) is part of the key: folding gives the room back at once
    const folded = [...el.querySelectorAll("details")].map((d) => (d.open ? 1 : 0)).join("");
    const full = `${key}:${folded}:${window.innerWidth}`;
    if (floor.current.key !== full) floor.current = { key: full, height: 0 };
    el.style.minHeight = "";
    if (getComputedStyle(el).maxHeight !== "none") return;
    const natural = el.getBoundingClientRect().height;
    floor.current.height = Math.max(floor.current.height, natural);
    if (floor.current.height > natural) el.style.minHeight = floor.current.height + "px";
  };
  useLayoutEffect(() => measure.current(), [key, selected]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const again = () => measure.current();
    el.addEventListener("toggle", again, true);
    window.addEventListener("resize", again);
    return () => { el.removeEventListener("toggle", again, true); window.removeEventListener("resize", again); };
  }, [ref]);
}

function Scoreboard({ seats, game, step, recommendation }: {
  seats: SeatInfo[]; game: Game; step: ReviewMatch["steps"][number]; recommendation?: Value["action"];
}) {
  return <table className="review-scoreboard" aria-label={tr("당시 점수판")}>
    <thead><tr><th scope="col">{tr("족보")}</th>{seats.map(({ seat, display, tone, me }) => <th scope="col" key={seat} className={"tone-" + tone}>
      <span className="review-dot" aria-hidden="true" />{display}{me ? tr(" (나)") : ""}</th>)}</tr></thead>
    <tbody>
      {categories.map((category) => <tr key={category}>
        <th scope="row">{names[category]}</th>
        {seats.map(({ seat }) => {
          const card = game.cards[seat];
          const mine = seat === step.before.player;
          const actual = mine && step.action.type === "score" && step.action.category === category;
          const suggested = mine && recommendation?.type === "score" && recommendation.category === category;
          return <td key={seat} data-actual={actual || undefined} data-suggested={suggested || undefined}>
            {actual || suggested ? <>
              {scoreOf(step.before, category)} <small>{actual && suggested ? tr("선택·추천") : actual ? tr("선택") : tr("추천")}</small>
            </> : card[category] ?? "—"}
          </td>;
        })}
      </tr>)}
      <tr><th scope="row">{tr("상단 보너스")}</th>{seats.map(({ seat }) => <td key={seat}>{upper(game.cards[seat]) >= 63 ? "+35" : tr("{p0} 남음", { p0: 63 - upper(game.cards[seat]) })}</td>)}</tr>
      <tr className="review-total"><th scope="row">{tr("총점")}</th>{seats.map(({ seat }) => <td key={seat}>{total(game.cards[seat])}</td>)}</tr>
    </tbody>
  </table>;
}

/* ---------------------------------------------------------------- scene list (상세 분석) ---------------------------------------------------------------- */

export function SceneList({ match, seats, report, rounds, state, filter, setFilter, seatFilter, setSeatFilter }: Pick<Shared, "match" | "seats" | "report" | "state"> & {
  rounds: TimelineRound[]; filter: Filter; setFilter: (filter: Filter) => void; seatFilter: 0 | 1 | "all"; setSeatFilter: (seat: 0 | 1 | "all") => void;
}) {
  const solo = !!match.solo;
  const list = useRef<HTMLOListElement>(null);
  const { selected } = state;
  // Keep the current action visible inside the list's own scroll area without moving the page.
  useEffect(() => {
    const container = list.current;
    const item = container?.querySelector<HTMLElement>("[aria-current=step]");
    if (!container || !item) return;
    const top = item.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
    if (top < container.scrollTop) container.scrollTop = top - 28;
    else if (top + item.offsetHeight > container.scrollTop + container.clientHeight)
      container.scrollTop = top + item.offsetHeight - container.clientHeight + 8;
  }, [selected, filter, seatFilter, report]);
  return <>
    <div className="review-filters">
      <div className="review-seg" role="radiogroup" aria-label={tr("장면 필터")}>
        {(Object.keys(filterLabels) as Filter[]).map((key) => <button key={key} type="button" role="radio" aria-checked={filter === key}
          disabled={key !== "all" && !report} onClick={() => setFilter(key)}>{filterLabels[key]}</button>)}
      </div>
      {!solo && <label>{tr("플레이어")} <select value={seatFilter} onChange={(event) =>
        setSeatFilter(event.target.value === "all" ? "all" : event.target.value === "0" ? 0 : 1)}>
        <option value="all">{tr("모두")}</option>
        {seats.map(({ seat, display, role }) => <option key={seat} value={seat}>{display} · {role}</option>)}
      </select></label>}
    </div>
    <ol className="review-timeline" aria-label={tr("행동 타임라인")} ref={list}>
      {rounds.map(({ round, items }) => {
        const shown = items.filter((item) => matches(item, filter, seatFilter));
        return shown.length ? <li key={round} className="review-round">
          <h3>{round}{tr("라운드")}</h3>
          <ol>{shown.map((item) => <TimelineRow key={item.kind === "action" ? item.index : "o" + item.seat + item.round} item={item}
            seat={seats[item.seat] ?? seats[0]} selected={selected} change={(index) => state.move(index, "list")} solo={solo} />)}</ol>
        </li> : null;
      })}
      {!rounds.some(({ items }) => items.some((item) => matches(item, filter, seatFilter))) &&
        <li className="review-muted">{filterLabels[filter]} {tr("항목이 없어요.")}</li>}
    </ol>
  </>;
}

/** 상세 분석: final score difference distribution of the selected scene (2인 only). */
export function SceneDistribution({ match, seats, byIndex, state }: Pick<Shared, "match" | "seats" | "byIndex" | "state">) {
  const step = match.steps[state.selected];
  const row = byIndex.get(state.selected);
  const actor = seats[step.before.player] ?? seats[0];
  const distribution = !state.quiz && row?.distribution ? distributionBins(row.distribution) : undefined;
  return <section className="review-distribution" aria-label={tr("최종 점수차 분포")}>
    <h2>{tr("최종 점수차 분포")}</h2>
    {distribution ? <>
      <p className="review-note">{actor.display} {tr("기준(내 최종점수 − 상대 최종점수)이에요. 이 장면 이후 양측이 남은 차례를 기대점수가 가장 높은 선택으로 둔다고 가정한 분포예요.")}</p>
      <DistributionChart label={tr("{round}라운드 최종 점수차 분포", { round: step.before.round })} view={distribution} />
      <p className="review-note">
        {distribution.hidden > 0 && <>{tr("양 끝의 드문 구간(")}{(distribution.hidden * 100).toFixed(2)}{tr("%)은 생략했어요.")} </>}
        {tr("앞섬·동점·뒤짐 비율은 위 가정의 점수차 확률이에요. 승리점수율(승 1·무 0.5)은 다른 모델로 계산해 이 값과 다를 수 있어요.")}
      </p>
    </> : <p className="review-muted">{state.quiz ? tr("다시 도전 중에는 숨겨요.") : tr("이 장면에는 점수차 분포 값이 없어요.")}</p>}
  </section>;
}

function Exactness({ exact, solo }: { exact: boolean; solo: boolean }) {
  if (solo) return <><b className="review-flag exact">{tr("정확 계산")}</b><TermHelp term="exact" solo /></>;
  return exact ? <><b className="review-flag exact">{tr("정확 종반")}</b><TermHelp term="exact" solo={false} /></>
    : <><b className="review-flag estimate">{tr("모델 추정")}</b><TermHelp term="estimate" solo={false} /></>;
}

function RollLine({ roll, unit, solo, detail = false }: { roll: ReviewedRoll; unit: string; solo: boolean; detail?: boolean }) {
  const level = (value: number) => solo ? tr("{p0}점", { p0: value.toFixed(1) }) : `${value.toFixed(1)}%`;
  return <div className="review-roll">
    <span>{detail ? roll.kind === "first" ? tr("첫 굴림") : tr("재굴림 결과") : rollText(roll)}{detail && roll.exactness === "estimate" && <b className="review-flag estimate">{tr("추정")}</b>}</span>
    <span className="review-dice-line small">{roll.dice.map((value, i) => <DieIcon key={i} value={value} />)}</span>
    {detail && <small>{tr("기대")} {level(roll.expectedValue)} → {level(roll.realizedValue)}</small>}
    <strong className={roll.swing > 0 ? "luck-plus" : roll.swing < 0 ? "luck-minus" : ""}>{signed(roll.swing)}{unit}</strong>
  </div>;
}

export function GradeMark({ action, withLabel = false }: { action?: ReviewedAction; withLabel?: boolean }) {
  if (action?.evaluation.state !== "assessed") return <span className="review-grade none" aria-label={tr("미평가")}>·</span>;
  return <GradeBadge grade={action.evaluation.grade} label={withLabel} />;
}

function TimelineRow({ item, seat, selected, change, solo }: {
  item: TimelineItem; seat: SeatInfo; selected: number; change: (index: number) => void; solo: boolean;
}) {
  const luck = (rolls: readonly (ReviewedRoll | null)[]) => {
    const swings = rolls.flatMap((roll) => roll ? [roll.swing] : []);
    if (!swings.length) return null;
    const sum = swings.reduce((a, b) => a + b, 0);
    const text = signed(sum), sign = text.startsWith("+") ? 1 : text.startsWith("-") ? -1 : 0;
    return <span className={"review-luck-tag " + (sign > 0 ? "luck-plus" : sign < 0 ? "luck-minus" : "")}><small>{tr("운")}</small>{sign > 0 ? "▲" : sign < 0 ? "▼" : ""}{text}</span>;
  };
  const who = <span className={"review-who tone-" + seat.tone}>{!solo && <><i className="review-dot" aria-hidden="true" />{seat.display}</>}</span>;
  if (item.kind === "opening") return <li className="review-opening">
    {who}<span className="review-grade" aria-hidden="true">·</span><span>{tr("첫 굴림만 · 확정 행동 없음")}</span>{luck([item.roll])}
  </li>;
  const evaluation = item.reviewed?.evaluation;
  return <li>
    <button type="button" aria-current={item.index === selected ? "step" : undefined}
      aria-label={tr("{p0}번째 행동 · {round}라운드 · {display} · {p3}", { p0: item.index + 1, round: item.round, display: seat.display, p3: actionName(item.choice, item.position) })}
      onClick={() => change(item.index)}>
      {who}
      <GradeMark action={item.reviewed} />
      <span className="review-choice-label">{item.position.rolls}{tr("회 ·")} {choiceLabel(item.choice, item.position)}
        {item.choice.type === "score" && <small> {scoreOf(item.position, item.choice.category)}{tr("점")}</small>}</span>
      <span className="review-row-meta">
        {evaluation?.state === "assessed" && evaluation.loss > 1e-8 && <span className="review-loss-tag"><small>{tr("손실")}</small>−{fmt(evaluation.loss)}</span>}
        {item.reviewed && luck(item.reviewed.rolls)}
      </span>
    </button>
  </li>;
}

/**
 * Actual or recommended choice on the board's die faces. A reroll shows the kept dice dark, the rerolled ones
 * dimmed and (for the actual choice) the dice that came up; a scoring scene shows the category and its points.
 */
function ChoiceCard({ label, kind, choice, position, after, value, solo, same }: {
  label: string; kind: "actual" | "suggested"; choice: Value["action"]; position: Position; after?: Position; value?: number; solo: boolean; same?: boolean;
}) {
  const kept = (id: number) => choice.type === "reroll" && choice.ids.includes(id);
  const rerolled = choice.type === "reroll" ? position.dice.filter(({ id }) => !choice.ids.includes(id)).length : 0;
  return <div className={"review-choice " + kind}>
    <strong>{label}{same && <span className="review-chip">{tr("같은 선택")}</span>}</strong>
    <span className="review-choice-name">{choice.type === "score" ? tr("{p0} {p1}점", { p0: names[choice.category], p1: scoreOf(position, choice.category) })
      : choice.ids.length === position.dice.length ? tr("모두 킵") : tr("{p0} 후 {rerolled}개 재굴림", { p0: choiceLabel(choice, position), rerolled })}</span>
    <div className="review-dice-line">{position.dice.map(({ id, value: eye }) =>
      <DieIcon key={id} value={eye} className={kept(id) ? "kept" : choice.type === "reroll" ? "rerolled" : ""} aria-label={tr("주사위 {eye}{p1}", { eye, p1: kept(id) ? tr(", 킵") : choice.type === "reroll" ? tr(", 다시 굴림") : "" })} />)}</div>
    {kind === "actual" && (choice.type === "reroll"
      ? after && <div className="review-scene-after">
        <small>{tr("굴린 결과")}</small>
        <span className="review-dice-line small">{after.dice.map(({ id, value: eye }) => <DieIcon key={id} value={eye} />)}</span>
      </div>
      : <div className="review-scene-after"><small>{tr("기록 후 총점")} {total({ ...position.cards[position.player], [choice.category]: scoreOf(position, choice.category) })}{tr("점")}</small></div>)}
    {value !== undefined && <small>{solo ? tr("기대 최종 {p0}점", { p0: value.toFixed(2) }) : tr("승리점수율 {p0}%", { p0: value.toFixed(2) })}</small>}
  </div>;
}
