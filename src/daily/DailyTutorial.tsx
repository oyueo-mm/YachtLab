import { useEffect, useRef, useState } from "react";
import { BookOpen, X } from "lucide-react";
import { DiceArea } from "../DiceArea";
import { MultiScoreboard } from "../MultiScoreboard";
import { total, upper, type Category } from "../engine";
import type { MultiGame } from "../multi-engine";
import { cue } from "../feedback/feedback";
import { t, type MessageKey } from "../i18n";
import { Spotlight } from "../ui/Spotlight";
import { LEVEL_LABELS, keepKey, scoreKey } from "./puzzles/types";
import { PRACTICE, type PracticeQuestion } from "./daily-tutorial-data";
import type { PuzzleRewards } from "./client";
import "../onboarding.css";
import "./daily.css";

/**
 * TUTORIAL-ACTION-1 (replaces the eight text pages of DAILY-TUTORIAL-1, D-1161): the daily guide is hands-on.
 * Four steps, each one real action on the dimmed page, and each one moves on by itself when it is done:
 * pick a level, hold dice, hold dice for a straight, pick the best category (the answer check shows after each).
 *
 * Everything here is local. The practice puzzles are fixed hand-made questions (checked against the DP solver in
 * tests/daily-tutorial.test.ts) and never call the server, so opening, finishing or skipping the guide cannot touch
 * the official attempt count, a puzzle submission, coins, quests, achievements or records.
 */
const LAST = PRACTICE.length; // step 0 = level, steps 1..n = practice
const stepNames = () => [t("dt.page.2"), ...PRACTICE.map((q) => t(q.title))];
/** One short line per practice question; the spotlight asks for the real action. */
const HINTS: Record<string, { act: MessageKey; roll: MessageKey | null }> = {
  keep: { act: "dta.keep.act", roll: "dta.roll" },
  straight: { act: "dta.straight.act", roll: "dta.roll" },
  category: { act: "dta.category.act", roll: null },
};

export type DailyTutorialProps = { rewards?: PuzzleRewards | null; ranking?: boolean; onClose: (reason: "done" | "skip") => void };

export function DailyTutorial({ onClose }: DailyTutorialProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const reason = useRef<"done" | "skip">("skip");
  const [step, setStep] = useState(0);
  const STEPS = stepNames();
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal?.();
  }, []);
  const close = (why: "done" | "skip") => {
    reason.current = why;
    dialog.current?.close();
  };
  return (
    <dialog ref={dialog} className="modal onboarding-dialog daily-tutorial" aria-labelledby="daily-tutorial-title" onClose={() => onClose(reason.current)}>
      <div className="onboarding" data-step={step}>
        <header className="onboarding-head">
          <h2 id="daily-tutorial-title"><BookOpen size={18} aria-hidden="true" /> {t("dt.title")}</h2>
          <button type="button" className="text-button onboarding-skip" onClick={() => close("skip")}><X size={16} aria-hidden="true" /> {t("dt.skip")}</button>
        </header>
        <ol className="onboarding-steps" aria-label={t("dt.stepLabel", { n: step + 1, total: STEPS.length, name: STEPS[step] })}>
          {STEPS.map((name, index) => <li key={name} data-state={index < step ? "done" : index === step ? "current" : "next"} aria-current={index === step ? "step" : undefined}><span className="sr-only">{name}</span></li>)}
        </ol>
        <div className="onboarding-body">
          {step === 0 && <PickLevel onPicked={() => setStep(1)} />}
          {step > 0 && <Practice key={PRACTICE[step - 1].id} question={PRACTICE[step - 1]} index={step - 1} last={step === LAST} onNext={() => (step === LAST ? close("done") : setStep(step + 1))} />}
        </div>
      </div>
    </dialog>
  );
}

/** Step 1: choose a level, the way the puzzle page does. The choice only starts the practice; nothing is saved. */
function PickLevel({ onPicked }: { onPicked: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    if (!picked) return;
    const id = window.setTimeout(onPicked, 900);
    return () => window.clearTimeout(id);
  }, [picked, onPicked]);
  const levels = ["intro", "normal", "advanced"] as const;
  return (
    <section className="onboarding-page daily-tutorial-level" aria-labelledby="dt-level">
      <Spotlight selectors={[".daily-tutorial-level .daily-tutorial-levels"]} text={t("dta.level.spot")} step="level" />
      <h3 id="dt-level">{t("dt.puzzle.title")}</h3>
      <p>{t("dta.level.intro")}</p>
      <div className="daily-tutorial-levels" role="group" aria-label={t("dta.level.group")}>
        {levels.map((level) => <button key={level} type="button" className="secondary" aria-pressed={picked === level} disabled={!!picked && picked !== level} onClick={() => setPicked(level)}>{LEVEL_LABELS[level]}</button>)}
      </div>
      {picked && <p className="game-feedback" role="status">{t("dta.level.started", { level: LEVEL_LABELS[picked as typeof levels[number]] })}</p>}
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
  // a right answer moves on by itself once the one-line reason has been read (the button stays too)
  useEffect(() => {
    if (!right) return;
    const id = window.setTimeout(onNext, 2600);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [right]);
  const keptOk = turn && question.correct.includes(keepKey(question.dice.filter((_, i) => held & (1 << i))));
  const hint = HINTS[question.id] ?? HINTS.category;
  const spot = answer !== null ? null
    : !turn ? { sel: [".daily-tutorial-practice .multi-scoreboard"], text: t(hint.act) }
    : !keptOk ? { sel: [".daily-tutorial-practice .daily-puzzle-board .dice-themed", ".daily-tutorial-practice .daily-puzzle-board"], text: t(hint.act) }
    : { sel: [".daily-tutorial-practice .roll-area .primary"], text: hint.roll ? t(hint.roll) : "" };
  return (
    <section className="onboarding-page daily-tutorial-practice" aria-labelledby="dt-practice" ref={card}>
      <p className="daily-eyebrow">{t("dt.practice.eyebrow", { n: index + 1, total: PRACTICE.length })}</p>
      {spot && <Spotlight selectors={spot.sel} text={spot.text} step={question.id} />}
      <h3 id="dt-practice">{t(question.title)}</h3>
      <ul className="daily-facts" aria-label={t("dt.practice.facts")}>
        <li>{t("dt.practice.round", { n: question.round })}</li>
        <li>{turn ? t("dt.practice.rolls", { n: question.rollsLeft }) : t("dt.practice.rollsDone")}</li>
        <li>{t("dt.practice.score", { score: total(question.card), upper: upper(question.card) })}</li>
      </ul>
      <div className="game-board throw-tray daily-puzzle-board">
        <DiceArea state={game} interactive={open && turn} animate={false} onToggle={(id) => setHeld((m) => m ^ (1 << id))} forceRenderer="2.5d" />
        <div className="roll-area">
          {turn && <button type="button" className="primary" disabled={!open || heldCount === 5} onClick={() => submit(keepKey(question.dice.filter((_, i) => held & (1 << i))))}>
            {heldCount === 0 ? t("dt.practice.rollAll") : heldCount === 5 ? t("dt.practice.rollNone") : t("dt.practice.rollSome", { kept: heldCount, rest: 5 - heldCount })}
          </button>}
        </div>
      </div>
      <MultiScoreboard state={game} labels={[t("dt.practice.me")]} pinned={0} select={open && !turn ? (c: Category) => submit(scoreKey(c)) : undefined} />
      {answer !== null && (
        <div ref={resultRef} className={"daily-result " + (right ? "is-correct" : "is-wrong")} role="status" aria-live="polite">
          <div className="daily-verdict"><h4>{right ? t("dt.practice.right") : t("dt.practice.wrong")}</h4></div>
          <p>{right ? t(question.why) : `${t(question.wrong[answer] ?? question.fallbackWrong)} ${t(question.why)}`}</p>
          <div className="daily-next">
            {!right && <button type="button" className="secondary" onClick={retry}>{t("dt.practice.retry")}</button>}
            <button type="button" className="primary" onClick={onNext}>{last ? t("dt.next") : t("dt.practice.nextPractice")}</button>
          </div>
        </div>
      )}
    </section>
  );
}
