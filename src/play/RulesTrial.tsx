import { useRef, useState } from "react";
import { DieIcon } from "../Dice";
import { names, score, type Category } from "../engine";
import { tr } from "../i18n/tm";
import { Spotlight } from "../ui/Spotlight";
import { TutorialRules } from "./TutorialRules";
import { TRIAL, acceptedAnswers, isOpen, upperSoFar } from "./rules-lesson";

/** RULES-TUTORIAL-1, first page of the lesson: the goal and the turn in four lines, before any button is pressed. */
export function RulesGoal({ onDone }: { onDone: () => void }) {
  return (
    <section className="onboarding-page onboarding-goal" aria-label={tr("게임 목표")}>
      <h3>{tr("12칸을 높은 점수로 채우는 게임이에요")}</h3>
      <ol className="onboarding-goal-list">
        <li>
          <span className="tutorial-example-dice" aria-hidden="true">{[1, 3, 3, 5, 6].map((value, id) => <DieIcon key={id} value={value} aria-hidden="true" />)}</span>
          <strong>{tr("주사위 5개를 한 차례에 최대 3번 굴려요")}</strong>
        </li>
        <li>
          <strong>{tr("마음에 드는 주사위는 킵하고, 나머지만 다시 굴려요")}</strong>
          <small>{tr("킵한 주사위는 그대로라서 노리는 족보에 가까워져요.")}</small>
        </li>
        <li>
          <strong>{tr("굴림이 끝나면 12칸 중 한 칸에 점수를 적어요")}</strong>
          <small>{tr("칸마다 한 번씩만 쓸 수 있고, 맞는 족보가 없으면 0점을 적어요.")}</small>
        </li>
        <li>
          <strong>{tr("12칸이 다 차면 끝, 합계가 높은 쪽이 이겨요")}</strong>
          <small>{tr("상단 6칸 합계가 63점 이상이면 보너스 35점이에요.")}</small>
        </li>
      </ol>
      <button type="button" className="primary" onClick={onDone} autoFocus>{tr("직접 해 볼게요")}</button>
    </section>
  );
}

/**
 * RULES-TUTORIAL-1, last page: the learner decides where each fixed roll belongs, on a sheet that already has some
 * categories filled. Scores come from the real engine; each right pick gets a one-line reason and moves on with a button
 * (no timer, so the reason can be read). Nothing is recorded.
 */
export function RulesTrial({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Category | null>(null);
  const [locked, setLocked] = useState(false);
  const next = useRef<HTMLButtonElement>(null);
  const done = index >= TRIAL.length;
  if (done) return <RulesRecap onDone={onDone} />;
  const q = TRIAL[index];
  const answers = acceptedAnswers(q);
  const right = picked !== null && answers.includes(picked);
  const filledNow = (Object.keys(q.filled) as Category[]);
  const pick = (category: Category) => {
    if (right) return;
    if (!isOpen(q, category)) {
      setLocked(true);
      setPicked(null);
      return;
    }
    setLocked(false);
    setPicked(category);
    if (answers.includes(category)) window.setTimeout(() => next.current?.focus(), 0);
  };
  const advance = () => {
    setIndex(index + 1);
    setPicked(null);
    setLocked(false);
  };
  return (
    <section className="onboarding-page onboarding-quiz" aria-labelledby="ob-quiz">
      <Spotlight selectors={[".onboarding-quiz"]} text={tr("알맞은 칸을 눌러요")} step={`trial-${index}`} />
      <h3 id="ob-quiz">{tr("어느 칸에 기록할까요? (")}{index + 1}/{TRIAL.length})</h3>
      <p className="onboarding-quiz-prompt">{q.prompt}</p>
      <span className="tutorial-example-dice onboarding-quiz-dice" aria-label={tr("주사위 {p0}", { p0: q.dice.join(", ") })}>
        {q.dice.map((value, id) => <DieIcon key={id} value={value} aria-hidden="true" />)}
      </span>
      {filledNow.length > 0 && (
        <p className="onboarding-quiz-sheet" aria-label={tr("이미 적은 칸")}>
          {q.showUpper
            ? <span>{tr("상단")} <b>{upperSoFar(q)}</b>/63 · {tr("4칸 기록, 에이스부터 쿼드까지 눈 3개씩이에요")}</span>
            : <span>{tr("적은 칸 {p0}개", { p0: filledNow.length })}</span>}
        </p>
      )}
      <div className="onboarding-quiz-options" role="group" aria-label={tr("기록할 칸")}>
        {q.options.map((category) => {
          const open = isOpen(q, category);
          const state = !picked && !right ? undefined : !open ? "locked" : picked && answers.includes(category) && right ? "best" : category === picked ? "wrong" : "other";
          return (
            <button key={category} type="button" className="secondary" data-state={open ? state : "locked"} disabled={right}
              aria-pressed={open ? picked === category : undefined} onClick={() => pick(category)}>
              <span>{names[category]}</span>
              {!open ? <b>{tr("이미 기록 · {p0}점", { p0: q.filled[category] ?? 0 })}</b> : (picked || right) && <b>{score(q.dice, category)}{tr("점")}</b>}
            </button>
          );
        })}
      </div>
      {locked && <p className="onboarding-quiz-result wrong" role="status">{tr("이미 적은 칸은 다시 쓸 수 없어요. 칸마다 한 번씩만 기록해요.")}</p>}
      {picked && !right && (
        <p className="onboarding-quiz-result wrong" role="status">{tr("아쉬워요. {p0}은 {p1}점이에요. 다른 칸도 눌러 보세요.", { p0: names[picked], p1: score(q.dice, picked) })}</p>
      )}
      {right && <p className="game-feedback onboarding-quiz-result" role="status">{tr("정답이에요! ")}{q.tip}</p>}
      {right && <button ref={next} type="button" className="primary" onClick={advance}>{index + 1 < TRIAL.length ? tr("다음 문제") : tr("정리 보기")}</button>}
    </section>
  );
}

/** The close: the few rules to keep, plus the full category list for anyone who wants it (folded). */
function RulesRecap({ onDone }: { onDone: () => void }) {
  return (
    <section className="onboarding-page onboarding-recap" aria-label={tr("규칙 정리")}>
      <h3>{tr("이것만 기억하면 돼요")}</h3>
      <ul className="onboarding-recap-list">
        <li>{tr("굴림은 최대 3번, 원하는 주사위는 킵해요.")}</li>
        <li>{tr("칸마다 한 번씩, 맞는 족보가 없으면 0점을 적어요.")}</li>
        <li>{tr("지금 점수만 보지 말고 남은 칸도 생각해요.")}</li>
        <li>{tr("상단 63점이면 보너스 35점이에요.")}</li>
      </ul>
      <details className="onboarding-recap-more">
        <summary>{tr("모든 족보 보기")}</summary>
        <TutorialRules open />
      </details>
      <button type="button" className="primary" onClick={onDone} autoFocus>{tr("게임 시작하기")}</button>
    </section>
  );
}
