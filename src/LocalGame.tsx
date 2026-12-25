import { t } from "./i18n";
import { MatchResultPanel } from "./match-result/MatchResultPanel";
import { ZeroScoreToast } from "./match-result/ZeroScoreToast";
import { useZeroScoreNotice } from "./match-result/useZeroScore";
import { winEffect } from "./match-result/win-effect";
import { cardsHistoryFromMulti, stepsFromCards } from "./match-result/adapters";
import type { ResultInput } from "./match-result/model";
import { BonusMoments } from "./bonus-moment";
import ReviewLauncher from "./review/ReviewLauncher";
import { fromMultiReplay } from "./review/sources";
import { fromMultiReplayN } from "./review/multi/source";
import { markFirstScoreRecorded } from "./play/Tutorial";
import { nearYacht, ScoreTotal } from "./ui/GameMoments";
import { useEffect, useMemo, useRef, useState } from "react";
import { Dices, History, RotateCcw, SlidersHorizontal } from "lucide-react";
import { DiceArea } from "./DiceArea";
import "./play/multi-compact.css";
import { MultiScoreboard, MultiStandings } from "./MultiScoreboard";
import { TableSeats } from "./play/TableSeats";
import { createMultiGame, multiStandings, type MultiGame } from "./multi-engine";
import { appendMultiAction, newMultiReplay, type MultiReplay } from "./multi-replay";
import MultiReplayViewer from "./MultiReplayViewer";
import MobileScoreSheet, { MobileScoreButton } from "./MobileScoreSheet";
import { useYachtReady } from "./yacht-moment";
import MobileQuickScore from "./MobileQuickScore";
import { saveMultiReplay } from "./multi-replay-storage";
import { allDiceHeld, categories, total, type Action, type Category } from "./engine";
import { RULES_ID } from "./identity/records";
import { saveLocalMatchRecord } from "./local-records/storage";
import { useGameShortcuts } from "./ui/shortcuts";
import { useGameSounds, useThrowGesture } from "./game-feel";
import { Celebrate } from "./ui/Celebrate";
import { ConfirmDialog, type PendingAction } from "./ui/ConfirmDialog";
import { Segmented } from "./ui/kit";
import { seatsOf, teamOf, teamStandings, winningTeams } from "./rules/team-mode";
import { orderPlayers, type LocalOrder } from "./setup";
import { useDiceBusy } from "./useDiceBusy";
import { announceScore, clearScoreFx } from "./score-fx";
import { equippedBoard, useOwnLook } from "./play/own-look";
import { BoardFx, SynergyFx } from "./play/BoardFx";
import { diceLookOf, diceMaterialOf, useBoardTheme } from "./play/Looks";
import { onlineServerUrl } from "./online/client";
import { leaveNote, leaveTicket, noTicketOutcome, offlineRewardsOn, outcomeText, peekTicket, submitOfflineGame, takeTicket, type HeldTicket, type OfflineOutcome } from "./offline/rewards";
import { useTicketLifecycle } from "./offline/use-ticket";
import { trackFinish } from "./analytics/play-stats";
import { usePlayStats } from "./analytics/use-play-stats";
import { BoardSplitter } from "./ui/BoardSplitter";
import { tr } from "./i18n/tm";
import { useResume } from "./local-records/use-resume";
import { pvpSave, restorePvp, type PvpSave } from "./local-records/resume-games";

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const asPlayers = (names: string[]) => names.map((name) => ({ type: "human" as const, name }));

/**
 * Local multiplayer (2–50 players on one device). Player count, names and start order are decided
 * on the setup screen. Seat order == turn order == replay player order, so standings, the score
 * sheet and saved replays always agree.
 */
export default function LocalGame({
  players: inputNames,
  order,
  team = false,
  onChangeSetup,
  onLeave,
  onProgress,
}: {
  /** Final names in input order (already de-duplicated / defaulted). */
  players: string[];
  order: LocalOrder;
  /** 2:2 팀전(4명, 좌석 0·2 = A팀, 1·3 = B팀). 입력 순서를 그대로 쓴다. */
  team?: boolean;
  onChangeSetup: () => void;
  onLeave: () => void;
  onProgress?: (inProgress: boolean) => void;
}) {
  const resume = useResume<PvpSave, NonNullable<ReturnType<typeof restorePvp>>>("pvp", (data) => restorePvp(data, inputNames.length));
  const [names, setNames] = useState(() => resume.game?.names ?? (team && inputNames.length === 4 ? inputNames : orderPlayers(inputNames, order)));
  const count = names.length;
  const teamPlay = team && count === 4;
  // OFFLINE-I: a server ticket seeds the game when one is at hand (one device, one wallet; paid after verification)
  const ticket = useRef<HeldTicket | null>(null);
  const [offline, setOffline] = useState<OfflineOutcome | null>(null);
  const [state, setState] = useState<MultiGame>(() => { if (resume.game) { ticket.current = resume.ticket(); return resume.game.replay.finalState; } ticket.current = peekTicket(onlineServerUrl()); return createMultiGame(count, ticket.current?.seed ?? newSeed()); });
  const [error, setError] = useState("");
  const [viewReplay, setViewReplay] = useState<MultiReplay | null>(null);
  // UI-1: every column by default (the sheet pins the current player and scrolls when it can't fit).
  const [allScores, setAllScores] = useState(true);
  const [mobileScoreOpen, setMobileScoreOpen] = useState(false);
  const [sheetView, setSheetView] = useState<"quick" | "table">("quick");
  const [rollEvent, setRollEvent] = useState(0);
  const [pending, setPending] = useState<PendingAction>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const record = useRef<MultiReplay | null>(resume.game?.replay ?? null);
  if (!record.current) record.current = newMultiReplay(state, asPlayers(names), tr("사람 vs 사람"));
  const rolling = useDiceBusy();
  // One device, one owner: this device's equipped dice and board for every seat (presentation only).
  const look = useOwnLook();
  const theme = useBoardTheme(equippedBoard(look));
  const boardRef = useRef<HTMLElement | null>(null);

  const active = !state.done && !viewReplay;
  const canAct = active && !rolling;
  const current = names[state.player];
  const inProgress = state.actions > 0 && !state.done;
  useEffect(() => onProgress?.(inProgress), [inProgress]);
  useEffect(() => () => onProgress?.(false), []);
  const statInfo = { mode: "local" as const, players: state.cards.length };
  usePlayStats(statInfo, inProgress, state.done, { resumed: !!resume.game, kept: resume.kept });

  useEffect(() => {
    const rail = railRef.current;
    const item = rail?.children[state.player] as HTMLElement | undefined;
    if (!rail || !item) return;
    const left = item.offsetLeft - rail.offsetLeft;
    const right = left + item.offsetWidth;
    if (left < rail.scrollLeft) rail.scrollTo({ left, behavior: "smooth" });
    else if (right > rail.scrollLeft + rail.clientWidth) rail.scrollTo({ left: right - rail.clientWidth, behavior: "smooth" });
  }, [state.player, count]);

  const act = (action: Action) => {
    if (!active) return;
    try {
      resume.check(record.current!.metadata.id);
      const next = appendMultiAction(record.current!, action);
      // RESUME-1: kept (or closed) before anything is shown or recorded, so a reload can neither rewind nor repeat it.
      if (next.finalState.done) resume.end(next.metadata.id);
      else resume.save(next.metadata.id, ticket.current, pvpSave(next, inputNames, order, team));
      if (action.type === "score") announceScore(state.dice, action.category, { event: `${record.current!.metadata.id}:${record.current!.actions.length}`, owner: String(state.player), points: next.finalState.cards[state.player][action.category] });
      record.current = next;
      setState(next.finalState);
      if (action.type === "roll") setRollEvent((n) => n + 1);
      if (next.finalState.done && !state.done) {
        void saveMultiReplay(next).catch((e) => setError(tr("기보 자동 저장 실패: ") + (e instanceof Error ? e.message : String(e))));
        // REC-SYNC: this device's record of the game (the id is the replay's, so the 기보 is found by it)
        const totals = next.finalState.cards.map((c) => total(c));
        saveLocalMatchRecord({
          recordId: next.metadata.id, rules: RULES_ID, source: "device", verification: "client-reported",
          startedAt: Date.parse(next.metadata.createdAt) || Date.now(), endedAt: Date.now(),
          players: names.map((name, i) => ({ name: name.slice(0, 80) || tr("플레이어 {p0}", { p0: i + 1 }), score: totals[i] ?? 0 })),
          winners: teamPlay
            ? (() => { const sum = [0, 1].map((t) => totals.reduce((a, v, i) => a + (i % 2 === t ? v : 0), 0)); return totals.flatMap((_, i) => (sum[0] === sum[1] || sum[i % 2] === Math.max(...sum) ? [i] : [])); })()
            : totals.flatMap((t, i) => (t === Math.max(...totals) ? [i] : [])),
          ...(teamPlay ? { team: true as const } : {}),
        });
        // ANALYTICS-2: anonymous counters only (no-op while statistics are off); one shared device, so no win/loss
        trackFinish({ ...statInfo, outcome: "-", startedAt: Date.parse(next.metadata.createdAt) || Date.now(), cards: next.finalState.cards, scores: totals, rolls: next.actions.filter((a) => a.type === "roll").length });
        const held = ticket.current;
        ticket.current = null;
        if (held) {
          setOffline({ status: "queued" });
          void submitOfflineGame(onlineServerUrl(), held, { mode: "local", players: next.finalState.cards.length, actions: next.actions }).then(setOffline);
        } else if (offlineRewardsOn()) setOffline(noTicketOutcome());
      }
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  // Leaving the game: no record moment (or its timer) outlives this screen.
  useEffect(() => clearScoreFx, []);
  /** Same setup, new game: new seed and replay; a random start order is drawn again. */
  const restart = () => {
    clearScoreFx();
    const seats = orderPlayers(inputNames, order);
    resume.end(record.current!.metadata.id);
    resume.renew();
    leaveTicket(ticket.current); // BUG-SEED: a game left unfinished never lends its seed to the next one
    ticket.current = takeTicket(onlineServerUrl());
    setOffline(null);
    const fresh = createMultiGame(seats.length, ticket.current?.seed ?? newSeed());
    record.current = newMultiReplay(fresh, asPlayers(seats), tr("사람 vs 사람"));
    setNames(seats);
    setState(fresh);
    setError("");
    setViewReplay(null);
    setAllScores(false);
    setMobileScoreOpen(false);
  };
  const restartRef = useRef(restart);
  restartRef.current = restart;
  useTicketLifecycle(ticket, state.actions, () => restartRef.current());
  const guarded = (action: Exclude<PendingAction, null>) => (inProgress ? setPending(action) : action.run());
  const recordScore = (category: Category) => {
    if (!canAct || !state.rolls || state.cards[state.player][category] !== undefined) return;
    act({ type: "score", category });
    markFirstScoreRecorded();
    setMobileScoreOpen(false);
  };
  const standings = state.done ? multiStandings(state) : [];
  const teams = teamPlay ? teamStandings(state) : [];
  const winnerSeats = teamPlay && state.done ? winningTeams(state).flatMap((t) => seatsOf(t)).sort() : state.winners;
  const gesture = useThrowGesture(canAct && state.rolls < 3 && !allDiceHeld(state), () => act({ type: "roll" }));
  const yachtReady = useYachtReady(state.dice, state.rolls, !state.done && state.cards[state.player]?.yacht === undefined);
  const celebration = useGameSounds(state.cards, state.done, state.done ? "win" : null);
  // 한 기기에서 여럿이 하므로 0점 알림에 이름을 붙인다.
  const [zeroNotice, clearZero] = useZeroScoreNotice(state.cards, (seat) => ({ who: count > 1 ? names[seat] : undefined }), record.current!.metadata.id);
  const resultInput = useMemo<ResultInput | null>(() => {
    if (!state.done || !record.current) return null;
    const ids = names.map((_, i) => "s" + i);
    return {
      mode: "local",
      seats: names.map((name, i) => ({ id: ids[i], name: teamPlay ? (teamOf(i) === 0 ? tr("A팀") : tr("B팀")) + " · " + name : name, kind: "human" as const, card: { ...state.cards[i] }, ...(teamPlay ? { teamPoints: teams.find((r) => r.team === teamOf(i))!.points } : null) })),
      winners: winnerSeats.map((i) => ids[i]),
      steps: stepsFromCards(cardsHistoryFromMulti(record.current), ids),
      startedAt: Date.parse(record.current.metadata.createdAt) || null,
      endedAt: Date.now(),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done, record.current?.metadata.id]);
  // LocalGame has no keyboard score preview sheet; Enter records the category chosen with ↑/↓.
  const keys = useGameShortcuts({
    active: canAct && !state.done, dice: state.dice, rolls: state.rolls, canRoll: canAct && state.rolls < 3 && !allDiceHeld(state), roll: () => act({ type: "roll" }),
    toggle: (id) => act({ type: "hold", ids: state.dice.filter((d) => (d.id === id ? !d.held : d.held)).map((d) => d.id) }),
    setAll: (held) => act({ type: "hold", ids: held ? state.dice.map((d) => d.id) : [] }),
    open: categories.filter((c) => state.cards[state.player]?.[c] === undefined), record: recordScore,
  });
  return (
    <div className="multi-local-game">
      <div className="game-tools multi-game-tools">
        <span className="multi-game-meta">
          {tr("로컬 대전 ·")} {count}{tr("명 ·")} {state.round}/12
        </span>
        <button className="text-button" onClick={() => setViewReplay(record.current!)}>
          <History size={15} /> {tr("기보 보기")}
        </button>
        {!state.done && <>
        <button
          className="text-button"
          onClick={() => guarded({ title: tr("새 경기를 시작할까요?"), message: tr("진행 중인 경기는 기록되지 않고 같은 설정으로 새 경기를 시작해요.") + leaveNote(ticket.current), confirmLabel: tr("재대결"), run: restart })}
        >
          <RotateCcw size={15} /> {tr("재대결")}
        </button>
        <button
          className="text-button"
          onClick={() => guarded({ title: tr("설정을 바꿀까요?"), message: tr("진행 중인 경기를 그만두고 상세 설정 화면으로 이동해요.") + leaveNote(ticket.current), confirmLabel: tr("설정 변경"), run: () => { resume.end(record.current!.metadata.id); onChangeSetup(); } })}
        >
          <SlidersHorizontal size={15} /> {tr("설정 변경")}
        </button>
        </>}
      </div>
      <div className={"game-grid multi-game-grid " + (count <= 4 ? "multi-small" : count <= 8 ? "multi-medium" : "multi-wide")} style={{ "--np": count } as React.CSSProperties}>
        <div className="game-left">
          {teamPlay && (
            <div className="multi-player-strip team-strip" aria-label={tr("팀 점수 요약")}>
              {([0, 1] as const).map((t) => {
                const row = teams.find((r) => r.team === t)!;
                const mine = !state.done && teamOf(state.player) === t;
                return (
                  <div key={t} className={"multi-player-chip team-chip team-" + (t === 0 ? "a" : "b") + (mine ? " selected" : "")}>
                    <span>{t === 0 ? tr("A팀") : tr("B팀")} · {seatsOf(t).map((i) => names[i]).join(" + ")}</span>
                    <strong>
                      <ScoreTotal value={row.points} />
                      <small>{tr("점")}</small>
                    </strong>
                  </div>
                );
              })}
            </div>
          )}
          {count === 2 && (
            <div className="multi-player-strip" aria-label={tr("참가자 점수 요약")} ref={railRef}>
              {state.cards.map((card, i) => (
                <div key={i} className={"multi-player-chip " + (!state.done && state.player === i ? "selected" : "")}>
                  <span title={names[i]}>{names[i]}</span>
                  <strong>
                    <ScoreTotal value={total(card)} />
                    <small>{tr("점")}</small>
                  </strong>
                </div>
              ))}
            </div>
          )}
          <section className={"game-board throw-tray " + (state.rolls === 0 ? "multi-dice-ready" : "") + (canAct && nearYacht(state.dice, state.rolls, state.cards[state.player]) ? " yacht-near" : "") + theme.className} style={theme.style} ref={boardRef} aria-label={tr("사람 vs 사람 게임 보드")} {...gesture}>
            <Celebrate value={celebration} />
            <ZeroScoreToast notice={zeroNotice} onDone={clearZero} />
            <BonusMoments scope={String(state.seed)} players={state.cards.map((c, i) => ({ id: "s" + i, name: names[i], card: c, mine: false, look }))} />
            <BoardFx itemId={look.board} level={look.boardLv ?? 1} host={boardRef} />
            <SynergyFx dice={look.dice} board={look.board} level={Math.min(look.diceLv ?? 1, look.boardLv ?? 1)} host={boardRef} />
            {/* MULTI-UX: 3+ players sit on the board's top edge, as online (fixed seat order, rank on the chip). */}
            {count > 2 && (
              <TableSeats
                players={state.cards.map((card, i) => ({ playerId: "s" + i, name: names[i], total: total(card), card }))}
                me={null}
                turn={state.done ? null : "s" + state.player}
                finished={state.done}
                looks={{}}
                standings={<MultiStandings state={state} labels={names} />}
              />
            )}
            <div className="board-top">
              <span className="turn-indicator">
                <i />
                {state.done ? tr("경기 종료") : current + tr("의 차례")}
              </span>
              <span className="board-rolls">
                {tr("라운드")} {state.round}{tr("/12 · 굴림")} <b>{state.rolls}</b>/3
              </span>
            </div>
            <DiceArea state={state} card={state.cards[state.player]} colors={diceLookOf(look)} material={diceMaterialOf(look)} interactive={canAct} animate={active} rollEvent={rollEvent} onToggle={(id) => act({ type: "hold", ids: state.dice.filter((d) => (d.id === id ? !d.held : d.held)).map((d) => d.id) })} onOrder={(ids) => act({ type: "order", ids })} />
            <div className="roll-area">
              <button className="primary roll-button" disabled={!canAct || state.rolls >= 3 || allDiceHeld(state)} onClick={() => act({ type: "roll" })}>
                <Dices size={20} />
                {state.rolls === 0 ? tr("주사위 굴리기") : tr("다시 굴리기")}
                <span>{3 - state.rolls}{tr("회 남음")}</span>
              </button>
              {!state.done && !rolling && state.rolls === 3 && <p>{tr("점수 칸을 선택하세요")}</p>}
              {keys.label && <p className="kbd-pick" role="status">{keys.label}</p>}
            </div>
            {state.done && teamPlay && (
              <p className="team-result" role="status">
                {teams[0].rank === teams[1].rank ? tr("무승부") : (teams[0].team === 0 ? tr("A팀") : tr("B팀")) + " " + tr("승리")} · {teams.map((r) => (r.team === 0 ? "A " : "B ") + r.points).join(" : ")}
                <small className="team-note"> {tr("전적은 팀 기준이에요.")}</small>
              </p>
            )}
            {state.done && offline && <p className="offline-reward" role="status">{outcomeText(offline)}</p>}
            {state.done && resultInput && (
              <MatchResultPanel key={record.current!.metadata.id} waiting={!!celebration} input={resultInput} review={count === 2 ? () => fromMultiReplay(record.current!) : count <= 4 ? () => { const r = fromMultiReplayN(record.current!); return typeof r === "string" ? undefined : r; } : undefined}
                {...(winnerSeats.length === (teamPlay ? 2 : 1) ? winEffect(look, record.current!.metadata.id) : null)}
                actions={{
                  onRematch: restart,
                  rematchLabel: tr("한 번 더 플레이"),
                  reviewSlot: count === 2 ? <ReviewLauncher source={() => fromMultiReplay(record.current!)} label={t("review.detailOpen")} /> : count <= 4 ? <ReviewLauncher source={() => fromMultiReplayN(record.current!)} label={t("review.detailOpen")} /> : undefined,
                  onHome: onLeave,
                  homeLabel: tr("나가기"),
                }} />
            )}
          </section>
          <MobileScoreButton onClick={() => setMobileScoreOpen(true)} rolls={rolling ? 0 : state.rolls} canScore={canAct} yacht={yachtReady} />
          {mobileScoreOpen && (
            <MobileScoreSheet onClose={() => setMobileScoreOpen(false)}>
              <Segmented label={tr("점수판 보기 방식")} className="ui1-sheet-switch" value={sheetView} onChange={setSheetView}
                options={[{ value: "quick", label: tr("현재 차례") }, { value: "table", label: tr("전체 점수표") }]} />
              {sheetView === "quick"
                ? <MobileQuickScore cards={state.cards} dice={state.dice} rolls={rolling ? 0 : state.rolls} current={state.player} labels={names} canScore={canAct} onScore={recordScore} />
                : <MultiScoreboard state={state} labels={names} compact select={canAct ? recordScore : undefined} />}
            </MobileScoreSheet>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </div>
        <div className="multi-scores">
          {count >= 9 && (
            <div className="multi-view-switch">
              <button type="button" className={!allScores ? "active" : ""} aria-pressed={!allScores} onClick={() => setAllScores(false)}>
                {tr("현재 차례만")}
              </button>
              <button type="button" className={allScores ? "active" : ""} aria-pressed={allScores} onClick={() => setAllScores(true)}>
                {tr("전체 점수표")}
              </button>
            </div>
          )}
          <MultiScoreboard state={state} labels={names} compact focused={count >= 9 && !allScores} select={canAct ? recordScore : undefined} />
        </div>
        <BoardSplitter />
      </div>
      {viewReplay && <MultiReplayViewer replay={viewReplay} onClose={() => setViewReplay(null)} />}
      <ConfirmDialog
        open={!!pending}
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
