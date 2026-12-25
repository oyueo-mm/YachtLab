import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, Dices, LogOut, XCircle } from "lucide-react";
import { DiceArea } from "../DiceArea";
import { BoardFx, SynergyFx } from "../play/BoardFx";
import { equippedBoard, useOwnLook } from "../play/own-look";
import { diceLookOf, diceMaterialOf, useBoardTheme } from "../play/Looks";
import { MultiScoreboard } from "../MultiScoreboard";
import { BonusChip } from "../BonusChip";
import { categories, names, total, type Category } from "../engine";
import type { MultiGame } from "../multi-engine";
import { answer as sendAnswer, puzzles as loadPuzzles, retryClaim, retryStart, signedIn, type PuzzleItem, type PuzzleRetryInfo, type PuzzleReward, type PuzzleRewards } from "./client";
import { mockAdsBuild } from "../ads/runtime";
import { RewardedAdDialog, type RewardedAdResult } from "../ads/RewardedAdDialog";
import { t } from "../i18n";
import { cue } from "../feedback/feedback";
import { PuzzleRewardPopup, type RewardPopupState } from "./PuzzleRewardPopup";
import { setPuzzleShell } from "./puzzle-shell";
import { BoardSplitter } from "../ui/BoardSplitter";
import { publishBalance } from "./balance";
import { KIND_NAMES, LEVEL_LABELS, keepKey, scoreKey, type PuzzleLevel } from "./puzzles/types";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * 오늘의 전략 퍼즐. The question comes without its answer; the server grades the first answer of a
 * member (today) and only then sends the key. Every optimal action is accepted. Closed days: anyone
 * can answer, the key comes with the grade, nothing is recorded.
 */
/** Goal line above the question: what the answer is judged by, then the kind when it adds something. */
const GOAL_NAMES: Record<string, string> = live(() => ({ expected: tr("기대 최종점수 최대화"), win: tr("승리 확률 최대화"), probability: tr("확률 문제") }));
const eyebrow = (q: PuzzleItem["question"]) => {
  const goal = GOAL_NAMES[q.objective] ?? "";
  const kind = q.kind !== "expected" && q.kind !== "win" && q.kind !== "probability" ? KIND_NAMES[q.kind] : "";
  return [kind, goal, q.method === "estimate" ? tr("추정값") : ""].filter(Boolean).join(" · ");
};
/** The reroll button says how many dice stay and how many roll again. */
const rollLabel = (kept: number) => (kept === 0 ? tr("모두 다시 굴리기") : kept === 5 ? tr("굴릴 주사위가 없어요") : tr("{kept}개 남기고 {p1}개 굴리기", { kept, p1: 5 - kept }));

export default function DailyPuzzles({ server, date, closed, onBack, onAnswered }: { server: string; date: string; closed: boolean; onBack: () => void; onAnswered?: () => void }) {
  const [items, setItems] = useState<PuzzleItem[] | null>(null);
  const [rewards, setRewards] = useState<PuzzleRewards | null>(null);
  const [retry, setRetry] = useState<PuzzleRetryInfo | null>(null);
  const [, setPaid] = useState<Record<string, PuzzleReward>>({});
  const [index, setIndex] = useState(0);
  const [error, setError] = useState("");
  // the in-game shell while this screen is open (DAILY-UX-4)
  const hasItems = !!items?.length;
  useEffect(() => { if (!hasItems) return; setPuzzleShell(true); return () => setPuzzleShell(false); }, [hasItems]);
  useEffect(() => {
    loadPuzzles(server, date).then((r) => { setItems(r.puzzles); setRewards(r.rewards ?? null); setRetry(r.retry ?? null); }).catch((e: Error) => setError(e.message));
  }, [server, date]);
  if (error) return <p role="alert" className="error">{error}</p>;
  if (!items) return <p className="econ-note" role="status">{tr("퍼즐을 불러오는 중…")}</p>;
  if (!items.length) return <section className="econ-page daily-page"><p className="econ-note">{tr("이 날짜에는 퍼즐이 없어요.")}</p><button className="secondary" onClick={onBack}>{tr("돌아가기")}</button></section>;
  const item = items[index];
  const payable = !!rewards?.enabled && !closed;
  const cleared = items.filter((x) => x.result?.correct).length;
  const nextIndex = items.findIndex((x, i) => i !== index && !x.result);
  return (
    <section className="solo-game daily-game daily-puzzles" aria-labelledby="daily-puzzle-title">
      <div className="daily-puzzle-head">
        <h1 id="daily-puzzle-title">{closed ? tr("지난 퍼즐 {date}", { date }) : tr("오늘의 전략 퍼즐")}</h1>
        <PuzzleLevels items={items} index={index} rewards={payable ? rewards : null} cleared={cleared} closed={closed} onPick={setIndex} />
      </div>
      <PuzzleCard key={item.question.id} server={server} date={date} closed={closed} item={item} rewards={payable ? rewards : null}
        retry={mockAdsBuild && !closed ? retry : null} onRetryLeft={(left) => setRetry((r) => (r ? { ...r, left } : r))}
        allCleared={items.length > 0 && cleared === items.length} hasNext={nextIndex >= 0} onNext={() => setIndex(nextIndex)} onBack={onBack}
        onAnswered={(next, reward) => {
          setItems((list) => list && list.map((x, i) => (i === index ? next : x)));
          if (reward) setPaid((m) => ({ ...m, [next.question.id]: reward }));
          onAnswered?.();
        }} />
    </section>
  );
}

/**
 * Level picker, free-try state, per-level coins and all-clear progress in one row (DAILY-PUZZLE-UX-2).
 * A level shows its coins until answered, then 클리어 / 오답. Past days show no coins and no progress.
 */
export function PuzzleLevels({ items, index, rewards, cleared, closed, onPick }: { items: PuzzleItem[]; index: number; rewards: PuzzleRewards | null; cleared: number; closed: boolean; onPick: (i: number) => void }) {
  return (
    <div className="daily-levels" aria-label={tr("오늘의 퍼즐 현황")}>
      <div role="tablist" aria-label={tr("퍼즐 난이도")} className="daily-level-tabs">
        {items.map((it, i) => {
          const level = it.question.level as PuzzleLevel;
          const state = it.result ? (it.result.correct ? "ok" : "no") : "";
          // PUZZLE-4: two 보통 puzzles a day are told apart by a number
          const twin = items.filter((x) => x.question.level === level).length > 1 ? ` ${items.filter((x, j) => j <= i && x.question.level === level).length}` : "";
          const sub = it.result ? (it.result.correct ? tr("클리어") : tr("오답")) : rewards ? tr("{p0}코인", { p0: rewards[level] }) : "";
          return (
            <button key={it.question.id} role="tab" aria-selected={i === index} className={"daily-level-tab" + (i === index ? " active" : "") + (state ? " is-" + state : "")} onClick={() => onPick(i)}>
              <span className="daily-level-name">
                {it.result ? (it.result.correct ? <CheckCircle2 size={15} aria-hidden="true" /> : <XCircle size={15} aria-hidden="true" />) : <Circle size={15} aria-hidden="true" />}
                {LEVEL_LABELS[level]}{twin}
              </span>
              {sub && <small>{sub}</small>}
            </button>
          );
        })}
      </div>
      {rewards && !closed && items.length > 0 && <p className="daily-allclear">{tr("전체 클리어")} {cleared}/{items.length} {tr("· 보너스 +")}{rewards.allClear}{tr("코인")}{cleared === items.length ? tr(" 달성") : ""}</p>}
    </div>
  );
}

type CardProps = {
  server: string; date: string; closed: boolean; item: PuzzleItem; rewards: PuzzleRewards | null;
  allCleared: boolean; hasNext: boolean; onNext: () => void; onBack: () => void;
  /** PUZZLE-AD-RETRY: the server's retry offer (null = none: off, closed day, real build without ads). */
  retry: PuzzleRetryInfo | null; onRetryLeft: (left: number) => void;
  onAnswered: (next: PuzzleItem, reward: PuzzleReward | null) => void;
};
/** A stable seed from the puzzle id: the dice lie the same way whenever this puzzle is opened or the window is resized. */
const seedOf = (id: string) => [...id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

function PuzzleCard({ server, date, closed, item, rewards, retry, onRetryLeft, allCleared, hasNext, onNext, onBack, onAnswered }: CardProps) {
  const q = item.question;
  const pos = q.position;
  const [held, setHeld] = useState(0);
  const [order, setOrder] = useState<number[]>([0, 1, 2, 3, 4]);
  const boardRef = useRef<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cardRef = useRef<HTMLDivElement>(null);
  const answered = !!item.result; // the key may be withheld while a retry is open (PUZZLE-AD-RETRY)
  // PUZZLE-AD-RETRY: a wrong puzzle whose test ad was watched may be answered ONE more time
  const retryReady = answered && !item.result!.correct && item.retry === "claimed";
  const retryOffer = !!retry && answered && !item.result!.correct && !retryReady && item.retry !== "used" && (item.retry === "issued" || retry.left > 0);
  const [adTicket, setAdTicket] = useState<{ ticket: string; ms: number } | null>(null);
  const canAnswer = (!answered || retryReady) && !busy && (closed || signedIn());
  const [popup, setPopup] = useState<RewardPopupState | null>(null);
  const popupOpen = useRef(false);
  popupOpen.current = !!popup;
  // leaving while the popup is open (back button) still brings the top bar to the server's balance
  useEffect(() => () => { if (popupOpen.current) publishBalance(server); }, [server]);
  const level = LEVEL_LABELS[q.level as PuzzleLevel];
  const submit = async (key: string) => {
    if (!canAnswer) return;
    setBusy(true);
    setError("");
    try {
      const r = await sendAnswer(server, date, q.id, key);
      // the server has judged: only now do the confirm / reward cues play (FEEDBACK-1 contract)
      cue(r.result.correct ? "confirm" : "error", cardRef.current);
      onAnswered({ ...item, result: r.result, key: r.key, ...(r.retried ? { retry: "used" as const } : !r.result.correct && r.first && retry && retry.left > 0 ? { retry: "available" as const } : {}) }, r.reward ?? null);
      // The result is one short popup that follows the server's word: coins only when it reported a grant for THIS answer. A correct
      // first answer on a paying screen without one is shown as "not confirmed", never as paid. Repeats / reloads (first=false) get none.
      if (!r.result.correct) setPopup({ kind: "wrong", level, again: !!rewards });
      else if ((r.first || r.retried) && rewards) {
        const coins = r.reward?.coins ?? 0, bonus = r.reward?.allClear ?? 0;
        if (coins + bonus > 0) {
          setPopup(bonus > 0 ? { kind: "all", level, coins, bonus } : { kind: "paid", level, coins });
          window.setTimeout(() => cue(bonus > 0 ? "special" : "reward"), 120);
        } else setPopup({ kind: "unconfirmed", level, retry: "idle" });
      } else setPopup({ kind: "right", level });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  /** Wrong answer → (by choice) a test ad → the server marks the retry ready. Closing the ad costs nothing. */
  const startAdRetry = async () => {
    setError("");
    setBusy(true);
    try {
      const r = await retryStart(server, date, q.id);
      // a new ticket uses one of today's retries (the server counts tickets); an unfinished one is picked up again
      if (retry && item.retry === "available") onRetryLeft(Math.max(0, retry.left - 1));
      if (r.state === "claimed") onAnswered({ ...item, retry: "claimed" }, null);
      else {
        onAnswered({ ...item, retry: "issued" }, null);
        setAdTicket({ ticket: r.ticket, ms: r.minWatchMs + 500 });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const adFinished = async (result: RewardedAdResult) => {
    const t = adTicket;
    setAdTicket(null);
    if (!t || result !== "completed") return;
    try {
      await retryClaim(server, date, q.id, t.ticket);
      onAnswered({ ...item, retry: "claimed" }, null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const closePopup = (then?: () => void) => {
    const was = popup;
    popupOpen.current = false;
    setPopup(null);
    if (was && (was.kind === "paid" || was.kind === "all")) publishBalance(server);
    then?.();
  };
  const retryPayout = async () => {
    if (!item.result || !popup || popup.kind !== "unconfirmed") return;
    setPopup({ ...popup, retry: "busy" });
    try {
      // the same answer again: the grant is idempotent per (account, date, level), a paid one is never paid twice
      const r = await sendAnswer(server, date, q.id, item.result.answer);
      const coins = r.reward?.coins ?? 0, bonus = r.reward?.allClear ?? 0;
      if (coins + bonus > 0) {
        onAnswered(item, r.reward ?? null);
        setPopup(bonus > 0 ? { kind: "all", level, coins, bonus } : { kind: "paid", level, coins });
        cue(bonus > 0 ? "special" : "reward");
      } else setPopup({ kind: "unconfirmed", level, retry: "failed" });
    } catch {
      setPopup({ kind: "unconfirmed", level, retry: "failed" });
    }
  };
  // the table is the one the player plays on: equipped dice skin and board surface (guests and unequipped get the default)
  const look = useOwnLook();
  const theme = useBoardTheme(equippedBoard(look));
  const turn = q.objective !== "probability" && pos;
  const game: MultiGame | null = turn ? {
    dice: pos.dice.map((value, id) => ({ id, value, held: !!(held & (1 << id)) })), order, cards: pos.duel && pos.opponent?.card ? [pos.card, pos.opponent.card] : [pos.card], player: 0,
    round: Math.max(1, pos.round), rolls: 3 - pos.rollsLeft, done: false, winners: [], seed: 0, rng: [0], actions: 0,
  } : null;
  const heldCount = [0, 1, 2, 3, 4].filter((i) => held & (1 << i)).length;
  const keptKey = turn ? keepKey(pos.dice.filter((_, i) => held & (1 << i))) : "";
  const verdict = answered && item.result ? (item.result.correct ? tr("정답") : tr("오답")) : "";
  const popupNode = popup && <PuzzleRewardPopup state={popup} hasNext={hasNext} allCleared={allCleared} onContinue={() => closePopup()} onNext={() => closePopup(onNext)} onBack={() => closePopup(onBack)} onRetry={() => void retryPayout()} onAdRetry={popup.kind === "wrong" && retryOffer ? () => closePopup(() => void startAdRetry()) : undefined} />;
  const retryNode = (retryOffer || retryReady || adTicket) && (
    <div className="daily-retry-row">
      {retryReady ? <p role="status">{t("daily.retry.ready")}</p>
        : retryOffer && <button type="button" className="secondary" disabled={busy} onClick={() => void startAdRetry()}>{t("daily.retry.button")}</button>}
      {retryOffer && retry && <small>{t("daily.retry.left", { n: retry.left })}</small>}
      {adTicket && <RewardedAdDialog durationMs={adTicket.ms} onFinish={(r) => void adFinished(r)} />}
    </div>
  );
  const leave = (
    <div className="game-tools solo-tools">
      <button className="text-button" onClick={onBack} aria-label={tr("돌아가기")} title={tr("돌아가기")}><LogOut size={15} /> <span className="tool-label">{tr("돌아가기")}</span></button>
    </div>
  );
  if (!(turn && game)) {
    // a probability question (kept for old banks): choices in a plain card
    return (
      <div className="daily-puzzle-card" ref={cardRef}>
        <h2>{q.prompt}</h2>
        {q.choices && (
          <div className="daily-choices">
            {pos && <p className="daily-kept">{tr("남긴 주사위:")} {pos.dice.filter((v) => v > 0).join(" · ")}</p>}
            {q.choices.map((c) => (
              <button key={c.id} className={"secondary" + (item.result?.answer === "o:" + c.id ? " chosen" : "")} disabled={!canAnswer} onClick={() => void submit("o:" + c.id)}>{c.id}. {c.label}</button>
            ))}
          </div>
        )}
        {!answered && !closed && !signedIn() && <p className="econ-note">{tr("오늘의 퍼즐은 로그인하면 풀 수 있어요. 지난 퍼즐은 누구나 풀 수 있어요.")}</p>}
        {error && <p role="alert" className="error">{error}</p>}
        {retryNode}
        {popupNode}
      </div>
    );
  }
  return (
    <div className="daily-puzzle-card" ref={cardRef}>
      <p className="daily-prompt"><b>{q.prompt.replace(/\s*\(기대 최종점수 기준\)$/, "")}</b>{eyebrow(q) && <small>{eyebrow(q)}</small>}</p>
      <div className="game-grid solo-grid">
        <div className="game-left">
          <div className="score-summary solo-summary" aria-label={tr("퍼즐 진행")}>
            <div className="tone-me" data-role="human">
              <span>{tr("현재 점수")}</span>
              <strong>{total(pos.card)}<small>{tr("점")}</small></strong>
            </div>
            {pos.opponent && (
              <div className="solo-best">
                <span data-short={tr("상대")} data-long={tr("상대")}>{tr("상대")}</span>
                <strong>{pos.opponent.total}<small>{tr("점")}</small></strong>
              </div>
            )}
            <div className="round">
              <span>{tr("라운드")}</span>
              <strong>{Math.min(12, pos.round)}<small>/ 12</small></strong>
            </div>
            <BonusChip card={pos.card} />
            {leave}
          </div>
          <section className={"game-board throw-tray" + theme.className} style={theme.style} ref={boardRef} aria-label={tr("퍼즐 보드")}>
            <BoardFx itemId={look.board} level={look.boardLv ?? 1} host={boardRef} />
            <SynergyFx dice={look.dice} board={look.board} level={Math.min(look.diceLv ?? 1, look.boardLv ?? 1)} host={boardRef} />
            <div className="board-top">
              <span className="turn-indicator"><i />{verdict || (q.prompt.includes("남기고") ? tr("킵 판단") : tr("점수 선택"))}</span>
              <span>{tr("굴림")} <b>{3 - pos.rollsLeft}</b> / 3</span>
            </div>
            {/* the same table as a real game: the player's renderer setting, the hold shelf and die order. The dice lie as the puzzle sets them (no throw), scattered like a settled throw */}
            <DiceArea state={game} colors={diceLookOf(look)} material={diceMaterialOf(look)} interactive={canAnswer && pos.rollsLeft > 0} animate scatter={seedOf(q.id)} onToggle={(id) => setHeld((m) => m ^ (1 << id))} onOrder={setOrder} />
            <div className="roll-area">
              <button className="primary roll-button" disabled={!canAnswer || pos.rollsLeft === 0 || heldCount === 5} onClick={() => void submit(keptKey)}>
                <Dices size={20} />
                {rollLabel(heldCount)}
                <span>{pos.rollsLeft}{tr("회 남음")}</span>
              </button>
              {canAnswer && pos.rollsLeft === 0 && <p>{tr("점수 칸을 선택하세요")}</p>}
            </div>
          </section>
          {pos.duel && pos.opponent && <p className="solo-pace">{tr("남은 칸")} {12 - Object.keys(pos.opponent.card ?? {}).length}{tr("개 ·")} {pos.duel.youFirst ? tr("내가 선공") : tr("상대가 먼저 둠")}{pos.opponent.finished ? tr(" · 경기 종료") : ""}</p>}
          {!answered && !closed && !signedIn() && <p className="econ-note">{tr("오늘의 퍼즐은 로그인하면 풀 수 있어요. 지난 퍼즐은 누구나 풀 수 있어요.")}</p>}
          {error && <p role="alert" className="error">{error}</p>}
          {retryNode}
        </div>
        <div className="multi-scores solo-scores">
          <MultiScoreboard state={game} labels={game.cards.length > 1 ? [tr("나"), tr("상대")] : [tr("나")]} pinned={0} select={canAnswer ? (c: Category) => void submit(scoreKey(c)) : undefined} />
        </div>
        <BoardSplitter />
      </div>
      {popupNode}
    </div>
  );
}

export const categoryLabel = (c: Category) => names[c];
export const allCategories = categories;
