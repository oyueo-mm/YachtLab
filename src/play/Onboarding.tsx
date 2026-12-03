import { useEffect, useRef, useState } from "react";
import { BookOpen, CalendarDays, Check, Dices, Flag, Globe, Palette, Sparkles, Trophy, User, X } from "lucide-react";
import { t } from "../i18n";
import { DieIcon } from "../Dice";
import { names, score, type Category } from "../engine";
import Tutorial from "./Tutorial";
import { BonusExample, TutorialRules } from "./TutorialRules";
import { clearLessonStep, saveLessonStep, savedLessonStep, type TutorialOutcome } from "./tutorial-progress";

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

const PAGES = ["목표", "한 턴", "직접 해 보기", "12개 족보", "골라 보기", "점수와 승리"] as const;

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
  const last = step === PAGES.length;
  const skipLabel = mode === "welcome" ? (context.invite ? "건너뛰고 방으로" : "건너뛰기") : "나가기";
  return (
    <div className="onboarding" data-step={step}>
      <header className="onboarding-head">
        <h2 id="onboarding-title">
          <BookOpen size={18} aria-hidden="true" /> {step === 0 ? "요트다이스에 오신 걸 환영해요" : "요트다이스 규칙 배우기"}
        </h2>
        {step > 0 && <button type="button" className="text-button onboarding-skip" onClick={() => finish(mode === "welcome" ? "skipped" : "completed")}>
          <X size={16} aria-hidden="true" /> {skipLabel}
        </button>}
      </header>
      {context.invite && (
        <p className="onboarding-invite" role="note">
          초대받은 방 <b>{context.invite}</b> · {step === 0 ? "고른 뒤 바로 참가 화면으로 가요." : "언제든 건너뛰면 바로 참가 화면으로 가요."}
        </p>
      )}
      {step > 0 && (
        <ol className="onboarding-steps" aria-label={`${step}/${PAGES.length}단계 · ${PAGES[step - 1]}`}>
          {PAGES.map((label, index) => <li key={label} data-state={index + 1 < step ? "done" : index + 1 === step ? "current" : "next"} aria-current={index + 1 === step ? "step" : undefined}>
            <span className="sr-only">{label}</span>
          </li>)}
        </ol>
      )}
      <div className="onboarding-body">
        {step === 0 && <Welcome invite={context.invite} intro={context.intro !== false && !context.invite} onKnow={() => finish("experienced")} onLearn={() => setStep(1)} />}
        {step === 1 && <Goal />}
        {step === 2 && <TurnFlow />}
        {step === 3 && <Tutorial lesson onExit={() => setStep(4)} />}
        {step === 4 && <section className="onboarding-page" aria-labelledby="ob-cats"><h3 id="ob-cats">12개 족보</h3><p>점수판은 위쪽 6칸과 아래쪽 6칸으로 나뉘어요. 칸마다 점수를 내는 조건이 달라요.</p><TutorialRules open /></section>}
        {step === 5 && <Quiz onDone={() => setStep(6)} />}
        {step === 6 && <ScoreAndWin />}
      </div>
      {step > 0 && step !== 3 && step !== 5 && (
        <footer className="onboarding-nav">
          <button type="button" className="secondary" onClick={() => setStep(step - 1)} disabled={mode === "lesson" && step === 1}>이전</button>
          {last ? (
            <button type="button" className="primary" onClick={() => finish("completed")}>
              <Check size={17} aria-hidden="true" /> {context.invite ? `방 ${context.invite} 참가하러 가기` : context.destination}
            </button>
          ) : (
            <button type="button" className="primary" onClick={() => setStep(step + 1)}>다음</button>
          )}
        </footer>
      )}
      {(step === 3 || step === 5) && (
        <footer className="onboarding-nav">
          <button type="button" className="secondary" onClick={() => setStep(step - 1)}>이전</button>
          <button type="button" className="text-button" onClick={() => setStep(step + 1)}>이 단계 건너뛰기</button>
        </footer>
      )}
    </div>
  );
}

function Welcome({ invite, intro, onKnow, onLearn }: { invite: string | null; intro: boolean; onKnow: () => void; onLearn: () => void }) {
  return (
    <section className="onboarding-page onboarding-welcome" aria-label="경험 선택">
      {intro && <ServiceTiles />}
      <p className="onboarding-lead">요트다이스를 해 본 적 있나요?</p>
      <div className="onboarding-choices">
        <button type="button" className="primary onboarding-choice" onClick={onLearn} autoFocus>
          <Sparkles size={20} aria-hidden="true" />
          <strong>처음이에요</strong>
          <span>3분 동안 규칙을 배우고 직접 굴려 봐요</span>
        </button>
        <button type="button" className="secondary onboarding-choice" onClick={onKnow}>
          <Dices size={20} aria-hidden="true" />
          <strong>규칙을 알아요</strong>
          <span>{invite ? "바로 방에 참가해요" : "바로 시작해요"}</span>
        </button>
      </div>
      <p className="onboarding-note">규칙은 설정의 도움말이나 규칙 페이지에서 언제든 다시 볼 수 있어요. 연습은 기록이나 보상에 반영되지 않아요.</p>
    </section>
  );
}

function Goal() {
  return (
    <section className="onboarding-page" aria-labelledby="ob-goal">
      <h3 id="ob-goal">게임 목표</h3>
      <p className="onboarding-lead">주사위 5개로 족보를 만들어 <b>점수판 12칸</b>을 채우고, <b>총점이 더 높은 사람</b>이 이겨요.</p>
      <ul className="onboarding-facts">
        <li><Flag size={18} aria-hidden="true" /> 한 사람이 한 턴씩 번갈아 해요. 12턴이 지나면 12칸이 모두 차고 경기가 끝나요.</li>
        <li><Dices size={18} aria-hidden="true" /> 한 턴에 주사위를 최대 3번 굴릴 수 있어요.</li>
        <li><Trophy size={18} aria-hidden="true" /> 1인 플레이는 상대 없이 나만의 최고 점수에 도전해요.</li>
      </ul>
    </section>
  );
}

function TurnFlow() {
  return (
    <section className="onboarding-page" aria-labelledby="ob-turn">
      <h3 id="ob-turn">한 턴은 이렇게 진행돼요</h3>
      <ol className="onboarding-flow">
        <li><b>굴리기</b> 주사위 5개를 모두 굴려요.</li>
        <li><b>킵·해제</b> 남기고 싶은 주사위를 눌러 킵해요. 킵한 주사위를 다시 누르면 해제돼요.</li>
        <li><b>다시 굴리기</b> 킵하지 않은 주사위만 다시 굴려요. 처음 굴림까지 합쳐 최대 3번이에요.</li>
        <li><b>점수 기록</b> 비어 있는 칸 하나를 골라 기록하면 턴이 끝나요. 3번을 다 쓰지 않아도 바로 기록할 수 있어요.</li>
      </ol>
      <p className="onboarding-note">맞는 족보가 없으면 0점이라도 빈 칸 하나를 골라야 해요. 한 번 기록한 칸은 바꿀 수 없어요.</p>
    </section>
  );
}

const QUESTIONS: { dice: number[]; options: Category[]; tip: string }[] = [
  { dice: [2, 3, 4, 5, 6], options: ["small", "large", "choice"], tip: "다섯 개가 이어지면 라지 스트레이트 30점이에요. 스몰(15점)보다 커요." },
  { dice: [3, 3, 5, 5, 5], options: ["fives", "full", "four"], tip: "같은 눈 3개와 2개면 풀 하우스, 주사위 합계 21점이에요. 포커는 같은 눈 4개가 필요해서 0점이에요." },
  { dice: [6, 6, 6, 6, 2], options: ["yacht", "sixes", "four"], tip: "같은 눈 4개면 포커, 합계 26점이에요. 요트는 5개가 모두 같아야 해서 0점이에요." },
];

/** Interactive check: pick the category that scores most for a fixed roll (computed with the real engine). */
function Quiz({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Category | null>(null);
  const question = QUESTIONS[index];
  const best = question.options.reduce((a, b) => score(question.dice, b) > score(question.dice, a) ? b : a);
  const right = picked === best;
  return (
    <section className="onboarding-page onboarding-quiz" aria-labelledby="ob-quiz">
      <h3 id="ob-quiz">어느 칸에 기록할까요? ({index + 1}/{QUESTIONS.length})</h3>
      <p>이 주사위로 가장 높은 점수를 받는 칸을 골라 보세요.</p>
      <span className="tutorial-example-dice onboarding-quiz-dice" aria-label={`주사위 ${question.dice.join(", ")}`}>
        {question.dice.map((value, id) => <DieIcon key={id} value={value} aria-hidden="true" />)}
      </span>
      <div className="onboarding-quiz-options" role="group" aria-label="기록할 칸">
        {question.options.map((category) => {
          const state = !picked ? undefined : category === best ? "best" : category === picked ? "wrong" : "other";
          return (
            <button key={category} type="button" className="secondary" data-state={state} aria-pressed={picked === category} disabled={!!picked && right} onClick={() => setPicked(category)}>
              <span>{names[category]}</span>
              {picked && <b>{score(question.dice, category)}점</b>}
            </button>
          );
        })}
      </div>
      {picked && (
        <p className={right ? "game-feedback onboarding-quiz-result" : "onboarding-quiz-result wrong"} role="status">
          {right ? "정답이에요! " : "아쉬워요. 다른 칸을 눌러 보세요. "}{question.tip}
        </p>
      )}
      {right && (
        <button type="button" className="primary" onClick={() => {
          if (index + 1 < QUESTIONS.length) {
            setIndex(index + 1);
            setPicked(null);
          } else onDone();
        }}>{index + 1 < QUESTIONS.length ? "다음 문제" : "다음"}</button>
      )}
    </section>
  );
}

function ScoreAndWin() {
  return (
    <section className="onboarding-page" aria-labelledby="ob-total">
      <h3 id="ob-total">상단 보너스와 승리 조건</h3>
      <p><b>상단 63점 보너스</b> · 에이스~헥사(위쪽 6칸) 합계가 63점 이상이면 35점을 더 받아요. 눈마다 3개씩 모으면 딱 63점이에요.</p>
      <BonusExample />
      <p><b>총점</b> = 상단 6칸 + 보너스 + 하단 6칸(초이스·포커·풀 하우스·스몰·라지·요트)</p>
      <p><b>승리</b> · 12칸을 모두 채웠을 때 총점이 더 높은 사람이 이겨요. 같으면 무승부예요. 여럿이 하면 총점 순으로 순위가 정해져요.</p>
      <p className="onboarding-note">게임 중에는 칸 이름 옆 (?)를 누르면 족보 설명을 다시 볼 수 있어요.</p>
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

export const OPEN_SERVICE_INTRO_EVENT = "yachtlab:open-service-intro";
/** Mounted once by the app: the settings help asks it to show the service intro again. */
export function ServiceIntroHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_SERVICE_INTRO_EVENT, show);
    return () => window.removeEventListener(OPEN_SERVICE_INTRO_EVENT, show);
  }, []);
  return open ? <ServiceIntroDialog onClose={() => setOpen(false)} /> : null;
}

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
      <Onboarding mode="lesson" context={{ invite: null, destination: "다 배웠어요" }} onFinish={onExit} />
    </section>
  );
}
