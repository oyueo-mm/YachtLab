import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, WifiOff } from "lucide-react";
import type { Card } from "../engine";
import type { PublicLook } from "../economy/live/catalog";
import { ScoreTotal } from "../ui/GameMoments";
import { ProfileAvatar, PlayerTag, toneOf } from "./Looks";
import { tr } from "../i18n/tm";

/**
 * MULTI-UX (NEXT-4 Track B, D-520): the players of a 3+ seat table, drawn INSIDE the board's top edge —
 * the 1:1 seat chips (SeatChips) grown to any number of seats instead of a ranking list under the board.
 *
 * - Fixed seat order (my seat first, then the server's seat order): a chip never moves when scores or
 *   ranks change; the rank is a badge on the chip.
 * - Density follows the seat count (`data-density`):
 *     "full"  3–4 seats   avatar + name + rank/turn line + total
 *     "mini"  5–8 seats   avatar (rank badge) over a short name and the total, several rows when narrow
 *     "focus" 9+ seats    me, the player on turn and the leader as full chips + a "+N" chip that opens
 *                         the whole ranking; messages of hidden players appear on that chip with the sender.
 * - Simultaneous rounds have no single turn: each chip shows "굴림 n" while that player plays the round
 *   and "기록" once recorded, instead of one "차례" ring.
 * - Chat bubbles and emotes appear right under the sender's chip (`feed`), as on the 1:1 table.
 *
 * Presentation only: everything comes from the server view (online) or the local game state.
 */
export type TableSeat = {
  playerId: string;
  name: string;
  total: number;
  card: Card;
  /** "active" or anything else (resigned / left). */
  status?: string;
};

export type SeatState = { kind: "turn" } | { kind: "playing"; rolls: number } | { kind: "recorded" } | { kind: "out" } | null;

export function seatRanks(players: TableSeat[]): Map<string, number> {
  const rows = players.map((p, i) => ({ p, i })).sort((a, b) => Number((a.p.status ?? "active") !== "active") - Number((b.p.status ?? "active") !== "active") || b.p.total - a.p.total || a.i - b.i);
  const ranks = new Map<string, number>();
  let rank = 0;
  let prev: TableSeat | null = null;
  rows.forEach(({ p }, k) => {
    if (!prev || prev.total !== p.total || (prev.status ?? "active") !== (p.status ?? "active")) rank = k + 1;
    prev = p;
    ranks.set(p.playerId, rank);
  });
  return ranks;
}

export function seatDensity(count: number): "full" | "mini" | "focus" {
  return count <= 4 ? "full" : count <= 8 ? "mini" : "focus";
}

export function TableSeats({ players, me, turn, finished, looks, online, stateOf, feed, hiddenFeed, onPick, picked, pickLabel = tr("프로필 보기"), timeLeft, standings }: {
  players: TableSeat[];
  /** My player id; null/"" for spectators and local games (seat order kept, nothing labelled "나"). */
  me: string | null;
  /** Sequential: the player on turn. Null for simultaneous rounds and finished games. */
  turn: string | null;
  finished: boolean;
  looks: Record<string, PublicLook>;
  /** Online ids (online tables only); a missing id shows the offline mark. */
  online?: string[];
  /** Per-seat progress (simultaneous rounds, resigned seats). */
  stateOf?: (playerId: string) => SeatState;
  /** Chat bubbles of one sender, rendered under that chip. */
  feed?: (playerId: string) => ReactNode;
  /** "focus" density: bubbles of the players without a chip (shown with the sender on the "+N" chip). */
  hiddenFeed?: (playerIds: string[]) => ReactNode;
  /** A tap on a chip (player card online, a player's score sheet for observers). */
  onPick?: (playerId: string) => void;
  picked?: string | null;
  pickLabel?: string;
  /** 0..1 time left of the current turn (sequential), drawn as a thin bar on the turn chip. */
  timeLeft?: number | null;
  /** The whole ranking, opened from the "+N" chip (focus) or the ranking button. */
  standings?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useFeedRoom(box);
  const [open, setOpen] = useState(false);
  const meIndex = players.findIndex((p) => p.playerId === me);
  const ranks = seatRanks(players);
  // Fixed seat order: my seat first, then the others in server seat order (never by score).
  const order = players.map((p, i) => ({ p, i })).sort((a, b) => (a.p.playerId === me ? -1 : b.p.playerId === me ? 1 : a.i - b.i));
  const density = seatDensity(players.length);
  let shown = order;
  let hidden: typeof order = [];
  if (density === "focus") {
    const leader = [...ranks.entries()].sort((a, b) => a[1] - b[1])[0]?.[0];
    const keep = new Set([me, turn, leader, picked].filter(Boolean) as string[]);
    // spectators/local without a turn (simultaneous): keep the first seat so at least two chips show
    if (keep.size < 2) for (const { p } of order) if (keep.size < 2) keep.add(p.playerId);
    shown = order.filter(({ p }) => keep.has(p.playerId));
    hidden = order.filter(({ p }) => !keep.has(p.playerId));
  }
  const chip = ({ p, i }: { p: TableSeat; i: number }) => {
    const mine = !!me && p.playerId === me;
    const tone = toneOf(i, mine, Math.max(0, meIndex));
    const out = (p.status ?? "active") !== "active";
    const state = stateOf?.(p.playerId) ?? (out ? { kind: "out" as const } : !finished && turn === p.playerId ? { kind: "turn" as const } : null);
    const current = state?.kind === "turn";
    const away = !!online && !online.includes(p.playerId) && !out;
    const rank = ranks.get(p.playerId) ?? 0;
    const stateText = state?.kind === "turn" ? tr("차례") : state?.kind === "playing" ? tr("굴림 {rolls}", { rolls: state.rolls }) : state?.kind === "recorded" ? tr("기록") : state?.kind === "out" ? tr("기권") : "";
    const label = tr("{name}{p1}, {p2}, {total}점{p4}{p5}{p6}", { name: p.name, p1: mine ? tr(" (나)") : "", p2: out ? tr("기권") : tr("{rank}위", { rank }), total: p.total, p4: stateText && stateText !== "기권" ? ", " + stateText : "", p5: away ? tr(", 연결 끊김") : "", p6: onPick ? " · " + pickLabel : "" });
    const inner = (
      <>
        <span className="seat-avatar">
          <ProfileAvatar look={looks[p.playerId]} me={mine} tone={tone} />
          {!out && <b className="seat-rank" aria-hidden="true">{rank}</b>}
        </span>
        <span className="seat-text" aria-hidden="true">
          <PlayerTag name={p.name} look={looks[p.playerId]} me={mine} compact tone={tone} />
          <span className="seat-line">
            {mine && <em className="seat-me">{tr("나")}</em>}
            {!out && <span className="seat-rank-text">{rank}{tr("위")}</span>}
            {stateText && <i className={"seat-state state-" + state!.kind}>{stateText}</i>}
            {away && <WifiOff size={11} aria-label={tr("연결 끊김")} />}
          </span>
        </span>
        <strong aria-hidden="true">
          <ScoreTotal value={p.total} />
          <small>{tr("점")}</small>
        </strong>
        {current && timeLeft != null && <span className="seat-time" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(1, timeLeft)) * 100}%` }} /></span>}
      </>
    );
    const cls = `social-seat seat-chip multi-seat tone-${tone}${current ? " selected" : ""}${away ? " away" : ""}${out ? " out" : ""}${mine ? " mine" : ""}${picked === p.playerId ? " picked" : ""}${state ? " is-" + state.kind : ""}`;
    return (
      <div key={p.playerId} className={cls} data-seat={i} data-player={p.playerId} data-tone={tone}>
        {onPick ? (
          <button type="button" className="seat-chip-main" aria-label={label} aria-pressed={picked !== undefined ? picked === p.playerId : undefined} onClick={() => onPick(p.playerId)}>
            {inner}
          </button>
        ) : (
          <div className="seat-chip-main" role="group" aria-label={label}>
            {inner}
          </div>
        )}
        {feed?.(p.playerId)}
      </div>
    );
  };
  return (
    <div className="seat-bar multi-seats" data-density={density} data-count={players.length} ref={box} aria-label={tr("참가자")} role="group">
      {shown.map(chip)}
      {density === "focus" && (
        <div className="social-seat seat-chip multi-seat seat-more">
          <button type="button" className="seat-chip-main" aria-expanded={open} aria-label={tr("나머지 {p0}명 · 전체 순위 {p1}", { p0: hidden.length, p1: open ? tr("닫기") : tr("보기") })} onClick={() => setOpen((v) => !v)}>
            <span className="seat-more-faces" aria-hidden="true">
              {hidden.slice(0, 3).map(({ p, i }) => <ProfileAvatar key={p.playerId} look={looks[p.playerId]} tone={toneOf(i, false, Math.max(0, meIndex))} />)}
            </span>
            <strong aria-hidden="true">+{hidden.length}</strong>
            {open ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
          </button>
          {hiddenFeed?.(hidden.map(({ p }) => p.playerId))}
        </div>
      )}
      {density === "focus" && open && standings && <div className="multi-seat-standings">{standings}</div>}
    </div>
  );
}

/**
 * Free height between the chips and the dice (same contract as SeatChips: `--seat-feed-room`), so
 * emotes and bubbles stay inside the band above the dice.
 */
function useFeedRoom(box: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const bar = box.current;
    const board = bar?.closest(".game-board");
    if (!bar || !board || typeof ResizeObserver === "undefined") return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const chips = [...bar.querySelectorAll<HTMLElement>(".seat-chip-main")];
      if (chips.length === 0) return;
      const bottom = Math.max(...chips.map((c) => c.getBoundingClientRect().bottom));
      const tops = [...board.querySelectorAll<HTMLElement>(".dice-tray-area, .dice-row, .die-button, .watch-progress")]
        .map((n) => n.getBoundingClientRect())
        .filter((r) => r.height > 0 && r.top > bottom - 1)
        .map((r) => r.top);
      const top = tops.length ? Math.min(...tops) : board.getBoundingClientRect().bottom;
      bar.style.setProperty("--seat-feed-room", `${Math.max(28, Math.min(120, Math.round(top - bottom - 8)))}px`);
      // SOCIAL-SCALE-1: the board's own size (not the window's) drives the emote / bubble scale on wide screens (feed-scale.css).
      const box = board.getBoundingClientRect();
      bar.style.setProperty("--seat-board-w", `${Math.round(box.width)}px`);
      bar.style.setProperty("--seat-board-h", `${Math.round(box.height)}px`);
    };
    const schedule = () => (raf ||= requestAnimationFrame(measure));
    const ro = new ResizeObserver(schedule);
    ro.observe(board);
    ro.observe(bar);
    window.addEventListener("resize", schedule);
    measure();
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [box]);
}
