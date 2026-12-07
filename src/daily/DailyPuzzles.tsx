import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, XCircle } from "lucide-react";
import { DiceArea } from "../DiceArea";
import { BoardFx, SynergyFx } from "../play/BoardFx";
import { equippedBoard, useOwnLook } from "../play/own-look";
import { diceLookOf, diceMaterialOf, useBoardTheme } from "../play/Looks";
import { MultiScoreboard } from "../MultiScoreboard";
import { categories, names, type Category } from "../engine";
import type { MultiGame } from "../multi-engine";
import { answer as sendAnswer, puzzles as loadPuzzles, signedIn, type PuzzleItem, type PuzzleReward, type PuzzleRewards } from "./client";
import { cue } from "../feedback/feedback";
import { PuzzleRewardPopup, type RewardPopupState } from "./PuzzleRewardPopup";
import { publishBalance } from "./balance";
import { KIND_NAMES, LEVEL_LABELS, keepKey, scoreKey, type PuzzleLevel } from "./puzzles/types";

/**
 * 오늘의 전략 퍼즐. The question comes without its answer; the server grades the first answer of a
 * member (today) and only then sends the key. Every optimal action is accepted. Closed days: anyone
 * can answer, the key comes with the grade, nothing is recorded.
 */
/** Goal line above the question: what the answer is judged by, then the kind when it adds something. */
const GOAL_NAMES: Record<string, string> = { expected: "기대 최종점수 최대화", win: "승리 확률 최대화", probability: "확률 문제" };
const eyebrow = (q: PuzzleItem["question"]) => {
  const goal = GOAL_NAMES[q.objective] ?? "";
  const kind = q.kind !== "expected" && q.kind !== "win" && q.kind !== "probability" ? KIND_NAMES[q.kind] : "";
  return [kind, goal, q.method === "estimate" ? "추정값" : ""].filter(Boolean).join(" · ");
};
/** The reroll button says how many dice stay and how many roll again. */
const rollLabel = (kept: number) => (kept === 0 ? "모두 다시 굴리기" : kept === 5 ? "굴릴 주사위가 없어요" : `${kept}개 남기고 ${5 - kept}개 굴리기`);

export default function DailyPuzzles({ server, date, closed, onBack, onAnswered }: { server: string; date: string; closed: boolean; onBack: () => void; onAnswered?: () => void }) {
  const [items, setItems] = useState<PuzzleItem[] | null>(null);
  const [rewards, setRewards] = useState<PuzzleRewards | null>(null);
  const [paid, setPaid] = useState<Record<string, PuzzleReward>>({});
  const [index, setIndex] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    loadPuzzles(server, date).then((r) => { setItems(r.puzzles); setRewards(r.rewards ?? null); }).catch((e: Error) => setError(e.message));
  }, [server, date]);
  if (error) return <p role="alert" className="error">{error}</p>;
  if (!items) return <p className="econ-note" role="status">퍼즐을 불러오는 중…</p>;
  if (!items.length) return <section className="econ-page daily-page"><p className="econ-note">이 날짜에는 퍼즐이 없어요.</p><button className="secondary" onClick={onBack}>돌아가기</button></section>;
  const item = items[index];
  const payable = !!rewards?.enabled && !closed;
  const cleared = items.filter((x) => x.result?.correct).length;
  const nextIndex = items.findIndex((x, i) => i !== index && !x.result);
  return (
    <section className="econ-page daily-page daily-puzzles" aria-labelledby="daily-puzzle-title">
      <div className="econ-head">
        <h1 id="daily-puzzle-title">{closed ? `지난 퍼즐 ${date}` : "오늘의 전략 퍼즐"}</h1>
        <button className="secondary" onClick={onBack}>돌아가기</button>
      </div>
      <PuzzleLevels items={items} index={index} rewards={payable ? rewards : null} cleared={cleared} closed={closed} onPick={setIndex} />
      <PuzzleCard key={item.question.id} server={server} date={date} closed={closed} item={item} rewards={payable ? rewards : null} paid={paid[item.question.id] ?? null}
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
    <div className="daily-levels" aria-label="오늘의 퍼즐 현황">
      <div role="tablist" aria-label="퍼즐 난이도" className="daily-level-tabs">
        {items.map((it, i) => {
          const level = it.question.level as PuzzleLevel;
          const state = it.result ? (it.result.correct ? "ok" : "no") : "";
          const sub = it.result ? (it.result.correct ? "클리어" : "오답") : rewards ? `${rewards[level]}코인` : "";
          return (
            <button key={it.question.id} role="tab" aria-selected={i === index} className={"daily-level-tab" + (i === index ? " active" : "") + (state ? " is-" + state : "")} onClick={() => onPick(i)}>
              <span className="daily-level-name">
                {it.result ? (it.result.correct ? <CheckCircle2 size={15} aria-hidden="true" /> : <XCircle size={15} aria-hidden="true" />) : <Circle size={15} aria-hidden="true" />}
                {LEVEL_LABELS[level]}
              </span>
              {sub && <small>{sub}</small>}
            </button>
          );
        })}
      </div>
      {rewards && !closed && items.length > 0 && <p className="daily-allclear">전체 클리어 {cleared}/{items.length} · 보너스 +{rewards.allClear}코인{cleared === items.length ? " 달성" : ""}</p>}
    </div>
  );
}

type CardProps = {
  server: string; date: string; closed: boolean; item: PuzzleItem; rewards: PuzzleRewards | null; paid: PuzzleReward | null;
  allCleared: boolean; hasNext: boolean; onNext: () => void; onBack: () => void;
  onAnswered: (next: PuzzleItem, reward: PuzzleReward | null) => void;
};
function PuzzleCard({ server, date, closed, item, rewards, paid, allCleared, hasNext, onNext, onBack, onAnswered }: CardProps) {
  const q = item.question;
  const pos = q.position;
  const [held, setHeld] = useState(0);
  const [order, setOrder] = useState<number[]>([0, 1, 2, 3, 4]);
  const boardRef = useRef<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cardRef = useRef<HTMLElement>(null);
  const resultRef = useRef<HTMLElement>(null);
  const answered = !!item.result && !!item.key;
  const canAnswer = !answered && !busy && (closed || signedIn());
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
      onAnswered({ ...item, result: r.result, key: r.key }, r.reward ?? null);
      // The popup follows the server's word: coins only when it reported a grant for THIS answer. A correct first answer
      // on a paying screen without one is shown as "not confirmed", never as paid. Repeats / reloads (first=false) get none.
      if (r.result.correct && r.first && rewards) {
        const coins = r.reward?.coins ?? 0, bonus = r.reward?.allClear ?? 0;
        if (coins + bonus > 0) {
          setPopup(bonus > 0 ? { kind: "all", level, coins, bonus } : { kind: "paid", level, coins });
          window.setTimeout(() => cue(bonus > 0 ? "special" : "reward"), 120);
        } else setPopup({ kind: "unconfirmed", level, retry: "idle" });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const closePopup = (then?: () => void) => {
    const was = popup;
    popupOpen.current = false;
    setPopup(null);
    if (was && was.kind !== "unconfirmed") publishBalance(server);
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
  return (
    <article className="daily-puzzle-card" ref={cardRef}>
      <p className="daily-eyebrow">{eyebrow(q)}</p>
      <h2>{q.prompt.replace(/\s*\(기대 최종점수 기준\)$/, "")}</h2>
      {turn && game && (
        <div className="daily-puzzle-split">
          <div className="daily-puzzle-left">
          <ul className="daily-facts" aria-label="현재 상황">
            <li>라운드 {pos.round}/12</li>
            <li>{pos.rollsLeft > 0 ? `굴림 ${pos.rollsLeft}회 남음` : "굴림 끝"}</li>
            {pos.opponent && <li>상대 {pos.opponent.total}점{pos.opponent.finished ? " (경기 종료)" : pos.duel ? ` · 남은 칸 ${12 - Object.keys(pos.opponent.card ?? {}).length}개 · ${pos.duel.youFirst ? "내가 선공" : "상대가 먼저 둠"}` : ""}</li>}
          </ul>
          <section className={"game-board throw-tray daily-puzzle-board" + theme.className} style={theme.style} ref={boardRef} aria-label="퍼즐 보드">
            <BoardFx itemId={look.board} level={look.boardLv ?? 1} host={boardRef} />
            <SynergyFx dice={look.dice} board={look.board} level={Math.min(look.diceLv ?? 1, look.boardLv ?? 1)} host={boardRef} />
            {/* the same table as a real game: the player's renderer setting, the hold shelf and die order. The dice lie as the puzzle sets them (no throw) */}
            <DiceArea state={game} colors={diceLookOf(look)} material={diceMaterialOf(look)} interactive={canAnswer && pos.rollsLeft > 0} animate onToggle={(id) => setHeld((m) => m ^ (1 << id))} onOrder={setOrder} />
            <div className="roll-area">
              {pos.rollsLeft > 0 && (
                <button className="primary" disabled={!canAnswer || heldCount === 5} onClick={() => void submit(keptKey)}>{rollLabel(heldCount)}</button>
              )}
            </div>
          </section>
          </div>
          <MultiScoreboard state={game} labels={game.cards.length > 1 ? ["나", "상대"] : ["나"]} pinned={0} select={canAnswer ? (c: Category) => void submit(scoreKey(c)) : undefined} />
        </div>
      )}
      {q.objective === "probability" && q.choices && (
        <div className="daily-choices">
          {pos && <p className="daily-kept">남긴 주사위: {pos.dice.filter((v) => v > 0).join(" · ")}</p>}
          {q.choices.map((c) => (
            <button key={c.id} className={"secondary" + (item.result?.answer === "o:" + c.id ? " chosen" : "")} disabled={!canAnswer} onClick={() => void submit("o:" + c.id)}>{c.id}. {c.label}</button>
          ))}
        </div>
      )}
      {!answered && !closed && !signedIn() && <p className="econ-note">오늘의 퍼즐 답과 해설은 로그인하면 볼 수 있어요. 지난 퍼즐은 누구나 풀 수 있어요.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {popup && <PuzzleRewardPopup state={popup} hasNext={hasNext} onContinue={() => closePopup()} onNext={() => closePopup(onNext)} onRetry={() => void retryPayout()} />}
      {answered && item.key && item.result && <PuzzleResult item={item} rewards={rewards} paid={paid} allCleared={allCleared} hasNext={hasNext} onNext={onNext} onBack={onBack} resultRef={resultRef} />}
    </article>
  );
}

/* ---- result: verdict and reward only (DAILY-UX-3). No explanation, no value comparison; the key stays out of the screen. ---- */
function PuzzleResult({ item, rewards, paid, allCleared, hasNext, onNext, onBack, resultRef }: {
  item: PuzzleItem; rewards: PuzzleRewards | null; paid: PuzzleReward | null; allCleared: boolean; hasNext: boolean; onNext: () => void; onBack: () => void;
  resultRef: React.RefObject<HTMLElement | null>;
}) {
  const r = item.result!;
  const coins = (paid?.coins ?? 0) + (paid?.allClear ?? 0);
  useEffect(() => { resultRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }, [resultRef]);
  return (
    <section ref={resultRef} className={"daily-result " + (r.correct ? "is-correct" : "is-wrong")} aria-label="결과" aria-live="polite">
      <div className="daily-verdict">
        <h3>{r.correct ? "정답이에요!" : "아쉬워요"}</h3>
        {coins > 0 && <span className="daily-coin" role="status">+{coins}코인</span>}
        {!r.correct && rewards && <span className="daily-coin is-note">이 난이도는 내일 다시 도전할 수 있어요</span>}
      </div>
      {paid?.allClear ? <p className="daily-allclear">오늘의 퍼즐을 모두 풀었어요</p> : null}
      <div className="daily-next">
        {hasNext && <button className="primary" onClick={onNext}>다음 난이도 풀기</button>}
        {!hasNext && <button className="primary" onClick={onBack}>{allCleared ? "오늘의 도전하러 가기" : "돌아가기"}</button>}
      </div>
    </section>
  );
}

export const categoryLabel = (c: Category) => names[c];
export const allCategories = categories;
