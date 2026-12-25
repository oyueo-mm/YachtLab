import { BonusMoments } from "../bonus-moment";
import { useMomentOwner } from "../score-fx";
import type { MultiReviewMatch } from "../review/multi/model";
import type { ReviewMatch } from "../review/model";
import { MatchResultPanel } from "../match-result/MatchResultPanel";
import { ReviewUnavailable } from "../match-result/ReviewUnavailable";
import type { ResultInput } from "../match-result/model";
import { nearYacht, ScoreTotal } from "../ui/GameMoments";
import { useRef, useState } from "react";
import { Check, Crown, Dices, Flag, Play, RotateCcw, Timer, UsersRound, Wifi, WifiOff } from "lucide-react";
import { categories, type Category } from "../engine";
import { categories13, score13, type Card13 } from "../rules/yahtzee13";
import Score13Table from "./Score13Table";
import type { MultiGame } from "../multi-engine";
import "./multi-compact.css";
import { MultiScoreboard } from "../MultiScoreboard";
import { DiceArea } from "../DiceArea";
import type { ThrowAt } from "../yacht-moment";
import type { PlayerView } from "../online/server-engine";
import type { LobbyState, RematchState } from "../online/wire";
import { ROUND_LIMITS, TURN_LIMITS } from "../online/wire";
import type { PublicLook } from "../economy/live/catalog";
import { BoardFx } from "./BoardFx";
import { PlayerTag, useStageLook, stagePlayer, diceLookOf, diceMaterialOf } from "./Looks";
import { Celebrate } from "../ui/Celebrate";
import type { Celebration } from "../game-feel";
import { BrandMark } from "../ui/BrandLoading";
import { TableSeats, type SeatState } from "./TableSeats";
import { GoalChip } from "./MatchGoals";
import type { GoalProfile } from "./match-goals";
import MobileScoreSheet, { MobileScoreButton } from "../MobileScoreSheet";
import MobileQuickScore from "../MobileQuickScore";
import { Segmented } from "../ui/kit";
import { BoardSplitter } from "../ui/BoardSplitter";
import { tr } from "../i18n/tm";
import { teamModeEnabled } from "../rules/team-flag";
import { seatsOf, teamOf } from "../rules/team-mode";
import type { TeamId } from "../rules/team-mode";

type ViewPlayer = PlayerView["players"][number];
export const secs = (ms: number | null) => (ms === null ? tr("없음") : tr("{p0}초", { p0: ms / 1000 }));

/**
 * Lobby of a friend room (2–20 players): who is in, who is ready, the host's settings (turn-by-turn
 * or simultaneous rounds, time limit), host transfer and start. The server enforces every rule
 * (host only, ready, limits); this shows its state.
 */
export function LobbyPanel(p: {
  lobby: LobbyState | null;
  seats: number;
  players: ViewPlayer[];
  me: string;
  online: string[];
  renderTag: (player: ViewPlayer) => React.ReactNode;
  disabled: boolean;
  onReady: (ready: boolean) => void;
  /** C3.1: present only with a Worker that reports `lobby.intent` (participate / watch / undecided). */
  onIntent?: (value: "ready" | "watch" | "idle") => void;
  onSettings: (mode: "turns" | "simultaneous", timeoutMs: number | null, team?: boolean, rules?: "yahtzee13") => void;
  /** 13칸 규칙을 고를 수 있는가(서버 rule13Online + 이 브라우저의 rule13 플래그). 이미 13칸인 방은 값과 무관하게 표시한다. */
  rule13?: boolean;
  onTransfer: (to: string) => void;
  /** FRIEND-ROOM-1 (lobby.capacity): the host changes how many players the room takes. */
  onSeats?: (n: number) => void;
  onStart: () => void;
}) {
  const lobby = p.lobby;
  const hostId = lobby?.hostId ?? p.players[0]?.playerId;
  const isHost = hostId === p.me;
  const ready = lobby?.ready ?? {};
  const settings = lobby?.settings ?? { mode: "turns" as const, timeoutMs: null };
  const intent = lobby?.intent;
  const thirteen = settings.rules === "yahtzee13";
  /** Every settings change carries the rule set: a message without it means the 12-category rules. */
  const change = (mode: "turns" | "simultaneous", timeoutMs: number | null, team?: boolean) => p.onSettings(mode, timeoutMs, team, thirteen ? "yahtzee13" : undefined);
  const watchMode = !!intent && !!p.onIntent;
  const watching = (id: string) => intent?.[id] === "watch";
  const roster = p.players.filter((x) => !watching(x.playerId));
  const others = roster.filter((x) => x.playerId !== hostId);
  const allReady = others.every((x) => ready[x.playerId]);
  // FRIEND-ROOM-1: a server with `readyFree` starts with the connected participants (no ready step); older servers
  // keep the ready rule they enforce.
  const readyFree = !!lobby?.readyFree;
  const needReady = !readyFree && (p.seats > 2 || (watchMode && roster.length !== p.players.length));
  const starters = readyFree ? roster.filter((x) => p.online.includes(x.playerId)) : roster;
  const away = readyFree ? roster.filter((x) => !p.online.includes(x.playerId)) : [];
  const canStart = starters.length >= (lobby?.minPlayers ?? 2) && (!needReady || allReady);
  const capacity = p.onSeats && lobby?.capacity ? lobby.capacity : null;
  const mine = intent?.[p.me] ?? "idle";
  const limits = settings.mode === "simultaneous" ? ROUND_LIMITS : TURN_LIMITS;
  return (
    <div className="lobby-panel">
      <div className="lobby-count">
        {tr("참가자")} <strong>{p.players.length}</strong> / {p.seats}{tr("명")}
      </div>
      {p.players.length < 2 && <p className="online-wait" role="status"><BrandMark /> {tr("상대가 들어오기를 기다리는 중이에요.")}</p>}
      <ul className="online-players" aria-label={tr("참가자")}>
        {p.players.map((x) => (
          <li key={x.playerId} data-player={x.playerId}>
            <span className={"online-dot" + (p.online.includes(x.playerId) ? " on" : "")} aria-hidden="true" />
            {p.renderTag(x)}
            {x.playerId === p.me && <span className="online-tag">{tr("나")}</span>}
            {x.playerId === hostId ? (
              <span className="online-tag host">
                <Crown size={12} /> {tr("방장")}
              </span>
            ) : watching(x.playerId) ? (
              <span className="online-tag watch">{tr("관전")}</span>
            ) : readyFree ? (
              !p.online.includes(x.playerId) && <span className="online-tag away">{tr("연결 끊김")}</span>
            ) : needReady || watchMode ? (
              <span className={"online-tag ready" + (ready[x.playerId] ? " on" : "")}>{ready[x.playerId] ? tr("준비 완료") : tr("준비 중")}</span>
            ) : null}
            {x.playerId === hostId && watching(x.playerId) && <span className="online-tag watch">{tr("관전")}</span>}
            {isHost && x.playerId !== p.me && (
              <button type="button" className="text-button lobby-transfer" disabled={p.disabled} onClick={() => p.onTransfer(x.playerId)} aria-label={tr("{name} 님에게 방장 넘기기", { name: x.name })}>
                {tr("방장 넘기기")}
              </button>
            )}
          </li>
        ))}
        {Array.from({ length: Math.min(3, p.seats - p.players.length) }, (_, i) => (
          <li key={"empty" + i} className="empty">
            <span>{tr("친구를 기다리는 중…")}</span>
          </li>
        ))}
      </ul>
      <fieldset className="lobby-settings" disabled={!isHost || p.disabled}>
        <legend>{tr("경기 방식")}{isHost ? "" : tr(" (방장이 정해요)")}</legend>
        {capacity && (
          <label className="lobby-time lobby-size">
            <UsersRound size={15} /> {tr("최대 인원")}
            <select aria-label={tr("최대 인원")} value={String(p.seats)} onChange={(e) => p.onSeats!(Number(e.target.value))}>
              {Array.from({ length: capacity.max - capacity.min + 1 }, (_, i) => capacity.min + i).map((n) => (
                <option key={n} value={String(n)}>{tr("{n}명", { n })}</option>
              ))}
            </select>
          </label>
        )}
        {(p.rule13 || thirteen) && (
          <div className="segmented-choice lobby-rules" role="radiogroup" aria-label={tr("점수 규칙")}>
            {([[false, tr("12칸 규칙")], [true, tr("13칸 규칙")]] as const).map(([value, label]) => (
              <label key={String(value)} className={thirteen === value ? "on" : ""}>
                <input
                  type="radio"
                  name="rules"
                  checked={thirteen === value}
                  disabled={value && !p.rule13}
                  // 13칸은 순서대로 진행·개인전에서만(서버가 거절한다): 고를 때 함께 맞춘다.
                  onChange={() => p.onSettings(value ? "turns" : settings.mode, value && settings.mode !== "turns" ? null : settings.timeoutMs, value ? false : !!settings.team, value ? "yahtzee13" : undefined)}
                />
                {label}
              </label>
            ))}
          </div>
        )}
        <div className="segmented-choice" role="radiogroup" aria-label={tr("진행 방식")}>
          {(
            [
              ["turns", tr("순서대로")],
              ["simultaneous", tr("동시 진행")],
            ] as const
          ).map(([mode, label]) => (
            <label key={mode} className={settings.mode === mode ? "on" : ""}>
              <input
                type="radio"
                name="mode"
                checked={settings.mode === mode}
                disabled={thirteen && mode === "simultaneous"}
                onChange={() => change(mode, mode === "simultaneous" ? (settings.timeoutMs && ROUND_LIMITS.includes(settings.timeoutMs) ? settings.timeoutMs : 90_000) : settings.timeoutMs, mode === "turns" && !!settings.team)}
              />
              {label}
            </label>
          ))}
        </div>
        <label className="lobby-time">
          <Timer size={15} /> {settings.mode === "simultaneous" ? tr("라운드 제한 시간") : tr("턴 제한 시간")}
          <select aria-label={tr("제한 시간")} value={String(settings.timeoutMs)} onChange={(e) => change(settings.mode, e.target.value === "null" ? null : Number(e.target.value), !!settings.team)}>
            {limits.map((ms) => (
              <option key={String(ms)} value={String(ms)}>
                {secs(ms)}
              </option>
            ))}
          </select>
        </label>
        {p.seats >= 4 && settings.mode === "turns" && !thirteen && teamModeEnabled() && (
          <label className="lobby-team">
            <input type="checkbox" checked={!!settings.team} onChange={(e) => change("turns", settings.timeoutMs, e.target.checked)} />
            {tr("2:2 팀전")}
            {settings.team && <small> {tr("입장 순서대로 A·B·A·B팀 · 전적은 팀 기준, 보상은 개인 점수 기준")}</small>}
          </label>
        )}
        {settings.mode === "simultaneous" && <p className="lobby-note">
          {tr("모두가 각자의 주사위로 같은 라운드를 동시에 해요. 시간 안에 기록하지 않으면 자동 기록되고, 3번 연속이면 기권 처리돼요.")}
        </p>}
      </fieldset>
      {watchMode && (
        <div className="lobby-intent" role="group" aria-label={tr("이번 경기 참가 방식")}>
          {!isHost && needReady && (
            <button type="button" className={mine === "ready" ? "primary" : "secondary"} aria-pressed={mine === "ready"} disabled={p.disabled} onClick={() => p.onIntent!(mine === "ready" ? "idle" : "ready")}>
              <Check size={15} /> {mine === "ready" ? tr("준비 취소") : tr("준비 완료")}
            </button>
          )}
          <button type="button" className={mine === "watch" ? "primary" : "secondary"} aria-pressed={mine === "watch"} disabled={p.disabled} onClick={() => p.onIntent!(mine === "watch" ? "idle" : "watch")} data-intent-watch>
            {mine === "watch" ? tr("관전 취소") : tr("이번 경기 관전")}
          </button>
          {/* what watching costs is said once it is chosen */}
          {mine === "watch" && <p className="lobby-note">{readyFree ? tr("관전을 고르면 참가 인원에서 빠지고, 점수·보상·전적이 기록되지 않아요. 참가자가 최소") : tr("관전을 고르면 참가 인원·준비 조건에서 빠지고, 점수·보상·전적이 기록되지 않아요. 참가자가 최소")} {lobby?.minPlayers ?? 2}{tr("명이어야 시작해요.")}</p>}
        </div>
      )}
      {isHost ? (
        <>
          <button type="button" className="primary online-start" disabled={!canStart || p.disabled} onClick={p.onStart}>
            <Play size={17} /> {tr("게임 시작")}{needReady && !allReady ? tr(" (모두 준비하면)") : ""}
          </button>
          {away.length > 0 && <p className="lobby-note lobby-away" role="status">{tr("연결이 끊긴 사람은 이번 경기를 관전해요: {names}", { names: away.map((x) => x.name).join(", ") })}</p>}
        </>
      ) : watchMode && needReady ? null : needReady ? (
        <button type="button" className={ready[p.me] ? "secondary online-start" : "primary online-start"} disabled={p.disabled} onClick={() => p.onReady(!ready[p.me])} aria-pressed={!!ready[p.me]}>
          <Check size={17} /> {ready[p.me] ? tr("준비 취소") : tr("준비 완료")}
        </button>
      ) : (
        <p className="online-wait">{tr("방장이 게임을 시작하면 바로 시작돼요.")}</p>
      )}
    </div>
  );
}

/** Live ranking: rank, name, score, cards filled, and this round's state (simultaneous) or whose turn it is. */
export function OnlineStandings({ view, me, online, looks, final = false, selected, onSelect }: { view: PlayerView; me: string; online: string[]; looks: Record<string, PublicLook>; final?: boolean; selected?: string | null; onSelect?: (playerId: string) => void }) {
  const rows = [...view.players].sort((a, b) => Number(a.status !== "active") - Number(b.status !== "active") || b.total - a.total || a.seat - b.seat);
  let rank = 0;
  let prev: ViewPlayer | null = null;
  const slots: readonly string[] = view.rules === "yahtzee13" ? categories13 : categories;
  return (
    <section className="panel online-standings" aria-label={final ? tr("최종 순위") : tr("실시간 순위")}>
      <div className="multi-standing-title">
        <h2>{final ? tr("최종 순위") : tr("실시간 순위")}</h2>
        <span>
          {view.players.length}{tr("명 ·")} {Math.min(slots.length, view.round || slots.length)}{view.rules === "yahtzee13" ? tr("/13 라운드") : tr("/12 라운드")}
        </span>
      </div>
      <ol className="online-standing-list">
        {rows.map((p, i) => {
          if (!prev || prev.total !== p.total || prev.status !== p.status) rank = i + 1;
          prev = p;
          const filled = slots.filter((c) => (p.card as Record<string, number | undefined>)[c] !== undefined).length;
          const playing = view.mode === "simultaneous" ? !!view.progress?.[p.playerId] : view.turn?.playerId === p.playerId;
          const state =
            p.status !== "active" ? tr("기권") : view.status !== "playing" ? "" : view.mode === "simultaneous" ? (playing ? tr("진행 중 · 굴림 {rolls}", { rolls: view.progress![p.playerId].rolls }) : tr("기록 완료")) : playing ? tr("차례") : "";
          return (
            <li
              key={p.playerId}
              className={(p.playerId === me ? "me " : "") + (playing && view.status === "playing" ? "active " : "") + (p.status !== "active" ? "out " : "") + (onSelect ? "pickable " : "") + (selected === p.playerId ? "picked" : "")}
              data-player={p.playerId}
              {...(onSelect ? { role: "button", tabIndex: 0, "aria-pressed": selected === p.playerId, "aria-label": tr("{name} 점수판 보기", { name: p.name }), onClick: () => onSelect(p.playerId), onKeyDown: (e: React.KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(p.playerId)) } : {})}
            >
              <span className="multi-rank">{p.status === "active" ? tr("{rank}위", { rank }) : "-"}</span>
              <span className={"online-dot" + (online.includes(p.playerId) ? " on" : "")} aria-hidden="true" />
              <span className="online-standing-name">
                <PlayerTag name={p.name} look={looks[p.playerId]} me={p.playerId === me} compact />
                {p.playerId === me ? tr(" (나)") : ""}
              </span>
              <span className="online-standing-state">{state}</span>
              <span className="multi-standing-progress">{filled}/{slots.length}</span>
              <strong><ScoreTotal value={p.total} />{tr("점")}</strong>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * The table of a match with more than two players, or any simultaneous match (MULTI-UX, NEXT-4 Track B):
 * the 1:1 table (`table-v4`) with every player as a compact chip INSIDE the board's top edge (TableSeats:
 * rank, total, turn / round progress, connection, chat bubbles under the sender), the emote/chat dock on
 * the board, the shared score sheet beside it (one tap records, as on the 1:1 sheet) and, on phones, the
 * same "점수 기록" button + sheet as 1:1. The whole ranking is on the chips (≤ 8 players) or one tap away
 * (9+); the final ranking is the result panel's.
 */
/** 2:2 팀전: A팀(좌석 1·3번째) / B팀(2·4번째) 합계 줄. 점수는 개인 점수의 합이다. */
function TeamStrip({ players, turn, done }: { players: { playerId: string; name: string; total: number }[]; turn: string | null; done: boolean }) {
  return (
    <div className="multi-player-strip team-strip" aria-label={tr("팀 점수 요약")}>
      {([0, 1] as TeamId[]).map((t) => {
        const members = seatsOf(t).map((i) => players[i]);
        const mine = !done && members.some((m) => m.playerId === turn);
        return (
          <div key={t} className={"multi-player-chip team-chip team-" + (t === 0 ? "a" : "b") + (mine ? " selected" : "")}>
            <span>{t === 0 ? tr("A팀") : tr("B팀")} · {members.map((m) => m.name).join(" + ")}</span>
            <strong>{members.reduce((s, m) => s + m.total, 0)}<small>{tr("점")}</small></strong>
          </div>
        );
      })}
      {done && <p className="team-note">{tr("전적은 팀 기준, 보상은 개인 점수 기준이에요.")}</p>}
    </div>
  );
}

export function MultiTable(p: {
  view: PlayerView;
  code: string;
  me: string;
  online: string[];
  looks: Record<string, PublicLook>;
  /** Bubbles of one sender (under that player's chip). */
  feed: (playerId: string) => React.ReactNode;
  /** Bubbles of several senders on one anchor (9+ players: those without a chip). */
  groupFeed?: (playerIds: string[]) => React.ReactNode;
  /** Emote / preset chat send bar (players only). */
  dock?: React.ReactNode;
  status: "connecting" | "online" | "reconnecting" | "closed";
  tools: React.ReactNode;
  /** MULTI-ENGAGEMENT: the player's economy snapshot (null: signed out / unknown → no reward-looking lines). */
  goalProfile?: GoalProfile | null;
  review?: React.ReactNode;
  /** 2:2 팀전 방(로비 설정 team). 4명일 때 팀 점수 줄을 보인다. */
  team?: boolean;
  /** MULTI-REVIEW-2: the 3·4인 decision record the result popup analyses on this device. */
  reviewSource?: MultiReviewMatch | ReviewMatch;
  /** Why no review is available (log lost, 5+ players). */
  reviewReason?: string;
  reward?: React.ReactNode;
  /** A3 result input built from the public event log (fromOnline). */
  result?: ResultInput;
  visible?: boolean;
  effect?: React.ReactNode;
  effectSound?: boolean;
  banner: React.ReactNode;
  dice: { id: number; value: number; held: boolean }[];
  keep: number[];
  rolls: number;
  rollEvent: number;
  throwAt?: ThrowAt | null;
  can: boolean;
  canRoll: boolean;
  remaining: number | null;
  milestones: { best: boolean; comeback: boolean };
  celebration: Celebration;
  error: React.ReactNode;
  rematch: RematchState | null;
  isHost: boolean;
  onToggle: (id: number) => void;
  onRoll: () => void;
  onScore: (c: Category) => void;
  /** Keyboard preview (↑/↓ then Enter) — taps record at once. */
  selectedScore: Category | null;
  onSelectScore: (c: Category | null) => void;
  onRematch: (op: "request" | "cancel" | "start") => void;
  onHome: () => void;
  /** A player's card (seats only). */
  onProfile?: (playerId: string) => void;
  /** 0-point record notice of any player (NEXT-2 §6). */
  zero?: React.ReactNode;
  /** SPECTATE-2: a read-only spectator socket — the same table without any match control. */
  spectator?: boolean;
  /** Replaces the room-code chip (spectators see "관전 중 · N명" instead). */
  chip?: React.ReactNode;
  /** Phone "점수판 보기" button + sheet (same as 1:1). */
  yachtReady?: boolean;
}) {
  const { view } = p;
  const players = view.players;
  const meIndex = Math.max(0, players.findIndex((x) => x.playerId === p.me));
  const simultaneous = view.mode === "simultaneous";
  /** 13칸 규칙 경기(서버 view.rules): 점수판·진행 표시·결과만 다르고 주사위·좌석·채팅은 같다. */
  const thirteen = view.rules === "yahtzee13";
  const slotCount = thirteen ? categories13.length : categories.length;
  const turnIndex = simultaneous ? meIndex : Math.max(0, players.findIndex((x) => x.playerId === view.turn?.playerId));
  // Sequential: the table (board, dice skin, fx) follows the player on turn on every screen.
  // Simultaneous: everyone plays their own board, so each screen shows its own look.
  // A record moment keeps the recorder's table until it ends (NEXT-2 §7).
  const momentOwner = useMomentOwner();
  const stageId = (!simultaneous && momentOwner && players.some((x) => x.playerId === momentOwner) ? momentOwner : null) ?? stagePlayer(view.turn?.playerId, p.me, simultaneous);
  const stage = useStageLook(stageId ? p.looks[stageId] : undefined, stageId === p.me, p.looks[p.me]);
  const theme = stage.theme;
  const boardRef = useRef<HTMLElement | null>(null);
  const finished = view.status === "finished";
  const [all, setAll] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetView, setSheetView] = useState<"quick" | "table">("quick");
  /** Observers (no seat) open one player's score sheet from that player's chip; a second tap returns to all. */
  const [picked, setPicked] = useState<string | null>(null);
  const pickedIndex = picked ? players.findIndex((x) => x.playerId === picked) : -1;
  const game: MultiGame = { dice: p.dice, order: [0, 1, 2, 3, 4], cards: players.map((x) => x.card), player: turnIndex, round: view.round || 12, rolls: p.rolls, done: finished, winners: [], seed: 0, rng: [], actions: view.version };
  const labels = players.map((x) => x.name);
  const myTurn = !!view.legal;
  /** No seat on this screen (link spectator, or a room member watching this match): nothing is "mine". */
  const observer = !!p.spectator || !p.me;
  const iAmOut = !observer && players[meIndex]?.status !== "active";
  const recorded = simultaneous ? players.filter((x) => x.status === "active" && !view.progress?.[x.playerId]).length : 0;
  const activeCount = players.filter((x) => x.status === "active").length;
  const waiting = simultaneous && !finished && !myTurn && !iAmOut;
  const turnName = players[turnIndex]?.name ?? "";
  const timer = p.remaining !== null && view.status === "playing" ? `${Math.floor(Math.max(0, p.remaining) / 60000)}:${String(Math.ceil(Math.max(0, p.remaining) / 1000) % 60).padStart(2, "0")}` : null;
  const mine = rematchMine(p.rematch, p.me);
  const playing = view.status === "playing";
  const seatState = (id: string): SeatState => {
    const x = players.find((y) => y.playerId === id);
    if (!x) return null;
    if (x.status !== "active") return { kind: "out" };
    if (!playing) return null;
    if (simultaneous) return view.progress?.[id] ? { kind: "playing", rolls: view.progress[id].rolls } : { kind: "recorded" };
    return view.turn?.playerId === id ? { kind: "turn" } : null;
  };
  const timeLeft = !simultaneous && playing && p.remaining !== null && view.turnTimeoutMs ? p.remaining / view.turnTimeoutMs : null;
  const pickSheet = (id: string) => setPicked((cur) => (cur === id ? null : id));
  // One tap records (the same as the 1:1 sheet); the keyboard preview (↑/↓) keeps its Enter step.
  const offered = new Map<string, number>((view.legal?.scores ?? []).map((o) => [o.category, o.points]));
  const sheet13 = (after?: () => void) => (
    <Score13Table
      names={labels}
      cards={players.map((x) => x.card as Card13)}
      current={finished || observer && simultaneous ? null : turnIndex}
      done={finished}
      // 선택 가능한 칸과 점수는 서버가 계산한 값(조커 규칙 포함)
      preview={p.can && p.rolls > 0 ? (c) => ({ ok: offered.has(c), points: offered.get(c) ?? score13(p.dice.map((d) => d.value), c) }) : undefined}
      onPick={(c) => { p.onScore(c as string as Category); after?.(); }}
    />
  );
  const sheet = (sheetProps: { focused?: boolean } = {}) => thirteen ? sheet13() : (
    <MultiScoreboard
      state={pickedIndex >= 0 ? { ...game, player: pickedIndex } : game}
      labels={labels}
      compact
      focused={sheetProps.focused ?? (pickedIndex >= 0 || (players.length > 8 && !all))}
      pinned={observer ? undefined : meIndex}
      select={p.can ? p.onScore : undefined}
      selected={p.can ? p.selectedScore : null}
      onConfirm={p.can && p.selectedScore ? () => {
        if (p.selectedScore) p.onScore(p.selectedScore);
        p.onSelectScore(null);
      } : undefined}
      onClear={() => p.onSelectScore(null)}
    />
  );
  return (
    <div className="game-grid online-game table-v4 online-multi" data-players={players.length} style={{ "--np": players.length } as React.CSSProperties}>
      <div className="game-left">
        <div className="game-tools online-tools">
          {p.chip ?? (
            <span className="online-code-chip">
              {p.status === "online" ? <Wifi size={14} /> : <WifiOff size={14} />} {tr("방")} {p.code}
            </span>
          )}
          {p.tools}
        </div>
        <section
          className={"game-board throw-tray" + (!thirteen && p.canRoll && nearYacht(game.dice, p.rolls, players[meIndex]?.card) ? " yacht-near" : "") + (p.rolls === 0 ? " dice-ready" : "") + theme.className}
          style={theme.style}
          ref={boardRef}
          aria-label={tr("게임 보드")}
        >
          <BoardFx itemId={stage.look?.board} level={stage.look?.boardLv ?? 1} host={boardRef} />
          <Celebrate value={p.celebration} />
          {p.zero}
          <BonusMoments scope={view.matchId} players={players.map((x) => ({ id: x.playerId, name: x.name, card: x.card, mine: x.playerId === p.me, look: p.looks[x.playerId] }))} />
          {p.team && players.length === 4 && <TeamStrip players={players} turn={!simultaneous && playing ? view.turn?.playerId ?? null : null} done={finished} />}
          <TableSeats
            players={players}
            me={observer ? null : p.me}
            turn={!simultaneous && playing ? view.turn?.playerId ?? null : null}
            finished={finished}
            looks={p.looks}
            online={p.online}
            stateOf={seatState}
            feed={p.feed}
            hiddenFeed={p.groupFeed}
            timeLeft={timeLeft}
            {...(observer ? { onPick: pickSheet, picked, pickLabel: tr("점수판 보기") } : p.onProfile ? { onPick: p.onProfile } : {})}
            standings={<OnlineStandings view={view} me={observer ? "" : p.me} online={p.online} looks={p.looks} {...(observer ? { selected: picked, onSelect: pickSheet } : {})} />}
          />
          {p.banner && <div className="board-banner">{p.banner}</div>}
          <div className="board-top">
            <span className="turn-indicator">
              <i />
              {finished ? tr("경기 종료") : iAmOut ? tr("기권했어요 · 관전 중") : observer && simultaneous ? tr("{p0}라운드 · {recorded}/{activeCount}명 기록", { p0: Math.min(slotCount, view.round), recorded, activeCount }) : simultaneous ? (myTurn ? tr("{round}라운드 · 나의 주사위", { round: view.round }) : tr("{round}라운드 · 다른 사람을 기다리는 중", { round: view.round })) : myTurn ? tr("나의 차례") : tr("{turnName}의 차례", { turnName })}
            </span>
            <span>
              {Math.min(slotCount, view.round || slotCount)}{thirteen ? tr("/13 · 굴림") : tr("/12 · 굴림")} <b>{p.rolls}</b> / 3{timer && <span className="turn-timer"> · {timer}</span>}
            </span>
            {/* VISUAL-QA follow-up (D-854): the goal chip lives on the round line's row (a row of its own that never covers the dice) */}
            {!observer && !finished && !thirteen && <GoalChip me={p.me} players={players} profile={p.goalProfile ?? null} active={playing && !iAmOut} />}
          </div>
          {observer && simultaneous ? (
            // Simultaneous rounds have no shared dice: an observer follows the round's progress instead.
            <div className="watch-progress" role="status" aria-label={tr("이번 라운드 진행")}>
              <div className="watch-progress-bar">
                <i style={{ width: `${activeCount ? (recorded / activeCount) * 100 : 0}%` }} />
              </div>
              <p>{finished ? tr("경기가 끝났어요") : tr("이번 라운드 {recorded}/{activeCount}명 기록 완료", { recorded, activeCount })}</p>
            </div>
          ) : (
          <DiceArea state={game} card={thirteen ? {} : players[turnIndex]?.card} colors={diceLookOf(stage.look, stage.showFx)} upcoming={simultaneous ? undefined : [...players.slice(turnIndex + 1), ...players.slice(0, turnIndex)].map((x) => diceLookOf(p.looks[x.playerId], stage.showFx))} material={diceMaterialOf(stage.look)} interactive={p.can && p.rolls > 0 && p.rolls < 3} animate rollEvent={p.rollEvent} throwAt={p.throwAt} onToggle={p.onToggle} holdOrder={p.rolls > 0 ? p.keep : []} />
          )}
          {p.spectator ? (
            <div className="roll-area">
              <p className="watch-turn" role="status">
                {finished ? tr("경기가 끝났어요") : simultaneous ? thirteen ? tr("{p0}/13 라운드", { p0: Math.min(13, view.round) }) : tr("{p0}/12 라운드", { p0: Math.min(12, view.round) }) : tr("{turnName} 님의 차례 · 굴림 {rolls}/3", { turnName, rolls: p.rolls })}
              </p>
            </div>
          ) : (
          <div className="roll-area">
            <button className={"primary roll-button" + (myTurn ? "" : " waiting")} disabled={!p.canRoll} onClick={p.onRoll}>
              <Dices size={20} />
              {finished ? tr("경기 종료") : myTurn ? (p.rolls === 0 ? tr("주사위 굴리기") : tr("다시 굴리기")) : waiting ? tr("이번 라운드 기록 완료") : iAmOut ? tr("기권함") : tr("{turnName} 님의 차례", { turnName })}
              {myTurn && <span>{3 - p.rolls}{tr("회 남음")}</span>}
            </button>
            <p className="online-turn-line">{waiting ? tr("아직 기록하지 않은 {p0}명을 기다리고 있어요.", { p0: Object.keys(view.progress ?? {}).length }) : ""}</p>
          </div>
          )}
          {finished && thirteen && (
            // 13칸 경기: 공용 결과 창은 12칸 점수 모델이라 쓰지 않는다. 승자·총점·재대결만 보인다(보상·리뷰 없음).
            <div className="g13-result" role="status">
              <p className="team-result">
                {view.winners.length !== 1 ? tr("무승부") : (players.find((x) => x.playerId === view.winners[0])?.name ?? "") + " " + tr("승리")} · {[...players].sort((a, b) => b.total - a.total).map((x) => x.name + " " + x.total).join(" : ")}
              </p>
              {!p.spectator && <MultiRematch rematch={p.rematch} isHost={p.isHost} mine={mine} onOp={p.onRematch} />}
              <div className="g13-end"><button type="button" className="text-button" onClick={p.onHome}>{p.spectator ? tr("관전 종료") : tr("나가기")}</button></div>
            </div>
          )}
          {finished && !thirteen && p.result && (
            // UI-1: the shared A3 result panel. 2 players → duel layout, 3+ → ranking list (shared ranks and
            // forfeits come from the model). No advanced analysis here; rewards only from the server receipt.
            <MatchResultPanel key={view.matchId} className="online-result" input={p.result} review={p.reviewSource ? () => p.reviewSource : undefined} waiting={!!p.celebration} visible={p.visible}
              invitation={!!p.rematch?.requests.some((id) => id !== p.me)} effect={p.effect} effectSound={p.effectSound}
              actions={p.spectator ? {
                reviewSlot: p.review ?? <ReviewUnavailable reason={p.reviewReason ?? (players.length > 4 ? tr("5인 이상 경기는 리뷰를 지원하지 않아요") : undefined)} />,
                onHome: p.onHome,
                homeLabel: tr("관전 종료"),
              } : {
                rematchSlot: <MultiRematch rematch={p.rematch} isHost={p.isHost} mine={mine} onOp={p.onRematch} />,
                reviewSlot: p.review ?? <ReviewUnavailable reason={p.reviewReason ?? (players.length > 4 ? tr("5인 이상 경기는 리뷰를 지원하지 않아요") : undefined)} />,
                onHome: p.onHome,
                homeLabel: tr("나가기"),
              }}>
              {p.reward}
            </MatchResultPanel>
          )}
        </section>
        {p.dock && <div className="table-chat quick-row">{p.dock}</div>}
        <MobileScoreButton onClick={() => setSheetOpen(true)} rolls={p.rolls} canScore={p.can} yacht={!!p.yachtReady} />
        {sheetOpen && (
          <MobileScoreSheet onClose={() => setSheetOpen(false)}>
            {!thirteen && <Segmented label={tr("점수판 보기 방식")} className="ui1-sheet-switch" value={sheetView} onChange={setSheetView}
              options={[{ value: "quick", label: observer ? (simultaneous ? tr("플레이어별") : tr("현재 차례")) : tr("내 점수") }, { value: "table", label: tr("전체 점수표") }]} />}
            {thirteen ? sheet13(() => setSheetOpen(false)) : sheetView === "quick"
              ? <MobileQuickScore cards={game.cards} dice={game.dice} rolls={p.rolls} current={pickedIndex >= 0 ? pickedIndex : turnIndex} labels={labels} canScore={p.can} onScore={(c) => { p.onScore(c); setSheetOpen(false); }} />
              : sheet({ focused: false })}
          </MobileScoreSheet>
        )}
        {p.error}
      </div>
      <div className="multi-scores online-multi-scores">
        {players.length > 8 && (
          <div className="multi-view-switch">
            <button type="button" className={!all ? "active" : ""} aria-pressed={!all} onClick={() => setAll(false)}>
              {simultaneous ? tr("내 점수판") : tr("현재 차례")}
            </button>
            <button type="button" className={all ? "active" : ""} aria-pressed={all} onClick={() => setAll(true)}>
              {tr("전체 점수판")}
            </button>
          </div>
        )}
        {sheet()}
      </div>
      <BoardSplitter />
    </div>
  );
}

const rematchMine = (r: RematchState | null, me: string) => !!r?.requests.includes(me);

function MultiRematch({ rematch, isHost, mine, onOp }: { rematch: RematchState | null; isHost: boolean; mine: boolean; onOp: (op: "request" | "cancel" | "start") => void }) {
  if (!rematch) return null;
  if (rematch.blocked) return <p className="rematch-status">{rematch.blocked}</p>;
  const n = rematch.requests.length;
  return (
    <div className="rematch">
      <p className="rematch-status" role="status">
        {tr("재대결을 원하는 사람")} {n}{tr("명")}{isHost ? tr(" · 방장은 원하는 사람들과 바로 시작할 수 있어요") : ""}
      </p>
      <div className="rematch-actions">
        {mine ? (
          <button type="button" className="secondary" onClick={() => onOp("cancel")}>
            {tr("재대결 취소")}
          </button>
        ) : (
          <button type="button" className="primary" onClick={() => onOp("request")}>
            <RotateCcw size={16} /> {tr("한 번 더 플레이")}
          </button>
        )}
        {isHost && (
          <button type="button" className="primary" disabled={n + (mine ? 0 : 1) < 2} onClick={() => onOp("start")}>
            <Play size={16} /> {tr("지금 시작")}
          </button>
        )}
      </div>
    </div>
  );
}

export const ResignIcon = Flag;
