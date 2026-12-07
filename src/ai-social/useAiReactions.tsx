import { useCallback, useEffect, useRef, useState } from "react";
import { AI_PERSONALITIES, AiReactor, type AiPersonality, type PublicEvent } from "./reactor";
import { socialItem } from "../social/catalog";
import { ChatMessage } from "../play/ChatMessage";
import { getSettings } from "../settings";

/**
 * AI-SOCIAL-1 prototype wiring for the offline AI game. OFF unless the device flag is set:
 * localStorage "yachtlab.aiReactions" = one of the personality names (e.g. "friendly"), "random", or absent/"off".
 * Display only: the bubble floats over the board corner (no layout change, pointer-events none).
 */
export const AI_REACTIONS_KEY = "yachtlab.aiReactions";
export const SHOW_MS = 2600;

export function readAiReactionFlag(): AiPersonality | "random" | null {
  // The settings switch ("적게"/"보통") picks a random personality; the device key below overrides it for testing.
  const mode = getSettings().aiReactions;
  try {
    const v = globalThis.localStorage?.getItem(AI_REACTIONS_KEY);
    if (v === "random") return "random";
    if ((AI_PERSONALITIES as readonly string[]).includes(v ?? "") && v !== "silent") return v as AiPersonality;
  } catch {
    /* settings decide */
  }
  return mode === "off" ? null : "random";
}

export function useAiReactions(aiSeat: number, enabled = true) {
  const reactor = useRef<AiReactor | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const [shown, setShown] = useState<{ id: string; key: number } | null>(null);
  const keyRef = useRef(0);
  const clear = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    setShown(null);
  }, []);
  const reset = useCallback(() => {
    clear();
    const flag = enabled ? readAiReactionFlag() : null;
    if (!flag) { reactor.current = null; return; }
    const personality = flag === "random" ? (AI_PERSONALITIES.filter((p) => p !== "silent")[Math.floor(Math.random() * 5)] as AiPersonality) : flag;
    // own seed, unrelated to the game seed stream
    reactor.current = new AiReactor({ personality, aiSeat, seed: (Date.now() ^ Math.floor(Math.random() * 2 ** 32)) >>> 0, frequency: getSettings().aiReactions === "few" ? 0.5 : 1 });
  }, [aiSeat, enabled, clear]);
  useEffect(() => { reset(); return clear; }, [reset, clear]);
  const feed = useCallback((ev: PublicEvent | null) => {
    if (!ev || !reactor.current) return;
    const r = reactor.current.observe(ev, Date.now());
    if (!r) return;
    const t = setTimeout(() => {
      timers.current.delete(t);
      const key = ++keyRef.current;
      setShown({ id: r.id, key });
      const off = setTimeout(() => { timers.current.delete(off); setShown((s) => (s?.key === key ? null : s)); }, SHOW_MS);
      timers.current.add(off);
    }, r.delayMs);
    timers.current.add(t);
  }, []);
  const item = shown ? socialItem(shown.id) : null;
  const node = item ? (
    <div className="ai-react-bubble" key={shown!.key} aria-live="polite">
      <ChatMessage item={item} from="AI" effects={!getSettings().reducedEffects} />
    </div>
  ) : null;
  return { feed, reset, node };
}
