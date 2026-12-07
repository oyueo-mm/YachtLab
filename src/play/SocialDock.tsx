import { EmoteFace } from "./EmoteGlyph";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { EyeOff, MoreHorizontal, X } from "lucide-react";
import "../social/quick-bar.css";
import { COMPACT_QUERY, QUICK_COMPACT, QUICK_DEFAULT, QUICK_KEY_COUNT, QUICK_NARROW_MAX, normalizeQuick, quickKeyIndex, quickSplit } from "../social/quick";
import { layoutLabels, type QuickLabel } from "../social/quick-label";
import { quickShort } from "../i18n/quick-short";
import { t } from "../i18n";
import { useShortcutLayer } from "../ui/shortcuts";
import { allowSocial, newSocialBucket, socialItem, socialRetryMs, type SocialBucket, type SocialItem } from "../social/catalog";
import { GUEST_LOOK, type PublicLook } from "../economy/live/catalog";
import { PlayerTag, bubbleCssOf } from "./Looks";
import { getSettings, useSettings } from "../settings";
import { playChatSfx, playEmoteSfx } from "../sound";
import { ChatMessage } from "./ChatMessage";
import { chatMoodOf } from "../chat/chat-mood";
import { loadFavorites, favoritesFirst } from "../shell/shop/favorites";
import { accountOf } from "../shell/shop/presets";
import { session } from "../identity/account-client";
import { count, who } from "../analytics/play-stats";
import { statKey } from "../analytics/play-stats-contract";

/**
 * Preset chat and emotes (C, 2026-11-25). Root causes of "sent but nobody saw it" that this fixes:
 *  1. The server's anti-spam bucket (burst 3, then one per 2 s, the same item not twice in 1.5 s)
 *     refused about one message in five at a natural tapping pace, while the page closed the panel and
 *     started a 0.7 s cooldown as if it had been sent; the refusal only appeared as a far-away error
 *     line. Now the page runs the very same bucket (`allowSocial`) before sending, shows how long to
 *     wait right on the buttons, and a message counts as sent only when the server echoes it back.
 *  2. A tap while the connection was down silently did nothing. Now it says so.
 *  3. "상대 메시지 숨기기" could be left on without any sign. Now the dock shows that it is on.
 * The limits and the ownership check (equipped items only) are unchanged on the server.
 */
export type Sent = { id: string; key: number };
type Feedback = { text: string; tone: "info" | "error" } | null;
export const ECHO_TIMEOUT_MS = 4000;


const TIER_ORDER = ["basic", "common", "rare", "epic", "legendary", "mythic"] as const;
export const TIER_NAME: Record<string, string> = { basic: "기본", common: "일반", rare: "고급", epic: "영웅", legendary: "전설", mythic: "신화" };
/** Lines grouped by tier in a fixed order (free first), keeping the equipped order inside a group. */
export function groupByTier<T extends { tier: string }>(items: readonly T[]): [string, T[]][] {
  return TIER_ORDER.map((t) => [t, items.filter((i) => i.tier === t)] as [string, T[]]).filter(([, g]) => g.length > 0);
}

/** Messages shown under the board (latest first), from the server's `said` relay. */
export type FeedEntry = { key: number; from: string; id: string; at: number };
export const FEED_MS = 4200;
export const FEED_MAX = 2;

const HIDE_KEY = "yachtlab.social.hideOpponent";
const readHidden = () => {
  try {
    return localStorage.getItem(HIDE_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * Everything about one table's chat: the feed of received messages, the sender with its own copy of
 * the server's rate limit, and the "hide other players' messages" switch.
 */
export type ResolveItem = (id: unknown) => SocialItem | null;
export function useTableChat(me: string | null, resolve: ResolveItem = socialItem) {
  const [feed, setFeed] = useState<FeedEntry[]>([]);
  const [history, setHistory] = useState<FeedEntry[]>([]);
  const [hideOthers, setHideState] = useState(readHidden);
  const [pending, setPending] = useState<Sent | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [waitUntil, setWaitUntil] = useState(0);
  const bucket = useRef<SocialBucket>(newSocialBucket(Date.now()));
  const seq = useRef(0);
  const heard = useRef(new Map<string, number>());
  const hideRef = useRef(hideOthers);
  hideRef.current = hideOthers;
  /** Sender's emote level (set by the screen from the server-validated looks) for the Lv.3 sound. */
  const levelRef = useRef<(from: string, id: string) => number>(() => 1);
  const meRef = useRef(me);
  meRef.current = me;
  const resolveRef = useRef(resolve);
  resolveRef.current = resolve;
  const pendingRef = useRef<Sent | null>(null);
  pendingRef.current = pending;
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const noticeId = useRef(0);
  const say = useCallback((text: string, tone: "info" | "error" = "info") => {
    setFeedback({ text, tone });
    const key = ++noticeId.current;
    // Cleared after a moment unless a newer notice replaced it (incoming messages do not matter).
    later(() => noticeId.current === key && setFeedback(null), 2600);
  }, []);

  /** A relayed message (`said`): mine confirms my send; others' respect the hide switch. */
  const received = useCallback((from: string, id: string) => {
    const item = resolveRef.current(id);
    if (!item) return;
    const mine = from === meRef.current;
    if (mine && pendingRef.current?.id === id) setPending(null);
    if (!mine && hideRef.current) return;
    const now = Date.now();
    const key = ++seq.current;
    for (const [key, time] of heard.current) if (now - time > 1000) heard.current.delete(key);
    if ((item.kind === "emote" || item.style !== "default") && (mine || getSettings().opponentFx)) {
      const messageKey = from + "/" + id;
      if (!heard.current.has(messageKey)) playEmoteSfx(id, levelRef.current(from, id));
      heard.current.set(messageKey, now);
    } else if (item.kind === "chat" && (mine || getSettings().opponentFx) && !getSettings().reducedEffects) {
      // The line's own accent (mood + tier); independent of the sender's equipped bubble.
      const messageKey = from + "/" + id;
      if (!heard.current.has(messageKey)) playChatSfx(chatMoodOf(item.text), item.tier);
      heard.current.set(messageKey, now);
    }
    const entry = { key, from, id, at: now };
    setFeed((f) => [entry, ...f.filter((e) => e.from !== from)].slice(0, FEED_MAX));
    setHistory((entries) => [entry, ...entries].slice(0, 20));
    later(() => setFeed((f) => f.filter((e) => e.key !== key)), FEED_MS);
  }, []);

  /** The server refused (rate limit / not equipped): never shown as sent. */
  const refused = useCallback(
    (code: string, message: string, retryMs?: number) => {
      setPending(null);
      if (code === "SOCIAL_RATE_LIMITED") {
        // Re-align the local copy of the bucket with the server's verdict.
        bucket.current = { tokens: 0, at: Date.now() };
        const wait = Math.max(500, retryMs ?? 2000);
        setWaitUntil(Date.now() + wait);
        say(`너무 빨라요. ${Math.ceil(wait / 1000)}초 뒤에 다시 보내 주세요.`, "error");
      } else say(message || "보낼 수 없는 메시지예요.", "error");
    },
    [say],
  );

  /** Try to send; returns false (with a visible reason) when it was not sent. */
  const send = useCallback(
    (id: string, transport: (id: string) => boolean) => {
      const now = Date.now();
      if (pendingRef.current) return false;
      const trial = { ...bucket.current };
      if (!allowSocial(trial, id, now)) {
        const wait = Math.max(300, socialRetryMs(bucket.current, id, now));
        setWaitUntil(now + wait);
        say(`${Math.ceil(wait / 1000)}초 뒤에 보낼 수 있어요.`);
        return false;
      }
      if (!transport(id)) {
        say("연결이 끊겨 보내지 못했어요. 다시 연결되면 보내 주세요.", "error");
        return false;
      }
      bucket.current = trial;
      const sent = { id, key: ++seq.current };
      setPending(sent);
      later(() => {
        if (pendingRef.current?.key !== sent.key) return;
        setPending(null);
        say("보내지 못했어요. 연결을 확인하고 다시 보내 주세요.", "error");
      }, ECHO_TIMEOUT_MS);
      return true;
    },
    [say],
  );

  /** A new socket starts with a fresh server bucket. */
  const reset = useCallback(() => {
    bucket.current = newSocialBucket(Date.now());
    setPending(null);
    setWaitUntil(0);
  }, []);
  const clearFeed = useCallback(() => { setFeed([]); setHistory([]); }, []);

  const setHideOthers = (v: boolean) => {
    setHideState(v);
    try {
      localStorage.setItem(HIDE_KEY, v ? "1" : "0");
    } catch {
      /* private mode */
    }
  };
  return { feed, history, received, refused, send, reset, clearFeed, pending, feedback, waitUntil, hideOthers, setHideOthers, levelRef };
}
export type TableChat = ReturnType<typeof useTableChat>;

/**
 * Messages under the board: a fixed-height strip (the page never moves when one arrives), never over
 * the dice or the roll button. Multi-player tables show who sent it. Bubble styles and emote levels
 * come from the sender's server-validated look; other players' effects follow "상대 아이템 효과".
 */
export function TableFeed({ chat, names, looks, me, from, fromAny, avatars = false, resolve = socialItem }: {
  chat: TableChat; names: Record<string, string>; looks: Record<string, PublicLook>; me: string | null; from?: string;
  /** MULTI-UX: the bubbles of several senders on one anchor (players without their own chip), always with the sender. */
  fromAny?: string[]; avatars?: boolean; resolve?: ResolveItem;
}) {
  const anchored = !!from || !!fromAny;
  const { reducedEffects, opponentFx } = useSettings();
  return (
    <div className={anchored ? "table-feed anchored-feed" + (fromAny ? " grouped-feed" : "") : "table-feed"} aria-live="polite" aria-label="채팅 메시지">
      {chat.feed.filter((entry) => (!from || entry.from === from) && (!fromAny || fromAny.includes(entry.from)) && (!chat.hideOthers || entry.from === me)).map((e) => {
        const item = resolve(e.id);
        if (!item) return null;
        const mine = e.from === me;
        const fxOn = mine || opponentFx;
        const look = looks[e.from];
        const lv = item.kind === "emote" ? (look?.emotes.find((x) => x.id === e.id)?.lv ?? 1) : 1;
        const css = fxOn ? bubbleCssOf(look) : "";
        return (
          <ChatMessage
            key={e.key}
            item={item}
            mine={mine}
            level={lv}
            bubbleCss={css}
            effects={fxOn && !reducedEffects}
            staticMode={reducedEffects}
            from={avatars ? <PlayerTag name={mine ? "나" : (names[e.from] ?? "")} look={look} me={mine} compact /> : (mine ? "나" : (names[e.from] ?? ""))}
          />
        );
      })}
      {!anchored && chat.hideOthers && (
        <span className="feed-hidden">
          <EyeOff size={13} /> 다른 사람 메시지 숨김
        </span>
      )}
    </div>
  );
}

/**
 * SOCIAL-UX-3: the unified quick bar. Emotes and preset lines share ONE bar in the owner's saved order (the first
 * six equipped items), one tap sends. Everything else equipped is in the "더보기" popup that opens upward over the
 * board (it is absolutely positioned: the table never moves or resizes). No tabs, no rarity groups, no second
 * "react" button. Only equipped items are offered: the server refuses anything else (ownership never trusted).
 */
export function quickItems(look: PublicLook, resolve: ResolveItem = socialItem): SocialItem[] {
  const order = normalizeQuick(look.quick, look.emotes.map((e) => e.id), look.chats);
  return order.map((id) => resolve(id)).filter((i): i is SocialItem => !!i && !i.retired);
}

const watchCompact = (fn: () => void) => {
  const mq = matchMedia(COMPACT_QUERY);
  mq.addEventListener("change", fn);
  return () => mq.removeEventListener("change", fn);
};
const isCompact = () => matchMedia(COMPACT_QUERY).matches;
/** One reaction cell. Emotes show the glyph, lines show their text on one line when it fits (QUICK-BAR-UX-2: broken only at spaces,
 *  one font size for the whole bar, "…" marks a shortened display; the button's name and tooltip are always the full text). */
function QuickCell({ item, n, disabled, onSend, label, font }: { item: SocialItem; n?: number; disabled: boolean; onSend: (id: string) => void; label?: QuickLabel; font?: number }) {
  const key = n !== undefined && n < QUICK_KEY_COUNT ? `Shift+${n + 1}` : "";
  const lines = label?.lines ?? [item.text];
  return (
    <button
      type="button"
      className={"quick-cell " + (item.kind === "emote" ? "is-emote" : "is-chat")}
      data-id={item.id}
      aria-label={item.label}
      title={key ? t("quick.key", { label: item.label, key }) : item.label}
      disabled={disabled}
      onClick={() => onSend(item.id)}
    >
      {item.kind === "emote" ? <span className="quick-glyph"><EmoteFace id={item.id} text={item.text} /></span> : (
        <span className="quick-text" style={font ? { fontSize: font } : undefined} data-short={label?.shortened || undefined} data-cut={label?.truncated || undefined} data-lines={lines.length}>
          {lines.map((l, i) => <span key={i} className="quick-line">{l}</span>)}
        </span>
      )}
    </button>
  );
}

/** Width (px) of an element, kept up to date (0 until measured). */
function useWidth(root: RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => setW(el.getBoundingClientRect().width);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [root]);
  return w;
}

/** Content width (px) of the first cell inside `root`, kept up to date while the layout changes (rotation, popup opening). */
function useCellInner(root: RefObject<HTMLElement | null>, selector: string, on: boolean): number {
  const [inner, setInner] = useState(0);
  useLayoutEffect(() => {
    const el = root.current;
    if (!on || !el) return;
    const measure = () => {
      const cell = el.querySelector<HTMLElement>(selector);
      if (!cell) return;
      const cs = getComputedStyle(cell);
      const w = cell.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      setInner((old) => (Math.abs(old - w) < 0.5 ? old : w));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [root, selector, on]);
  return inner;
}

export function SocialDock({ chat, look = GUEST_LOOK, online, transport, names = {}, me, resolve = socialItem }: {
  chat: TableChat; look?: PublicLook; online: boolean; transport: (id: string) => boolean;
  names?: Record<string, string>; me?: string; /** Preview page only: resolves fixture ids. The game always uses the live catalog. */ resolve?: ResolveItem;
}) {
  const [open, setOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  const box = useRef<HTMLDivElement | null>(null);
  const [popupPos, setPopupPos] = useState<CSSProperties | undefined>(undefined);
  const { shortcuts } = useSettings();
  const waiting = chat.waitUntil > now;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [waiting]);
  useEffect(() => setNow(Date.now()), [chat.waitUntil]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  // The popup is placed from the bar's own rectangle (position: fixed), so it can open upward over the board even when
  // the bar sits inside the board (whose overflow is clipped) and never moves or resizes the game.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      if (r) setPopupPos({ left: r.left, width: r.width, bottom: Math.max(8, innerHeight - r.top + 6) });
    };
    place();
    addEventListener("resize", place);
    addEventListener("scroll", place, true);
    return () => {
      removeEventListener("resize", place);
      removeEventListener("scroll", place, true);
    };
  }, [open]);
  const all = quickItems(look, resolve);
  const shortScreen = useSyncExternalStore(watchCompact, isCompact, () => false);
  const dockW = useWidth(box);
  const compact = shortScreen || (dockW > 0 && dockW < QUICK_NARROW_MAX);
  const split = quickSplit(all, compact ? QUICK_COMPACT : QUICK_DEFAULT);
  const quick = split.quick;
  // SOCIAL-INVENTORY-2: in "더보기" the favorites (inventory stars, this device) come first; the bar keeps the saved order
  const favIds = open ? new Set(loadFavorites(accountOf(session()))) : null;
  const more = favIds && favIds.size ? favoritesFirst(split.more, favIds) : split.more;
  const barRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const barInner = useCellInner(barRef, ".quick-cell", true);
  const popInner = useCellInner(gridRef, ".quick-cell", open);
  // one font size per row; the popup's wider cells get their own
  const lay = (items: SocialItem[], inner: number) => {
    const chats = items.filter((i) => i.kind === "chat");
    const { font, labels } = layoutLabels(chats.map((c) => c.text), inner, chats.map((c) => quickShort[c.id]));
    return { font: inner > 0 ? font : undefined, byId: new Map(chats.map((c, i) => [c.id, labels[i]])) };
  };
  const barLay = lay(quick, barInner);
  const popLay = lay(more, popInner);
  const fire = (id: string, closeAfter = false) => {
    if (chat.send(id, transport)) {
      // SOCIAL-ANALYTICS-1: one aggregate counter per send (item id + where it was tapped); nothing while statistics are off
      count(statKey("social.send", id, closeAfter ? "more" : "bar", who()));
      if (closeAfter) setOpen(false);
    }
  };
  const disabled = !online;
  const quickRef = useRef(all);
  quickRef.current = all;
  // PC: Shift+1…Shift+6 send the quick slots (no clash with the game keys: 1–5 hold dice, plain digits only).
  useShortcutLayer((e) => {
    const n = quickKeyIndex(e);
    if (n === null) return false;
    const item = quickRef.current.slice(0, QUICK_KEY_COUNT)[n];
    if (item && !e.repeat) fire(item.id);
    return true;
  }, online && shortcuts);
  const state = !online ? t("quick.offline") : waiting ? t("quick.waiting", { s: Math.ceil((chat.waitUntil - now) / 1000) }) : "";
  const notice = chat.feedback?.text ?? state;
  return (
    <div className="quick-dock" ref={box} data-open={open || undefined} data-compact={compact || undefined}>
      <div className="quick-bar" role="group" aria-label={t("quick.bar")} ref={barRef}>
        {quick.map((i, n) => <QuickCell key={i.id} item={i} n={n} disabled={disabled} onSend={fire} label={barLay.byId.get(i.id)} font={barLay.font} />)}
        <button type="button" className="quick-more" aria-expanded={open} aria-haspopup="dialog" aria-label={t("quick.more")} title={more.length ? t("quick.moreCount", { n: more.length }) : undefined} disabled={disabled} onClick={() => setOpen((v) => !v)}>
          <MoreHorizontal size={16} aria-hidden="true" />
          <span>{t("quick.more")}</span>
          {more.length > 0 && <b className="quick-more-count" aria-hidden="true">{more.length}</b>}
        </button>
      </div>
      {notice ? <p className={"quick-state" + (chat.feedback?.tone === "error" ? " error" : "")} role="status">{notice}</p>
        : chat.hideOthers ? <p className="quick-state" role="status"><span className="feed-hidden"><EyeOff size={13} aria-hidden="true" /> {t("quick.hiddenOn")}</span></p> : null}
      {open && (
        <div className="quick-popup" role="dialog" aria-label={t("quick.moreTitle")} style={popupPos}>
          <div className="quick-popup-head">
            <strong>{t("quick.moreTitle")}</strong>
            <button type="button" className="icon-button" aria-label="닫기" onClick={() => setOpen(false)}>
              <X size={16} />
            </button>
          </div>
          {more.length > 0 ? (
            <div className="quick-popup-grid" ref={gridRef}>
              {more.map((i) => <QuickCell key={i.id} item={i} disabled={disabled} onSend={(id) => fire(id, true)} label={popLay.byId.get(i.id)} font={popLay.font} />)}
            </div>
          ) : <p className="quick-popup-empty">{t("quick.moreEmpty")}</p>}
          <div className="quick-popup-foot">
            <button type="button" className="text-button" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}>{t("quick.history")}</button>
            <label className="social-hide">
              <input type="checkbox" checked={chat.hideOthers} onChange={(e) => chat.setHideOthers(e.target.checked)} />
              {t("quick.hide")}
            </label>
          </div>
          {historyOpen && <ol className="chat-history" aria-label={t("quick.history")}>
            {chat.history.filter((entry) => !chat.hideOthers || entry.from === me).map((entry) => <li key={entry.key}>
              <strong>{entry.from === me ? "나" : names[entry.from]}</strong> {(() => { const r = resolve(entry.id); return r?.kind === "emote" ? <EmoteFace id={r.id} text={r.text} /> : r?.text; })()}
            </li>)}
          </ol>}
        </div>
      )}
    </div>
  );
}


/**
 * SOCIAL-UX-3: where the quick bar lives. On the phone portrait table ("점수판 함께", 1:1 online) the bar sits INSIDE the
 * board, between the dice tray and the roll button (`.quick-slot`, shown by CSS only there), so it is on the first screen on
 * every phone height. Everywhere else it is its own row under the board. CSS decides (the slot's computed display), this hook
 * only follows it, so a rotation or the 세로 화면 배치 setting moves the bar without touching the match.
 */
export function useQuickSlot(): { ref: (el: HTMLElement | null) => void; inBoard: boolean; portal: (dock: ReactNode) => ReactNode } {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [inBoard, setInBoard] = useState(false);
  useLayoutEffect(() => {
    if (!el) { setInBoard(false); return; }
    const check = () => setInBoard(getComputedStyle(el).display !== "none");
    check();
    addEventListener("resize", check);
    addEventListener("orientationchange", check);
    const mo = new MutationObserver(check);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-portrait-layout"] });
    return () => {
      removeEventListener("resize", check);
      removeEventListener("orientationchange", check);
      mo.disconnect();
    };
  }, [el]);
  return { ref: setEl, inBoard: inBoard && !!el, portal: (dock) => (inBoard && el ? createPortal(<div className="table-chat quick-in-board">{dock}</div>, el) : null) };
}
