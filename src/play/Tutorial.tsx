import { useCallback, useEffect, useState } from "react";
import { Check, Dices } from "lucide-react";
import { DiceArea } from "../DiceArea";
import MobileQuickScore from "../MobileQuickScore";
import { createGame, transition, type Game } from "../engine";
import { playSfx } from "../sound";
import { useDiceBusy } from "../useDiceBusy";
import { diceRenderer, useSettings } from "../settings";
import { TutorialRules } from "./TutorialRules";
import { finishTutorial } from "./tutorial-progress";
import { t } from "../i18n";
import { Scoreboard } from "../Scoreboard";
import { Spotlight } from "../ui/Spotlight";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


const steps = live(() => ([
  { kind: "roll", values: [6, 6, 3, 2, 1], text: tr("굴려요") },
  { kind: "keep", id: 0, text: tr("킵해요") },
  { kind: "keep", id: 1, text: tr("하나 더 킵해요") },
  { kind: "release", id: 1, text: tr("다시 누르면 풀려요") },
  { kind: "keep", id: 1, text: tr("다시 킵해요") },
  { kind: "roll", values: [6, 6, 6, 4, 2], text: tr("킵 안 한 것만 다시 굴려요") },
  { kind: "keep", id: 2, text: tr("6이 늘었어요, 킵해요") },
  { kind: "roll", values: [6, 6, 6, 6, 2], text: tr("마지막 굴림이에요") },
  { kind: "score", text: tr("헥사 24점, 눌러 기록해요") },
] as const));

/**
 * The guided first turn (roll, keep, release, re-roll, score). `lesson` embeds it as one page of the rules
 * lesson (src/play/Onboarding.tsx): no own heading or skip, and finishing hands over to the next page.
 * Nothing here is recorded: the game is a local engine object that never reaches records, stats or the economy.
 */
export default function Tutorial({ onExit, practiceOnly = false, lesson = false }: { onExit: () => void; practiceOnly?: boolean; lesson?: boolean }) {
  const [practice, setPractice] = useState(() => ({ game: createGame(1), step: 0 }));
  const { game, step } = practice;
  const instruction = steps[step];
  const settings = useSettings();
  const wants3d = diceRenderer(settings).startsWith("3d");
  const [rendererRequested, setRendererRequested] = useState(practiceOnly);
  const [rendererReady, setRendererReady] = useState(false);
  const [queuedRoll, setQueuedRoll] = useState(false);
  const prepare3d = wants3d && rendererRequested;
  const preparing = prepare3d && !rendererReady;
  const rendererDidBecomeReady = useCallback(() => setRendererReady(true), []);
  const busy = useDiceBusy();
  const completed = !instruction;
  const keep = instruction?.kind === "keep" || instruction?.kind === "release" ? instruction.id : undefined;
  const scoreTurn = instruction?.kind === "score";

  // TUTORIAL-ACTION-1: in the lesson the finished page moves on by itself (the button stays for keyboard users)
  useEffect(() => {
    if (!completed || !lesson) return;
    const id = window.setTimeout(onExit, 1400);
    return () => window.clearTimeout(id);
  }, [completed, lesson, onExit]);
  const spotlightSelectors = !instruction ? [] : instruction.kind === "roll" ? [".guided-tutorial .roll-button"]
    : instruction.kind === "score" ? [".guided-tutorial .guided-target"]
    : [`.guided-dice [data-die-id="${keep}"] .die-button`, `.guided-dice [data-die-id="${keep}"]`, ".guided-dice"];

  function advance(next: Game) {
    setPractice({ game: next, step: step + 1 });
  }

  const rollDice = useCallback(() => {
    setPractice((current) => {
      const next = steps[current.step];
      if (next?.kind !== "roll") return current;
      const { game } = current;
      return {
        step: current.step + 1,
        game: { ...game, rolls: game.rolls + 1, dice: game.dice.map((die) => die.held ? die : { ...die, value: next.values[die.id] }) },
      };
    });
  }, []);
  useEffect(() => {
    if (!queuedRoll || preparing || busy) return;
    setQueuedRoll(false);
    rollDice();
  }, [queuedRoll, preparing, busy, rollDice]);

  function roll() {
    if (preparing || queuedRoll || busy || instruction?.kind !== "roll") return;
    if (wants3d && !rendererRequested) {
      setRendererRequested(true);
      setQueuedRoll(true);
      return;
    }
    rollDice();
  }

  function hold(id: number) {
    if (busy || id !== keep) return;
    const ids = game.dice.filter((die) => die.id === id ? !die.held : die.held).map((die) => die.id);
    advance(transition(game, { type: "hold", ids }));
  }

  return (
    <section className={`tutorial guided-tutorial${lesson ? " lesson-practice" : ""}`} aria-label={lesson ? tr("조작 연습") : practiceOnly ? tr("한 차례 연습하기") : tr("튜토리얼")}>
      {!lesson && <header className="tutorial-heading">
        <h1>{practiceOnly ? tr("한 차례 연습하기") : tr("첫 차례 튜토리얼")}</h1>
        {!completed && <button type="button" className="secondary" onClick={() => {
          if (!practiceOnly) finishTutorial("skipped");
          onExit();
        }}>{practiceOnly ? tr("나가기") : tr("건너뛰기")}</button>}
      </header>}
      {completed ? (
        <div className="tutorial-result">
          <p className="game-feedback" role="status"><Check size={16} aria-hidden="true" /> {tr("헥사")} {game.cards[0].sixes}{tr("점 기록 완료")}</p>
          {!practiceOnly && !lesson && <TutorialRules />}
          <button type="button" className="primary" onClick={onExit}>{lesson ? tr("다음") : practiceOnly ? tr("오프라인 대전으로") : tr("계속하기")}</button>
        </div>
      ) : (
        <div className="guided-board">
          <div className="guided-sheet" aria-hidden="true" inert><Scoreboard state={game} labels={[tr("나"), tr("상대")]} tones={["me", "opp"]} round={1} /></div>
          <section className="game-board throw-tray" aria-label={tr("연습 보드")}>
            <div className="board-top">
              <span className="turn-indicator"><i />{t("tut.turn")}</span>
              <span><span className="board-round">{t("tut.round")}</span>{t("tut.rolls")} <b>{game.rolls}</b> / 3</span>
            </div>
            <div className="guided-dice" data-physical={wants3d || undefined} data-focus-die={keep}>
              <DiceArea state={game} animate rollEvent={game.rolls} interactive={!busy && keep !== undefined} focusDie={keep} onToggle={hold}
                forceRenderer={wants3d && !rendererRequested ? "2.5d" : undefined}
                onRendererReady={prepare3d ? rendererDidBecomeReady : undefined} />
            </div>
            <p className="guided-instruction sr-only" role="status">{preparing ? tr("주사위를 준비하고 있어요.") : instruction.text}</p>
            {!preparing && <Spotlight selectors={spotlightSelectors} text={instruction.text} step={instruction.kind} />}
            <div className="roll-area">
              <button type="button" className={`primary roll-button${instruction.kind === "roll" ? " guided-target" : ""}`} disabled={preparing || queuedRoll || busy || instruction.kind !== "roll"} onClick={roll}>
                <Dices size={20} aria-hidden="true" /> {game.rolls === 0 ? tr("주사위 굴리기") : tr("다시 굴리기")}<span>{t("tut.left", { n: 3 - game.rolls })}</span>
              </button>
            </div>
            <div className={scoreTurn ? "guided-target" : "guided-inactive"} inert={!scoreTurn}>
              <MobileQuickScore cards={[game.cards[0]]} dice={game.dice} rolls={game.rolls} current={0} labels={[tr("내 점수")]} onlyCategory="sixes" canScore={scoreTurn && !busy} onScore={(category) => {
                if (busy || !scoreTurn || category !== "sixes") return;
                advance(transition(game, { type: "score", category }));
                playSfx("score");
                if (!practiceOnly && !lesson) finishTutorial("completed");
              }} />
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

const FIRST_SCORE_KEY = "yachtlab.first-score.v1";
let firstScoreRecorded = false;

export function hasRecordedFirstScore() {
  try {
    return firstScoreRecorded || localStorage.getItem(FIRST_SCORE_KEY) === "recorded";
  } catch {
    return firstScoreRecorded;
  }
}

export function markFirstScoreRecorded() {
  firstScoreRecorded = true;
  try {
    localStorage.setItem(FIRST_SCORE_KEY, "recorded");
  } catch {
    // Keep the requested behavior for the current tab.
  }
}
