import { useEffect, useRef, useState } from "react";
import { BonusMoments } from "../bonus-moment";
import { ZeroScoreToast } from "../match-result/ZeroScoreToast";
import { useZeroScoreNotice } from "../match-result/useZeroScore";
import { Celebrate } from "../ui/Celebrate";
import { nearYacht } from "../ui/GameMoments";
import { useGameSounds } from "../game-feel";
import { announceScore, clearScoreFx, FX_GRAND_MS } from "../score-fx";
import { BoardFx, SynergyFx } from "../play/BoardFx";
import { diceLookOf, diceMaterialOf, useBoardTheme } from "../play/Looks";
import { equippedBoard, useOwnLook } from "../play/own-look";
import { Dices, LogOut, ShieldCheck } from "lucide-react";
import { DiceArea } from "../DiceArea";
import { BoardSplitter } from "../ui/BoardSplitter";
import { setPuzzleShell } from "./puzzle-shell";
import { MultiScoreboard } from "../MultiScoreboard";
import { BonusChip } from "../BonusChip";
import { names as categoryNames, total, type Category } from "../engine";
import type { MultiGame } from "../multi-engine";
import type { DailyStep, DailyView } from "./game";
import { DailyError, type AttemptView } from "./client";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * One daily game (공식 도전 / 같은 날 연습 / 지난 도전). The page gives a driver; the screen never computes
 * dice. Server modes: every roll and score is one request and the answer replaces the local view.
 * After a score the server already made the next turn's first roll — it stays hidden (the previous dice
 * are shown) until the player presses "주사위 굴리기", so the screen plays like any other game.
 */
export type GameMode = "official" | "practice" | "archive" | "challenge" | "extra1" | "extra2";
export type Driver = { mode: GameMode; date: string; step(seq: number, step: DailyStep): Promise<{ attempt: Pick<AttemptView, "status" | "ranked" | "state"> }> };

const MODE_LABEL: Record<GameMode, string> = live(() => ({ official: tr("공식 기록"), extra1: tr("추가 도전 1 · 최고 기록"), extra2: tr("추가 도전 2 · 최고 기록"), practice: tr("연습 · 기록 안 됨"), archive: tr("지난 도전 · 이 기기 연습"), challenge: tr("도전장 · 기록 안 됨") }));

export default function DailyGame({ driver, initial, name, onFinished, onExit }: {
  driver: Driver;
  initial: Pick<AttemptView, "status" | "ranked" | "state">;
  name: string;
  onFinished: (view: DailyView) => void;
  onExit: () => void;
}) {
  const [view, setView] = useState<DailyView>(initial.state);
  const [status, setStatus] = useState(initial.status);
  const [held, setHeld] = useState(initial.state.rolls >= 2 ? initial.state.keep : 0);
  const [hidden, setHidden] = useState(false);
  const [shown, setShown] = useState<number[]>(initial.state.dice);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rollEvent, setRollEvent] = useState(0);
  const finishedOnce = useRef(initial.state.done);
  /** Rolls used on the table when the last record was made: the finished board keeps the same dice on the same table. */
  const lastRolls = useRef(3);
  // Same equipped look as every other game; a missing/failed look is the guest default (own-look).
  const look = useOwnLook();
  const theme = useBoardTheme(equippedBoard(look));
  const boardRef = useRef<HTMLElement | null>(null);
  /** Bumped when the screen adopts the server's state after an error/replay: no sounds or toasts for it. */
  const [sync, setSync] = useState(0);
  /** When the last record moment ends (performance.now), so the result screen waits for it. */
  const fxUntil = useRef(0);
  useEffect(() => clearScoreFx, []);
  // the in-game shell (layout rules, board splitter) while the challenge is open, like the puzzle screen
  useEffect(() => { setPuzzleShell(true); return () => setPuzzleShell(false); }, []);

  useEffect(() => {
    if (view.done && !finishedOnce.current) {
      finishedOnce.current = true;
      // the last round's record moment plays out before the result appears
      const wait = Math.max(0, fxUntil.current - performance.now());
      if (wait === 0) return onFinished(view);
      const id = window.setTimeout(() => onFinished(view), wait);
      return () => { finishedOnce.current = false; window.clearTimeout(id); };
    }
  }, [view.done]);

  const playing = status === "playing" && !view.done;
  const canAct = playing && !busy;
  const send = async (step: DailyStep) => {
    setBusy(true);
    setError("");
    try {
      const r = await driver.step(view.seq, step);
      setStatus(r.attempt.status);
      return r.attempt.state;
    } catch (e) {
      if (e instanceof DailyError && e.attempt) {
        // another tab moved first or the request was replayed: show the server's state
        setView(e.attempt.state);
        setShown(e.attempt.state.dice);
        setStatus(e.attempt.status);
        setSync((n) => n + 1);
        setHeld(0);
        setHidden(false);
      }
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setBusy(false);
    }
  };
  const roll = async () => {
    if (!canAct) return;
    if (hidden) {
      setHidden(false);
      setShown(view.dice);
      setRollEvent((n) => n + 1);
      return;
    }
    if (view.rolls >= 3 || held === 31) return;
    const next = await send({ t: "roll", keep: held });
    if (!next) return;
    setView(next);
    setShown(next.dice);
    setRollEvent((n) => n + 1);
  };
  const record = async (c: Category) => {
    if (!canAct || hidden || view.card[c] !== undefined) return;
    const faces = view.dice;
    const rollsBefore = view.rolls;
    const next = await send({ t: "score", c });
    if (!next) return;
    // Only a server-confirmed record plays the moment: the recorded points and the faces that were on the
    // table (the next turn's dice already exist in `next`). The event key is the server step number, so a
    // repeated answer for the same step never plays twice.
    const points = next.card[c];
    if (points !== undefined) {
      const fx = announceScore(faces.map((value, id) => ({ id, value })), c, { event: `daily:${driver.mode}:${driver.date}:${next.seq}`, owner: "0", points });
      if (fx) fxUntil.current = performance.now() + fx.ms + 150;
    }
    setView(next);
    if (next.done) {
      // OWNER-FEEDBACK-1216: the last dice stay on the 3D table where they landed (held ones stay on the shelf); no switch to the flat row.
      lastRolls.current = Math.max(1, rollsBefore);
    } else {
      setHeld(0);
      setHidden(true); // keep showing the dice that were just scored
    }
  };
  const toggle = (id: number) => {
    if (!canAct || hidden || view.rolls >= 3) return;
    setHeld((m) => m ^ (1 << id));
  };

  const rolls = hidden ? 0 : view.rolls;
  // A finished game reports 0 rolls (the table would clear). The table keeps showing the last turn's dice instead:
  // the real landing when the game ended here, or - for a game opened from the record - the recorded faces laid down
  // in the tray (the server stores no landing positions, and none are made up).
  const tableRolls = view.done ? lastRolls.current : rolls;
  const game: MultiGame = {
    dice: shown.map((value, id) => ({ id, value, held: !hidden && !!(held & (1 << id)) })),
    order: [0, 1, 2, 3, 4], cards: [view.card], player: 0, round: Math.min(12, view.round), rolls: tableRolls, done: view.done,
    winners: view.done ? [0] : [], seed: 0, rng: [0], actions: view.seq,
  };
  const score = total(view.card);
  const cards = [view.card];
  const celebration = useGameSounds(cards, view.done, null, sync);
  const [zeroNotice, clearZero] = useZeroScoreNotice(cards, () => ({}), driver.mode + driver.date + sync);
  return (
    <div className="solo-game daily-game" data-mode={driver.mode}>
      <div className="game-grid solo-grid">
        <div className="game-left">
          <div className="score-summary solo-summary" aria-label={tr("오늘의 요트 진행")}>
            <div className="tone-me" data-role="human">
              <span>{tr("현재 점수")}</span>
              <strong>{score}<small>{tr("점")}</small></strong>
            </div>
            <div className="daily-badge-cell">
              <span className={"daily-badge daily-badge-" + driver.mode}>{driver.mode === "official" ? <ShieldCheck size={13} aria-hidden="true" /> : null}{MODE_LABEL[driver.mode]}</span>
              <small>{driver.date}</small>
            </div>
            <div className="round">
              <span>{tr("라운드")}</span>
              <strong>{Math.min(12, view.round)}<small>/ 12</small></strong>
            </div>
            <BonusChip card={view.card} />
            <div className="game-tools solo-tools">
              <button className="text-button" onClick={onExit} aria-label={tr("나가기")} title={driver.mode === "archive" || driver.mode === "challenge" ? tr("나가기 (진행은 저장되지 않아요)") : tr("나가기 (진행은 서버에 저장돼요)")}>
                <LogOut size={15} /> <span className="tool-label">{tr("나가기")}</span>
              </button>
            </div>
          </div>
          <section
            className={"game-board throw-tray" + (rolls === 0 ? " dice-ready" : "") + (canAct && !hidden && nearYacht(game.dice, rolls, view.card) ? " yacht-near" : "") + theme.className}
            style={theme.style} ref={boardRef} aria-label={tr("오늘의 요트 게임 보드")}
          >
            <Celebrate value={celebration} />
            <ZeroScoreToast notice={zeroNotice} onDone={clearZero} />
            <BonusMoments scope={driver.mode + driver.date} players={[{ id: "me", name, card: view.card, mine: true, look }]} />
            <BoardFx itemId={look.board} level={look.boardLv ?? 1} host={boardRef} />
            <SynergyFx dice={look.dice} board={look.board} level={Math.min(look.diceLv ?? 1, look.boardLv ?? 1)} host={boardRef} />
            <div className="board-top">
              <span className="turn-indicator"><i />{view.done ? tr("도전 종료") : status === "expired" ? tr("시간 종료") : tr("오늘의 요트")}</span>
              <span>{tr("굴림")} <b>{rolls}</b> / 3</span>
            </div>
            <DiceArea state={game} colors={diceLookOf(look)} material={diceMaterialOf(look)} card={view.card} interactive={canAct && !hidden && view.rolls < 3} animate={playing || view.done} rollEvent={rollEvent} onToggle={toggle} />
            <div className="roll-area">
{!view.done && (
                <button className="primary roll-button" disabled={!canAct || (!hidden && (view.rolls >= 3 || held === 31))} onClick={() => void roll()}>
                  <Dices size={20} />
                  {hidden || rolls === 0 ? tr("주사위 굴리기") : tr("다시 굴리기")}
                  <span>{3 - rolls}{tr("회 남음")}</span>
                </button>
              )}
              {!hidden && playing && view.rolls === 3 && <p>{tr("점수 칸을 선택하세요")}</p>}
              {!hidden && playing && held === 31 && view.rolls < 3 && <p>{tr("다시 굴릴 주사위를 하나 이상 풀어 주세요")}</p>}
              {status === "expired" && <p role="status">{tr("도전 시간이 끝났어요 (한국 시간 자정 + 30분). 공식 기록으로 남지 않아요.")}</p>}
            </div>
          </section>
          {busy && <p className="daily-sync" role="status">{tr("서버에 기록하는 중…")}</p>}
          {error && <p role="alert" className="error">{error}</p>}
        </div>
        <div className="multi-scores solo-scores">
          <MultiScoreboard state={game} labels={[name]} select={canAct && !hidden && view.rolls > 0 ? (c) => void record(c) : undefined} />
          {view.done && <p className="daily-final" role="status">{tr("최종")} {score}{tr("점 ·")} {Object.entries(view.card).filter(([, v]) => v === 0).map(([c]) => categoryNames[c as Category]).join(", ") || tr("0점 칸 없음")}</p>}
        </div>
        <BoardSplitter />
      </div>
    </div>
  );
}
