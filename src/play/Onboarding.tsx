import { useEffect, useRef, useState } from "react";
import { BookOpen, CalendarDays, Dices, Globe, Palette, Sparkles, User, X } from "lucide-react";
import { t } from "../i18n";
import Tutorial from "./Tutorial";
import { ScoreTour } from "./ScoreTour";
import { RulesGoal, RulesTrial } from "./RulesTrial";
import { clearLessonStep, saveLessonStep, savedLessonStep, type TutorialOutcome } from "./tutorial-progress";
import { tr } from "../i18n/tm";

/**
 * ONBOARDING-2 (D-470~D-474): the rules lesson for players new to Yacht Dice.
 *
 * - `welcome`: a brand-new browser is asked on its first screen whether it knows the game. "알아요" closes at once,
 *   "처음이에요" runs the lesson. Shown over any entry path (home, AI, 1인, offline, online, invite link) as a modal;
 *   the screen under it is not changed, so an invite link keeps its room code and joins only after the lesson.
 * - `lesson`: the same pages opened again from the rules page or the settings (#learn).
 *
 * Everything here is local: the practice turn and the quiz use the engine directly, never a recorded game, so no
 * record, statistic, quest, achievement or reward can come from it.
 */

export type LessonContext = { invite: string | null; destination: string; intro?: boolean };

/**
 * ONBOARDING-3 (D-1160): the service intro folded into the welcome's first screen — four contents in one glance,
 * no extra popup. It is left out when the visit has its own purpose (a friend's invite link), and the same tiles open
 * again from the settings help (`ServiceIntroDialog`). Wording stays true whatever the shop pool or reward amounts are.
 */
const SERVICE_TILES = [
  { icon: Globe, key: "online" },
  { icon: User, key: "solo" },
  { icon: CalendarDays, key: "daily" },
  { icon: Palette, key: "collect" },
] as const;

export function ServiceTiles() {
  return (
    <ul className="onboarding-service" aria-label={t("intro.list")}>
      {SERVICE_TILES.map(({ icon: Icon, key }) => (
        <li key={key}>
          <Icon size={18} aria-hidden="true" />
          <span><strong>{t(`intro.${key}.title` as "intro.online.title")}</strong><small>{t(`intro.${key}.text` as "intro.online.text")}</small></span>
        </li>
      ))}
    </ul>
  );
}

/** RULES-TUTORIAL-1: goal (one short page) → hands-on practice turn → scoreboard tour → pick-the-category trial → recap. Rules are learned by deciding, not by reading. */
const PAGES = [tr("게임 목표"), tr("주사위 조작"), tr("점수판"), tr("족보 고르기")] as const;

export function Onboarding({ mode, context, onFinish }: { mode: "welcome" | "lesson"; context: LessonContext; onFinish: (outcome: TutorialOutcome) => void }) {
  // A reload in the middle of the lesson comes back to the same page (this tab only).
  const [step, setStepState] = useState(() => Math.min(savedLessonStep(), PAGES.length) || (mode === "welcome" ? 0 : 1));
  const setStep = (next: number) => {
    setStepState(next);
    saveLessonStep(next);
    document.querySelector(".onboarding-body")?.scrollTo?.(0, 0);
  };
  const finish = (outcome: TutorialOutcome) => {
    clearLessonStep();
    onFinish(outcome);
  };
  const skipLabel = mode === "welcome" ? (context.invite ? tr("건너뛰고 방으로") : tr("건너뛰기")) : tr("나가기");
  return (
    <div className="onboarding" data-step={step}>
      <header className="onboarding-head">
        <h2 id="onboarding-title">
          <BookOpen size={18} aria-hidden="true" /> {step === 0 ? tr("요트다이스에 오신 걸 환영해요") : tr("요트다이스 규칙 배우기")}
        </h2>
        {step > 0 && <button type="button" className="text-button onboarding-skip" onClick={() => finish(mode === "welcome" ? "skipped" : "completed")}>
          <X size={16} aria-hidden="true" /> {skipLabel}
        </button>}
      </header>
      {context.invite && (
        <p className="onboarding-invite" role="note">
          {tr("초대받은 방")} <b>{context.invite}</b> · {step === 0 ? tr("고른 뒤 바로 참가 화면으로 가요.") : tr("언제든 건너뛰면 바로 참가 화면으로 가요.")}
        </p>
      )}
      {step > 0 && (
        <ol className="onboarding-steps" aria-label={tr("{step}/{p1}단계 · {p2}", { step, p1: PAGES.length, p2: PAGES[step - 1] })}>
          {PAGES.map((label, index) => <li key={label} data-state={index + 1 < step ? "done" : index + 1 === step ? "current" : "next"} aria-current={index + 1 === step ? "step" : undefined}>
            <span className="sr-only">{label}</span>
          </li>)}
        </ol>
      )}
      <div className="onboarding-body">
        {step === 0 && <Welcome invite={context.invite} intro={context.intro !== false && !context.invite} onKnow={() => finish("experienced")} onLearn={() => setStep(1)} />}
        {step === 1 && <RulesGoal onDone={() => setStep(2)} />}
        {step === 2 && <Tutorial lesson onExit={() => setStep(3)} />}
        {step === 3 && <ScoreTour onDone={() => setStep(4)} />}
        {step === 4 && <RulesTrial onDone={() => finish("completed")} />}
      </div>
      {step > 0 && (
        <footer className="onboarding-nav">
          <span />
          <button type="button" className="text-button" onClick={() => (step < PAGES.length ? setStep(step + 1) : finish("completed"))}>{tr("이 단계 건너뛰기")}</button>
        </footer>
      )}
    </div>
  );
}

function Welcome({ invite, intro, onKnow, onLearn }: { invite: string | null; intro: boolean; onKnow: () => void; onLearn: () => void }) {
  return (
    <section className="onboarding-page onboarding-welcome" aria-label={tr("경험 선택")}>
      {intro && <ServiceTiles />}
      <p className="onboarding-lead">{tr("요트다이스를 해 본 적 있나요?")}</p>
      <div className="onboarding-choices">
        <button type="button" className="primary onboarding-choice" onClick={onLearn} autoFocus>
          <Sparkles size={20} aria-hidden="true" />
          <strong>{tr("처음이에요")}</strong>
          <span>{tr("직접 해 보며 배워요")}</span>
        </button>
        <button type="button" className="secondary onboarding-choice" onClick={onKnow}>
          <Dices size={20} aria-hidden="true" />
          <strong>{tr("규칙을 알아요")}</strong>
          <span>{invite ? tr("바로 방에 참가해요") : tr("바로 시작해요")}</span>
        </button>
      </div>
      <p className="onboarding-note">{tr("연습은 기록·보상에 반영되지 않아요.")}</p>
    </section>
  );
}

/** The first-visit welcome as a modal over whatever screen opened (the screen stays as it is underneath). */
export function WelcomeDialog({ context, onFinish }: { context: LessonContext; onFinish: (outcome: TutorialOutcome) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal?.();
  }, []);
  return (
    <dialog ref={dialog} className="modal onboarding-dialog" aria-labelledby="onboarding-title" onCancel={(event) => event.preventDefault()}>
      <Onboarding mode="welcome" context={context} onFinish={onFinish} />
    </dialog>
  );
}

export { OPEN_SERVICE_INTRO_EVENT } from "./service-intro-event";
/** Mounted once by the app: the settings help asks it to show the service intro again. */
/** Settings help: the service intro again, on its own (nothing is recorded, no answer is asked). */
export function ServiceIntroDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal?.();
  }, []);
  return (
    <dialog ref={dialog} className="modal onboarding-dialog" aria-labelledby="service-intro-title" onClose={onClose}>
      <div className="onboarding">
        <header className="onboarding-head">
          <h2 id="service-intro-title"><Sparkles size={18} aria-hidden="true" /> {t("intro.title")}</h2>
          <button type="button" className="text-button onboarding-skip" onClick={() => dialog.current?.close()}><X size={16} aria-hidden="true" /> {t("intro.close")}</button>
        </header>
        <div className="onboarding-body"><ServiceTiles /></div>
      </div>
    </dialog>
  );
}

/** #learn: the lesson again, as a page (rules page and settings link here). */
export function LessonPage({ onExit }: { onExit: () => void }) {
  return (
    <section className="onboarding-route" aria-labelledby="onboarding-title">
      <Onboarding mode="lesson" context={{ invite: null, destination: tr("다 배웠어요") }} onFinish={onExit} />
    </section>
  );
}
