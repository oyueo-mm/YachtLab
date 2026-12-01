import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, XCircle } from "lucide-react";
import { DiceArea } from "../DiceArea";
import { MultiScoreboard } from "../MultiScoreboard";
import { categories, names, total, upper, type Category } from "../engine";
import type { MultiGame } from "../multi-engine";
import { answer as sendAnswer, puzzles as loadPuzzles, signedIn, type PuzzleItem, type PuzzleReward, type PuzzleRewards } from "./client";
import { cue } from "../feedback/feedback";
import { PuzzleRewardPopup, type RewardPopupState } from "./PuzzleRewardPopup";
import { publishBalance } from "./balance";
import { KIND_NAMES, LEVEL_LABELS, keepKey, scoreKey, type ActionKey, type PuzzleLevel } from "./puzzles/types";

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
const fmtValue = (v: number, unit: string) => (unit === "%" ? (v * 100).toFixed(1) + "%" : v.toFixed(2) + "점");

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
  const turn = q.objective !== "probability" && pos;
  const game: MultiGame | null = turn ? {
    dice: pos.dice.map((value, id) => ({ id, value, held: !!(held & (1 << id)) })), order: [0, 1, 2, 3, 4], cards: [pos.card], player: 0,
    round: Math.max(1, pos.round), rolls: 3 - pos.rollsLeft, done: false, winners: [], seed: 0, rng: [0], actions: 0,
  } : null;
  const heldCount = [0, 1, 2, 3, 4].filter((i) => held & (1 << i)).length;
  const keptKey = turn ? keepKey(pos.dice.filter((_, i) => held & (1 << i))) : "";
  return (
    <article className="daily-puzzle-card" ref={cardRef}>
      <p className="daily-eyebrow">{eyebrow(q)}</p>
      <h2>{q.prompt.replace(/\s*\(기대 최종점수 기준\)$/, "")}</h2>
      {turn && game && (
        <>
          <ul className="daily-facts" aria-label="현재 상황">
            <li>라운드 {pos.round}/12</li>
            <li>{pos.rollsLeft > 0 ? `굴림 ${pos.rollsLeft}회 남음` : "굴림 끝"}</li>
            <li>{total(pos.card)}점 · 상단 {upper(pos.card)}/63</li>
            {pos.opponent && <li>상대 {pos.opponent.total}점{pos.opponent.finished ? " (경기 종료)" : " (진행 중)"}</li>}
          </ul>
          <div className="game-board throw-tray daily-puzzle-board">
            <DiceArea state={game} interactive={canAnswer && pos.rollsLeft > 0} animate={false} onToggle={(id) => setHeld((m) => m ^ (1 << id))} forceRenderer="2.5d" />
            <div className="roll-area">
              {pos.rollsLeft > 0 && (
                <button className="primary" disabled={!canAnswer || heldCount === 5} onClick={() => void submit(keptKey)}>{rollLabel(heldCount)}</button>
              )}
              {!answered && <p>{pos.rollsLeft > 0 ? "남길 주사위를 누르거나 기록할 칸을 고르세요" : "기록할 칸을 고르세요"}</p>}
            </div>
          </div>
          <MultiScoreboard state={game} labels={["나"]} select={canAnswer ? (c: Category) => void submit(scoreKey(c)) : undefined} />
        </>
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

/* ---- result: instant verdict, reward, my vs best value, recommended dice, core strategy first, details folded ---- */
const PIPS: Record<number, [number, number][]> = {
  1: [[2, 2]], 2: [[1, 1], [3, 3]], 3: [[1, 1], [2, 2], [3, 3]], 4: [[1, 1], [3, 1], [1, 3], [3, 3]],
  5: [[1, 1], [3, 1], [2, 2], [1, 3], [3, 3]], 6: [[1, 1], [3, 1], [1, 2], [3, 2], [1, 3], [3, 3]],
};
export function MiniDie({ face, size = 30 }: { face: number; size?: number }) {
  return (
    <svg className="daily-die" width={size} height={size} viewBox="0 0 4 4" role="img" aria-label={`주사위 ${face}`}>
      <rect x="0.15" y="0.15" width="3.7" height="3.7" rx="0.7" fill="#fff" stroke="currentColor" strokeWidth="0.18" />
      {(PIPS[face] ?? []).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.27" fill="currentColor" />)}
    </svg>
  );
}

/** The action as something a player reads: kept dice as dice icons, a category name, or the answer choice. */
export function ActionView({ action, label, dice, small = false }: { action: ActionKey; label: string; dice?: number[]; small?: boolean }) {
  if (action.startsWith("k:")) {
    const kept = action.slice(2).split("").map(Number).filter((n) => n >= 1 && n <= 6);
    const total = dice?.length ?? 5;
    return (
      <span className="daily-action">
        {kept.length ? <span className="daily-action-dice" aria-label={`남길 주사위 ${kept.join(", ")}`}>{kept.map((f, i) => <MiniDie key={i} face={f} size={small ? 20 : 30} />)}</span> : null}
        <span>{kept.length === 0 ? "모두 다시 굴리기" : kept.length >= total ? "그대로 두기" : `나머지 ${total - kept.length}개 다시 굴리기`}</span>
      </span>
    );
  }
  return <span className="daily-action">{label}</span>;
}

/** Values as shown: points to 2 decimals, probabilities to 0.1 %. Gaps are the difference of the SHOWN values, so the numbers on screen always add up. */
const shown = (v: number, unit: string) => (unit === "%" ? Math.round(v * 1000) / 10 : Math.round(v * 100) / 100);
const fmtGapOf = (best: number, mine: number, unit: string) => {
  const gap = shown(best, unit) - shown(mine, unit);
  const rounded = unit === "%" ? Math.round(gap * 10) / 10 : Math.round(gap * 100) / 100;
  if (rounded > 0) return "−" + (unit === "%" ? rounded.toFixed(1) + "%p" : rounded.toFixed(2) + "점");
  return best - mine > 1e-9 ? (unit === "%" ? "0.1%p 미만" : "0.01점 미만") : "없음";
};

function PuzzleResult({ item, rewards, paid, allCleared, hasNext, onNext, onBack, resultRef }: {
  item: PuzzleItem; rewards: PuzzleRewards | null; paid: PuzzleReward | null; allCleared: boolean; hasNext: boolean; onNext: () => void; onBack: () => void;
  resultRef: React.RefObject<HTMLElement | null>;
}) {
  const key = item.key!, r = item.result!;
  const q = item.question;
  const probability = q.objective === "probability";
  const chosen = key.values.find((v) => v.key === r.answer);
  const bestVal = key.values[0];
  const expected = key.expected;
  const coins = (paid?.coins ?? 0) + (paid?.allClear ?? 0);
  const goalName = q.objective === "win" ? "승리 확률" : probability ? "확률" : "기대 최종점수";
  const [showAll, setShowAll] = useState(false);
  useEffect(() => { resultRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }, [resultRef]);
  const bestDice = q.position?.dice;
  // top 3, plus my choice when it ranks lower, so the comparison always contains it
  const top = key.values.slice(0, 3);
  const rows = showAll ? key.values : chosen && !top.some((v) => v.key === chosen.key) ? [...top, chosen] : top;
  const best = key.best.slice(0, 3).map((b) => key.values.find((x) => x.key === b)).filter((v): v is NonNullable<typeof v> => !!v);
  return (
    <section ref={resultRef} className={"daily-result " + (r.correct ? "is-correct" : "is-wrong")} aria-label="결과와 해설" aria-live="polite">
      <div className="daily-verdict">
        <h3>{r.correct ? "정답이에요!" : "아쉬워요"}</h3>
        {coins > 0 && <span className="daily-coin" role="status">+{coins}코인</span>}
        {!r.correct && rewards && <span className="daily-coin is-note">이 난이도는 내일 다시 도전할 수 있어요</span>}
      </div>

      {/* one summary: a correct answer is stated once; a wrong one shows mine, the best and the loss */}
      <dl className="daily-summary" aria-label="내 선택과 최선 비교">
        {r.correct ? (
          <div className="is-same">
            <dt>내 선택 · 최선</dt>
            <dd>{chosen ? <ActionView action={chosen.key} label={chosen.label} dice={bestDice} /> : null}{!probability && chosen ? <b>{fmtValue(chosen.value, key.unit)}</b> : null}</dd>
          </div>
        ) : (
          <>
            <div>
              <dt>내 선택</dt>
              <dd>{chosen ? <ActionView action={chosen.key} label={chosen.label} dice={bestDice} /> : "—"}{!probability && chosen ? <b>{fmtValue(chosen.value, key.unit)}</b> : null}</dd>
            </div>
            {best.map((v) => (
              <div key={v.key} className="is-best">
                <dt>{probability ? "정답" : "최선"}</dt>
                <dd><ActionView action={v.key} label={v.label} dice={bestDice} />{!probability ? <b>{fmtValue(v.value, key.unit)}</b> : null}</dd>
              </div>
            ))}
            {!probability && chosen && bestVal && (
              <div className="is-loss"><dt>{goalName} 손실</dt><dd><b className="loss">{fmtGapOf(bestVal.value, chosen.value, key.unit)}</b></dd></div>
            )}
          </>
        )}
        {paid?.allClear ? <div className="is-allclear"><dt>전체 클리어</dt><dd><b>오늘의 퍼즐을 모두 풀었어요</b></dd></div> : null}
      </dl>

      <div className="daily-core">
        <h4>핵심 전략</h4>
        <ul>{key.explanation.slice(0, 2).map((line) => <li key={line}>{line}</li>)}</ul>
        {key.explanation.length > 2 && (
          <details><summary>설명 더 보기</summary><ul>{key.explanation.slice(2).map((line) => <li key={line}>{line}</li>)}</ul></details>
        )}
      </div>

      {!probability && (
        <div className="daily-values-wrap">
          <h4>행동별 {goalName} <small>{showAll ? `전체 ${key.values.length}개` : "상위 3개"}</small></h4>
          <ol className="daily-values" aria-label={`행동별 ${goalName}`}>
            {rows.map((v) => {
              const isBest = key.best.includes(v.key);
              const isMine = v.key === r.answer;
              const exp = expected && q.objective === "win" ? expected.find((e) => e.key === v.key)?.value : undefined;
              return (
                <li key={v.key} className={(isBest ? "best " : "") + (isMine ? "mine" : "")}>
                  <span className="daily-values-action"><ActionView action={v.key} label={v.label} dice={bestDice} small />{isBest ? <i className="tag best">최선</i> : null}{isMine ? <i className="tag mine">내 선택</i> : null}</span>
                  <span className="daily-values-num">
                    <b>{fmtValue(v.value, key.unit)}</b>
                    {!isBest && bestVal ? <small className="loss">{fmtGapOf(bestVal.value, v.value, key.unit)}</small> : null}
                    {exp !== undefined ? <small>기대 {fmtValue(exp, "점")}</small> : null}
                  </span>
                </li>
              );
            })}
          </ol>
          {key.values.length > 3 && <button className="secondary" onClick={() => setShowAll((x) => !x)}>{showAll ? "상위 3개만 보기" : `전체 ${key.values.length}개 비교 펼치기`}</button>}
        </div>
      )}

      <details className="daily-detail">
        <summary>상세 분석</summary>
        <p className="daily-model">계산 방식: {key.model}. {q.method === "exact" ? "정확 계산" : "확률적 추정"} · {KIND_NAMES[q.kind]}</p>
      </details>

      <div className="daily-next">
        {hasNext && <button className="primary" onClick={onNext}>다음 난이도 풀기</button>}
        {!hasNext && <button className="primary" onClick={onBack}>{allCleared ? "오늘의 도전하러 가기" : "돌아가기"}</button>}
      </div>
    </section>
  );
}

export const categoryLabel = (c: Category) => names[c];
export const allCategories = categories;
