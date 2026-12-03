import { useEffect, useRef, useState } from "react";
import { BookOpen, CalendarDays, Check, Coins, Lightbulb, Puzzle, Share2, Swords, X } from "lucide-react";
import { DiceArea } from "../DiceArea";
import { MultiScoreboard } from "../MultiScoreboard";
import { total, upper, type Category } from "../engine";
import type { MultiGame } from "../multi-engine";
import { cue } from "../feedback/feedback";
import { LEVEL_LABELS, keepKey, scoreKey } from "./puzzles/types";
import { PRACTICE, type PracticeQuestion } from "./daily-tutorial-data";
import type { PuzzleRewards } from "./client";
import "../onboarding.css";
import "./daily.css";

/**
 * DAILY-TUTORIAL-1 (D-1161): the 오늘의 요트 guide. Eight short pages: what it is, the official challenge vs practice,
 * the strategy puzzle, three hands-on practice puzzles on the real puzzle UI, answer / reward, records / share.
 *
 * Everything here is local. The practice puzzles are fixed hand-made questions (checked against the DP solver in
 * tests/daily-tutorial.test.ts) and never call the server, so opening, finishing or skipping the guide cannot touch
 * the official attempt count, a puzzle submission, coins, quests, achievements or records. Coin amounts come from
 * the server's `rewards` when the page has them; otherwise the wording stays general.
 */
const PAGES = ["오늘의 요트", "도전과 연습", "전략 퍼즐", "연습 1", "연습 2", "연습 3", "해설과 보상", "기록과 공유"] as const;
const LAST = PAGES.length - 1;

export type DailyTutorialProps = { rewards?: PuzzleRewards | null; ranking?: boolean; onClose: (reason: "done" | "skip") => void };

export function DailyTutorial({ rewards, ranking, onClose }: DailyTutorialProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const reason = useRef<"done" | "skip">("skip");
  const [step, setStep] = useState(0);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal?.();
  }, []);
  useEffect(() => {
    document.querySelector(".daily-tutorial .onboarding-body")?.scrollTo?.(0, 0);
  }, [step]);
  const close = (why: "done" | "skip") => {
    reason.current = why;
    dialog.current?.close();
  };
  const practice = step >= 3 && step <= 5;
  return (
    <dialog ref={dialog} className="modal onboarding-dialog daily-tutorial" aria-labelledby="daily-tutorial-title" onClose={() => onClose(reason.current)}>
      <div className="onboarding" data-step={step}>
        <header className="onboarding-head">
          <h2 id="daily-tutorial-title"><BookOpen size={18} aria-hidden="true" /> 오늘의 요트 사용법</h2>
          <button type="button" className="text-button onboarding-skip" onClick={() => close(step === LAST ? "done" : "skip")}><X size={16} aria-hidden="true" /> {step === LAST ? "닫기" : "건너뛰기"}</button>
        </header>
        <ol className="onboarding-steps" aria-label={`${step + 1}/${PAGES.length}단계 · ${PAGES[step]}`}>
          {PAGES.map((label, index) => <li key={label} data-state={index < step ? "done" : index === step ? "current" : "next"} aria-current={index === step ? "step" : undefined}><span className="sr-only">{label}</span></li>)}
        </ol>
        <div className="onboarding-body">
          {step === 0 && <Purpose />}
          {step === 1 && <Official ranking={!!ranking} />}
          {step === 2 && <PuzzleIntro rewards={rewards ?? null} />}
          {practice && <Practice key={PRACTICE[step - 3].id} question={PRACTICE[step - 3]} index={step - 3} last={step === 5} onNext={() => setStep(step + 1)} />}
          {step === 6 && <Reward rewards={rewards ?? null} />}
          {step === 7 && <Records />}
        </div>
        <footer className="onboarding-nav">
          <button type="button" className="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>이전</button>
          {step === LAST ? (
            <button type="button" className="primary" onClick={() => close("done")}><Check size={17} aria-hidden="true" /> 오늘의 요트 시작하기</button>
          ) : practice ? (
            <button type="button" className="text-button" onClick={() => setStep(step + 1)}>이 단계 건너뛰기</button>
          ) : (
            <button type="button" className="primary" onClick={() => setStep(step + 1)}>다음</button>
          )}
        </footer>
      </div>
    </dialog>
  );
}

function Purpose() {
  return (
    <section className="onboarding-page" aria-labelledby="dt-purpose">
      <h3 id="dt-purpose">매일 새로 열리는 두 가지</h3>
      <ul className="onboarding-facts">
        <li><CalendarDays size={18} aria-hidden="true" /> <span><b>오늘의 도전</b> · 모두가 같은 주사위로 한 판을 해요. 내 점수를 하루 단위로 남기고 비교할 수 있어요.</span></li>
        <li><Puzzle size={18} aria-hidden="true" /> <span><b>오늘의 퍼즐</b> · 정확히 계산된 판단 문제를 풀고 해설로 배워요.</span></li>
      </ul>
      <p className="onboarding-note">한국 시간 자정에 새 도전과 퍼즐로 바뀌어요. 화면 위에 다음 도전까지 남은 시간이 보여요.</p>
    </section>
  );
}

function Official({ ranking }: { ranking: boolean }) {
  return (
    <section className="onboarding-page" aria-labelledby="dt-official">
      <h3 id="dt-official">공식 도전과 연습</h3>
      <ul className="onboarding-facts">
        <li><Swords size={18} aria-hidden="true" /> <span><b>공식 도전</b> · 하루 한 번, 이어서 할 수는 있어요. 끝낸 점수가 오늘의 기록이 돼요.{ranking ? " 추가 도전이 열려 있으면 최고 기록을 더 올릴 수 있어요." : ""}</span></li>
        <li><Lightbulb size={18} aria-hidden="true" /> <span><b>같은 주사위로 연습</b> · 공식 도전을 끝낸 뒤에 열려요. 같은 주사위로 다른 선택을 해 볼 수 있고, 기록과 보상에는 들어가지 않아요.</span></li>
      </ul>
      <p className="onboarding-note">공식 도전과 퍼즐 답은 로그인해야 기록돼요. 로그인 없이는 지난 도전·지난 퍼즐을 연습할 수 있어요.</p>
    </section>
  );
}

function PuzzleIntro({ rewards }: { rewards: PuzzleRewards | null }) {
  return (
    <section className="onboarding-page" aria-labelledby="dt-puzzle">
      <h3 id="dt-puzzle">전략 퍼즐은 이렇게 풀어요</h3>
      <ol className="onboarding-flow">
        <li><b>난이도</b> {LEVEL_LABELS.intro}·{LEVEL_LABELS.normal}·{LEVEL_LABELS.advanced} 세 문제가 열려요. 난이도마다 하루 한 번 풀 수 있어요.</li>
        <li><b>문제 유형</b> 남길 주사위, 기록할 칸, 승리 확률처럼 상황이 다른 문제가 나와요. 문제 위에 무엇을 기준으로 고르는지 적혀 있어요.</li>
        <li><b>답 제출</b> 주사위를 눌러 남길 주사위를 정하고 굴리기 버튼을 누르거나, 점수판에서 기록할 칸을 눌러요. 누르면 바로 제출돼요.</li>
      </ol>
      <p className="onboarding-note">{rewards?.enabled ? "처음 낸 답이 채점돼요. 다음 세 문제로 직접 해 봐요." : "처음 낸 답이 채점돼요. 이제 직접 해 봐요."} 연습 문제는 서버에 아무것도 보내지 않아요.</p>
    </section>
  );
}

function Practice({ question, index, last, onNext }: { question: PracticeQuestion; index: number; last: boolean; onNext: () => void }) {
  const [held, setHeld] = useState(0);
  const [answer, setAnswer] = useState<string | null>(null);
  const card = useRef<HTMLElement>(null);
  const right = answer !== null && question.correct.includes(answer);
  const turn = question.rollsLeft > 0;
  const game: MultiGame = {
    dice: question.dice.map((value, id) => ({ id, value, held: !!(held & (1 << id)) })), order: [0, 1, 2, 3, 4], cards: [question.card], player: 0,
    round: question.round, rolls: 3 - question.rollsLeft, done: false, winners: [], seed: 0, rng: [0], actions: 0,
  };
  const heldCount = [0, 1, 2, 3, 4].filter((i) => held & (1 << i)).length;
  const open = answer === null;
  const submit = (key: string) => {
    if (!open) return;
    setAnswer(key);
    cue(question.correct.includes(key) ? "confirm" : "error", card.current);
  };
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (answer !== null) resultRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }, [answer]);
  const retry = () => { setAnswer(null); setHeld(0); };
  return (
    <section className="onboarding-page daily-tutorial-practice" aria-labelledby="dt-practice" ref={card}>
      <p className="daily-eyebrow">연습 문제 {index + 1}/{PRACTICE.length} · 기록에 남지 않아요</p>
      <h3 id="dt-practice">{question.title}</h3>
      <p>{question.prompt}</p>
      <ul className="daily-facts" aria-label="현재 상황">
        <li>라운드 {question.round}/12</li>
        <li>{turn ? `굴림 ${question.rollsLeft}회 남음` : "굴림 끝"}</li>
        <li>{total(question.card)}점 · 상단 {upper(question.card)}/63</li>
      </ul>
      <div className="game-board throw-tray daily-puzzle-board">
        <DiceArea state={game} interactive={open && turn} animate={false} onToggle={(id) => setHeld((m) => m ^ (1 << id))} forceRenderer="2.5d" />
        <div className="roll-area">
          {turn && <button type="button" className="primary" disabled={!open || heldCount === 5} onClick={() => submit(keepKey(question.dice.filter((_, i) => held & (1 << i))))}>
            {heldCount === 0 ? "모두 다시 굴리기" : heldCount === 5 ? "굴릴 주사위가 없어요" : `${heldCount}개 남기고 ${5 - heldCount}개 굴리기`}
          </button>}
          {open && <p>{turn ? "남길 주사위를 눌러 고른 뒤 굴리기 버튼을 눌러요" : "기록할 칸을 골라요"}</p>}
        </div>
      </div>
      <MultiScoreboard state={game} labels={["나"]} pinned={0} select={open && !turn ? (c: Category) => submit(scoreKey(c)) : undefined} />
      {answer !== null && (
        <div ref={resultRef} className={"daily-result " + (right ? "is-correct" : "is-wrong")} role="status" aria-live="polite">
          <div className="daily-verdict"><h4>{right ? "정답이에요!" : "아쉬워요"}</h4></div>
          <p>{right ? question.why : `${question.wrong[answer] ?? question.fallbackWrong} ${question.why}`}</p>
          <div className="daily-next">
            {!right && <button type="button" className="secondary" onClick={retry}>다시 해 보기</button>}
            <button type="button" className="primary" onClick={onNext}>{last ? "다음" : "다음 연습"}</button>
          </div>
        </div>
      )}
    </section>
  );
}

function Reward({ rewards }: { rewards: PuzzleRewards | null }) {
  return (
    <section className="onboarding-page" aria-labelledby="dt-reward">
      <h3 id="dt-reward">해설과 보상</h3>
      <ul className="onboarding-facts">
        <li><Lightbulb size={18} aria-hidden="true" /> <span>답을 내면 바로 정답 여부와 <b>핵심 전략</b>이 보여요. 행동별 점수를 비교하고, 최선보다 얼마나 손해인지도 확인할 수 있어요.</span></li>
        <li><Coins size={18} aria-hidden="true" /> <span>{rewards?.enabled
          ? <>처음 맞힌 난이도마다 코인을 받아요(쉬움 {rewards.intro} · 보통 {rewards.normal} · 어려움 {rewards.advanced}). 세 문제를 모두 맞히면 보너스 +{rewards.allClear}코인이 더해져요.</>
          : <>맞힌 난이도마다 코인을 받아요. 세 문제를 모두 맞히면 보너스가 더해져요. 받는 양은 퍼즐 화면에 표시돼요.</>}</span></li>
      </ul>
      <p className="onboarding-note">틀려도 괜찮아요. 해설을 보고 내일 다시 도전할 수 있어요. 이 안내와 연습 문제로는 코인을 받지 않아요.</p>
    </section>
  );
}

function Records() {
  return (
    <section className="onboarding-page" aria-labelledby="dt-records">
      <h3 id="dt-records">기록, 지난 도전, 공유</h3>
      <ul className="onboarding-facts">
        <li><CalendarDays size={18} aria-hidden="true" /> <span><b>내 기록</b> · 개인 최고, 평균, 연속 참여, 퍼즐 정답 수를 한눈에 볼 수 있어요.</span></li>
        <li><Puzzle size={18} aria-hidden="true" /> <span><b>지난 도전</b> · 공개된 지난 날짜의 주사위와 퍼즐을 다시 풀 수 있어요. 공식 기록과 보상에는 들어가지 않아요.</span></li>
        <li><Share2 size={18} aria-hidden="true" /> <span><b>결과 공유</b> · 공식 도전을 끝내면 공유할 수 있어요. 친구는 같은 날의 주사위로 도전해요. 주사위 눈은 공유에 들어가지 않아요.</span></li>
      </ul>
      <p className="onboarding-note">이 안내는 오늘의 요트 화면의 ‘사용법’과 설정의 도움말에서 다시 볼 수 있어요.</p>
    </section>
  );
}
