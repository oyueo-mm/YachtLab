import { t } from "../i18n";
import { BrandMark } from "../ui/BrandLoading";
import { PlayerCard, type CardSeat } from "../social/PlayerCard";
import { BonusMoments } from "../bonus-moment";
import { MatchRewardSummary } from "../shell/MatchRewards";
import { useAccountRefreshAfterMatch } from "../match-result/account-refresh";
import { ZeroScoreToast } from "../match-result/ZeroScoreToast";
import { useZeroScoreNotice } from "../match-result/useZeroScore";
import { MatchResultPanel } from "../match-result/MatchResultPanel";
import { fromOnline as resultFromOnline } from "../match-result/adapters";
import { teamifyResult } from "../rules/team-mode";
import { ActivityVisible } from "../shell/activity-visible";
import { ReviewUnavailable } from "../match-result/ReviewUnavailable";
import { ShareResultButton } from "../ui/ShareResult";
import ReviewLauncher from "../review/ReviewLauncher";
import { rememberOnlineReview } from "../review/online-history";
import { fromOnline } from "../review/sources";
import { fromOnlineMulti } from "../review/multi/source";
import type { OnlineEvent } from "../online/protocol";
import { hasRecordedFirstScore, markFirstScoreRecorded } from "./Tutorial";
import { beatDeviceScore, behindAfterNine, nearYacht, ScoreTotal } from "../ui/GameMoments";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Crown, Dices, Eye, Flag, Home, LogOut, Play, RotateCcw, Share2, UserRound, Wifi, WifiOff, X } from "lucide-react";
import type { Category, Game } from "../engine";
import { useGameShortcuts } from "../ui/shortcuts";
import { useBgmScene } from "../audio/useBgm";
import { DiceArea } from "../DiceArea";
import { Scoreboard } from "../Scoreboard";
import MobileQuickScore from "../MobileQuickScore";
import MobileScoreSheet, { MobileScoreButton } from "../MobileScoreSheet";
import { ErrorMessage } from "../ui/common";
import { ConfirmDialog, type PendingAction } from "../ui/ConfirmDialog";
import { Celebrate } from "../ui/Celebrate";
import { useGameSounds, useThrowGesture } from "../game-feel";
import { useDiceBusy } from "../useDiceBusy";
import { announceScore, clearScoreFx, useMomentOwner } from "../score-fx";
import { toggleHoldOrder } from "../hold-order";
import { useYachtReady, type ThrowAt } from "../yacht-moment";
import { BonusChip } from "../BonusChip";
import { playSfx } from "../sound";
import { useSettings } from "../settings";
import { useAiReactions } from "../ai-social/useAiReactions";
import { OnlineReactionFeed } from "../ai-social/online-events";
import { trackFeature } from "../analytics/play-stats";
import { OnlineConnection, flagSeat, forgetSeat, inviteLink, leaveSeat, savedSeat, seatState, setRoomInUrl, watchLink, type ConnectionStatus } from "../online/client";
import { RESUME_LABEL, announceRoom, type ResumeKind } from "../online/resume";
import type { OnlineAction } from "../online/protocol";
import type { PlayerView } from "../online/server-engine";
import type { LobbyState, RematchState, SeriesSummary, SpectateState } from "../online/wire";
import { LobbyPanel, MultiTable } from "./OnlineMulti";
import { ResignDetails } from "./MatchGoals";
import { useGoalProfile } from "./use-goal-profile";
import { useTurnAlert } from "./use-turn-alert";
import { SpectateControl } from "./Social";
import { SocialDock, TableFeed, useQuickSlot, useTableChat } from "./SocialDock";
import { BoardFx, SynergyFx } from "./BoardFx";
import { PlayerTag, useStageLook, stagePlayer, diceLookOf, diceMaterialOf, toneOf } from "./Looks";
import { SeatChips } from "./SeatChips";
import { useOwnLook } from "./own-look";
import { GUEST_LOOK, itemById, type PublicLook } from "../economy/live/catalog";
import type { FxLook } from "../economy/live/content-items";
import { FxBurst, preloadFx, type FxKind } from "./FxBurst";
import { FriendInvite } from "../shell/Friends";
import { saveLocalRecord } from "../identity/local";
import { RULES_ID } from "../identity/records";
import { saveRecord13 } from "../rules/records13";
import { publicProfile, type PublicProfile } from "../identity/account-client";
import { BoardSplitter } from "../ui/BoardSplitter";
import { useServerFeatures } from "../shell/entries";
import { rule13Enabled } from "../rules/team-flag";
import { tr } from "../i18n/tm";

/** Every screen shows the dice in the same row order (no local drag reordering online). */
const ROW = [0, 1, 2, 3, 4];
const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * Online room: waiting room, then the same game table as offline play (3D dice, score effects,
 * score sheet). Everything shown comes from server-confirmed state; the only local state is the
 * hold selection before a roll (sent with the roll, and as a live preview to the opponent).
 */
/**
 * This device's copy of a finished online match (profile on this device / guests). The account copy
 * is written by the server itself (server-verified); this one is client-reported. Idempotent by matchId.
 */
function recordOnDevice(view: PlayerView, me: string) {
  if (view.rules === "yahtzee13") return saveRecord13(view, me); // 13칸은 12칸 전적과 다른 저장소
  const mine = view.players.find((p) => p.playerId === me);
  const other = view.players.find((p) => p.playerId !== me);
  if (!mine || !other) return;
  const started = view.events.find((e) => e.type === "matchStarted")?.at;
  const finished = view.events.find((e) => e.type === "matchFinished")?.at;
  const forfeit = [...view.events].reverse().find((e) => e.type === "playerForfeited");
  saveLocalRecord({
    recordId: view.matchId,
    mode: "online",
    rules: RULES_ID,
    source: "device",
    verification: "client-reported",
    startedAt: started ?? finished ?? Date.now(),
    endedAt: finished ?? Date.now(),
    name: mine.name,
    score: mine.total,
    card: { ...mine.card },
    outcome: view.winners.length !== 1 ? "draw" : view.winners[0] === me ? "win" : "loss",
    endReason: forfeit && forfeit.type === "playerForfeited" ? forfeit.reason : "completed",
    opponent: { name: other.name, kind: "guest", score: other.total },
  });
}

export default function OnlineGame({ server, code, watchKey, quickIntro = false, resuming, onEntered, entryTimeoutMs, onLeave, onProgress, onFinished }: { server: string; code: string; /** SPECTATE-2: a read-only spectator socket (watch link / public list) on the same match screen. */ watchKey?: string; quickIntro?: boolean; /** ROOM-RECOVERY: entered by itself on start (what to say while connecting). */ resuming?: ResumeKind; onEntered?: () => void; entryTimeoutMs?: number; onFinished?: (matchId: string) => void; onLeave: (message?: string, destination?: "home") => void; onProgress?: (inProgress: boolean) => void }) {
  /**
   * SPECTATE-2: spectating is this same screen with every match control removed — no seat, no dock, no roll
   * button, no score options, no rematch/resign/room settings. The server ignores game messages from a
   * spectator socket anyway (room.ts dispatch → SPECTATOR); hiding them here is presentation only.
   */
  const watching = watchKey !== undefined;
  const seat = useMemo(() => (watching ? null : savedSeat(code)), [code, watching]);
  const [watchers, setWatchers] = useState(0);
  const features = useServerFeatures(server);
  const [view, setView] = useState<PlayerView | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [online, setOnline] = useState<string[]>([]);
  /** Absent players → when their seat is forfeited / freed (local clock). */
  const [away, setAway] = useState<Record<string, number>>({});
  // Held dice in selection order (= shelf order). The server shares it, so both screens match.
  const [keep, setKeep] = useState<number[]>([]);
  /** Number of hold messages this screen has sent; an echo older than the latest one is ignored. */
  const holdSent = useRef(0);
  /** My latest selection and the match version it was made at (to restore it if the server forgot it). */
  const mySelection = useRef<{ keep: number[]; v: number }>({ keep: [], v: -1 });
  /** Players whose arrival was announced with the join sound (each at most once). */
  const announced = useRef(new Set<string>());
  /** Bumped on every catch-up sync (welcome after load/reconnect): sounds stay silent for it. */
  const [syncKey, setSyncKey] = useState(0);
  const [milestones, setMilestones] = useState({ best: false, comeback: false });
  const wasBehind = useRef(false);
  const [rollEvent, setRollEvent] = useState(0);
  /** The latest throw as its event described it (faces, roll number, the roller's sheet before it). */
  const [throwAt, setThrowAt] = useState<ThrowAt | null>(null);
  const rollCount = useRef(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const lastCopy = useRef(0);
  const [intro, setIntro] = useState(quickIntro);
  const [mobileScoreOpen, setMobileScoreOpen] = useState(false);
  const [confirm, setConfirm] = useState<PendingAction>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now);
  const conn = useRef<OnlineConnection | null>(null);
  const viewRef = useRef<PlayerView | null>(null);
  const reviewEvents = useRef(new Map<number, OnlineEvent>());
  const lastDice = useRef<number[]>([1, 2, 3, 4, 5]);
  const rolling = useDiceBusy();
  const chat = useTableChat(seat?.playerId ?? null);
  const [rematch, setRematch] = useState<RematchState | null>(null);
  const rematchRef = useRef(rematch);
  rematchRef.current = rematch;
  /** ADDENDUM-3: "나가기" was pressed (the seat is being given up); leaving the screen then sends nothing more. */
  const leavingRef = useRef(false);
  const [series, setSeries] = useState<SeriesSummary | null>(null);
  const [spectate, setSpectate] = useState<SpectateState | null>(null);
  const [members, setMembers] = useState<Record<string, string>>({});
  const [looks, setLooks] = useState<Record<string, PublicLook>>({});
  const looksRef = useRef(looks);
  chat.levelRef.current = (from, id) => looks[from]?.emotes.find((x) => x.id === id)?.lv ?? 1;
  looksRef.current = looks;
  const [yachtFx, setYachtFx] = useState<{ fx: FxLook; level: number; seed: string; kind: FxKind } | null>(null);
  const [aiSeat, setAiSeat] = useState<string | null>(null);
  // AI-SOCIAL-1: the server AI's preset reactions (settings → AI 반응, off by default). Client-side display only, shown as the AI's.
  const aiSeatIndex = view?.players.find((p) => p.playerId === aiSeat)?.seat ?? 1;
  const aiReact = useAiReactions(aiSeatIndex, !!aiSeat && !watchKey);
  const aiFeed = useRef<{ matchId: string; feed: OnlineReactionFeed } | null>(null);
  useEffect(() => {
    if (!aiSeat || watchKey || !view) return;
    if (aiFeed.current?.matchId !== view.matchId) {
      const feed = new OnlineReactionFeed();
      aiFeed.current = { matchId: view.matchId, feed };
      feed.prime(view);
      if (view.status === "playing") { aiReact.reset(); aiReact.feed({ t: "start" }); }
      return;
    }
    for (const ev of aiFeed.current.feed.ingest(view)) aiReact.feed(ev);
  }, [view, aiSeat]); // eslint-disable-line react-hooks/exhaustive-deps
  const [lobby, setLobby] = useState<LobbyState | null>(null);
  const settings = useSettings();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  /** NEXT-2 §1: the seat (playerId) whose card is open. */
  const [profileOf, setProfileOf] = useState<string | null>(null);

  useEffect(() => {
    if (!seat && !watching) {
      onLeave(tr("이 브라우저에는 이 방의 참가 정보가 없어요. 초대 코드로 다시 입장해 주세요."));
      return;
    }
    clearScoreFx();
    const entryTimeout = entryTimeoutMs === undefined ? undefined : window.setTimeout(
      () => onLeave(tr("경기 연결을 확인하지 못했어요. 다시 연결할 수 있어요.")),
      entryTimeoutMs,
    );
    const c = new OnlineConnection(server, code, seat ? seat.token : { watchKey: watchKey! }, {
      onView(next, live, hold) {
        const prev = viewRef.current;
        if (prev?.matchId !== next.matchId) reviewEvents.current.clear();
        for (const event of next.events) reviewEvents.current.set(event.seq, event);
        const me = next.you?.playerId;
        /** Shared hold order for this view (server value; for an older server, derived from the roll). */
        const simultaneous = next.mode === "simultaneous";
        const applyHold = (fallback: (current: number[]) => number[]) => {
          const turn = next.turn;
          if (!turn || turn.rolls === 0 || next.status !== "playing") return setKeep([]);
          // Simultaneous rounds: my selection is mine alone (no shared shelf); other players' moves
          // must not touch it — only my own roll reorders it.
          if (simultaneous) return setKeep(fallback);
          if (hold === undefined) return setKeep(fallback);
          if (!hold && !live && turn.playerId === me && mySelection.current.v === next.version && mySelection.current.keep.length) {
            // The server lost my selection (e.g. restarted before the next command) but nothing happened
            // since I made it: keep it on screen and share it again (no storage write on the server).
            const keepNow = mySelection.current.keep;
            setKeep(keepNow);
            queueMicrotask(() => conn.current?.hold(keepNow, ++holdSent.current));
            return;
          }
          if (!hold || hold.playerId !== turn.playerId) return setKeep([]);
          if (hold.playerId === me) {
            // My own selection: a server value older than my latest toggle is ignored.
            if (hold.n < holdSent.current) return;
            holdSent.current = hold.n;
          }
          setKeep(hold.keep);
        };
        if (prev && prev.matchId !== next.matchId) {
          // Rematch: a new match in the same room. Nothing from the previous match carries over.
          live = false;
          holdSent.current = 0;
          mySelection.current = { keep: [], v: -1 };
          lastDice.current = [1, 2, 3, 4, 5];
          for (const p of next.players) announced.current.add(p.playerId);
          clearScoreFx();
          setMilestones({ best: false, comeback: false });
          wasBehind.current = false;
          setError("");
          setMobileScoreOpen(false);
        }
        if (!live) setSyncKey((n) => n + 1);
        let rolled = false;
        let kept: number[] | null = null;
        let lastRoll: Extract<OnlineEvent, { type: "diceRolled" }> | null = null;
        if (live && prev) {
          for (const e of next.events) {
            if (e.seq < prev.version) continue;
            if (e.type === "categoryScored" && e.playerId === me && !e.auto && !hasRecordedFirstScore()) {
              markFirstScoreRecorded();
            }
            // Simultaneous rounds: only my own dice move on my table (others play their own dice).
            const mine = !simultaneous || ("playerId" in e && e.playerId === me);
            if (e.type === "diceRolled" && mine) {
              rolled = true;
              kept = e.kept;
              lastRoll = e;
            } else if (e.type === "categoryScored" && next.rules !== "yahtzee13" && ((e.category === "yacht" && e.points === 50) || (e.category === "large" && e.points > 0)) && looksRef.current[e.playerId]?.fxLv && (looksRef.current[e.playerId]?.fxLv ?? 1) >= 2 && looksRef.current[e.playerId]?.fx !== "fx.none") {
              // Lv.2 special effects also play on that player's yacht (every screen, once per event).
              const lk = looksRef.current[e.playerId];
              const fxl = itemById(lk.fx)?.look.fx;
              if (fxl && (e.playerId === me || settingsRef.current.opponentFx)) setYachtFx({ fx: fxl, level: lk.fxLv, seed: `${next.matchId}-${e.seq}`, kind: e.category === "large" ? "large" : "yacht" });
              if (mine) announceScore(e.dice.map((value, id) => ({ id, value })), e.category, { event: `${next.matchId}:${e.seq}`, owner: e.playerId, points: e.points });
            } else if (e.type === "categoryScored" && mine && next.rules !== "yahtzee13") {
              // The dice that made the combination rise (3D) — same effect as offline play.
              announceScore(e.dice.map((value, id) => ({ id, value })), e.category, { event: `${next.matchId}:${e.seq}`, owner: e.playerId, points: e.points });
            } else if (e.type === "playerJoined" && e.playerId !== me && !announced.current.has(e.playerId)) {
              // A new player entered while this screen was open (not a reconnect, not the first load).
              announced.current.add(e.playerId);
              playSfx("join");
            }
          }
        }
        applyHold((current) => {
          if (!kept) return current;
          const ordered = current.filter((i) => kept!.includes(i));
          for (const i of kept) if (!ordered.includes(i)) ordered.push(i);
          return ordered;
        });
        if (next.turn?.dice.length) lastDice.current = next.turn.dice;
        if (me && next.status === "playing") {
          const index = next.players.findIndex((player) => player.playerId === me);
          if (next.rules !== "yahtzee13" && index >= 0 && behindAfterNine(next.players.map((player) => player.card), index)) wasBehind.current = true;
        }
        if (next.status === "finished" && me && next.standings) {
          const player = next.players.find((item) => item.playerId === me);
          if (next.rules !== "yahtzee13" && live && prev?.status === "playing" && player && Object.keys(player.card).length === 12) {
            const comeback = wasBehind.current && next.winners.length === 1 && next.winners[0] === me;
            setMilestones({ best: beatDeviceScore("online", player.total, next.matchId), comeback });
          }
          recordOnDevice(next, me);
          // 13칸 경기는 서버가 리뷰·보상·계정 기록을 만들지 않는다(리뷰 분석은 12칸 전용).
          if (next.rules !== "yahtzee13") {
            const review = fromOnline(next, [...reviewEvents.current.values()], looksRef.current);
            if (typeof review !== "string") rememberOnlineReview(review);
            if (prev?.matchId === next.matchId && prev.status === "playing") onFinished?.(next.matchId);
          }
        }
        viewRef.current = next;
        setView(next);
        const remainingMs = next.mode === "simultaneous" ? next.roundRemainingMs : next.turn?.remainingMs;
        setDeadline(remainingMs != null ? Date.now() + remainingMs : null);
        if (rolled && lastRoll) {
          // This view may already hold what came after the throw (its record, the next turn): the moment of
          // the throw is judged on the roller's sheet without the rows recorded after it.
          const roll = lastRoll;
          const card = { ...(next.players.find((p) => p.playerId === roll.playerId)?.card ?? {}) };
          for (const e of next.events) if (e.seq > roll.seq && e.type === "categoryScored" && e.playerId === roll.playerId) delete card[e.category];
          const event = ++rollCount.current;
          setThrowAt({ event, at: performance.now(), dice: roll.dice, rolls: roll.roll, card });
          setRollEvent(event);
        }
      },
      onHold(hold) {
        const view = viewRef.current;
        const turn = view?.turn;
        if (!turn || turn.playerId !== hold.playerId || turn.rolls === 0) return;
        if (hold.playerId === view?.you?.playerId) {
          if (hold.n < holdSent.current) return; // an older echo of my own toggles
          holdSent.current = hold.n;
        }
        setKeep(hold.keep);
      },
      onPresence(list, awayAt) {
        setOnline(list);
        if (awayAt) setAway(awayAt);
      },
      onSaid: chat.received,
      onSpectate: setSpectate,
      onWatching: setWatchers,
      onMembers: setMembers,
      onLooks: setLooks,
      onKind: (_kind, ai) => setAiSeat(ai?.playerId ?? null),
      onLobby: setLobby,
      onRematch(r, sr) {
        setRematch(r);
        setSeries(sr);
      },
      onNotice(code, message, extra) {
        // Chat refusals are shown on the chat bar itself, never as "sent".
        if (code === "SOCIAL_RATE_LIMITED" || code === "INVALID_SOCIAL") return chat.refused(code, message, extra?.retryMs, extra?.id);
        if (code === "LOBBY" || code === "REMATCH" || code === "SPECTATE") setError(message);
        // A refused toggle: show the server's state again (the switch moved optimistically).
        if (code === "SPECTATE") setSpectate((s) => (s ? { ...s } : s));
      },
      onStatus(next) {
        setStatus(next);
        // A new socket has a fresh server-side rate bucket; a pending send on the old one is lost.
        if (next === "online") {
          chat.reset();
          window.clearTimeout(entryTimeout);
          onEntered?.();
        }
      },
      onFatal: (message, reason) => {
        if (!seat) return onLeave(message);
        // ADDENDUM-3: "나가기" is being confirmed and the server already closed the seat: that IS the confirmation.
        if (leavingRef.current && reason === "left") {
          forgetSeat(code);
          return onLeave(undefined, "home");
        }
        // BUG-ROOM (D-320): a room that is gone must not stay in "참가 중인 방". A bad-token close may also be a slow
        // hello, so that seat is only forgotten when the server confirms it is gone.
        if (reason === "closed" || reason === "left" || reason === "gone") forgetSeat(code);
        else if (reason === "token") void seatState(server, seat).then((state) => state === "gone" && savedSeat(code)?.token === seat.token && forgetSeat(code));
        onLeave(message);
      },
    });
    conn.current = c;
    c.start();
    // ROOM-RECOVERY: entering the room clears "parked"; other tabs see this room is open here (no double auto-entry).
    if (seat) flagSeat(code, seat.token, { parked: false });
    const silence = seat ? announceRoom(code) : () => {};
    return () => {
      window.clearTimeout(entryTimeout);
      silence();
      // BUG-REMATCH (ADDENDUM-3): leaving a finished room's screen by navigating elsewhere withdraws my rematch request
      // (an answer must never start a match I am not looking at) and the room does not reopen by itself. A reload or a
      // closed tab never gets here: that is a disconnect, and the request waits for me (the server starts nothing
      // until I am back).
      const last = viewRef.current;
      if (seat && !leavingRef.current && last?.status === "finished" && last.you) {
        if (rematchRef.current?.requests.includes(last.you.playerId)) c.rematch("cancel", last.matchId);
        flagSeat(code, seat.token, { parked: true });
      }
      c.stop();
      conn.current = null;
      clearScoreFx(); // leaving: no moment (or its timer) outlives the game screen
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server, code, watchKey]);

  useEffect(() => {
    if (!yachtFx) return;
    const t = setTimeout(() => setYachtFx(null), 2400);
    return () => clearTimeout(t);
  }, [yachtFx]);
  const fxWorn = [...new Set(Object.values(looks).map((l) => l?.fx).filter((id) => id && id !== "fx.none"))].sort().join();
  useEffect(() => { for (const id of fxWorn.split(",")) { const f = id && itemById(id)?.look.fx; if (f) preloadFx(f); } }, [fxWorn]);
  const anyAway = Object.keys(away).length > 0;
  useEffect(() => {
    if (deadline === null && !anyAway) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [deadline, anyAway]);

  const playing = view?.status === "playing";
  /** 13칸 규칙 경기: 화면은 서버 view.rules만 보고 정한다(이 브라우저의 플래그와 무관). */
  const thirteen = view?.rules === "yahtzee13";
  const goalProfile = useGoalProfile(server, !!view && !watching && playing);
  useBgmScene(playing ? "game" : null, 1);
  useEffect(() => {
    if (!intro || !playing) return;
    const timeout = window.setTimeout(() => setIntro(false), 1900);
    return () => window.clearTimeout(timeout);
  }, [intro, playing]);
  useEffect(() => () => window.clearTimeout(lastCopy.current), []);
  useEffect(() => onProgress?.(!!playing), [playing]);
  useEffect(() => () => onProgress?.(false), []);

  const send = async (action: OnlineAction, versioned = true) => {
    const c = conn.current;
    if (!c || !view) return null;
    setSending(true);
    setError("");
    try {
      const ack = await c.command(action, versioned ? view.version : undefined);
      // A stale view is refreshed by the server automatically; no message needed.
      if (!ack.ok && ack.error.code !== "STALE_VERSION") setError(ack.error.code === "TEAM_NEEDS_4" ? tr("2:2 팀전은 정확히 4명이 있어야 시작할 수 있어요.") : ack.error.message);
      return ack;
    } finally {
      setSending(false);
    }
  };

  const me = view?.you ?? null;
  const players = view?.players ?? [];
  // C3.1: a member of this friend room who watches the current match (newer Worker: lobby.watchers).
  const watcherSelf = !!seat && !!lobby?.watchers?.[seat.playerId] && !!view && view.status !== "lobby";
  const isRoomHost = !!seat && lobby?.hostId === seat.playerId;
  const lobbyWatch = lobby?.minPlayers !== undefined;
  const myLook = (me && looks[me.playerId]) || GUEST_LOOK;
  // The table follows the player on turn on every screen (board surface, board fx, dice skin) — except
  // while a record moment is on: it stays the recorder's table until the moment ends (NEXT-2 §7).
  const momentOwner = useMomentOwner();
  const stageId = (view?.mode !== "simultaneous" && momentOwner && view?.players.some((x) => x.playerId === momentOwner) ? momentOwner : null) ?? stagePlayer(view?.turn?.playerId, me?.playerId);
  const stage = useStageLook(stageId ? looks[stageId] : undefined, stageId === me?.playerId, myLook);
  const theme = stage.theme;
  const boardRef = useRef<HTMLElement | null>(null);
  const nameMap = Object.fromEntries(players.map((p) => [p.playerId, p.name]));
  const say = (id: string) => conn.current?.say(id) ?? false;
  /** SPECTATE-2: leaving a watched match drops the watch link from the address (a reload must not re-enter). */
  const leaveWatch = () => {
    setRoomInUrl(null);
    const url = new URL(location.href);
    url.searchParams.delete("watch");
    url.searchParams.delete("k");
    history.replaceState(history.state, "", url.toString());
    onLeave();
  };
  /** The header chip: the room code for seats, "관전 중 · N명" for spectators (who never learn the invite code). */
  const roomChip = watching ? (
    <span className="online-code-chip watch-chip">
      <Eye size={14} /> {tr("관전 중")}{watchers > 0 ? tr(" · {watchers}명", { watchers }) : ""}
    </span>
  ) : undefined;
  // BUG-CHAT-EQUIP: equipping in the inventory while this room stays open (background match) reaches the room
  // without a reconnect — the server re-reads the account's loadout and sends the new look to everyone.
  const ownWorn = useOwnLook();
  const wornKey = JSON.stringify([ownWorn.emotes, ownWorn.chats]);
  useEffect(() => {
    if (status === "online") conn.current?.refreshLook();
  }, [wornKey, status]);
  const feed = <TableFeed chat={chat} names={nameMap} looks={looks} me={me?.playerId ?? null} avatars />;
  const quickSlot = useQuickSlot();
  const dock = <SocialDock chat={chat} look={myLook} online={status === "online"} transport={say} names={nameMap} me={me?.playerId} />;
  const opponent = players.find((p) => p.playerId !== me?.playerId) ?? null;
  /* ------------------------------------------------- derived game table (hooks stay above early returns) ------------------------------------------------- */
  const turn = view?.turn ?? null;
  const legal = view?.legal;
  const myTurn = !!me && playing && !!legal;
  useTurnAlert(myTurn, !watching && (view?.seats ?? 0) > 2);
  const meIndex = Math.max(0, players.findIndex((p) => p.playerId === me?.playerId)) as 0 | 1;
  const turnIndex = Math.max(0, players.findIndex((p) => p.playerId === turn?.playerId)) as 0 | 1;
  const rolls = turn?.rolls ?? 0;
  /** Whose dice skin the table shows: the record moment's player, else the player on turn. */
  const diceOwner = stageId || players[turnIndex]?.playerId || "";
  const values = turn?.dice.length ? turn.dice : lastDice.current;
  const finished = view?.status === "finished";
  const winners = view?.winners ?? [];
  const outcome = finished && me ? (winners.length !== 1 ? "draw" : winners[0] === me?.playerId ? "win" : "lose") : null;
  const game: Game = {
    dice: values.map((value, id) => ({ id, value, held: rolls > 0 && keep.includes(id) })),
    order: ROW,
    cards: [players[0]?.card ?? {}, players[1]?.card ?? {}],
    player: turnIndex,
    round: turn?.round ?? 12,
    rolls,
    done: finished,
    winner: finished ? (outcome === "draw" ? "draw" : (players.findIndex((p) => p.playerId === winners[0]) as 0 | 1)) : null,
    seed: 0,
    rng: [0, 0],
    actions: view?.version ?? 0,
  };
  const labels = players.map((p) => p.name) as [string, string];
  /** PC score sheet headers (the top summary is phone-only): who I am, who is the server AI. */
  const scoreLabels = players.map((p) => (p.playerId === me?.playerId ? tr("나") : p.name + (p.playerId === aiSeat ? " · AI" : ""))) as [string, string];
  const can = myTurn && !sending && !rolling && status === "online";
  const allHeld = keep.length === 5;
  const canRoll = can && !!legal?.canRoll && !(rolls > 0 && allHeld);
  const roll = () => {
    if (!canRoll) return;
    // Kept dice in selection order; the server keeps that order for both screens (the engine sorts its copy).
    void send({ type: "roll", keep: rolls > 0 ? keep : [] });
  };
  const toggle = (id: number) => {
    if (!can || !legal?.canKeep) return;
    const next = toggleHoldOrder(keep, id);
    setKeep(next);
    mySelection.current = { keep: next, v: view?.version ?? -1 };
    conn.current?.hold(next, ++holdSent.current);
  };
  /** MULTI-UX: one record per server view — a double tap (or a tap and a key) sends once. The server still
   *  validates the turn, the category and the version (STALE_VERSION) of every command. */
  const scoredAt = useRef(-1);
  const record = (category: Category) => {
    if (!can || !legal?.scores.some((option) => option.category === category)) return;
    if (view && scoredAt.current === view.version) return;
    if (view) scoredAt.current = view.version;
    void send({ type: "score", category }).then((ack) => {
      // refused or not sent (offline): the same view may record again
      if (!ack?.ok) scoredAt.current = -1;
    });
    setMobileScoreOpen(false);
  };
  const remaining = deadline !== null && playing ? deadline - now : null;
  // NEXT-2 §1: the open player card. Its seat comes from the live view (name, look, account), so a
  // reconnect or a rematch keeps it consistent; a seat that left the view closes it.
  const closeProfile = useCallback(() => setProfileOf(null), []);
  const profilePlayer = profileOf ? players.find((p) => p.playerId === profileOf) : undefined;
  const profileSeat: CardSeat | null = profilePlayer ? {
    playerId: profilePlayer.playerId,
    name: profilePlayer.name,
    look: looks[profilePlayer.playerId] ?? GUEST_LOOK,
    tone: toneOf(players.indexOf(profilePlayer), profilePlayer.playerId === me?.playerId, meIndex),
    role: profilePlayer.playerId === me?.playerId ? "me" : profilePlayer.playerId === aiSeat ? "ai" : members[profilePlayer.playerId] ? "opponent" : "guest",
    userId: members[profilePlayer.playerId] ?? null,
  } : null;
  // The winner's special effect (presentation only). Others' effects follow the "상대 아이템 효과" setting.
  const winnerLook = finished && winners.length === 1 ? looks[winners[0]] : undefined;
  const winnerFxItem = winnerLook && winnerLook.fx !== "fx.none" && (winners[0] === me?.playerId || settings.opponentFx) ? winnerLook : undefined;
  const winnerFxLook = winnerFxItem ? itemById(winnerFxItem.fx)?.look.fx : undefined;
  const gesture = useThrowGesture(canRoll, roll);
  const keys = useGameShortcuts({
    active: can, dice: game.dice, rolls, canRoll, roll, toggle,
    setAll: (held) => {
      if (!can || !legal?.canKeep) return;
      const next = held ? [...keep, ...game.dice.map((d) => d.id).filter((id) => !keep.includes(id))] : [];
      setKeep(next);
      mySelection.current = { keep: next, v: view?.version ?? -1 };
      conn.current?.hold(next, ++holdSent.current);
    },
    open: thirteen ? [] : legal?.scores.map(({ category }) => category) ?? [], record,
  });
  const yachtReady = useYachtReady(game.dice, rolls, !thirteen && myTurn && players[meIndex]?.card.yacht === undefined);
  // Result sound from my side: 1:1 win / loss / draw; larger rooms by rank (sole first = win, shared
  // first = shared win, any other place = the calm "finished" sound).
  const myRank = view?.standings?.find((x) => x.playerId === me?.playerId)?.rank;
  const soundOutcome = !finished ? null : players.length > 2 ? (myRank === 1 ? (winners.length > 1 ? "winShared" : "win") : "lose") : outcome;
  // Spectators (SPECTATE-2) hear every record on a sequential table, like the dice they watch; a simultaneous
  // round has no shared dice, so it stays quiet there.
  const soundCards = thirteen ? [] : watching ? (view?.mode === "simultaneous" ? [] : players.map((p) => p.card)) : players.length > 2 ? [players[meIndex]?.card ?? {}] : game.cards;
  const celebration = useGameSounds(soundCards, finished, soundOutcome, syncKey);
  // H-A3-1: after a seated player's match ends, re-read the account (wallet, quests, records) once the server
  // receipt settles, so a rematch in the same room shows the server's balance without going home.
  useAccountRefreshAfterMatch(server, view?.matchId ?? null, finished && !!me);
  const screenVisible = useContext(ActivityVisible);
  // A3 0-point notice — NEXT-2 §6: every player's 0-point record (mine, the opponent's, the server AI's,
  // larger rooms), told apart by name and table colour; reconnect/resync catch-up is ignored (syncKey).
  const [zeroNotice, clearZero] = useZeroScoreNotice(
    thirteen ? [] : players.map((x) => x.card),
    (seat) => (me && seat === meIndex ? { tone: "me" } : { who: players[seat]?.name, tone: toneOf(seat, false, meIndex) }),
    syncKey,
  );
  const zeroToast = <ZeroScoreToast notice={zeroNotice} onDone={clearZero} />;


  if (!seat && !watching) return null;
  if (!view)
    return (
      <p className="online-connecting" role="status">
        <BrandMark /> {status === "reconnecting" ? tr("서버에 다시 연결하는 중이에요…") : resuming ? RESUME_LABEL[resuming] : watching ? tr("경기에 연결하는 중이에요…") : tr("방에 연결하는 중이에요…")}
      </p>
    );

  // Reconnect grace of absent players (server-decided; shown as a countdown, D-046).
  const awayNames = view.status === "finished" ? [] : Object.entries(away)
    .filter(([id]) => id !== me?.playerId && !online.includes(id))
    .map(([id, at]) => ({ name: players.find((p) => p.playerId === id)?.name ?? "", ms: at - now }))
    .filter((a) => a.name && a.ms > 0);
  const banner =
    status !== "online" ? (
      <p className="online-banner offline" role="status">
        <BrandMark /> {tr("연결이 끊어졌어요. 다시 연결하는 중이에요…")}
      </p>
    ) : awayNames.length ? (
      <p className="online-banner" role="status">
        <WifiOff size={15} /> {awayNames.map((a) => tr("{name} 님 연결 끊김 ({p1} 안에 돌아오지 않으면 {p2})", { name: a.name, p1: clock(a.ms), p2: view.status === "lobby" ? tr("자리에서 나가요") : tr("기권 처리돼요") })).join(" · ")}
      </p>
    ) : watcherSelf ? (
      <p className="online-banner watching" role="status" data-lobby-watch>
        {tr("이번 경기는 관전 중이에요.")} {view.status === "finished" ? (isRoomHost ? tr("‘대기실로 모으기’를 누르면 모두 다음 경기의 참가·관전을 다시 골라요.") : tr("방장이 대기실로 모으면 다음 경기에 참가할 수 있어요.")) : tr("점수와 보상은 참가자에게만 기록돼요.")}
      </p>
    ) : watching ? (
      (() => {
        const gone = view.status === "playing" ? players.filter((p) => p.playerId !== aiSeat && !online.includes(p.playerId)) : [];
        return gone.length ? (
          <p className="online-banner" role="status">
            <WifiOff size={15} /> {gone.map((p) => p.name).join(", ")} {tr("님의 연결이 끊어졌어요. 다시 들어오면 이어서 진행돼요.")}
          </p>
        ) : null;
      })()
    ) : opponent && view.status === "playing" && !online.includes(opponent.playerId) ? (
      <p className="online-banner" role="status">
        <WifiOff size={15} /> {opponent.name} {tr("님의 연결이 끊어졌어요. 다시 들어오면 이어서 진행돼요.")}
      </p>
    ) : null;

  /* ---------------------------------------------------------------- lobby ---------------------------------------------------------------- */
  if (view.status === "lobby" && watching)
    return (
      <section className="setup online-entry" aria-labelledby="watch-title">
        <div className="setup-head">
          <h1 id="watch-title">{tr("관전")}</h1>
        </div>
        <div className="setup-body">
          <p className="watch-turn" role="status">
            <Eye size={14} /> {tr("관전 중")}{watchers > 0 ? tr(" · {watchers}명", { watchers }) : ""} {tr("· 경기가 곧 시작돼요")}
          </p>
          <button type="button" className="primary" onClick={leaveWatch}>
            <Home size={15} /> {tr("관전 종료")}
          </button>
        </div>
      </section>
    );
  if (view.status === "lobby") {
    const link = inviteLink(code);
    const canShare = typeof navigator.share === "function";
    /** Copy the invitation; falls back to a selection copy for in-app browsers without the Clipboard API. */
    const copy = async (kind: "code" | "link") => {
      const text = kind === "code" ? code : link;
      let ok = false;
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        const field = document.createElement("textarea");
        field.value = text;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        try {
          ok = document.execCommand("copy");
        } catch {
          ok = false;
        }
        field.remove();
      }
      if (ok) {
        if (kind === "link") trackFeature("invite.sent");
        window.clearTimeout(lastCopy.current);
        setCopied(kind);
        lastCopy.current = window.setTimeout(() => setCopied(null), 1800);
      } else setError(tr("복사하지 못했어요. 아래 링크를 길게 눌러 복사해 주세요."));
    };
    const share = async () => {
      try {
        await navigator.share({ title: tr("요트다이스 온라인 대전"), text: tr("요트다이스 한 판 해요!"), url: link });
        trackFeature("invite.sent");
      } catch {
        /* cancelled */
      }
    };
    return (
      <section className="online-lobby" aria-labelledby="online-lobby-title">
        <h1 id="online-lobby-title">{tr("대기실")}</h1>
        {banner}
        <div className="online-room-code">
          <span>{tr("초대 코드")}</span>
          <strong aria-label={tr("초대 코드")}>{code}</strong>
          <div className="online-invite-actions">
            <button type="button" className="primary" onClick={() => void copy("link")}>
              <Copy size={15} /> {copied === "link" ? tr("링크를 복사했어요") : tr("초대 링크 복사")}
            </button>
            <button type="button" className="secondary" onClick={() => void copy("code")}>
              <Copy size={15} /> {copied === "code" ? tr("코드를 복사했어요") : tr("초대 코드 복사")}
            </button>
            {canShare && (
              <button type="button" className="secondary" onClick={() => void share()}>
                <Share2 size={15} /> {tr("공유")}
              </button>
            )}
            <FriendInvite server={server} room={code} freeSeats={view.seats - players.length} />
          </div>
          <input className="online-invite-link" aria-label={tr("초대 링크")} readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
        </div>
        <div className="online-lobby-tools">
          <SpectateControl state={spectate} me={me?.playerId ?? ""} onToggle={(allow) => conn.current?.spectate(allow)} onVisibility={(visibility) => conn.current?.spectate(visibility !== "private", visibility)} linkFor={(key, sid) => watchLink(sid ?? code, key)} disabled={status !== "online"} />
        </div>
        <LobbyPanel
          lobby={lobby}
          seats={view.seats}
          players={players}
          me={me?.playerId ?? ""}
          online={online}
          renderTag={(p) => (
            <>
              <strong>
                <PlayerTag name={p.name} look={looks[p.playerId]} me={p.playerId === me?.playerId} />
              </strong>
            </>
          )}
          disabled={status !== "online" || sending}
          onReady={(r) => conn.current?.ready(r)}
          onIntent={lobby?.intent ? (v) => conn.current?.intent(v) : undefined}
          onSettings={(mode, t, team, rules) => conn.current?.settings(mode, t, team, rules)}
          rule13={features?.rule13Online === true && rule13Enabled()}
          onTransfer={(to) => conn.current?.transferHost(to)}
          onSeats={lobby?.capacity ? (n) => conn.current?.seats(n) : undefined}
          onStart={() => void send({ type: "start" })}
        />
        <div className="lobby-chat">
          {feed}
          {dock}
        </div>
        <ErrorMessage message={error} />
        <button
          type="button"
          className="text-button online-leave"
          onClick={async () => {
            const ack = await send({ type: "leave" }, false);
            if (ack?.ok) {
              forgetSeat(code);
              onLeave();
            }
          }}
        >
          <LogOut size={15} /> {tr("방 나가기")}
        </button>
      </section>
    );
  }

  // SPECTATE-2: spectators (no seat) review the same public event log with the same ReviewPage, neutrally
  // (both players by name). Only after the match ends; analysis runs on this device (no server cost).
  const reviewSource = view.status === "finished" && !thirteen && (view.you || watching)
    ? view.players.length === 2 ? fromOnline(view, [...reviewEvents.current.values()], looks, !view.you)
      // MULTI-REVIEW-2: 3·4인 경기도 같은 공개 기록으로 이 기기에서 분석한다(5인 이상은 분석하지 않는다).
      : view.players.length <= 4 ? fromOnlineMulti(view, [...reviewEvents.current.values()], looks, !view.you) : undefined
    : undefined;
  const reviewButton = reviewSource && typeof reviewSource !== "string"
    ? <ReviewLauncher source={() => reviewSource} label={t("review.detailOpen")} /> : undefined;
  /**
   * BUG-REMATCH (ADDENDUM-3): "나가기" gives the seat up and waits for the server to say so (HTTP seat leave), so a
   * pending rematch request is withdrawn for sure — the old socket `bye` was dropped silently while reconnecting.
   * A rematch that started just before the leave keeps the player in the new match (never a silent forfeit).
   * Unconfirmed (offline): the seat is marked `leaving`, is never re-entered by itself and is left on the next check.
   */
  const leaveFinishedMatch = async () => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    const held = savedSeat(code);
    const result = held ? await leaveSeat(server, held) : "left";
    if (result === "playing") {
      leavingRef.current = false;
      setError(tr("상대가 재대결을 수락해 새 경기가 시작됐어요. 그만하려면 기권해 주세요."));
      return;
    }
    if (result === "left") {
      forgetSeat(code);
      // The closing socket may have finished the move already (onFatal above).
      if (conn.current) onLeave(undefined, "home");
      return;
    }
    conn.current?.bye();
    if (held) flagSeat(code, held.token, { leaving: true, parked: true });
    onLeave(tr("방 나가기를 서버에서 확인하지 못했어요. 연결되면 자동으로 다시 정리할게요."), "home");
  };
  const toolGroups = watching ? (
    <div className="online-tool-group online-room-tools">
      <button type="button" className="text-button" onClick={leaveWatch}>
        <Home size={15} /> {tr("나가기")}
      </button>
    </div>
  ) : (
    <>
            {/* Room settings (chat and emotes are in the bar under the board). */}
            <div className="online-tool-group online-room-tools">
              {!aiSeat && <SpectateControl state={spectate} me={me?.playerId ?? ""} onToggle={(allow) => conn.current?.spectate(allow)} onVisibility={(visibility) => conn.current?.spectate(visibility !== "private", visibility)} linkFor={(key, sid) => watchLink(sid ?? code, key)} disabled={status !== "online"} />}
              {lobbyWatch && finished && isRoomHost && (
                <button type="button" className="primary" data-return-lobby onClick={() => conn.current?.returnToLobby()}>
                  {tr("대기실로 모으기")}
                </button>
              )}
              {watcherSelf && (
                <button type="button" className="text-button" onClick={leaveFinishedMatch}>
                  <LogOut size={15} /> {tr("방 나가기")}
                </button>
              )}
              {playing && !watcherSelf && (
                <button
                  type="button"
                  className="text-button online-resign"
                  onClick={() =>
                    setConfirm({
                      title: tr("기권할까요?"),
                      message: players.length > 2 ? tr("기권하면 이 경기에서 빠지고, 남은 라운드는 관전으로 이어져요.") : tr("기권하면 이 경기는 상대의 승리로 끝나요."),
                      details: thirteen ? undefined : <ResignDetails me={me?.playerId ?? ""} players={players} profile={goalProfile} ai={!!aiSeat} />,
                      confirmLabel: tr("기권"),
                      run: () => void send({ type: "resign" }, false),
                    })
                  }
                >
                  <Flag size={15} /> {tr("기권")}
                </button>
              )}
            </div>
    </>
  );
  if (view.seats > 2 || view.mode === "simultaneous" || thirteen) // 13칸은 인원과 무관하게 여러 명용 테이블(12칸 1:1 화면은 그대로)
    return (
      <>
        <MultiTable
          zero={zeroToast}
          view={view}
          code={code}
          me={me?.playerId ?? ""}
          online={online}
          looks={looks}
          feed={(id) => <TableFeed chat={chat} names={nameMap} looks={looks} me={me?.playerId ?? null} from={id} />}
          groupFeed={(ids) => <TableFeed chat={chat} names={nameMap} looks={looks} me={me?.playerId ?? null} fromAny={ids} avatars />}
          dock={watching ? undefined : dock}
          onProfile={watching ? undefined : setProfileOf}
          yachtReady={yachtReady}
          spectator={watching}
          chip={roomChip}
          status={status}
          review={reviewButton}
          reviewSource={typeof reviewSource === "string" ? undefined : reviewSource}
          reviewReason={typeof reviewSource === "string" ? reviewSource : undefined}
          reward={finished && me && !thirteen && <MatchRewardSummary key={view.matchId} server={server} matchId={view.matchId} />}
          result={finished && !thirteen ? (() => { const r = resultFromOnline(view, [...reviewEvents.current.values()], me?.playerId ?? null, watching ? { spectator: true } : {}); return lobby?.settings.team && view.seats === 4 ? teamifyResult(r) : r; })() : undefined}
          visible={screenVisible}
          team={!!lobby?.settings.team && view.seats === 4}
          effect={winnerFxLook && winnerFxItem ? <FxBurst fx={winnerFxLook} level={winnerFxItem.fxLv} seed={view.matchId} /> : undefined}
          effectSound={!!winnerFxItem && winnerFxItem.fxLv >= 3}
          tools={toolGroups}
          goalProfile={goalProfile}
          banner={banner}
          dice={game.dice}
          keep={keep}
          rolls={rolls}
          rollEvent={rollEvent}
          throwAt={throwAt}
          can={can}
          canRoll={canRoll}
          remaining={remaining}
          milestones={milestones}
          celebration={celebration}
          error={<ErrorMessage message={error} />}
          rematch={rematch}
          isHost={(lobby?.hostId ?? players[0]?.playerId) === me?.playerId}
          onToggle={toggle}
          onRoll={roll}
          onScore={record}
          selectedScore={keys.picked}
          onSelectScore={keys.setPicked}
          onRematch={(op) => conn.current?.rematch(op, view.matchId)}
          onHome={watching ? leaveWatch : leaveFinishedMatch}
        />
        {profileSeat && (
          <PlayerCard server={server} seat={profileSeat} room={code} onClose={closeProfile}
            turn={{ mine: myTurn, name: players[turnIndex]?.name ?? tr("상대"), remaining, finished }} />
        )}
        <ConfirmDialog
          open={!!confirm}
          title={confirm?.title ?? ""}
          message={confirm?.message ?? ""}
          confirmLabel={confirm?.confirmLabel ?? tr("확인")}
          {...(confirm?.details ? { children: confirm.details } : {})}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const run = confirm?.run;
            setConfirm(null);
            run?.();
          }}
        />
      </>
    );
  return (
    <>
      <div className="game-grid online-game table-v4">
        <div className="game-left">
          <div className="game-tools online-tools">
            {roomChip ?? (
              <span className="online-code-chip">
                {status === "online" ? <Wifi size={14} /> : <WifiOff size={14} />} {tr("방")} {code}
              </span>
            )}
            {toolGroups}
            {!watching && finished && opponent && members[opponent.playerId] && (
              <button type="button" className="text-button" onClick={() => setProfileOf(opponent.playerId)}>
                <UserRound size={15} /> {opponent.name} {tr("님 프로필")}
              </button>
            )}
          </div>
          <section
            data-stage={stageId || undefined}
            className={"game-board throw-tray" + (rolls === 0 ? " dice-ready" : "") + (canRoll && nearYacht(game.dice, rolls, players[meIndex]?.card) ? " yacht-near" : "") + theme.className}
            style={theme.style}
            ref={boardRef}
            aria-label={tr("게임 보드")}
            {...gesture}
          >
            <Celebrate value={celebration} />
            {zeroToast}
            <BonusMoments scope={view.matchId} players={players.map((x) => ({ id: x.playerId, name: x.name, card: x.card, mine: x.playerId === me?.playerId, look: looks[x.playerId] }))} />
            <BoardFx itemId={stage.look?.board} level={stage.look?.boardLv ?? 1} host={boardRef} />
            <SynergyFx dice={stage.look?.dice} board={stage.look?.board} level={Math.min(stage.look?.diceLv ?? 1, stage.look?.boardLv ?? 1)} host={boardRef} />
            {intro && playing && me && opponent && (
              <div className="quick-match-intro" role="status" aria-label={tr("빠른 대전 매칭 완료")}>
                <PlayerTag name={players[meIndex].name} look={looks[me.playerId] ?? GUEST_LOOK} me tone="me" />
                <strong aria-hidden="true">VS</strong>
                <PlayerTag name={opponent.name} look={looks[opponent.playerId] ?? GUEST_LOOK} tone="opp" />
              </div>
            )}
            {yachtFx && <FxBurst key={yachtFx.seed} fx={yachtFx.fx} level={yachtFx.level} seed={yachtFx.seed} kind={yachtFx.kind} />}
            {/* Seats, chat bubbles, the send button and connection notices sit on the board's edges (D-060). */}
            <SeatChips
              players={players}
              me={me?.playerId ?? null}
              turn={turn?.playerId ?? null}
              finished={finished}
              looks={looks}
              online={online}
              aiSeat={aiSeat}
              feed={(id) => <TableFeed chat={chat} names={nameMap} looks={looks} me={me?.playerId ?? null} from={id} />}
              onProfile={watching ? undefined : setProfileOf}
            />
            {aiSeat && aiReact.node}
            {banner && <div className="board-banner">{banner}</div>}
            <div className="board-top">
              <span className="turn-indicator">
                <i />
                {finished ? tr("경기 종료") : myTurn ? tr("나의 차례") : tr("{p0}의 차례", { p0: players[turnIndex]?.name ?? tr("상대") })}
              </span>
              <span>
                {tr("굴림")} <b>{rolls}</b> / 3
              </span>
            </div>
            {/* The dice show the theme of the player whose turn it is — the same on both screens. */}
            <DiceArea state={game} card={players[turnIndex]?.card} throwAt={throwAt} colors={diceLookOf(looks[diceOwner], diceOwner === me?.playerId || settings.opponentFx)} upcoming={players.filter((p) => p.playerId !== diceOwner).map((p) => diceLookOf(looks[p.playerId], p.playerId === me?.playerId || settings.opponentFx))} material={diceMaterialOf(looks[diceOwner])} interactive={can && rolls > 0 && rolls < 3} animate rollEvent={rollEvent} onToggle={toggle} holdOrder={rolls > 0 ? keep : []} />
            {/* SOCIAL-UX-3: phone portrait puts the quick bar here (between the dice and the roll button, CSS shows the slot);
                everywhere else it is the row under the board. */}
            {!watching && <div className="quick-slot" ref={quickSlot.ref} />}
            {!watching && quickSlot.portal(dock)}
            {watching ? (
              <div className="roll-area">
                {/* SPECTATE-2: the roll button's place shows whose turn it is — nothing to press. */}
                <p className="watch-turn" role="status">
                  {finished ? tr("경기가 끝났어요") : tr("{p0} 님의 차례 · 굴림 {rolls}/3", { p0: players[turnIndex]?.name ?? "", rolls })}
                </p>
                <p className="online-turn-line">{remaining !== null && <span className="turn-timer">{tr("남은 시간")} {clock(remaining)}</span>}</p>
              </div>
            ) : (
            <div className="roll-area">
              <button className={"primary roll-button" + (myTurn ? "" : " waiting")} disabled={!canRoll} onClick={roll}>
                <Dices size={20} />
                {myTurn ? (rolls === 0 ? tr("주사위 굴리기") : tr("다시 굴리기")) : finished ? tr("경기 종료") : tr("{p0} 님의 차례", { p0: players[turnIndex]?.name ?? tr("상대") })}
                {myTurn && <span>{3 - rolls}{tr("회 남음")}</span>}
              </button>
              <p className="online-turn-line">
                {remaining !== null && (
                  <span className="turn-timer">
                    <span className="turn-timer-label">{tr("남은 시간")} </span>
                    {clock(remaining)}
                  </span>
                )}
              </p>
            </div>
            )}
            {finished && (
              // UI-1: the online 1:1 result uses the shared A3 result panel (same layout as AI / local / solo).
              // Rewards stay with MatchRewardSummary (server receipt only); nothing is shown before it settles.
              <MatchResultPanel key={view.matchId} className="online-result" waiting={!!celebration || !!yachtFx} visible={screenVisible}
                invitation={!!rematch?.requests.some((id) => id !== me?.playerId)}
                review={() => typeof reviewSource === "string" ? undefined : reviewSource}
                // No seat (SOC-1 #143 lets room members watch a match): the observer view — no own result, rewards or actions.
                input={resultFromOnline(view, [...reviewEvents.current.values()], me?.playerId ?? null, { spectator: !me })}
                sound={me ? "accent" : "off"}
                effect={winnerFxLook && winnerFxItem ? <FxBurst fx={winnerFxLook} level={winnerFxItem.fxLv} seed={view.matchId} /> : undefined}
                effectSound={!!winnerFxItem && winnerFxItem.fxLv >= 3}
                actions={watching ? { reviewSlot: reviewButton ?? <ReviewUnavailable reason={typeof reviewSource === "string" ? reviewSource : undefined} />, onHome: leaveWatch, homeLabel: tr("관전 종료") } : !me ? { onHome: leaveFinishedMatch, homeLabel: tr("나가기") } : {
                  rematchSlot: <RematchControls rematch={rematch} me={me?.playerId ?? ""} opponentName={opponent?.name ?? tr("상대")} opponentOnline={!opponent || online.includes(opponent.playerId)} onOp={(op) => conn.current?.rematch(op, view.matchId)} />,
                  reviewSlot: reviewButton ?? <ReviewUnavailable />,
                  shareSlot: me && opponent ? <ShareResultButton facts={{
                    outcome: outcome ?? "draw",
                    me: { name: players[meIndex].name, total: players[meIndex].total, yachts: players[meIndex].card.yacht === 50 ? 1 : 0 },
                    opponent: { name: opponent.name, total: opponent.total, yachts: opponent.card.yacht === 50 ? 1 : 0 },
                    kind: aiSeat ? tr("온라인 · 서버 AI 대전") : tr("온라인 대전"),
                  }} /> : undefined,
                  onHome: leaveFinishedMatch,
                  homeLabel: tr("나가기"),
                }}>
                {!watching ? (
                  <p className="online-final" aria-label={tr("최종 점수 (나 : 상대)")}>{players[meIndex]?.total ?? 0} : {opponent?.total ?? 0}</p>
                ) : series && series.games > 1 ? (
                  <p className="online-series">{tr("이 방에서")} {series.games}{tr("경기째예요. 재대결이 시작되면 이어서 볼 수 있어요.")}</p>
                ) : null}
                {series && series.games > 1 && me && opponent && (
                  <p className="online-series">
                    {tr("이 방 전적")} {series.wins[me.playerId] ?? 0}{tr("승")} {series.wins[opponent.playerId] ?? 0}{tr("패")}{series.draws ? tr(" {draws}무", { draws: series.draws }) : ""}
                  </p>
                )}
                {me && <MatchRewardSummary key={view.matchId} server={server} matchId={view.matchId} />}
              </MatchResultPanel>
            )}
          </section>
          {/* SOCIAL-UX-3: the quick bar is its own row under the board, so it can never cover the roll button, the quick score picks or the dice. */}
          {!watching && !quickSlot.inBoard && <div className="table-chat quick-row">{dock}</div>}
          <MobileScoreButton onClick={() => setMobileScoreOpen(true)} rolls={rolling ? 0 : rolls} canScore={can} yacht={yachtReady} />
          {mobileScoreOpen && (
            <MobileScoreSheet onClose={() => setMobileScoreOpen(false)}>
              <MobileQuickScore cards={game.cards} dice={game.dice} rolls={rolling ? 0 : rolls} current={turnIndex} labels={labels} canScore={can} onScore={record} />
            </MobileScoreSheet>
          )}
          <ErrorMessage message={error} />
        </div>
        <Scoreboard state={game} labels={scoreLabels} tones={me ? [toneOf(0, meIndex === 0, meIndex), toneOf(1, meIndex === 1, meIndex)] : ["me", "opp"]} order={me ? [meIndex, (1 - meIndex) as 0 | 1] : undefined} round={game.round} selectPlayer={meIndex} select={can ? record : undefined}
          selected={keys.picked} onConfirm={keys.picked ? () => record(keys.picked!) : undefined} onClear={() => keys.setPicked(null)} />
        <BoardSplitter />
      </div>
      {profileSeat && (
        <PlayerCard server={server} seat={profileSeat} room={code} onClose={closeProfile}
          turn={{ mine: myTurn, name: players[turnIndex]?.name ?? tr("상대"), remaining, finished }} />
      )}
      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title ?? ""}
        message={confirm?.message ?? ""}
        confirmLabel={confirm?.confirmLabel ?? tr("확인")}
        {...(confirm?.details ? { children: confirm.details } : {})}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const run = confirm?.run;
          setConfirm(null);
          run?.();
        }}
      />
    </>
  );
}

/** Rematch buttons on the result card. The server decides; this only shows its state. */
function RematchControls({ rematch, me, opponentName, opponentOnline = true, onOp }: { rematch: RematchState | null; me: string; opponentName: string; opponentOnline?: boolean; onOp: (op: "request" | "cancel" | "decline") => void }) {
  const [pressed, setPressed] = useState(false);
  // A new server state re-enables the buttons (the press was answered).
  useEffect(() => setPressed(false), [rematch]);
  if (!rematch) return null;
  const mine = rematch.requests.includes(me);
  const theirs = rematch.requests.some((id) => id !== me);
  const press = (op: "request" | "cancel" | "decline") => {
    if (pressed) return;
    setPressed(true);
    onOp(op);
    setTimeout(() => setPressed(false), 1500);
  };
  if (rematch.blocked)
    return (
      <p className="rematch-status" role="status">
        {rematch.blocked}
      </p>
    );
  return (
    <div className="rematch">
      {theirs && !mine ? (
        <>
          <p className="rematch-status" role="status">
            {opponentName} {tr("님이 재대결을 요청했어요.")}{!opponentOnline && tr(" (지금은 연결이 끊겨 있어요. 수락하면 다시 들어올 때 시작돼요.)")}
          </p>
          <div className="rematch-actions">
            <button type="button" className="primary" disabled={pressed} onClick={() => press("request")}>
              <RotateCcw size={16} /> {tr("수락")}
            </button>
            <button type="button" className="secondary" disabled={pressed} onClick={() => press("decline")}>
              <X size={15} /> {tr("거절")}
            </button>
          </div>
        </>
      ) : mine ? (
        <>
          <p className="rematch-status" role="status">
            {theirs && !opponentOnline
              ? tr("{opponentName} 님의 연결이 끊겼어요. 다시 들어오면 재대결이 바로 시작돼요.", { opponentName })
              : !opponentOnline
                ? tr("{opponentName} 님의 연결이 끊겼어요. 다시 들어오면 요청을 볼 수 있어요.", { opponentName })
                : tr("{opponentName} 님의 응답을 기다리는 중…", { opponentName })}
          </p>
          <button type="button" className="secondary" disabled={pressed} onClick={() => press("cancel")}>
            {tr("요청 취소")}
          </button>
        </>
      ) : (
        <>
          {rematch.declinedBy && rematch.declinedBy !== me && (
            <p className="rematch-status" role="status">
              {opponentName} {tr("님이 재대결을 거절했어요.")}
            </p>
          )}
          <button type="button" className="primary" disabled={pressed} onClick={() => press("request")}>
            <RotateCcw size={16} /> {tr("한 번 더 플레이")}
          </button>
        </>
      )}
    </div>
  );
}

/** An opponent's public profile: nickname, join month and server-verified online totals only. */
