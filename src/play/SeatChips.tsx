import { useLayoutEffect, useRef, type ReactNode } from "react";
import { WifiOff } from "lucide-react";
import type { Card } from "../engine";
import type { PublicLook } from "../economy/live/catalog";
import { ScoreTotal } from "../ui/GameMoments";
import { PlayerTag, toneOf } from "./Looks";
import { tr } from "../i18n/tm";

export type SeatPlayer = { playerId: string; name: string; total: number; card: Card };

/**
 * 1:1 seats drawn on the board's top edge (D-060): avatar + name + total, the current turn, and chat
 * bubbles right under the sender's chip. Me on the left in red, the opponent on the right in blue —
 * also told apart by "(나)", the side and the ring, not colour alone.
 * NEXT-2 §1: a tap on a chip opens that player's card directly (`onProfile`); the old details popover
 * (upper-bonus figure + a second "프로필 보기" step) is gone — the upper bonus lives on the scoreboard.
 * NEXT-2 §2.2: `--seat-feed-room` is the free height between the chips and the dice tray, so emotes and
 * bubbles can be as large as the table allows without reaching the dice.
 */
export function SeatChips({ players, me, turn, finished, looks, online, aiSeat, feed, onProfile }: {
  players: SeatPlayer[];
  me: string | null;
  turn: string | null;
  finished: boolean;
  looks: Record<string, PublicLook>;
  online?: string[];
  aiSeat?: string | null;
  /** Chat bubbles of one sender (rendered under that chip). */
  feed?: (playerId: string) => ReactNode;
  onProfile?: (playerId: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useFeedRoom(box);
  const meIndex = Math.max(0, players.findIndex((p) => p.playerId === me));
  // SPECTATE-2: no seat on this screen (spectator) — the first seat takes the left (red) place and the second the
  // right (blue) one, exactly as the players' tables are laid out; nothing is labelled "나".
  const observer = !players.some((p) => p.playerId === me);
  // My seat first (left), whatever the server's seat order is; data-seat keeps the server index.
  const order = players.map((p, i) => ({ p, i })).sort((a, b) => (a.p.playerId === me ? -1 : b.p.playerId === me ? 1 : a.i - b.i));
  return (
    <div className="score-summary seat-bar" ref={box}>
      {order.map(({ p, i }) => {
        const mine = p.playerId === me;
        const left = mine || (observer && i === 0);
        const tone = toneOf(i, left, meIndex);
        const current = !finished && turn === p.playerId;
        const away = online && !online.includes(p.playerId) && p.playerId !== aiSeat;
        const label = tr("{name}{p1}, {total}점{p3}{p4}", { name: p.name, p1: mine ? tr(" (나)") : "", total: p.total, p3: current ? tr(", 차례") : "", p4: onProfile ? tr(" · 프로필 보기") : "" });
        const inner = (
          <>
            <PlayerTag name={p.name} look={looks[p.playerId]} me={mine} compact tone={tone} />
            <span className="seat-chip-meta" aria-hidden="true">
              {mine && <em>{tr("나")}</em>}
              {p.playerId === aiSeat && <em className="ai-badge">AI</em>}
              {away && <WifiOff size={12} />}
              {current && <i className="seat-turn">{tr("차례")}</i>}
            </span>
            <strong>
              <ScoreTotal value={p.total} />
              <small>{tr("점")}</small>
            </strong>
          </>
        );
        return (
          <div key={p.playerId} className={`social-seat seat-chip tone-${tone}${current ? " selected" : ""}${away ? " away" : ""}`} data-seat={i} data-role={left ? "human" : "opponent"} data-observer={observer || undefined} data-tone={tone}>
            {onProfile ? (
              <button type="button" className="seat-chip-main" aria-haspopup="dialog" aria-label={label} onClick={() => onProfile(p.playerId)}>
                {inner}
              </button>
            ) : (
              <div className="seat-chip-main" aria-label={label}>
                {inner}
              </div>
            )}
            {feed?.(p.playerId)}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Free height between the bottom of the seat chips and the top of the dice (tray, 2.5D row or the
 * kept-dice slots), written to `--seat-feed-room` on the seat bar. Re-measured on resize / rotation and
 * whenever the board's layout changes; nothing re-renders.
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
      // the first visible dice element below the chips (3D tray, 2.5D row or a die)
      const tops = [...board.querySelectorAll<HTMLElement>(".dice-tray-area, .dice-row, .die-button")]
        .map((n) => n.getBoundingClientRect())
        .filter((r) => r.height > 0 && r.top > bottom - 1)
        .map((r) => r.top);
      const top = tops.length ? Math.min(...tops) : board.getBoundingClientRect().bottom;
      const room = Math.round(top - bottom - 8);
      bar.style.setProperty("--seat-feed-room", `${Math.max(28, Math.min(160, room))}px`);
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
