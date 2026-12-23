/**
 * A3 경기 종료 화면. 표시 전용: 정산·재대결·친구 요청은 호출한 쪽이 처리하고, 여기서는 결과를 받아 보여 주기만 한다.
 * 연결: 1인(SoloGame)·사람 vs AI(HumanGame)·로컬 다인전(LocalGame). 온라인 화면은 C3 병합 후
 * (docs/context/A3-MATCH-RESULT-2026-11-27.md §8).
 */
import { isValidElement, lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { Award, Check, Clock, Coins, Flame, Gem, Home, Medal, RotateCcw, Search, Share2, Sparkles, TrendingUp, Trophy, UserPlus, X, Zap } from "lucide-react";
import { QUESTS } from "../economy/live/config";
import { motionLevel, type MotionLevel } from "../settings";
import { useScoreFx } from "../score-fx";
import { useBgmScene } from "../audio/useBgm";
import { signed } from "../review/view-model";
import { forfeitLabel, rewardView, summarize, type Highlight, type QuestLookup, type ResultInput, type ResultSummary } from "./model";
import { markResultFinal, markResultShown, openDelay } from "./latency";
import { playResultSounds, resultSoundPlan } from "./result-sfx";
import { AchievementGrantIcon, useAchievementChime } from "../engagement/AchievementUnlock";
import { ReviewUnavailable } from "./ReviewUnavailable";
import { NO_REVIEW, PENDING_REVIEW, unitText, type ReviewStats } from "./result-review";
import { t } from "../i18n";
import { ReviewShareButton, shareFactsOf } from "../review/share/ReviewShare";
import type { ReviewSource } from "../review/sources";
import type { ReviewMatch } from "../review/model";
import type { MultiReviewMatch } from "../review/multi/model";
import { tr } from "../i18n/tm";
import { designOn } from "../design/variant";
import { teamsOf, withTeamTitle } from "../design/team";

/** DESIGN-REVIEW-1: result layout of candidate C, only on a comparison page of the admin lab. */
const ResultC = designOn("c-result") ? lazy(() => import("../design/c/ResultC")) : null;
const TeamResult = designOn("result") ? lazy(() => import("../design/TeamResult")) : null;
const LeadChart = designOn("result") ? lazy(() => import("../design/LeadChart")) : null;
const TEAM_TITLE = designOn("result") || designOn("c-result");
type Analyzer = ComponentType<{ match: ReviewMatch | MultiReviewMatch; onStats: (stats: ReviewStats) => void }>;
import "./match-result-a3.css";

import { localeTag } from "../i18n/locale";
export type ResultActions = {
  onRematch?: () => void;
  /** 온라인 재대결처럼 상태가 있는 컨트롤은 호출한 쪽의 요소를 그대로 넣는다(onRematch 대신). */
  rematchSlot?: ReactNode;
  rematchLabel?: string;
  onReview?: () => void;
  /** 기존 리뷰 실행기(ReviewLauncher)처럼 자체 상태가 있는 버튼. onReview 대신. */
  reviewSlot?: ReactNode;
  /** 상대가 회원이고 아직 친구가 아닐 때만 넘긴다. sent=true면 "요청 보냄"으로 표시. */
  addFriend?: { name: string; onClick: () => void; sent?: boolean };
  onShare?: () => void;
  /** 기존 공유 버튼(ShareResultButton). onShare 대신. */
  shareSlot?: ReactNode;
  /** 모드 고유 버튼(예: 1인 "내 기록"). */
  extra?: ReactNode;
  onHome?: () => void;
  homeLabel?: string;
};

export type MatchResultPanelProps = {
  input: ResultInput;
  actions: ResultActions;
  /** 좌석별 프로필 이미지(예: ProfileAvatar). 없으면 이름 첫 글자. */
  avatars?: Record<string, ReactNode>;
  /** RESULT-LATENCY-1: 더는 열기를 미루지 않는다(호출부 호환용으로만 남김). */
  waiting?: boolean;
  /** accent: 강조음만(기본, 승패 기본음은 게임이 이미 재생), full: 기본음 포함(미리보기), off: 무음. */
  sound?: "accent" | "full" | "off";
  /** 미리보기용 강제 모션 단계. 생략하면 설정·시스템 값. */
  motion?: MotionLevel;
  questLookup?: QuestLookup;
  /**
   * 장착한 승리 특수 효과(FxBurst). 있으면 기본 축하 조각을 그리지 않고, effectSound면 강조음도 내지 않는다
   * (아이템 효과 우선, 소리 중복 방지).
   */
  effect?: ReactNode;
  effectSound?: boolean;
  /** 화면이 잠시 가려진 상태(C3 백그라운드 매칭의 ActivityVisible). false면 창을 닫아 두고 다시 보이면 연다. */
  visible?: boolean;
  /** 결과 아래의 모드 고유 정보(예: 1인 플레이 횟수·평균). */
  children?: ReactNode;
  className?: string;
  /** 상대가 재대결을 요청했을 때 다시 열기 버튼에 알린다(온라인 1:1). */
  invitation?: boolean;
  /**
   * REVIEW-SUMMARY-1: 분석할 수 있는 경기 기록(리뷰 화면과 같은 원본). 있으면 결과가 열릴 때 이 기기에서 분석해
   * 플레이어 카드에 판단 정확도·주사위 운을 채운다. 없거나 분석할 수 없으면(예: 3인 이상) "—"로 둔다.
   */
  review?: () => ReviewSource | MultiReviewMatch | undefined;
  /** 미리보기·시험용: 분석 대신 이 값을 쓴다. */
  reviewStats?: ReviewStats;
};

const questFromConfig: QuestLookup = (id) => {
  const q = QUESTS.find((entry) => entry.id === id);
  return q ? { label: q.label, period: q.period, count: q.count } : undefined;
};

const HIGHLIGHT_ICON: Record<Highlight["id"], ReactNode> = {
  yacht: <Sparkles size={16} aria-hidden="true" />,
  large: <Zap size={16} aria-hidden="true" />,
  bonus: <Award size={16} aria-hidden="true" />,
  "personal-best": <Medal size={16} aria-hidden="true" />,
  "first-record": <Medal size={16} aria-hidden="true" />,
  streak: <Flame size={16} aria-hidden="true" />,
  "grand-comeback": <TrendingUp size={16} aria-hidden="true" />,
  comeback: <TrendingUp size={16} aria-hidden="true" />,
  "final-turn": <TrendingUp size={16} aria-hidden="true" />,
  close: <Trophy size={16} aria-hidden="true" />,
};

function useCountUp(target: number, enabled: boolean, ms = 900) {
  const [value, setValue] = useState(enabled ? 0 : target);
  useEffect(() => {
    if (!enabled) {
      setValue(target);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const p = Math.min(1, (now - start) / ms);
      setValue(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, enabled, ms]);
  return value;
}

export function MatchResultPanel({ input, actions, avatars = {}, sound = "accent", motion, questLookup = questFromConfig, effect, effectSound = false, visible = true, children, className = "", invitation = false, review, reviewStats }: MatchResultPanelProps) {
  const id = useId();
  const summary = useMemo(() => (TEAM_TITLE ? withTeamTitle(input, summarize(input)) : summarize(input)), [input]);
  const rewards = useMemo(() => rewardView(input.rewards, questLookup), [input.rewards, questLookup]);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [opened, setOpened] = useState(false);
  const [shown, setShown] = useState(false);
  const level = motion ?? motionLevel();
  const played = useRef(false);
  const fx = useScoreFx();
  // REVIEW-SUMMARY-1: read the record once, when the popup first shows, so the analysis keeps one stable input.
  const reviewRecord = useRef<ReviewSource | MultiReviewMatch | undefined>(undefined);
  if (reviewRecord.current === undefined && shown && visible && review && !reviewStats) reviewRecord.current = review() ?? "";
  const reviewSource = reviewRecord.current;
  // The analysis reports into state instead of wrapping the card tree, so the popup's own state (e.g. an open share sheet)
  // is never remounted when the numbers arrive.
  const [analysed, setAnalysed] = useState<ReviewStats | undefined>();
  // The analysis code loads on demand. A failed load (e.g. offline) leaves the numbers at "—" and never breaks the popup.
  const [Analyzer, setAnalyzer] = useState<Analyzer | null>(null);
  const wantAnalysis = !reviewStats && !!reviewSource && typeof reviewSource !== "string";
  useEffect(() => {
    if (!wantAnalysis) return;
    let alive = true;
    import("./ResultReviewAnalyzer").then((module) => { if (alive) setAnalyzer(() => module.default); }, () => { if (alive) setAnalysed(NO_REVIEW); });
    return () => { alive = false; };
  }, [wantAnalysis]);
  const stats: ReviewStats = reviewStats ?? (!review || typeof reviewSource === "string" ? NO_REVIEW : analysed ?? PENDING_REVIEW);
  const tone = summary.outcome.tone;
  // 결과 음악은 기존 MatchResult와 같은 장면(승리/그 외), 같은 우선순위.
  useBgmScene(shown ? (tone === "win" ? "win" : "lose") : null, 3);

  // RESULT-LATENCY-1: the popup opens right away. A big score effect (요트·라지) may lead in, but never longer than
  // RESULT_OPEN_MAX_MS; the effect keeps playing behind the popup. `waiting` (celebration banners) is ignored.
  const matchKey = useRef(id);
  if (!shown) markResultFinal(matchKey.current);
  useEffect(() => {
    if (shown) return;
    const remaining = level !== "none" && fx?.grand ? fx.at + fx.ms - performance.now() : 0;
    const timer = window.setTimeout(() => {
      markResultShown(matchKey.current);
      setOpened(true);
      setShown(true);
    }, openDelay(remaining));
    return () => window.clearTimeout(timer);
  }, [fx, shown, level]);

  // 처음 열릴 때 한 번만 소리를 낸다(다시 열기에는 소리 없음).
  useEffect(() => {
    if (!shown || !visible || played.current || sound === "off") return;
    played.current = true;
    if (effect && effectSound && sound === "accent") return;
    playResultSounds(resultSoundPlan(summary.outcome.kind, summary.drama, { includeBase: sound === "full", rank: summary.outcome.rank, shared: summary.outcome.sharedRank }));
  }, [shown, visible, sound, summary, effect, effectSound]);
  // ACHIEVE (D-279): one short chime when this match earned an achievement (the result sounds come first).
  useAchievementChime(shown && visible && sound !== "off" && rewards.kind === "settled" ? rewards.grants.filter((g) => g.kind === "achievement").map((g) => g.label) : []);

  useEffect(() => {
    const surface = dialog.current;
    if (!surface) return;
    const want = opened && visible;
    if (want && !surface.open) {
      if (typeof surface.showModal === "function") surface.showModal();
      else surface.setAttribute("open", "");
    }
    if (!want && surface.open) {
      surface.close();
      if (visible) trigger.current?.focus();
    }
  }, [opened, visible]);

  const standings = TeamResult && teamsOf(summary.standings) ? <Suspense fallback={null}><TeamResult summary={summary} stats={stats} order={input.seats.map((seat) => seat.id)} /></Suspense> :
    <Standings summary={summary} avatars={avatars} animate={opened && level !== "none"} solo={input.seats.length === 1} stats={stats} order={input.seats.map((seat) => seat.id)} />;

  return <>
    {shown && <button ref={trigger} type="button" className="secondary a3-result-reopen" onClick={() => setOpened(true)}>
      <Trophy size={16} aria-hidden="true" /> {invitation ? tr("경기 결과 · 재대결 요청") : tr("경기 결과")}
    </button>}
    <dialog ref={dialog} className={`a3-result-dialog ${className}`} aria-labelledby={id} data-tone={tone} data-kind={summary.outcome.kind} data-drama={summary.drama ?? "none"} data-motion={level} data-effect={effect ? "item" : "default"}
      onCancel={(event) => { event.preventDefault(); setOpened(false); }}>
      <section className="a3-result">
        <button type="button" className="icon-button a3-result-close" aria-label={tr("결과 닫기")} onClick={() => setOpened(false)}><X size={20} aria-hidden="true" /></button>
        {opened && effect}
        {opened && !effect && level !== "none" && tone === "win" && <Burst grand={summary.drama === "grand-comeback" || summary.drama === "comeback"} lite={level === "lite"} />}
        {wantAnalysis && Analyzer && reviewSource && typeof reviewSource !== "string" && <Analyzer match={reviewSource} onStats={setAnalysed} />}
        {ResultC ? <Suspense fallback={null}><ResultC id={id} input={input} summary={summary} stats={stats} animate={opened && level !== "none"} rewards={<Rewards view={rewards} />} actions={<ReviewActions actions={actions} input={input} stats={stats} />} /></Suspense> : <>
        <ResultHeader id={id} summary={summary} />
        {LeadChart ? <div className="a3-scores">{standings}<Suspense fallback={null}><LeadChart input={input} summary={summary} /></Suspense></div> : standings}
        <Meta summary={summary} />
        {summary.highlights.length > 0 && (
          <ul className="a3-highlights" aria-label={tr("경기 하이라이트")}>
            {summary.highlights.map((h) => (
              <li key={h.id} data-kind={h.id}>{HIGHLIGHT_ICON[h.id]}{h.who && <span className="a3-who">{h.who}</span>}<b>{h.label}</b>{h.detail && <small>{h.detail}</small>}</li>
            ))}
          </ul>
        )}
        {children}
        <Rewards view={rewards} />
        <ReviewActions actions={actions} input={input} stats={stats} /></>}
      </section>
    </dialog>
  </>;
}

/** 상세 리뷰 보기 · 리뷰 공유 on one row, 재대결 · 나가기 below; the rarely used extras (친구 추가, 결과 공유, 모드 버튼) last. */
function ReviewActions({ actions, input, stats }: { actions: ResultActions; input: ResultInput; stats: ReviewStats }) {
  const slot = actions.reviewSlot;
  const hasReview = !!actions.onReview || (!!slot && !(isValidElement(slot) && slot.type === ReviewUnavailable));
  const you = input.seats.length === 1 ? 0 : input.seats.findIndex((seat) => seat.you);
  const facts = stats.state === "ready" && you >= 0 ? shareFactsOf(stats.seats[you], stats.unit === "pt") : null;
  const reviewRow = hasReview || slot;
  return <>
    {(reviewRow || (hasReview && !input.spectator && you >= 0)) && <div className="a3-actions a3-review-actions">
      {slot ?? (actions.onReview && <button type="button" className="secondary" onClick={actions.onReview}><Search size={16} aria-hidden="true" /> {t("review.detailOpen")}</button>)}
      {hasReview && !input.spectator && you >= 0 && <ReviewShareButton facts={facts} />}
    </div>}
    <div className="a3-actions a3-main-actions">
      {actions.rematchSlot ?? (actions.onRematch && <button type="button" className="primary" onClick={actions.onRematch}><RotateCcw size={16} aria-hidden="true" /> {actions.rematchLabel ?? tr("재대결")}</button>)}
      {actions.onHome && <button type="button" className="secondary" onClick={actions.onHome}><Home size={16} aria-hidden="true" /> {actions.homeLabel ?? tr("홈으로")}</button>}
    </div>
    {(actions.addFriend || actions.shareSlot || actions.onShare || actions.extra) && <div className="a3-actions a3-more-actions">
      {actions.addFriend && (
        <button type="button" className="secondary" disabled={actions.addFriend.sent} onClick={actions.addFriend.onClick} aria-label={actions.addFriend.sent ? tr("{name} 님에게 친구 요청 보냄", { name: actions.addFriend.name }) : tr("{name} 님 친구 추가", { name: actions.addFriend.name })}>
          {actions.addFriend.sent ? <Check size={16} aria-hidden="true" /> : <UserPlus size={16} aria-hidden="true" />} {actions.addFriend.sent ? tr("요청 보냄") : tr("친구 추가")}
        </button>
      )}
      {actions.shareSlot ?? (actions.onShare && <button type="button" className="secondary" onClick={actions.onShare}><Share2 size={16} aria-hidden="true" /> {tr("결과 공유")}</button>)}
      {actions.extra}
    </div>}
  </>;
}

function ResultHeader({ id, summary }: { id: string; summary: ResultSummary }) {
  const { outcome, drama } = summary;
  const icon = outcome.tone === "win" ? <Trophy size={30} aria-hidden="true" /> : outcome.kind === "rank" ? <Medal size={28} aria-hidden="true" /> : null;
  return (
    <header className="a3-result-head">
      {icon && <span className="a3-result-icon">{icon}</span>}
      {drama && drama !== "close" && <p className="a3-drama-ribbon">{drama === "grand-comeback" ? tr("대역전승") : drama === "comeback" ? tr("역전승") : tr("마지막 차례 역전")}</p>}
      <h2 id={id}>{outcome.title}</h2>
      {outcome.subtitle && <p className="a3-result-sub">{outcome.subtitle}</p>}
    </header>
  );
}

const fmtAccuracy = (value: number) => value.toFixed(1);
const fmtLuck = (value: number, unit: string) => signed(value) + unit;

/** One independent card per player: same size, same inner rows, every number centred on the card's axis. */
function Standings({ summary, avatars, animate, solo, stats, order }: { summary: ResultSummary; avatars: Record<string, ReactNode>; animate: boolean; solo: boolean; stats: ReviewStats; order: string[] }) {
  const rows = summary.standings;
  const shared = (rank: number) => rows.filter((r) => r.rank === rank).length > 1;
  return (
    <ol className={"a3-standings" + (solo ? " solo" : rows.length > 2 ? " multi" : " duel") + (rows.length > 8 ? " many" : "")} aria-label={solo ? tr("최종 점수") : tr("최종 순위")}>
      {rows.map((row) => {
        const index = order.indexOf(row.seat.id);
        const seatStats = stats.state === "ready" ? stats.seats[index] : undefined;
        const accuracy = seatStats?.accuracy ?? null;
        const luck = seatStats?.luck ?? null;
        return (
          <li key={row.seat.id} className={(row.you ? "you " : "") + (row.winner ? "winner " : "") + (row.seat.forfeited ? "forfeited" : "")}>
            <span className="a3-card-head">
              {!solo && <span className="a3-rank" aria-label={tr("{p0}{rank}위", { p0: shared(row.rank) ? tr("공동 ") : "", rank: row.rank })}>{row.rank}</span>}
              <span className="a3-avatar" aria-hidden="true">{avatars[row.seat.id] ?? <i>{[...row.seat.name][0] ?? "?"}</i>}</span>
            </span>
            <span className="a3-name">
              <b>{row.seat.name}{row.you && <small className="a3-you"> {tr("· 나")}</small>}</b>
              {row.seat.title && <small className="a3-title">{row.seat.title}</small>}
              {row.seat.forfeited && <small className="a3-forfeit" data-reason={row.seat.forfeited}>{forfeitLabel(row.seat.forfeited)}</small>}
            </span>
            <Score value={row.total} animate={animate && row.you} />
            {/* RESULT-LATENCY-1: a value that is not computed is never shown as "—" or "분석 중". While the analysis runs the block
                keeps its height invisibly (so the card does not jump when the numbers arrive); with nothing to show it is left out. */}
            {stats.state === "pending" ? <dl className="a3-review-metrics" data-state="pending" aria-hidden="true">
              <div className="a3-review-metric"><dt>{t("review.accuracy")}</dt><dd>0</dd></div>
              <div className="a3-review-metric"><dt>{t("review.luck")}</dt><dd>0</dd></div>
            </dl> : (accuracy !== null || luck !== null) && <dl className="a3-review-metrics" data-state="ready">
              {accuracy !== null && <div className="a3-review-metric" data-metric="accuracy"><dt>{t("review.accuracy")}</dt><dd>{fmtAccuracy(accuracy)}</dd></div>}
              {luck !== null && <div className="a3-review-metric" data-metric="luck"><dt>{t("review.luck")}</dt><dd className={luck > 0 ? "luck-plus" : luck < 0 ? "luck-minus" : undefined}>{fmtLuck(luck, unitText(stats.unit))}</dd></div>}
            </dl>}
          </li>
        );
      })}
    </ol>
  );
}
function Score({ value, animate }: { value: number; animate: boolean }) {
  const shown = useCountUp(value, animate);
  return <span className="a3-score"><span aria-hidden="true">{shown}</span><span className="sr-only">{value}{tr("점")}</span><small aria-hidden="true">{tr("점")}</small></span>;
}

function Meta({ summary }: { summary: ResultSummary }) {
  if (!summary.duration) return null;
  return <p className="a3-meta"><Clock size={14} aria-hidden="true" /> {tr("경기 시간")} {summary.duration}</p>;
}

function Rewards({ view }: { view: ReturnType<typeof rewardView> }) {
  if (view.kind === "hidden") return null;
  if (view.kind === "note") return <p className="a3-reward-note" data-tone={view.tone} role="status">{view.text}</p>;
  // RESULT-QUEST-1: every quest this match moved, from the server receipt: before → after, the gain and whether it completed.
  const moved = view.quests.filter((q) => q.progress > q.previous);
  // Achievements closest to unlocking first; a few rows are enough on a phone.
  const achieved = [...view.achievements].sort((a, b) => b.progress / b.count - a.progress / a.count);
  const shownAch = achieved.slice(0, 3);
  const nothing = view.coins === 0 && view.gems === 0 && !view.grants.length && !moved.length && !achieved.length;
  return (
    <section className="a3-rewards" aria-label={tr("이번 경기 보상")}>
      {nothing ? <p className="a3-reward-note" data-tone="info">{tr("이번 경기로 지급된 보상이 없어요.")}</p> : (
        <>
          {(view.coins > 0 || view.gems > 0) && (
            <p className="a3-wallet">
              {view.coins > 0 && <span><Coins size={16} aria-hidden="true" /> +{view.coins.toLocaleString(localeTag())}{tr("코인")}</span>}
              {view.gems > 0 && <span><Gem size={16} aria-hidden="true" /> +{view.gems.toLocaleString(localeTag())}{tr("보석")}</span>}
              <small>{tr("잔액")} {view.balance.coins.toLocaleString(localeTag())}{tr("코인 ·")} {view.balance.gems.toLocaleString(localeTag())}{tr("보석")}</small>
            </p>
          )}
          {moved.length > 0 && (
            <ul className="a3-progress" aria-label={tr("이번 경기로 진행된 퀘스트")}>
              {moved.map((q) => {
                const total = Math.max(1, q.count);
                const from = Math.min(100, (100 * q.previous) / total);
                const to = Math.min(100, (100 * q.progress) / total);
                return (
                  <li key={q.id} data-done={q.done ? "true" : undefined}>
                    <span className="a3-q-name"><small>{q.period === "daily" ? tr("일일") : tr("주간")}</small> {q.label}</span>
                    <span className="a3-bar" role="progressbar" aria-label={q.label} aria-valuemin={0} aria-valuemax={q.count} aria-valuenow={q.progress}>
                      <i className="a3-bar-prev" style={{ width: `${from}%` }} />
                      <i className="a3-bar-gain" style={{ left: `${from}%`, width: `${to - from}%` }} />
                    </span>
                    <small className="a3-q-num">{q.previous} → {q.progress}/{q.count} <b>+{q.progress - q.previous}</b></small>
                    {q.done && <span className="a3-q-done"><Check size={14} aria-hidden="true" /> {tr("완료")}</span>}
                  </li>
                );
              })}
            </ul>
          )}
          {shownAch.length > 0 && (
            <ul className="a3-progress a3-ach" aria-label={tr("이번 경기로 진행된 업적")}>
              {shownAch.map((a) => (
                <li key={a.id}>
                  <span className="a3-q-name"><small>{tr("업적")}</small> {a.label}</span>
                  <span className="a3-bar" role="progressbar" aria-label={a.label} aria-valuemin={0} aria-valuemax={a.count} aria-valuenow={a.progress}>
                    <i className="a3-bar-prev" style={{ width: `${Math.min(100, (100 * a.previous) / a.count)}%` }} />
                    <i className="a3-bar-gain" style={{ left: `${Math.min(100, (100 * a.previous) / a.count)}%`, width: `${Math.min(100, (100 * a.progress) / a.count) - Math.min(100, (100 * a.previous) / a.count)}%` }} />
                  </span>
                  <small className="a3-q-num">{a.previous} → {a.progress}/{a.count} <b>+{a.progress - a.previous}</b></small>
                </li>
              ))}
              {achieved.length > shownAch.length && <li className="a3-more"><small>{tr("외 업적")} {achieved.length - shownAch.length}{tr("개도 진행됐어요")}</small></li>}
            </ul>
          )}
          {view.grants.length > 0 && (
            <ul className="a3-done" aria-label={tr("새로 달성한 업적과 퀘스트 묶음")}>
              {view.grants.map((g) => (
                <li key={g.label} data-kind={g.kind}>{g.kind === "achievement" ? <AchievementGrantIcon label={g.label} /> : <Award size={14} aria-hidden="true" />} {g.kind === "achievement" ? tr("업적") : tr("퀘스트 묶음")} · {g.kind === "achievement" ? g.label.replace(/^업적\s*·\s*/, "") : g.label}{g.coins > 0 ? tr(" +{coins}코인", { coins: g.coins }) : ""}{g.gems > 0 ? tr(" +{gems}보석", { gems: g.gems }) : ""}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** CSS만으로 그리는 짧은 축하 조각(재생 후 사라짐). 저감 모션에서는 그리지 않는다. */
function Burst({ grand, lite }: { grand: boolean; lite: boolean }) {
  const n = lite ? 10 : grand ? 36 : 22;
  return (
    <div className={"a3-burst" + (grand ? " grand" : "")} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <i key={i} style={{ "--a": `${(360 * i) / n}deg`, "--d": `${(i % 5) * 40}ms`, "--r": `${90 + ((i * 37) % 70)}px` } as CSSProperties} />)}
    </div>
  );
}
