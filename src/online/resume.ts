import { refreshSeats, type SavedSeat, type SeatState } from "./client";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * ROOM-RECOVERY (NEXT-2 ADDENDUM-3): when the service opens on the home screen, a seat this browser still
 * holds in a live room is entered again by itself — no list, no button. The server decides (seat check `resume`):
 * a waiting room, a match the seat still plays, and a finished match where this seat asked for a rematch. Seats
 * left on purpose (`leaving`), result screens left by navigating away (`parked`), rooms already open in another tab
 * of this browser and old servers without `resume` are never entered automatically. Nothing is created: the room
 * is only reconnected with the saved seat token, and the server's state replaces whatever the page had.
 */

export type ResumeKind = "lobby" | "playing" | "rematch";
export type ResumeChoice = { kind: "none" } | { kind: "one"; code: string; resume: ResumeKind } | { kind: "many"; codes: string[] };

type Row = SavedSeat & { state: SeatState; resume: boolean };

const CHANNEL = "yachtlab.online.rooms";
/** How long a new page waits for another tab to say it has the room open. */
export const OPEN_ASK_MS = 300;
type RoomMessage = { t: "who"; code: string } | { t: "here"; code: string };
const channel = () => (typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL));

/** A room screen of this tab answers "who has room X open?" from other tabs until the returned stop is called. */
export function announceRoom(code: string): () => void {
  const ch = channel();
  if (!ch) return () => undefined;
  ch.onmessage = (e: MessageEvent<RoomMessage>) => {
    if (e.data?.t === "who" && e.data.code === code) ch.postMessage({ t: "here", code } satisfies RoomMessage);
  };
  return () => ch.close();
}

/**
 * Which of `codes` are open in another live tab of this browser (that tab answers; a closed tab cannot, so nothing
 * goes stale). Without BroadcastChannel: none.
 */
export function openElsewhere(codes: string[], waitMs = OPEN_ASK_MS): Promise<Set<string>> {
  const ch = channel();
  const found = new Set<string>();
  if (!ch || !codes.length) {
    ch?.close();
    return Promise.resolve(found);
  }
  ch.onmessage = (e: MessageEvent<RoomMessage>) => {
    if (e.data?.t === "here" && codes.includes(e.data.code)) found.add(e.data.code);
  };
  for (const code of codes) ch.postMessage({ t: "who", code } satisfies RoomMessage);
  return new Promise((resolve) =>
    setTimeout(() => {
      ch.close();
      resolve(found);
    }, waitMs),
  );
}

/** Pure choice over checked seats (tested). Several candidates: none is picked at random — the list decides. */
export function chooseResume(rows: Row[], busyElsewhere: (code: string) => boolean): ResumeChoice {
  const live = rows.filter((r) => r.resume && !r.leaving && !r.parked && r.state !== "unknown" && !busyElsewhere(r.code));
  if (!live.length) return { kind: "none" };
  if (live.length > 1) return { kind: "many", codes: live.map((r) => r.code) };
  const [r] = live;
  return { kind: "one", code: r.code, resume: r.state === "finished" ? "rematch" : r.state === "lobby" ? "lobby" : "playing" };
}

let asked: Promise<ResumeChoice> | null = null;
/**
 * Asked once per page load: every later call gets the same answer (React may mount the caller twice), and the
 * caller enters at most once — a failed entry is not retried by itself (no loops). Network failures leave every
 * seat as it is ("unknown" is never resumed and never dropped).
 */
export function findResume(server: string): Promise<ResumeChoice> {
  asked ??= refreshSeats(server).then(
    async (rows) => {
      const busy = await openElsewhere(rows.filter((r) => r.resume).map((r) => r.code));
      return chooseResume(rows, (code) => busy.has(code));
    },
    () => ({ kind: "none" }) as const,
  );
  return asked;
}

export const RESUME_LABEL: Record<ResumeKind, string> = live(() => ({
  lobby: tr("기존 대기방으로 돌아가는 중이에요…"),
  playing: tr("이전 경기에 다시 연결하는 중이에요…"),
  rematch: tr("재대결에 연결하는 중이에요…"),
}));
