import { useEffect, useRef, useState } from "react";
import { BookOpen, CalendarDays, Check, Coins, Lightbulb, Puzzle, Share2, Swords, X } from "lucide-react";
import { DiceArea } from "../DiceArea";
import { MultiScoreboard } from "../MultiScoreboard";
import { total, upper, type Category } from "../engine";
import type { MultiGame } from "../multi-engine";
import { cue } from "../feedback/feedback";
import { t } from "../i18n";
import { Rich } from "../ui/Rich";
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
const PAGES = [0, 1, 2, 3, 4, 5, 6, 7] as const;
const LAST = PAGES.length - 1;
const pageName = (n: number) => t(`dt.page.${n}` as "dt.page.0");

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
          <h2 id="daily-tutorial-title"><BookOpen size={18} aria-hidden="true" /> {t("dt.title")}</h2>
          <button type="button" className="text-button onboarding-skip" onClick={() => close(step === LAST ? "done" : "skip")}><X size={16} aria-hidden="true" /> {step === LAST ? t("dt.close") : t("dt.skip")}</button>
        </header>
        <ol className="onboarding-steps" aria-label={t("dt.stepLabel", { n: step + 1, total: PAGES.length, name: pageName(step) })}>
          {PAGES.map((index) => <li key={index} data-state={index < step ? "done" : index === step ? "current" : "next"} aria-current={index === step ? "step" : undefined}><span className="sr-only">{pageName(index)}</span></li>)}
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
          <button type="button" className="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>{t("dt.prev")}</button>
          {step === LAST ? (
            <button type="button" className="primary" onClick={() => close("done")}><Check size={17} aria-hidden="true" /> {t("dt.start")}</button>
          ) : practice ? (
            <button type="button" className="text-button" onClick={() => setStep(step + 1)}>{t("dt.skipStep")}</button>
          ) : (
            <button type="button" className="primary" onClick={() => setStep(step + 1)}>{t("dt.next")}</button>
          )}
        </footer>
      </div>
    </dialog>
  );
}

function Purpose() {
  return (
    <section className="onboarding-page" aria-labelledby="dt-purpose">
      <h3 id="dt-purpose">{t("dt.purpose.title")}</h3>
      <ul className="onboarding-facts">
        <li><CalendarDays size={18} aria-hidden="true" /> <span><Rich k="dt.purpose.challenge" /></span></li>
        <li><Puzzle size={18} aria-hidden="true" /> <span><Rich k="dt.purpose.puzzle" /></span></li>
      </ul>
      <p className="onboarding-note">{t("dt.purpose.note")}</p>
    </section>
  );
}

function Official({ ranking }: { ranking: boolean }) {
  return (
    <section className="onboarding-page" aria-labelledby="dt-official">
      <h3 id="dt-official">{t("dt.official.title")}</h3>
      <ul className="onboarding-facts">
        <li><Swords size={18} aria-hidden="true" /> <span><Rich k="dt.official.official" />{ranking ? t("dt.official.extra") : ""}</span></li>
        <li><Lightbulb size={18} aria-hidden="true" /> <span><Rich k="dt.official.practice" /></span></li>
      </ul>
      <p className="onboarding-note">{t("dt.official.note")}</p>
    </section>
  );
}

function PuzzleIntro({ rewards }: { rewards: PuzzleRewards | null }) {
  return (
    <section className="onboarding-page" aria-labelledby="dt-puzzle">
      <h3 id="dt-puzzle">{t("dt.puzzle.title")}</h3>
      <ol className="onboarding-flow">
        <li><Rich k="dt.puzzle.levels" params={{ levels: `${LEVEL_LABELS.intro}·${LEVEL_LABELS.normal}·${LEVEL_LABELS.advanced}` }} /></li>
        <li><Rich k="dt.puzzle.kinds" /></li>
        <li><Rich k="dt.puzzle.submit" /></li>
      </ol>
      <p className="onboarding-note">{t(rewards?.enabled ? "dt.puzzle.noteGraded" : "dt.puzzle.noteNow")}</p>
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
      <p className="daily-eyebrow">{t("dt.practice.eyebrow", { n: index + 1, total: PRACTICE.length })}</p>
      <h3 id="dt-practice">{t(question.title)}</h3>
      <p>{t(question.prompt)}</p>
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
          {open && <p>{turn ? t("dt.practice.hintKeep") : t("dt.practice.hintScore")}</p>}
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

function Reward({ rewards }: { rewards: PuzzleRewards | null }) {
  return (
    <section className="onboarding-page" aria-labelledby="dt-reward">
      <h3 id="dt-reward">{t("dt.reward.title")}</h3>
      <ul className="onboarding-facts">
        <li><Lightbulb size={18} aria-hidden="true" /> <span><Rich k="dt.reward.explain" /></span></li>
        <li><Coins size={18} aria-hidden="true" /> <span>{rewards?.enabled
          ? t("dt.reward.coinsOn", { levels: `${LEVEL_LABELS.intro} ${rewards.intro} · ${LEVEL_LABELS.normal} ${rewards.normal} · ${LEVEL_LABELS.advanced} ${rewards.advanced}`, bonus: rewards.allClear })
          : t("dt.reward.coinsOff")}</span></li>
      </ul>
      <p className="onboarding-note">{t("dt.reward.note")}</p>
    </section>
  );
}

function Records() {
  return (
    <section className="onboarding-page" aria-labelledby="dt-records">
      <h3 id="dt-records">{t("dt.records.title")}</h3>
      <ul className="onboarding-facts">
        <li><CalendarDays size={18} aria-hidden="true" /> <span><Rich k="dt.records.mine" /></span></li>
        <li><Puzzle size={18} aria-hidden="true" /> <span><Rich k="dt.records.past" /></span></li>
        <li><Share2 size={18} aria-hidden="true" /> <span><Rich k="dt.records.share" /></span></li>
      </ul>
      <p className="onboarding-note">{t("dt.records.note")}</p>
    </section>
  );
}
