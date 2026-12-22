import { useEffect, useRef, useState } from "react";
import { BookOpen, CalendarDays, Dices, Globe, Palette, Sparkles, User, X } from "lucide-react";
import { t } from "../i18n";
import { StageFinish, StageGoal, StageJudge, StageLower, StagePractice, StageUpper } from "./RulesStages";
import { serverStatsOn, trackFeature, trackTutorialStep } from "../analytics/play-stats";
import { needsConsentPrompt, readConsent } from "../analytics/consent";
import { decideStatsConsent, deferStatsConsent, deferred } from "../shell/StatsConsentCard";
import { LEGAL_VISIBLE } from "../legal/release";
import { clearLessonStep, saveLessonStep, savedLessonStep, type TutorialOutcome } from "./tutorial-progress";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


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

/**
 * RULES-TUTORIAL-2 (OWNER 12-22): the lesson teaches the rules, not the buttons. Stage numbers are also the analytics
 * step numbers (`trackTutorialStep`): 0 welcome · 1 goal · 2 upper · 3 lower · 4 judge · 5 practice · 6 finish.
 */
export const LESSON_STAGES = live(() => ([tr("게임 목표"), tr("상단 족보"), tr("하단 족보"), tr("족보 판단"), tr("실전 판단"), tr("정리")] as const));
import { lessonDesign } from "./lesson-design";
const STAGE_COUNT = LESSON_STAGES.length;
const REACHED_KEY = "yachtlab.onboarding-reached.v1";

/** Counts each stage once per lesson run (kept in this tab until the run ends), so back/forward moves and reloads never inflate the funnel. */
function countStage(step: number) {
  // Nothing is stored or sent before the player agreed (opt-in): no stage markers either.
  if (step > STAGE_COUNT || readConsent() !== "granted") return;
  let reached: string[] = [];
  try { reached = JSON.parse(sessionStorage.getItem(REACHED_KEY) ?? "[]"); } catch {}
  if (reached.includes(String(step))) return;
  if (step >= 1 && !reached.includes("start")) {
    trackFeature("tutorial.start");
    reached.push("start");
  }
  trackTutorialStep(step);
  reached.push(String(step));
  try { sessionStorage.setItem(REACHED_KEY, JSON.stringify(reached)); } catch {}
}
function endRun(completed: boolean) {
  let reached: string[] = [];
  try { reached = JSON.parse(sessionStorage.getItem(REACHED_KEY) ?? "[]"); } catch {}
  if (completed && reached.includes(String(STAGE_COUNT))) trackFeature("tutorial.finish");
  try { sessionStorage.removeItem(REACHED_KEY); } catch {}
}

export function Onboarding({ mode, context, onFinish }: { mode: "welcome" | "lesson"; context: LessonContext; onFinish: (outcome: TutorialOutcome) => void }) {
  // A reload in the middle of the lesson comes back to the same stage (this tab only).
  const [step, setStepState] = useState(() => Math.min(savedLessonStep(), STAGE_COUNT) || (mode === "welcome" ? 0 : 1));
  const [lowerSeen, setLowerSeen] = useState(1);
  const setStep = (next: number) => {
    setStepState(next);
    saveLessonStep(next);
    document.querySelector(".onboarding-body")?.scrollTo?.(0, 0);
  };
  useEffect(() => countStage(step), [step]);
  // Welcome only: a browser that has not decided about usage statistics is asked once, right before it leaves the dialog.
  const [pending, setPending] = useState<{ outcome: TutorialOutcome; startAi: boolean } | null>(null);
  const [askLearn, setAskLearn] = useState(false);
  const learn = () => {
    if (mode === "welcome" && needsConsentPrompt() && serverStatsOn()) setAskLearn(true);
    else setStep(1);
  };
  const finish = (outcome: TutorialOutcome, startAi = false, asked = false) => {
    if (mode === "welcome" && !asked && !deferred() && needsConsentPrompt() && serverStatsOn()) {
      setPending({ outcome, startAi });
      return;
    }
    endRun(outcome === "completed");
    clearLessonStep();
    onFinish(outcome);
    if (startAi) window.setTimeout(() => { window.location.hash = "#play-setup"; }, 0);
  };
  const skipLabel = mode === "welcome" ? (context.invite ? tr("건너뛰고 방으로") : tr("건너뛰기")) : tr("나가기");
  return (
    <div className="onboarding" data-step={step} data-design={lessonDesign()}>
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
      {(pending || askLearn) && <ConsentStep onDone={(granted) => {
        if (granted === null) deferStatsConsent(); else decideStatsConsent(granted);
        if (askLearn) {
          setAskLearn(false);
          if (granted) countStage(0);
          setStep(1);
        } else if (pending) finish(pending.outcome, pending.startAi, true);
      }} />}
      {!pending && !askLearn && step > 0 && (
        <ol className="onboarding-steps" aria-label={tr("{step}/{p1}단계 · {p2}", { step, p1: STAGE_COUNT, p2: LESSON_STAGES[step - 1] })}>
          {LESSON_STAGES.map((label, index) => (
            <li key={label} data-state={index + 1 < step ? "done" : index + 1 === step ? "current" : "next"} aria-current={index + 1 === step ? "step" : undefined}>
              <button type="button" onClick={() => setStep(index + 1)} aria-label={tr("{p0}단계 {p1}", { p0: index + 1, p1: label })}><span>{label}</span></button>
            </li>
          ))}
        </ol>
      )}
      <div className="onboarding-body" hidden={!!pending || askLearn}>
        {step === 0 && <Welcome invite={context.invite} intro={context.intro !== false && !context.invite} onKnow={() => finish("experienced")} onLearn={learn} />}
        {step === 1 && <StageGoal />}
        {step === 2 && <StageUpper />}
        {step === 3 && <StageLower onSeen={setLowerSeen} />}
        {step === 4 && <StageJudge onNext={() => setStep(5)} />}
        {step === 5 && <StagePractice onNext={() => setStep(6)} />}
        {step === 6 && <StageFinish ai={!context.invite && !/AI/.test(context.destination)} destination={context.destination} onStart={() => finish("completed", true)} onDone={() => finish("completed")} />}
      </div>
      {!pending && !askLearn && step > 0 && (
        <footer className="onboarding-nav">
          <button type="button" className="text-button" onClick={() => setStep(step - 1)} disabled={step === 1 && mode === "lesson"}>{tr("이전")}</button>
          {step < STAGE_COUNT && <button type="button" className={(step === 3 && lowerSeen < 6) || step === 4 || step === 5 ? "secondary" : "primary"} onClick={() => setStep(step + 1)}>{step === 4 || step === 5 ? tr("건너뛰기") : tr("다음")}</button>}
        </footer>
      )}
    </div>
  );
}

/**
 * Usage-statistics question (privacy requirements, OWNER 12-22): shown once in the welcome dialog (right after "처음이에요", before stage 1; "규칙을 알아요" asks on leaving), only while the
 * server collects and nothing was decided yet. Nothing is preselected; the two answers look the same; no progress button
 * counts as agreement; "나중에" leaves it undecided (the home card asks again).
 */
function ConsentStep({ onDone }: { onDone: (granted: boolean | null) => void }) {
  return (
    <section className="onboarding-page onboarding-consent" aria-labelledby="ob-consent">
      <h3 id="ob-consent">{t("stats.consent.title")}</h3>
      <p>{t("stats.consent.body")}{LEGAL_VISIBLE && <> <a href="#privacy" target="_blank" rel="noopener">{t("stats.consent.more")}</a></>}</p>
      <div className="onboarding-consent-actions">
        <button type="button" className="secondary" onClick={() => onDone(false)}>{t("stats.consent.decline")}</button>
        <button type="button" className="secondary" onClick={() => onDone(true)}>{t("stats.consent.accept")}</button>
      </div>
      <button type="button" className="text-button" onClick={() => onDone(null)}>{tr("나중에 정할게요")}</button>
    </section>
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
          <span>{tr("규칙부터 차근차근 배워요 (3~5분)")}</span>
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
