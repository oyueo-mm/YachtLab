import { useEffect, useRef, useState } from "react";
import { EyeOff, LoaderCircle, MessageCircle, X } from "lucide-react";
import { socialItem, type SocialItem } from "../social/catalog";
import type { ResolveItem, TableChat } from "../social/table-chat";
import { GUEST_LOOK, type PublicLook } from "../economy/live/catalog";
import { PlayerTag, bubbleCssOf } from "./Looks";
import { useSettings } from "../settings";
import { ChatMessage } from "./ChatMessage";
import { chatMoodOf } from "../chat/chat-mood";

/**
 * Preset chat and emotes (C, 2026-11-25). Root causes of "sent but nobody saw it" that this fixes:
 *  1. The server's anti-spam bucket (burst 3 then; now 5, then one per 2 s, the same item not twice in 1.5 s)
 *     refused about one message in five at a natural tapping pace, while the page closed the panel and
 *     started a 0.7 s cooldown as if it had been sent; the refusal only appeared as a far-away error
 *     line. Now the page runs the very same bucket (`allowSocial`) before sending, shows how long to
 *     wait right on the buttons, and a message counts as sent only when the server echoes it back.
 *  2. A tap while the connection was down silently did nothing. Now it says so.
 *  3. "상대 메시지 숨기기" could be left on without any sign. Now the dock shows that it is on.
 * The limits and the ownership check (equipped items only) are unchanged on the server.
 */
export { ECHO_TIMEOUT_MS, FEED_MAX, FEED_MS, SLOW_ECHO_MS, useTableChat, type FeedEntry, type ResolveItem, type Sent, type TableChat } from "../social/table-chat";

const TIER_ORDER = ["basic", "common", "rare", "epic", "legendary", "mythic"] as const;
export const TIER_NAME: Record<string, string> = { basic: "기본", common: "일반", rare: "고급", epic: "영웅", legendary: "전설", mythic: "신화" };
/** Lines grouped by tier in a fixed order (free first), keeping the equipped order inside a group. */
export function groupByTier<T extends { tier: string }>(items: readonly T[]): [string, T[]][] {
  return TIER_ORDER.map((t) => [t, items.filter((i) => i.tier === t)] as [string, T[]]).filter(([, g]) => g.length > 0);
}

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
 * The send bar under the board: every equipped emote one tap away, preset chat in a sheet. Only
 * equipped items are offered (the server refuses anything else); disabled while offline.
 */
export function SocialDock({ chat, look = GUEST_LOOK, online, transport, names = {}, me, resolve = socialItem }: {
  chat: TableChat; look?: PublicLook; online: boolean; transport: (id: string) => boolean;
  names?: Record<string, string>; me?: string; /** Preview page only: resolves fixture ids. The game always uses the live catalog. */ resolve?: ResolveItem;
}) {
  const [open, setOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  const box = useRef<HTMLDivElement | null>(null);
  const emoteGroup = useRef<HTMLDivElement | null>(null);
  const lineGroup = useRef<HTMLDivElement | null>(null);
  const jump = (el: HTMLElement | null) => el?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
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
  const items = (ids: string[]) => ids.map((id) => resolve(id)).filter((i): i is SocialItem => !!i && !i.retired);
  const emotes = items(look.emotes.map((e) => e.id));
  const lines = items(look.chats);
  const fire = (id: string, closeAfter = false) => {
    if (chat.send(id, transport) && closeAfter) setOpen(false);
  };
  const disabled = !online;
  const state = !online ? "연결 중…" : chat.pending ? "보내는 중…" : waiting ? `${Math.ceil((chat.waitUntil - now) / 1000)}초 뒤 가능` : "";
  return (
    <div className="social-dock" ref={box}>
      <div className="dock-row" role="group" aria-label="이모티콘 보내기">
        {emotes.map((i) => (
          <button key={i.id} type="button" className={"dock-emote" + (chat.pending?.id === i.id ? " sending" : "")} aria-label={i.label} title={i.label} disabled={disabled} onClick={() => fire(i.id)}>
            {chat.pending?.id === i.id ? <LoaderCircle size={16} className="spin" /> : i.text}
          </button>
        ))}
        <button type="button" className="dock-chat" aria-expanded={open} aria-label="채팅·이모티콘" disabled={disabled} onClick={() => setOpen((v) => !v)}>
          <MessageCircle size={17} />
          <span>채팅</span>
        </button>
      </div>
      <p className={"dock-state" + (chat.feedback?.tone === "error" ? " error" : "")} role="status">
        {chat.feedback?.text ?? (state || (chat.hideOthers && <span className="feed-hidden"><EyeOff size={13} /> 다른 사람 메시지 숨김</span>))}
      </p>
      {open && (
        <div className="social-panel dock-sheet" role="dialog" aria-label="채팅·이모티콘">
          <div className="social-panel-head">
            <strong>보내기</strong>
            <button type="button" className="icon-button" aria-label="닫기" onClick={() => setOpen(false)}>
              <X size={16} />
            </button>
          </div>
          {emotes.length > 0 && lines.length > 0 && (
            <div className="dock-jump" role="group" aria-label="바로 가기">
              <button type="button" onClick={() => jump(emoteGroup.current)}>이모티콘 {emotes.length}</button>
              <button type="button" onClick={() => jump(lineGroup.current)}>채팅 {lines.length}</button>
            </div>
          )}
          <div className="social-emotes" role="group" aria-label="이모티콘" ref={emoteGroup}>
            {emotes.map((i) => (
              <button key={i.id} type="button" aria-label={i.label} title={i.label} disabled={disabled} onClick={() => fire(i.id, true)}>
                {i.text}
              </button>
            ))}
          </div>
          <div className="social-lines" role="group" aria-label="프리셋 채팅" ref={lineGroup}>
            {groupByTier(lines).map(([tier, group]) => (
              <section key={tier} className="social-tier" data-tier={tier} aria-label={TIER_NAME[tier] + " 채팅"}>
                {groupByTier(lines).length > 1 && <h4>{TIER_NAME[tier]}</h4>}
                <div className="social-tier-lines">
                  {group.map((i) => (
                    <button key={i.id} type="button" data-tier={i.tier} data-mood={chatMoodOf(i.text)} disabled={disabled} onClick={() => fire(i.id, true)}>
                      {i.text}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
          <p className="dock-sheet-state" role="status">
            {chat.feedback?.text ?? state}
          </p>
          <button type="button" className="text-button" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}>채팅 기록</button>
          {historyOpen && <ol className="chat-history" aria-label="채팅 기록">
            {chat.history.filter((entry) => !chat.hideOthers || entry.from === me).map((entry) => <li key={entry.key}>
              <strong>{entry.from === me ? "나" : names[entry.from]}</strong> {resolve(entry.id)?.text}
            </li>)}
          </ol>}
          <label className="social-hide">
            <input type="checkbox" checked={chat.hideOthers} onChange={(e) => chat.setHideOthers(e.target.checked)} />
            다른 사람 메시지 숨기기
          </label>
        </div>
      )}
    </div>
  );
}
