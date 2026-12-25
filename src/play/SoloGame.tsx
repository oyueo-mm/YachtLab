import { t } from "../i18n";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BonusMoments } from "../bonus-moment";
import { Dices, History, RotateCcw, Trophy } from "lucide-react";
import { MatchResultPanel } from "../match-result/MatchResultPanel";
import { ZeroScoreToast } from "../match-result/ZeroScoreToast";
import { useZeroScoreNotice } from "../match-result/useZeroScore";
import { winEffect } from "../match-result/win-effect";
import type { ResultInput } from "../match-result/model";
import ReviewLauncher from "../review/ReviewLauncher";
import { fromSoloReplay } from "../review/sources";
import { nearYacht, ScoreTotal } from "../ui/GameMoments";
import { DiceArea } from "../DiceArea";
import { MultiScoreboard } from "../MultiScoreboard";
import { createSoloGame, type MultiGame } from "../multi-engine";
import { appendMultiAction, newMultiReplay, type MultiReplay } from "../multi-replay";
import MultiReplayViewer from "../MultiReplayViewer";
import MobileScoreSheet, { MobileScoreButton } from "../MobileScoreSheet";
import MobileQuickScore from "../MobileQuickScore";
import { BonusChip } from "../BonusChip";
import { useYachtReady } from "../yacht-moment";
import { saveMultiReplay } from "../multi-replay-storage";
import { allDiceHeld, categories, total, upper, type Action, type Category } from "../engine";
import { useGameShortcuts } from "../ui/shortcuts";
import { useGameSounds, useThrowGesture } from "../game-feel";
import { Celebrate } from "../ui/Celebrate";
import { ConfirmDialog, type PendingAction } from "../ui/ConfirmDialog";
import { useDiceBusy } from "../useDiceBusy";
import { announceScore, clearScoreFx } from "../score-fx";
import { markFirstScoreRecorded } from "./Tutorial";
import { RULES_ID } from "../identity/records";
import { newSoloRecordId, saveSoloRecord, soloRecords } from "../solo/storage";
import { trackFinish } from "../analytics/play-stats";
import { usePlayStats } from "../analytics/use-play-stats";
import { previousBest, soloStats, type SoloRecord } from "../solo/records";
import { syncSoloRecords } from "../solo/sync";
import { equippedBoard, useOwnLook } from "./own-look";
import { BoardFx, SynergyFx } from "./BoardFx";
import { diceLookOf, diceMaterialOf, useBoardTheme } from "./Looks";
import { SoloStatsPanel } from "./SoloStats";
import "./solo.css";
import { leaveNote, leaveTicket, noTicketOutcome, offlineRewardsOn, outcomeText, peekTicket, submitOfflineGame, takeTicket, type HeldTicket, type OfflineOutcome } from "../offline/rewards";
import { useTicketLifecycle } from "../offline/use-ticket";
import { BoardSplitter } from "../ui/BoardSplitter";
import { tr } from "../i18n/tm";
import { useResume } from "../local-records/use-resume";
import { restoreSolo, soloSave, type SoloSave } from "../local-records/resume-games";

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
function subscribeRecords(fn: () => void) {
  window.addEventListener("yachtlab-solo-records", fn);
  window.addEventListener("yachtlab-session", fn);
  return () => {
    window.removeEventListener("yachtlab-solo-records", fn);
    window.removeEventListener("yachtlab-session", fn);
  };
}
let snapshot: { key: string; list: SoloRecord[] } = { key: "", list: [] };
/** Stable snapshot of this player's solo records for useSyncExternalStore. */
function readRecords() {
  const list = soloRecords();
  const key = list.map((r) => r.recordId).join(",");
  if (key !== snapshot.key) snapshot = { key, list };
  return snapshot.list;
}
export const useSoloRecords = () => useSyncExternalStore(subscribeRecords, readRecords, readRecords);

/**
 * 1인 플레이 (2026-11-27): the regular 12-round game alone, to beat your own best. Same engine
 * (multi-engine with one seat), same dice, scoring, review and equipped looks as every other mode.
 * Records are this browser's ("client-reported"): personal bests only, no ranking or rewards.
 */
const SOLO_STATS = { mode: "solo" as const, players: 1 };

export default function SoloGame({ name, server, onLeave, onProgress, onRecords }: { name: string; server: string | null; onLeave: () => void; onProgress?: (inProgress: boolean) => void; onRecords?: () => void }) {
  // RESUME-1: an unfinished game goes on where it stopped (same seed, same ticket).
  const resume = useResume<SoloSave, NonNullable<ReturnType<typeof restoreSolo>>>("solo", restoreSolo);
  // OFFLINE-I: a server ticket seeds the game when one is at hand (verified and paid after the game, never before)
  const ticket = useRef<HeldTicket | null>(null);
  const [offline, setOffline] = useState<OfflineOutcome | null>(null);
  const [state, setState] = useState<MultiGame>(() => { if (resume.game) { ticket.current = resume.ticket(); return resume.game.replay.finalState; } ticket.current = peekTicket(server); return createSoloGame(ticket.current?.seed ?? newSeed()); });
  const [error, setError] = useState("");
  const [viewReplay, setViewReplay] = useState<MultiReplay | null>(null);
  const [mobileScoreOpen, setMobileScoreOpen] = useState(false);
  const [rollEvent, setRollEvent] = useState(0);
  const [pending, setPending] = useState<PendingAction>(null);
  const [result, setResult] = useState<{ record: SoloRecord; before: number | null } | null>(null);
  const record = useRef<MultiReplay | null>(resume.game?.replay ?? null);
  if (!record.current) record.current = newMultiReplay(state, [{ type: "human", name }], tr("1인 플레이"));
  const startedAt = useRef(resume.game?.data.startedAt ?? Date.now());
  const rolling = useDiceBusy();
  const records = useSoloRecords();
  const stats = useMemo(() => soloStats(records), [records]);
  const best = stats.best;
  const look = useOwnLook();
  const theme = useBoardTheme(equippedBoard(look));
  const boardRef = useRef<HTMLElement | null>(null);

  const card = state.cards[0];
  const active = !state.done && !viewReplay;
  const canAct = active && !rolling;
  const inProgress = state.actions > 0 && !state.done;
  useEffect(() => onProgress?.(inProgress), [inProgress]);
  useEffect(() => () => onProgress?.(false), []);
  usePlayStats(SOLO_STATS, inProgress, state.done, { resumed: !!resume.game, kept: resume.kept });
  useEffect(() => void syncSoloRecords(server), [server]);

  const finish = (replay: MultiReplay) => {
    const before = previousBest(soloRecords());
    const saved: SoloRecord = {
      recordId: newSoloRecordId(), rules: RULES_ID, source: "device", verification: "client-reported",
      startedAt: startedAt.current, endedAt: Date.now(), score: total(replay.finalState.cards[0]), card: { ...replay.finalState.cards[0] }, replayId: replay.metadata.id,
    };
    saveSoloRecord(saved);
    // ANALYTICS-2: anonymous counters only (no-op while statistics are off)
    trackFinish({ ...SOLO_STATS, outcome: "-", startedAt: startedAt.current, cards: [replay.finalState.cards[0]], scores: [saved.score], rolls: replay.actions.filter((a) => a.type === "roll").length });
    setResult({ record: saved, before });
    void saveMultiReplay(replay).catch((e) => setError(tr("기보 자동 저장 실패: ") + (e instanceof Error ? e.message : String(e))));
    void syncSoloRecords(server);
    const held = ticket.current;
    ticket.current = null;
    if (held) {
      setOffline({ status: "queued" });
      void submitOfflineGame(server, held, { mode: "solo", players: 1, actions: replay.actions }).then(setOffline);
    } else if (offlineRewardsOn()) setOffline(noTicketOutcome());
  };
  const act = (action: Action) => {
    if (!active) return;
    try {
      resume.check(record.current!.metadata.id);
      const next = appendMultiAction(record.current!, action);
      // RESUME-1: kept (or closed) before anything is shown or recorded, so a reload can neither rewind nor repeat it.
      if (next.finalState.done) resume.end(next.metadata.id);
      else resume.save(next.metadata.id, ticket.current, soloSave(next, startedAt.current));
      if (action.type === "score") {
        announceScore(state.dice, action.category, { event: `${record.current!.metadata.id}:${record.current!.actions.length}`, owner: "0", points: next.finalState.cards[0][action.category] });
      }
      record.current = next;
      setState(next.finalState);
      if (action.type === "roll") setRollEvent((n) => n + 1);
      if (next.finalState.done && !state.done) finish(next);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  // Leaving the game: no record moment (or its timer) outlives this screen.
  useEffect(() => clearScoreFx, []);
  /** 즉시 재도전: a new seed, a new replay, the same screen. */
  const restart = () => {
    clearScoreFx();
    resume.end(record.current!.metadata.id);
    resume.renew();
    leaveTicket(ticket.current); // BUG-SEED: a game left unfinished never lends its seed to the next one
    ticket.current = takeTicket(server);
    setOffline(null);
    const fresh = createSoloGame(ticket.current?.seed ?? newSeed());
    record.current = newMultiReplay(fresh, [{ type: "human", name }], tr("1인 플레이"));
    startedAt.current = Date.now();
    setState(fresh);
    setError("");
    setViewReplay(null);
    setMobileScoreOpen(false);
    setResult(null);
  };
  const restartRef = useRef(restart);
  restartRef.current = restart;
  useTicketLifecycle(ticket, state.actions, () => restartRef.current());
  const guarded = (action: Exclude<PendingAction, null>) => (inProgress ? setPending(action) : action.run());
  const recordScore = (category: Category) => {
    if (!canAct || !state.rolls || card[category] !== undefined) return;
    act({ type: "score", category });
    markFirstScoreRecorded();
    setMobileScoreOpen(false);
  };
  const newBest = !!result && result.before !== null && result.record.score > result.before;
  const firstRecord = !!result && result.before === null;
  const gesture = useThrowGesture(canAct && state.rolls < 3 && !allDiceHeld(state), () => act({ type: "roll" }));
  const yachtReady = useYachtReady(state.dice, state.rolls, !state.done && card.yacht === undefined);
  const celebration = useGameSounds(state.cards, state.done, state.done ? (newBest || firstRecord ? "win" : "draw") : null);
  const [zeroNotice, clearZero] = useZeroScoreNotice(state.cards, () => ({}), record.current.metadata.id);
  const resultInput = useMemo<ResultInput | null>(() => result && {
    mode: "solo",
    seats: [{ id: "me", name, you: true, card: result.record.card, total: result.record.score }],
    winners: ["me"],
    startedAt: result.record.startedAt,
    endedAt: result.record.endedAt,
    personal: { bestBefore: result.before, source: "device" },
  }, [result, name]);
  const toggle = (id: number) => act({ type: "hold", ids: state.dice.filter((d) => (d.id === id ? !d.held : d.held)).map((d) => d.id) });
  const keys = useGameShortcuts({
    active: canAct && !state.done, dice: state.dice, rolls: state.rolls, canRoll: canAct && state.rolls < 3 && !allDiceHeld(state), roll: () => act({ type: "roll" }),
    toggle, setAll: (held) => act({ type: "hold", ids: held ? state.dice.map((d) => d.id) : [] }),
    open: categories.filter((c) => card[c] === undefined), record: recordScore,
  });
  const score = total(card);
  const gap = best === null ? null : score - best;
  return (
    <div className="solo-game">
      <div className="game-grid solo-grid">
        <div className="game-left">
          <div className="score-summary solo-summary" aria-label={tr("1인 플레이 진행")}>
            <div className="tone-me" data-role="human">
              <span>{tr("현재 점수")}</span>
              <strong><ScoreTotal value={score} /><small>{tr("점")}</small></strong>
            </div>
            <div className="solo-best">
              <span data-short={tr("최고")} data-long={tr("최고 기록")}><Trophy size={13} aria-hidden="true" /> {tr("개인 최고")}</span>
              <strong>{best ?? "—"}<small>{best === null ? "" : tr("점")}</small></strong>
            </div>
            <div className="round">
              <span>{tr("라운드")}</span>
              <strong>{state.round}<small>/ 12</small></strong>
            </div>
            <BonusChip card={card} />
          <div className="game-tools solo-tools">
            <button className="text-button" aria-label={tr("기보 보기")} title={tr("기보 보기")} onClick={() => setViewReplay(record.current!)}>
              <History size={15} /> <span className="tool-label">{tr("기보 보기")}</span>
            </button>
            {!state.done && (
              <button className="text-button" aria-label={tr("다시 시작")} title={tr("다시 시작")} onClick={() => guarded({ title: tr("처음부터 다시 할까요?"), message: tr("진행 중인 경기는 기록되지 않고 새 경기를 시작해요.") + leaveNote(ticket.current), confirmLabel: tr("다시 시작"), run: restart })}>
                <RotateCcw size={15} /> <span className="tool-label">{tr("다시 시작")}</span>
              </button>
            )}
          </div>
          </div>
          <section
            className={"game-board throw-tray" + (state.rolls === 0 ? " dice-ready" : "") + (canAct && nearYacht(state.dice, state.rolls, card) ? " yacht-near" : "") + theme.className}
            style={theme.style}
            ref={boardRef}
            aria-label={tr("1인 플레이 게임 보드")}
            {...gesture}
          >
            <Celebrate value={celebration} />
            <ZeroScoreToast notice={zeroNotice} onDone={clearZero} />
            <BonusMoments scope={String(state.seed)} players={[{ id: "me", name, card, mine: true, look }]} />
            <BoardFx itemId={look.board} level={look.boardLv ?? 1} host={boardRef} />
            <SynergyFx dice={look.dice} board={look.board} level={Math.min(look.diceLv ?? 1, look.boardLv ?? 1)} host={boardRef} />
            <div className="board-top">
              <span className="turn-indicator"><i />{state.done ? tr("경기 종료") : tr("1인 플레이")}</span>
              <span><span className="board-round">{tr("라운드")} {Math.min(12, state.round)}/12 · </span>{tr("굴림")} <b>{state.rolls}</b> / 3</span>
            </div>
            <DiceArea key={record.current.metadata.id} state={state} colors={diceLookOf(look)} material={diceMaterialOf(look)} card={state.cards[0]} interactive={canAct} animate={active} rollEvent={rollEvent} onToggle={toggle} onOrder={(ids) => act({ type: "order", ids })} />
            <div className="roll-area">
              <button className="primary roll-button" disabled={!canAct || state.rolls >= 3 || allDiceHeld(state)} onClick={() => act({ type: "roll" })}>
                <Dices size={20} />
                {state.rolls === 0 ? tr("주사위 굴리기") : tr("다시 굴리기")}
                <span>{3 - state.rolls}{tr("회 남음")}</span>
              </button>
              {!state.done && !rolling && state.rolls === 3 && <p>{tr("점수 칸을 선택하세요")}</p>}
              {keys.label && <p className="kbd-pick" role="status">{keys.label}</p>}
            </div>
{state.done && offline && <p className="offline-reward" role="status">{outcomeText(offline)}</p>}
            {state.done && result && resultInput && (
              <MatchResultPanel key={result.record.recordId} waiting={!!celebration} input={resultInput} review={() => fromSoloReplay(record.current!)}
                {...(newBest || firstRecord ? winEffect(look, result.record.recordId) : null)}
                actions={{
                  onRematch: restart,
                  rematchLabel: tr("바로 다시 도전"),
                  reviewSlot: <ReviewLauncher source={() => fromSoloReplay(record.current!)} label={t("review.detailOpen")} />,
                  extra: onRecords && <button className="secondary" onClick={onRecords}>{tr("내 기록")}</button>,
                  onHome: onLeave,
                  homeLabel: tr("나가기"),
                }}>
                <p className="solo-final-note">
                  {newBest ? tr("이전 최고 {before}점보다 {p1}점 높아요.", { before: result.before, p1: result.record.score - result.before! })
                    : firstRecord ? tr("이 점수가 개인 최고 기록이 돼요.")
                    : tr("개인 최고 {before}점까지 {score}점 남았어요.", { before: result.before, score: result.before! - result.record.score })}
                </p>
                <ul className="a3-extra solo-final-facts">
                  <li>{tr("플레이")} {stats.plays}{tr("회")}</li>
                  {stats.average !== null && <li>{tr("평균")} {stats.average.toFixed(1)}{tr("점")}</li>}
                </ul>
              </MatchResultPanel>
            )}
          </section>
          <MobileScoreButton onClick={() => setMobileScoreOpen(true)} rolls={rolling ? 0 : state.rolls} canScore={canAct} yacht={yachtReady} />
          {mobileScoreOpen && (
            <MobileScoreSheet onClose={() => setMobileScoreOpen(false)}>
              <MobileQuickScore cards={state.cards} dice={state.dice} rolls={rolling ? 0 : state.rolls} current={0} labels={[name]} canScore={canAct} onScore={recordScore} />
            </MobileScoreSheet>
          )}
          {error && <p role="alert" className="error">{error}</p>}
          {!state.done && gap !== null && state.round >= 2 && <p className="solo-pace">{gap > 0 ? tr("개인 최고를 넘었어요! ") : ""}{tr("개인 최고와 차이")} {gap >= 0 ? "+" : ""}{gap}{tr("점 (현재까지 기록한 점수 기준")}{gap > 0 ? tr(", 끝까지 마쳐야 최고 기록으로 확정") : ""})</p>}
        </div>
        <div className="multi-scores solo-scores">
          <MultiScoreboard state={state} labels={[name]} select={canAct ? recordScore : undefined} />
          <SoloStatsPanel stats={stats} compact />
        </div>
        <BoardSplitter />
      </div>
      {viewReplay && <MultiReplayViewer replay={viewReplay} onClose={() => setViewReplay(null)} />}
      <ConfirmDialog
        open={pending !== null}
        title={pending?.title ?? ""}
        message={pending?.message ?? ""}
        confirmLabel={pending?.confirmLabel ?? tr("확인")}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          const run = pending?.run;
          setPending(null);
          run?.();
        }}
      />
    </div>
  );
}
