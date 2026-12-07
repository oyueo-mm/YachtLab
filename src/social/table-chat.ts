import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { socialItem } from "./catalog";
import { TableChatCore, type ChatEnv, type ResolveItem } from "./table-chat-core";
import { getSettings } from "../settings";
import { playChatSfx, playEmoteSfx } from "../sound";
import { chatMoodOf } from "../chat/chat-mood";

export { ECHO_TIMEOUT_MS, FEED_MAX, FEED_MS, SLOW_ECHO_MS, type FeedEntry, type ResolveItem, type Sent } from "./table-chat-core";

/**
 * One table's chat: the feed of shown messages, the sender with its own copy of the server's rate limit,
 * and the "hide other players' messages" switch.
 *
 * SOCIAL-LATENCY-1 (D-800). Measured before the change (real Chromium + local Worker, WebSocket delay
 * emulated, docs/online/SOCIAL-LATENCY-1.md): the sender saw its own message only after the server's echo
 * (tap -> own screen = round trip + ~50 ms), and a second tap before that echo was silently dropped
 * ("pending" lock): four different reactions tapped 120 ms apart sent 3 / 2 / 1 messages at a round trip of
 * 0 / 200 / 500 ms. Now:
 *  - the page runs the same anti-spam bucket as the server before sending, so a message it lets through is
 *    one the server will accept (a refusal is the exception, e.g. clock drift);
 *  - the message is shown to its sender at once (optimistic) and marked confirmed by the server's `said` echo,
 *    matched by sender + item id in send order (one socket delivers in order, no wire change needed);
 *  - several sends may be on their way at once; none blocks the next tap;
 *  - a refusal (`SOCIAL_RATE_LIMITED` / `INVALID_SOCIAL`), a missing echo after ECHO_TIMEOUT_MS or a new socket
 *    takes the optimistic message back and says why, so nothing stays on screen that was not delivered.
 * Ownership checks and limits stay on the server. Other players' messages still appear only on the echo.
 * `pending` is the newest send still unanswered after SLOW_ECHO_MS (a slow network), never a lock.
 */
const HIDE_KEY = "yachtlab.social.hideOpponent";
const readHidden = () => {
  try {
    return localStorage.getItem(HIDE_KEY) === "1";
  } catch {
    return false;
  }
};

export function useTableChat(me: string | null, resolve: ResolveItem = socialItem) {
  const [hideOthers, setHideState] = useState(readHidden);
  const hideRef = useRef(hideOthers);
  hideRef.current = hideOthers;
  /** Sender's emote level (set by the screen from the server-validated looks) for the Lv.3 sound. */
  const levelRef = useRef<(from: string, id: string) => number>(() => 1);
  const heard = useRef(new Map<string, number>());
  const [core] = useState(() => {
    const env: ChatEnv = {
      now: () => Date.now(),
      hideOthers: () => hideRef.current,
      later: (fn, ms) => {
        const t = setTimeout(fn, ms);
        return () => clearTimeout(t);
      },
      sound(from, id, item, mine) {
        const now = Date.now();
        for (const [k, time] of heard.current) if (now - time > 1000) heard.current.delete(k);
        const messageKey = from + "/" + id;
        if ((item.kind === "emote" || item.style !== "default") && (mine || getSettings().opponentFx)) {
          if (!heard.current.has(messageKey)) playEmoteSfx(id, levelRef.current(from, id));
          heard.current.set(messageKey, now);
        } else if (item.kind === "chat" && (mine || getSettings().opponentFx) && !getSettings().reducedEffects) {
          // The line's own accent (mood + tier); independent of the sender's equipped bubble.
          if (!heard.current.has(messageKey)) playChatSfx(chatMoodOf(item.text), item.tier);
          heard.current.set(messageKey, now);
        }
      },
    };
    return new TableChatCore(env, me, resolve);
  });
  core.me = me;
  core.resolve = resolve;
  useEffect(() => () => core.dispose(), [core]);
  const snap = useSyncExternalStore(core.subscribe, core.getSnapshot);

  const setHideOthers = (v: boolean) => {
    setHideState(v);
    try {
      localStorage.setItem(HIDE_KEY, v ? "1" : "0");
    } catch {
      /* private mode */
    }
  };
  return { ...snap, received: core.received, refused: core.refused, send: core.send, reset: core.reset, clearFeed: core.clearFeed, hideOthers, setHideOthers, levelRef };
}
export type TableChat = ReturnType<typeof useTableChat>;
