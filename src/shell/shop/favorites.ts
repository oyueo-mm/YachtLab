/**
 * SOCIAL-INVENTORY-2: 즐겨찾기 — DEVICE-LOCAL ONLY (no account sync, no server cost), kept per account id like the
 * loadout presets. A favorite is only a marker: it never changes what is owned or equipped. The inventory lists
 * favorites first, and the in-match 더보기 popup shows favorites before the other equipped items.
 */
const KEY = "yachtlab.favorites.v1:";
export const MAX_FAVORITES = 60;
const GUEST = "guest";

export function loadFavorites(account: string | null): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY + (account ?? GUEST)) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return [...new Set(raw.filter((x): x is string => typeof x === "string" && x.length <= 48))].slice(0, MAX_FAVORITES);
  } catch {
    return [];
  }
}
export function storeFavorites(account: string | null, ids: readonly string[]): boolean {
  try {
    localStorage.setItem(KEY + (account ?? GUEST), JSON.stringify(ids.slice(0, MAX_FAVORITES)));
    return true;
  } catch {
    return false;
  }
}
/** Toggles one id; adding past the cap is refused (returns the list unchanged). */
export function toggleFavorite(ids: readonly string[], id: string): string[] {
  if (ids.includes(id)) return ids.filter((x) => x !== id);
  return ids.length >= MAX_FAVORITES ? [...ids] : [...ids, id];
}
/** Stable partition: favorites first (in `ids` order of appearance in `items`), the rest keep their order. */
export function favoritesFirst<T extends { id: string }>(items: readonly T[], favs: ReadonlySet<string>): T[] {
  return [...items.filter((i) => favs.has(i.id)), ...items.filter((i) => !favs.has(i.id))];
}
