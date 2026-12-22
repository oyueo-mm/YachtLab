import { useEffect, useRef, useState } from "react";
import { Dices, Repeat2, Sigma, Layers } from "lucide-react";
import { DiceArea } from "../DiceArea";
import { available, createGame, names, score, transition, type Category, type Game } from "../engine";
import { useDiceBusy } from "../useDiceBusy";
import { tr } from "../i18n/tm";
import { TutorialRules } from "./TutorialRules";
import { BonusDemo, DiceStrip, ExampleLine, ScoreRows, allRows, highlighted, upperRows } from "./RulesParts";
import {
  JUDGE, KEEP_DEMO, LOWER, LOWER_LESSONS, MULTI_DEMO, SHEET, UPPER_DEMO, WHY_NOT, acceptedAnswers, calc, fitting, isOpen, keepAnswer, upperSoFar,
  type LowerCategory,
} from "./rules-lesson";

/** Stage 1: the goal and the turn, short and visual. A free roll is offered, never required. */
/** Lab comparison (admin 연구실): "table" shows the table-scene version of stage 1; anything else the current one. */
export const GOAL_VARIANT_KEY = "yachtlab.lesson-goal.v1";
function goalVariant() { try { return localStorage.getItem(GOAL_VARIANT_KEY) === "table" ? "table" : "classic"; } catch { return "classic"; } }

export function StageGoal() {
  return goalVariant() === "table" ? <StageGoalTable /> : <StageGoalClassic />;
}

/** Same four ideas and the same words, shown as one table: five big dice, two of them kept on the shelf below, the three rolls, the 12 cells. */
function StageGoalTable() {
  const [free, setFree] = useState(false);
  return (
    <section className="onboarding-page rl-stage rl-goal-table" aria-labelledby="rl-goal">
      <h3 id="rl-goal">{tr("12칸을 채워 총점이 높은 쪽이 이겨요")}</h3>
      <div className="rl-felt">
        <p className="rl-felt-cap"><strong>{tr("주사위 5개")}</strong><span className="rl-roll-dots" aria-hidden="true"><i data-on /><i data-on /><i /></span></p>
        <div className="rl-felt-row"><DiceStrip values={[3, 5, 1, 6, 6]} picked={[3, 4]} label={tr("킵한 주사위 6, 6")} /></div>
        <div className="rl-felt-shelf" aria-hidden="true"><span /><span /></div>
        <p className="rl-felt-note"><strong>{tr("킵한 주사위는 그대로")}</strong> <small>{tr("나머지만 다시 굴러가요. 풀면 다시 굴러요.")}</small></p>
      </div>
      <ul className="rl-goal-facts">
        <li><strong>{tr("굴림은 최대 3번")}</strong><small>{tr("원하는 족보가 나오면 일찍 멈춰도 돼요.")}</small></li>
        <li><span className="rl-cells" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} data-on={i < 3 || undefined} />)}</span><strong>{tr("12칸에 한 번씩 기록")}</strong><small>{tr("칸이 모두 차면 총점으로 승패를 가려요.")}</small></li>
      </ul>
      <button type="button" className="secondary rl-free-toggle" aria-expanded={free} onClick={() => setFree((v) => !v)}><Dices size={18} aria-hidden="true" /> {tr("직접 굴려 보기 (선택)")}</button>
      {free && <FreeRoll />}
    </section>
  );
}

function StageGoalClassic() {
  return (
    <section className="onboarding-page rl-stage" aria-labelledby="rl-goal">
      <h3 id="rl-goal">{tr("12칸을 채워 총점이 높은 쪽이 이겨요")}</h3>
      <ul className="rl-goal-grid">
        <li><DiceStrip values={[1, 3, 3, 5, 6]} /><strong>{tr("주사위 5개")}</strong><small>{tr("한 차례에 최대 3번 굴려요.")}</small></li>
        <li><span className="rl-roll-dots" aria-hidden="true"><i data-on /><i data-on /><i /></span><strong>{tr("굴림은 최대 3번")}</strong><small>{tr("원하는 족보가 나오면 일찍 멈춰도 돼요.")}</small></li>
        <li><DiceStrip values={[6, 6, 3, 2, 1]} picked={[0, 1]} label={tr("킵한 주사위 6, 6")} /><strong>{tr("킵한 주사위는 그대로")}</strong><small>{tr("나머지만 다시 굴러가요. 풀면 다시 굴러요.")}</small></li>
        <li><span className="rl-cells" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} data-on={i < 3 || undefined} />)}</span><strong>{tr("12칸에 한 번씩 기록")}</strong><small>{tr("칸이 모두 차면 총점으로 승패를 가려요.")}</small></li>
      </ul>
      <details className="rl-optional">
        <summary><Dices size={16} aria-hidden="true" /> {tr("직접 굴려 보기 (선택)")}</summary>
        <FreeRoll />
      </details>
    </section>
  );
}

/** Real dice, real roll and keep, nothing forced and nothing recorded. */
function FreeRoll() {
  const [game, setGame] = useState<Game>(() => createGame((Date.now() >>> 0) || 1));
  const [rollEvent, setRollEvent] = useState(0);
  const busy = useDiceBusy();
  const roll = () => {
    if (busy || game.rolls >= 3) return;
    setGame(transition(game, { type: "roll" }));
    setRollEvent((n) => n + 1);
  };
  const toggle = (id: number) => {
    if (busy || game.rolls === 0 || game.rolls >= 3) return;
    setGame(transition(game, { type: "hold", ids: game.dice.filter((d) => (d.id === id ? !d.held : d.held)).map((d) => d.id) }));
  };
  return (
    <div className="rl-free">
      <div className="rl-free-dice">
        <DiceArea state={game} animate rollEvent={rollEvent} interactive={!busy && game.rolls > 0 && game.rolls < 3} onToggle={toggle} forceRenderer="2.5d" />
      </div>
      <div className="rl-free-bar">
        <button type="button" className="primary" onClick={roll} disabled={busy || game.rolls >= 3}><Dices size={18} aria-hidden="true" /> {game.rolls === 0 ? tr("굴리기") : tr("다시 굴리기")} <span>{3 - game.rolls}/3</span></button>
        <button type="button" className="secondary" onClick={() => { setGame(createGame((Date.now() >>> 0) || 1)); setRollEvent((n) => n + 1); }}>{tr("처음부터")}</button>
      </div>
      <p className="rl-note">{tr("주사위를 눌러 킵하면 다시 굴려도 그대로예요. 연습은 기록되지 않아요.")}</p>
    </div>
  );
}

/** Stage 2: the six number categories on a real roll, then why 63 is "three of each". */
export function StageUpper() {
  const [tab, setTab] = useState<"upper" | "bonus">("upper");
  const [selected, setSelected] = useState<Category>("sixes");
  const lit = highlighted(UPPER_DEMO, selected);
  const face = upperRows.indexOf(selected) + 1;
  const count = UPPER_DEMO.filter((v) => v === face).length;
  return (
    <section className="onboarding-page rl-stage" aria-labelledby="rl-upper">
      <h3 id="rl-upper">{tr("상단 6칸 · 같은 눈을 모두 더해요")}</h3>
      <div className="rl-segment" role="tablist" aria-label={tr("상단 학습")}>
        <button type="button" role="tab" aria-selected={tab === "upper"} onClick={() => setTab("upper")}>{tr("점수 계산")}</button>
        <button type="button" role="tab" aria-selected={tab === "bonus"} onClick={() => setTab("bonus")}>{tr("63점 보너스")}</button>
      </div>
      {tab === "upper" ? (
        <div className="rl-split">
          <div className="rl-left">
            <p>{tr("이 주사위를 어느 칸에 적을 수 있을까요? 칸을 눌러 보세요.")}</p>
            <DiceStrip values={UPPER_DEMO} on={lit.length ? lit : undefined} />
            <p className="rl-calc" role="status">
              {count > 0 ? <>{names[selected]}: {tr("{p0}이 {p1}개", { p0: face, p1: count })} → <b>{face}×{count} = {face * count}{tr("점")}</b></> : <>{names[selected]}: {tr("{p0}이 하나도 없어서 0점이에요.", { p0: face })}</>}
            </p>
          </div>
          <ScoreRows dice={UPPER_DEMO} rows={upperRows} selected={selected} onSelect={setSelected} />
        </div>
      ) : (
        <div className="rl-stack">
          <p>{tr("상단 6칸의 합이 63점 이상이면 보너스 35점이에요. 각 눈을 평균 3개씩 모으면 딱 63점이에요.")}</p>
          <BonusDemo />
        </div>
      )}
    </section>
  );
}

/** Stage 3: the six lower categories, each with the rule, the arithmetic, cases that fit and cases that do not. */
export function StageLower({ onSeen }: { onSeen?: (count: number) => void }) {
  const [current, setCurrent] = useState<LowerCategory>("choice");
  const [seen, setSeen] = useState<Set<LowerCategory>>(() => new Set(["choice"]));
  const lesson = LOWER_LESSONS.find((l) => l.category === current)!;
  const pick = (category: LowerCategory) => {
    setCurrent(category);
    setSeen((s) => new Set(s).add(category));
  };
  useEffect(() => onSeen?.(seen.size), [seen, onSeen]);
  return (
    <section className="onboarding-page rl-stage rl-lower" aria-labelledby="rl-lower">
      <h3 id="rl-lower">{tr("하단 6칸 · 조합을 만들어요")}</h3>
      <div className="rl-chips" role="tablist" aria-label={tr("하단 족보")}>
        {LOWER.map((category) => (
          <button key={category} type="button" role="tab" aria-selected={current === category} data-seen={seen.has(category) || undefined} onClick={() => pick(category)}>{names[category]}</button>
        ))}
      </div>
      <div className="rl-rule"><h4 className="rl-rule-name">{names[current]}</h4><p>{lesson.rule}</p><span className="rl-progress">{tr("{p0}/6개 확인", { p0: seen.size })}</span></div>
      <ul className="rl-examples" aria-label={tr("성립하는 예")}>
        {lesson.fits.map((example) => <ExampleLine key={example.dice.join("")} example={example} category={current} ok />)}
      </ul>
      {lesson.fails.length > 0 && (
        <ul className="rl-examples" aria-label={tr("성립하지 않는 예")}>
          {lesson.fails.map((example) => <ExampleLine key={example.dice.join("")} example={example} category={current} ok={false} />)}
        </ul>
      )}
    </section>
  );
}

/** Stage 4: which categories does this roll fit? Several can fit at once; every answer is explained. */
export function StageJudge({ onNext }: { onNext?: () => void }) {
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<Set<LowerCategory>>(new Set());
  const [checked, setChecked] = useState(false);
  const q = JUDGE[Math.min(index, JUDGE.length - 1)];
  const right = new Set(fitting(q));
  const exact = checked && chosen.size === right.size && [...chosen].every((c) => right.has(c));
  const toggle = (category: LowerCategory) => {
    if (checked) return;
    setChosen((s) => {
      const next = new Set(s);
      if (!next.delete(category)) next.add(category);
      return next;
    });
  };
  const next = () => {
    setIndex((i) => i + 1);
    setChosen(new Set());
    setChecked(false);
  };
  if (index >= JUDGE.length) return (
    <section className="onboarding-page rl-stage" aria-label={tr("족보 판단 끝")}>
      <h3>{tr("족보 판단 연습을 마쳤어요")}</h3>
      <p>{tr("한 번 굴린 조합이 여러 칸에 성립할 수 있다는 점을 기억해요. 다음은 점수판을 보며 고르는 연습이에요.")}</p>
      {onNext && <button type="button" className="primary" onClick={onNext}>{tr("다음 단계로")}</button>}
      <button type="button" className="secondary" onClick={() => { setIndex(0); setChosen(new Set()); setChecked(false); }}>{tr("처음부터 다시")}</button>
    </section>
  );
  return (
    <section className="onboarding-page rl-stage rl-judge" aria-labelledby="rl-judge">
      <h3 id="rl-judge">{tr("성립하는 족보를 모두 골라요")} ({index + 1}/{JUDGE.length})</h3>
      <DiceStrip values={q.dice} />
      <div className="rl-chips rl-multi" role="group" aria-label={tr("족보 선택")}>
        {q.options.map((category) => {
          const state = !checked ? undefined : right.has(category) ? (chosen.has(category) ? "hit" : "missed") : chosen.has(category) ? "wrong" : undefined;
          return <button key={category} type="button" aria-pressed={chosen.has(category)} data-state={state} onClick={() => toggle(category)}>{names[category]}</button>;
        })}
      </div>
      {!checked ? (
        <button type="button" className="primary" onClick={() => setChecked(true)}>{tr("확인")}</button>
      ) : (
        <div role="status" className="rl-verdict">
          <p className={exact ? "rl-right" : "rl-wrong"}>{exact ? tr("모두 맞았어요! ") : tr("아쉬워요. 아래 설명을 확인해요. ")}{q.tip}</p>
          <ul className="rl-why">
            {q.options.map((category) => {
              const points = score(q.dice, category);
              return <li key={category} data-fit={points > 0}>
                <b>{names[category]}</b> {points > 0 ? <>{tr("성립")} · {calc(q.dice, category)}</> : <>{tr("0점")} · {WHY_NOT[category]}</>}
              </li>;
            })}
          </ul>
          <button type="button" className="primary" onClick={next}>{index + 1 < JUDGE.length ? tr("다음 문제") : tr("마치기")}</button>
        </div>
      )}
    </section>
  );
}

type Practice = "keep" | "multi" | "once" | "zero" | "bonus";
const PRACTICE: Practice[] = ["keep", "multi", "once", "zero", "bonus"];

/** Stage 5: small game situations (what to keep, one roll many cells, used cells, zeros, the bonus). */
export function StagePractice({ onNext }: { onNext?: () => void }) {
  const [index, setIndex] = useState(0);
  const kind = PRACTICE[Math.min(index, PRACTICE.length - 1)];
  const advance = () => {
    setIndex((i) => Math.min(PRACTICE.length - 1, i + 1));
    document.querySelector(".onboarding-body")?.scrollTo?.(0, 0);
  };
  const last = index >= PRACTICE.length - 1;
  return (
    <section className="onboarding-page rl-stage" aria-labelledby="rl-practice">
      <h3 id="rl-practice">{tr("실전 판단")} ({index + 1}/{PRACTICE.length})</h3>
      {kind === "keep" && <KeepPractice onNext={advance} />}
      {kind === "multi" && <MultiPractice onNext={advance} />}
      {(kind === "once" || kind === "zero" || kind === "bonus") && <SheetPractice key={kind} id={kind} last={last} onNext={last ? onNext : advance} />}
      {index > 0 && <button type="button" className="text-button rl-back" onClick={() => setIndex((i) => i - 1)}>{tr("이전 상황")}</button>}
    </section>
  );
}

function KeepPractice({ onNext }: { onNext: () => void }) {
  const [picked, setPicked] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);
  const answer = keepAnswer();
  const ok = picked.length === answer.length && answer.every((id) => picked.includes(id));
  const goal = names[KEEP_DEMO.goal];
  return (
    <div className="rl-stack">
      <p>{tr("{p0}를 노려요. {p1}번 더 굴릴 수 있어요. 킵할 주사위를 눌러요.", { p0: goal, p1: KEEP_DEMO.rollsLeft })}</p>
      <DiceStrip values={KEEP_DEMO.dice} onToggle={checked ? undefined : (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))} picked={picked} />
      {!checked ? <button type="button" className="primary" disabled={picked.length === 0} onClick={() => setChecked(true)}>{tr("확인")}</button> : (
        <div role="status" className="rl-verdict">
          <p className={ok ? "rl-right" : "rl-wrong"}>{ok ? tr("좋아요! ") : tr("아쉬워요. ")}{tr("같은 눈이 가장 많은 5 세 개를 킵하고, 나머지 두 개만 다시 굴려요. 5가 한 번 더 나오면 포커예요.")}</p>
          <button type="button" className="primary" onClick={onNext}>{tr("다음 상황")}</button>
        </div>
      )}
    </div>
  );
}

function MultiPractice({ onNext }: { onNext: () => void }) {
  const [selected, setSelected] = useState<Category | null>("four");
  const lit = selected ? highlighted(MULTI_DEMO, selected) : [];
  return (
    <div className="rl-stack">
      <p>{tr("한 번 굴린 조합은 여러 칸에 적을 수 있어요. 칸을 눌러 점수를 비교해 보세요. 어디에 적을지는 내가 정해요.")}</p>
      <div className="rl-split">
        <div className="rl-left"><DiceStrip values={MULTI_DEMO} on={lit.length ? lit : undefined} /><p className="rl-calc" role="status">{selected && <>{names[selected]}: <b>{calc(MULTI_DEMO, selected)}</b></>}</p></div>
        <ScoreRows dice={MULTI_DEMO} rows={allRows} selected={selected} onSelect={setSelected} />
      </div>
      <button type="button" className="primary" onClick={onNext}>{tr("다음 상황")}</button>
    </div>
  );
}

function SheetPractice({ id, onNext, last }: { id: string; onNext?: () => void; last?: boolean }) {
  const q = SHEET.find((item) => item.id === id)!;
  const [picked, setPicked] = useState<Category | null>(null);
  const [locked, setLocked] = useState(false);
  const answers = acceptedAnswers(q);
  const right = picked !== null && answers.includes(picked);
  const ref = useRef<HTMLButtonElement>(null);
  const remaining = available(q.filled).length;
  const choose = (category: Category) => {
    if (right) return;
    if (!isOpen(q, category)) { setLocked(true); setPicked(null); return; }
    setLocked(false);
    setPicked(category);
    if (answers.includes(category)) window.setTimeout(() => ref.current?.focus({ preventScroll: true }), 0);
  };
  return (
    <div className="rl-stack">
      <p>{q.prompt}</p>
      <div className="rl-split">
        <div className="rl-left">
          <DiceStrip values={q.dice} />
          <p className="rl-note">{tr("남은 칸 {p0}개", { p0: remaining })} · {tr("상단")} <b>{upperSoFar(q)}</b>/63{q.showUpper ? ` · ${tr("63점이면 보너스 +35점")}` : ""}</p>
          <div role="status" className="rl-verdict">
            {locked && <p className="rl-wrong">{tr("이미 적은 칸은 다시 쓸 수 없어요. 칸마다 한 번씩만 기록해요.")}</p>}
            {picked && !right && <p className="rl-wrong">{tr("아쉬워요. {p0}: {p1}점이에요.", { p0: names[picked], p1: score(q.dice, picked) })} {q.hint}</p>}
            {right && <p className="rl-right">{tr("정답이에요! ")}{q.tip}</p>}
          </div>
          {right && onNext && <button ref={ref} type="button" className="primary" onClick={onNext}>{last ? tr("다음 단계로") : tr("다음 상황")}</button>}
        </div>
        <ScoreRows dice={q.dice} rows={allRows} selected={picked} onSelect={choose} filled={q.filled} />
      </div>
    </div>
  );
}

/** Stage 6: the few rules to keep, the full list on request, and the way into a first game. */
export function StageFinish({ ai, destination, onStart, onDone }: { ai: boolean; destination: string; onStart: () => void; onDone: () => void }) {
  return (
    <section className="onboarding-page rl-stage" aria-label={tr("규칙 정리")}>
      <h3>{tr("이것만 기억하면 돼요")}</h3>
      <ul className="rl-recap">
        <li><Dices size={16} aria-hidden="true" /> {tr("굴림은 최대 3번, 원하는 주사위는 킵해요.")}</li>
        <li><Layers size={16} aria-hidden="true" /> {tr("상단은 같은 눈의 합, 하단은 조합이 맞아야 점수가 나요.")}</li>
        <li><Repeat2 size={16} aria-hidden="true" /> {tr("칸마다 한 번씩만, 맞는 족보가 없으면 0점을 적어요.")}</li>
        <li><Sigma size={16} aria-hidden="true" /> {tr("상단 합계 63점이면 보너스 35점이에요.")}</li>
      </ul>
      <details className="onboarding-recap-more"><summary>{tr("모든 족보 다시 보기")}</summary><TutorialRules open /></details>
      <div className="rl-cta">
        {ai && <button type="button" className="primary" onClick={onStart} autoFocus>{tr("AI 대전으로 첫 경기 시작")}</button>}
        <button type="button" className={ai ? "secondary" : "primary"} onClick={onDone} autoFocus={!ai}>{ai ? tr("나중에 할게요") : destination}</button>
      </div>
    </section>
  );
}
