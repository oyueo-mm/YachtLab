/**
 * ADMIN-4 operator preferences (D-494): theme, time zone, sidebar state, favorites, per-page filters.
 * Only non-sensitive UI conveniences go to localStorage; anything naming a member (recently viewed users) stays in
 * sessionStorage and leaves with the tab. Every access is wrapped: a blocked storage just means defaults.
 */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Zone } from "./format";

export type Theme = "system" | "light" | "dark";
export type Prefs = {
  theme: Theme;
  zone: Zone;
  collapsed: boolean;
  closedGroups: string[];
  favorites: string[];
  filters: Record<string, unknown>;
};
const KEY = "yachtlab.admin.prefs.v1";
const DEFAULTS: Prefs = { theme: "system", zone: "kst", collapsed: false, closedGroups: [], favorites: [], filters: {} };

export function loadPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Prefs> | null;
    if (!raw || typeof raw !== "object") return { ...DEFAULTS };
    return {
      theme: raw.theme === "light" || raw.theme === "dark" ? raw.theme : "system",
      zone: raw.zone === "utc" ? "utc" : "kst",
      collapsed: raw.collapsed === true,
      closedGroups: Array.isArray(raw.closedGroups) ? raw.closedGroups.filter((x) => typeof x === "string").slice(0, 20) : [],
      favorites: Array.isArray(raw.favorites) ? raw.favorites.filter((x) => typeof x === "string").slice(0, 20) : [],
      filters: raw.filters && typeof raw.filters === "object" ? raw.filters : {},
    };
  } catch {
    return { ...DEFAULTS };
  }
}
function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage blocked: preferences last for this page only */
  }
}
export function applyTheme(theme: Theme) {
  const el = document.documentElement;
  if (theme === "system") delete el.dataset.theme;
  else el.dataset.theme = theme;
}

export type PrefsApi = Prefs & { set(patch: Partial<Prefs>): void; setFilter(id: string, value: unknown): void };
export const PrefsContext = createContext<PrefsApi>({ ...DEFAULTS, set: () => undefined, setFilter: () => undefined });
export function usePrefsState(): PrefsApi {
  const [p, setP] = useState<Prefs>(loadPrefs);
  useEffect(() => applyTheme(p.theme), [p.theme]);
  const set = useCallback((patch: Partial<Prefs>) => setP((cur) => { const next = { ...cur, ...patch }; savePrefs(next); return next; }), []);
  const setFilter = useCallback((id: string, value: unknown) => setP((cur) => { const next = { ...cur, filters: { ...cur.filters, [id]: value } }; savePrefs(next); return next; }), []);
  return { ...p, set, setFilter };
}
export const usePrefs = () => useContext(PrefsContext);
/** The operator's display zone for instants (KST default). */
export const useZone = () => useContext(PrefsContext).zone;

/** A page filter that survives navigation and reloads (non-sensitive values only: periods, tabs, sort keys). */
export function useSavedFilter<T>(id: string, initial: T): [T, (v: T) => void] {
  const prefs = usePrefs();
  const saved = prefs.filters[id] as T | undefined;
  const [v, setV] = useState<T>(saved !== undefined && typeof saved === typeof initial ? saved : initial);
  const { setFilter } = prefs;
  const set = useCallback((next: T) => { setV(next); setFilter(id, next); }, [id, setFilter]);
  return [v, set];
}

const RECENT = "yachtlab.admin.recent.v1";
export type Recent = { kind: "user"; id: string; label: string; at: number };
export function recentItems(): Recent[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(RECENT) ?? "[]");
    return Array.isArray(v) ? (v as Recent[]).filter((r) => r && typeof r.id === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
}
export function pushRecent(r: Omit<Recent, "at">) {
  try {
    const list = [{ ...r, at: Date.now() }, ...recentItems().filter((x) => !(x.kind === r.kind && x.id === r.id))].slice(0, 8);
    sessionStorage.setItem(RECENT, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}
