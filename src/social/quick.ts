/**
 * SOCIAL-UX-3 / QUICK-CHAT-1: the unified quick bar's ordering rules. Pure functions, shared by the Worker
 * (loadout validation), the inventory (drag order) and the in-match bar.
 *
 * Model: a player equips a MIXED list of chat lines and emotes. `emotes` / `chats` stay as the per-kind
 * lists (the server's `say` check and the public look read them), and `quick` is the one ordered list of
 * everything equipped. The first N entries are the quick bar (N = QUICK_DEFAULT, fewer on narrow phones),
 * the rest are shown in the "더보기" popup. Equip capacity is the POOL of both purchased slot counts
 * (emote slots + chat slots), so every loadout that was valid before is still valid and every slot bought
 * earlier only ever gains value (D-780).
 */
export const QUICK_DEFAULT = 6;
/** Quick slots on short / landscape phones (one row); the other two go to "더보기". */
export const QUICK_COMPACT = 4;
/** Short phones (≤ 700px tall: one low row, big cells) and landscape phones show 4 slots in one row (the other two go to
 *  "더보기"). The width test is separate (QUICK_NARROW_MAX). */
export const COMPACT_QUERY = "(max-height: 700px) and (max-width: 760px), (max-height: 560px)";
/** Narrow phones (360px and below: a bar under 330px wide) show 4 slots + "더보기"; every wider phone keeps all 6 slots (OWNER: six
 *  slots first). Six cells there are narrow (inner ≈ 42px at 375px): lines use hand-written short forms and a smaller font
 *  (quick-label.ts, i18n/quick-short.ts), the full text stays in the button's name and tooltip. */
export const QUICK_NARROW_MAX = 330;
export const QUICK_KEY_COUNT = 6;

/**
 * No saved order yet (every loadout stored before this change): alternate emote, line, emote, line … so the
 * first six slots offer both kinds, and everything else follows in its old order. Never drops an item.
 */
export function interleaveQuick(emotes: readonly string[], chats: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < Math.max(emotes.length, chats.length); i++) {
    if (i < emotes.length) out.push(emotes[i]);
    if (i < chats.length) out.push(chats[i]);
  }
  return out;
}

/**
 * A saved order checked against what is really equipped: unknown / duplicate / no-longer-equipped ids are
 * dropped, equipped items missing from the order (new default items, older saves) are appended in the
 * interleaved order. The result is always a permutation of `emotes ∪ chats`.
 */
export function normalizeQuick(raw: unknown, emotes: readonly string[], chats: readonly string[]): string[] {
  const worn = new Set([...emotes, ...chats]);
  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(raw)) {
    for (const id of raw) {
      if (typeof id === "string" && worn.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  for (const id of interleaveQuick(emotes, chats)) if (!seen.has(id)) {
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** The equipped ids in `order`, split by catalog kind (keeps each list in `order` order). */
export function splitByKind(order: readonly string[], kindOf: (id: string) => "chat" | "emote" | null): { emotes: string[]; chats: string[] } {
  const emotes: string[] = [];
  const chats: string[] = [];
  for (const id of order) {
    const k = kindOf(id);
    if (k === "emote") emotes.push(id);
    else if (k === "chat") chats.push(id);
  }
  return { emotes, chats };
}

/** The quick slots and the "더보기" rest for a bar that fits `count` slots. */
export function quickSplit<T>(order: readonly T[], count: number): { quick: T[]; more: T[] } {
  const n = Math.max(0, Math.floor(count));
  return { quick: order.slice(0, n), more: order.slice(n) };
}

/** `Shift+1 … Shift+6` → quick slot index (layout independent: uses the physical digit key). */
export function quickKeyIndex(e: { code: string; shiftKey: boolean; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean }): number | null {
  if (!e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return null;
  const m = /^Digit([1-6])$/.exec(e.code);
  return m ? Number(m[1]) - 1 : null;
}

/**
 * INVENTORY-SWAP-1: put `inId` into the place of `outId` (slots full: no unequip + re-equip + re-order). Every other
 * slot keeps its position. Returns the order unchanged when `outId` is not in it or `inId` already is.
 */
export function replaceQuick(order: readonly string[], outId: string, inId: string): string[] {
  const at = order.indexOf(outId);
  if (at < 0 || order.includes(inId)) return [...order];
  const next = [...order];
  next[at] = inId;
  return next;
}
