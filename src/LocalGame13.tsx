import { Fragment, lazy, Suspense, useMemo, useRef, useState } from "react";
import { Dices, RotateCcw, SlidersHorizontal } from "lucide-react";
import { DiceArea } from "./DiceArea";
import { diceLookOf, diceMaterialOf } from "./play/Looks";
import { useOwnLook } from "./play/own-look";
import { useDiceBusy } from "./useDiceBusy";
import { allDiceHeld } from "./engine";
import { createGame13, choices13, transition13, type Game13 } from "./rules/game13";
import { bonus13, categories13, recordScore13, score13, total13, upper13, yahtzeeBonus13, type Category13 } from "./rules/yahtzee13";
import { appendAction13, newReplay13, type Replay13 } from "./rules/replay13";
import { saveReplay13 } from "./rules/replay13-storage";
import { tr } from "./i18n/tm";

const Replay13Viewer = lazy(() => import("./Replay13Viewer"));

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const labels = (): Record<Category13, string> => ({
  aces: tr("에이스 (1)"), deuces: tr("듀스 (2)"), threes: tr("트리플 (3)"), fours: tr("쿼드 (4)"), fives: tr("펜타 (5)"), sixes: tr("헥사 (6)"),
  three: tr("쓰리 오브 어 카인드"), four: tr("포 오브 어 카인드"), full: tr("풀 하우스 (25)"), small: tr("스몰 스트레이트 (30)"),
  large: tr("라지 스트레이트 (40)"), yahtzee: tr("야추 (50)"), chance: tr("찬스"),
});

/**
 * 13칸 규칙(yahtzee-13@1) 로컬 대전(1~4명, 한 기기). 기보(YachtLab-13-v1)는 이 기기에 저장하고 복기할 수 있고, 보상·전적은 연결하지 않는다.
 * 12칸 화면(LocalGame)과 점수·기록이 섞이지 않도록 별도 구현이다.
 */
export default function LocalGame13({ players, onChangeSetup, onLeave }: { players: string[]; onChangeSetup: () => void; onLeave: () => void }) {
  const replay = useRef<Replay13 | null>(null);
  const [state, setState] = useState<Game13>(() => createGame13(players.length, newSeed()));
  const [viewing, setViewing] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [rollEvent, setRollEvent] = useState(0);
  const [error, setError] = useState("");
  const rolling = useDiceBusy();
  const look = useOwnLook();
  const names = useMemo(() => players, [players]);
  const nameOf = labels();
  const canAct = !state.done && !rolling;
  const dice = state.dice.map((d) => d.value);
  const options = choices13(state);
  const act = (action: Parameters<typeof transition13>[1]) => {
    try {
      const next = transition13(state, action);
      // the replay starts at the first action of a game (same seed as the state it records)
      if (!replay.current || replay.current.seed !== state.seed) replay.current = newReplay13(createGame13(players.length, state.seed), players, tr("13칸") + " " + players.length + tr("인전"));
      replay.current = appendAction13(replay.current, action);
      setState(next);
      if (next.done && !state.done) void saveReplay13(replay.current).catch(() => setSaveFailed(true));
      setError("");
      if (action.type === "roll") setRollEvent((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const toggle = (id: number) => act({ type: "hold", ids: state.dice.filter((d) => (d.id === id ? !d.held : d.held)).map((d) => d.id) });
  const restart = () => { replay.current = null; setState(createGame13(players.length, newSeed())); setViewing(false); setSaveFailed(false); setError(""); };
  const boardRef = useRef<HTMLElement | null>(null);
  const top = state.done ? Math.max(...state.cards.map(total13)) : 0;
  return (
    <div className="multi-local-game g13">
      <div className="game-tools multi-game-tools">
        <span className="multi-game-meta">{tr("13칸 규칙 · 로컬 대전 ·")} {names.length}{tr("명 ·")} {state.round}/{categories13.length}</span>
        <button className="text-button" onClick={restart}><RotateCcw size={15} /> {tr("재대결")}</button>
        <button className="text-button" onClick={onChangeSetup}><SlidersHorizontal size={15} /> {tr("설정 변경")}</button>
      </div>
      <section className="game-board throw-tray g13-board" ref={boardRef} aria-label={tr("게임 보드")}>
        <div className="board-top">
          <span className="turn-indicator"><i />{state.done ? tr("경기 종료") : names[state.player] + tr("의 차례")}</span>
          <span className="board-rolls">{tr("굴림")} <b>{state.rolls}</b>/3</span>
        </div>
        <DiceArea state={state} card={{}} colors={diceLookOf(look)} material={diceMaterialOf(look)} interactive={canAct} animate={!state.done} rollEvent={rollEvent} onToggle={toggle} onOrder={(ids) => act({ type: "order", ids })} />
        <div className="roll-area">
          <button className="primary roll-button" disabled={!canAct || state.rolls >= 3 || allDiceHeld(state)} onClick={() => act({ type: "roll" })}>
            <Dices size={20} />
            {state.rolls === 0 ? tr("주사위 굴리기") : tr("다시 굴리기")}
            <span>{3 - state.rolls}{tr("회 남음")}</span>
          </button>
          {!state.done && !rolling && state.rolls > 0 && <p>{tr("점수 칸을 선택하세요")}</p>}
        </div>
        {state.done && (
          <p className="team-result" role="status">
            {state.winners.length > 1 ? tr("무승부") : names[state.winners[0]] + " " + tr("승리")} · {state.cards.map((c, i) => names[i] + " " + total13(c)).join(" : ")}
          </p>
        )}
        {state.done && <div className="g13-end"><button className="primary" onClick={restart}>{tr("한 번 더 플레이")}</button><button className="secondary" onClick={() => setViewing(true)}>{tr("기보 보기")}</button><button className="text-button" onClick={onLeave}>{tr("나가기")}</button></div>}
      </section>
      <details className="g13-guide">
        <summary>{tr("12칸과 다른 점")}</summary>
        <ul>
          <li>{tr("칸이 13개예요. 쓰리 오브 어 카인드가 더해져요.")}</li>
          <li>{tr("풀 하우스 25점, 스몰 스트레이트 30점, 라지 스트레이트 40점으로 점수가 정해져 있어요.")}</li>
          <li>{tr("야추를 50점으로 기록한 뒤 또 야추가 나오면 +100점이고, 조커 규칙으로 다른 칸에 쓸 수 있어요.")}</li>
        </ul>
      </details>
      {error && <p role="alert" className="error">{error}</p>}
      {saveFailed && <p role="status" className="small-note">{tr("기보를 이 기기에 저장하지 못했어요. 기보 보기에서 JSON으로 내보낼 수 있어요.")}</p>}
      {viewing && replay.current && <Suspense fallback={null}><Replay13Viewer replay={replay.current} onClose={() => setViewing(false)} /></Suspense>}
      <div className="g13-scores">
        <table className="g13-table">
          <thead>
            <tr><th>{tr("카테고리")}</th>{names.map((n, i) => <th key={i} className={!state.done && state.player === i ? "current" : ""} title={n}>{n}</th>)}</tr>
          </thead>
          <tbody>
            {categories13.map((c, row) => (
              <Fragment key={c}>
                {row === 6 && <tr key="upper" className="g13-sub"><th>{tr("상단 합계 · 63점 이상 +35")}</th>{state.cards.map((card, i) => <td key={i}>{upper13(card)}/63{bonus13(card) ? " +35" : ""}</td>)}</tr>}
                <tr key={c}>
                  <th scope="row">{nameOf[c]}</th>
                  {state.cards.map((card, i) => {
                    const mine = i === state.player;
                    const recorded = card[c];
                    if (recorded !== undefined) return <td key={i} className="g13-done">{recorded}</td>;
                    if (!mine || !canAct || !state.rolls) return <td key={i}>—</td>;
                    const ok = options.includes(c);
                    const pts = ok ? recordScore13(card, dice, c) : score13(dice, c);
                    return (
                      <td key={i}>
                        <button type="button" className="g13-pick" disabled={!ok} aria-label={nameOf[c] + " " + pts + tr("점 기록")} onClick={() => act({ type: "score", category: c })}>{pts}</button>
                      </td>
                    );
                  })}
                </tr>
              </Fragment>
            ))}
            <tr className="g13-sub"><th>{tr("야추 보너스")}</th>{state.cards.map((card, i) => <td key={i}>{yahtzeeBonus13(card) ? "+" + yahtzeeBonus13(card) : "—"}</td>)}</tr>
            <tr className="g13-total"><th>{tr("총점")}</th>{state.cards.map((card, i) => <td key={i} className={state.done && total13(card) === top ? "win" : ""}>{total13(card)}</td>)}</tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
