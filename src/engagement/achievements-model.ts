import { ACHIEVEMENTS, type AchievementDef } from "../economy/live/config";

/**
 * ACHIEVEMENT collection view (D-277). Pure presentation over the existing definitions: achievement ids,
 * counters, thresholds and rewards are read from economy/live/config and never changed here.
 *
 * - A *series* is every visible achievement on the same counter (경기 10 → 100 → 500 → 1000). Hidden symbolic
 *   achievements are never folded into a series, so a locked one never reveals its threshold.
 * - A *single* is any achievement alone on its counter, or a hidden one.
 */
export type Group = AchievementDef["group"];
export const GROUPS: readonly { id: Group; label: string }[] = [
  { id: "cumulative", label: "누적" },
  { id: "skill", label: "실력" },
  { id: "luck", label: "행운" },
  { id: "collection", label: "수집·장기" },
  { id: "special", label: "숨김 도전" },
];

const SERIES_TITLE: Record<string, string> = {
  match: "경기 완료",
  win: "승리",
  yacht: "요트",
  large: "라지 스트레이트",
  full: "풀 하우스",
  best: "최고 점수",
  streak: "무작위 대전 연승",
  days: "플레이한 날",
  items: "아이템 수집",
};

export type Stage = { def: AchievementDef; done: boolean };
export type Unit = {
  /** Series: `series:<counter>`; single: the achievement id. */
  key: string;
  group: Group;
  series: boolean;
  title: string;
  /** Representative id (icon, tone): the next stage to reach, or the last one when all are done. */
  iconId: string;
  stages: Stage[];
  /** Stages done (0..stages.length). */
  reached: number;
  complete: boolean;
  /** Hidden and not yet earned: shown as "???" with no threshold. */
  locked: boolean;
  /** Progress towards the next stage (or the final one when complete). */
  value: number;
  target: number;
};

export type Counters = Record<string, number>;

const counterValue = (def: AchievementDef, counters: Counters) => Math.max(0, Math.floor(counters[def.key] ?? 0));

export function buildUnits(earned: Iterable<string>, counters: Counters, defs: readonly AchievementDef[] = ACHIEVEMENTS): Unit[] {
  const have = new Set(earned);
  const bySeries = new Map<string, AchievementDef[]>();
  for (const d of defs) if (!d.hidden) bySeries.set(d.key, [...(bySeries.get(d.key) ?? []), d]);
  const units: Unit[] = [];
  const placed = new Set<string>();
  for (const d of defs) {
    if (placed.has(d.id)) continue;
    const peers = !d.hidden ? bySeries.get(d.key) ?? [d] : [d];
    const members = peers.length > 1 ? [...peers].sort((a, b) => a.count - b.count) : [d];
    for (const m of members) placed.add(m.id);
    const stages = members.map((def) => ({ def, done: have.has(def.id) }));
    const reached = stages.filter((s) => s.done).length;
    const complete = reached === stages.length;
    const next = stages.find((s) => !s.done) ?? stages[stages.length - 1];
    const series = members.length > 1;
    const target = next.def.count;
    const raw = counterValue(next.def, counters);
    units.push({
      key: series ? `series:${d.key}` : d.id,
      group: d.group,
      series,
      title: series ? SERIES_TITLE[d.key] ?? d.label : d.label,
      iconId: next.def.id,
      stages,
      reached,
      complete,
      locked: !!d.hidden && !complete,
      // A finished stage always reads as full, even if the counter was never stored (older records).
      value: complete ? target : Math.min(target, raw),
      target,
    });
  }
  return units;
}

export type StatusFilter = "all" | "progress" | "done";
export type Filter = { group: Group | "all"; status: StatusFilter };

export function filterUnits(units: readonly Unit[], f: Filter): Unit[] {
  return units.filter((u) => (f.group === "all" || u.group === f.group) && (f.status === "all" || (f.status === "done" ? u.complete : !u.complete)));
}

/** Nearly reached first among the unfinished, then finished ones; a stable order inside each. */
export function sortUnits(units: readonly Unit[]): Unit[] {
  const ratio = (u: Unit) => (u.locked ? -1 : u.target ? u.value / u.target : 0);
  return units
    .map((u, i) => ({ u, i }))
    .sort((a, b) => Number(a.u.complete) - Number(b.u.complete) || (a.u.complete ? 0 : ratio(b.u) - ratio(a.u)) || a.i - b.i)
    .map((x) => x.u);
}

export type Summary = { earned: number; total: number; percent: number; coins: number; gems: number; titles: number };

/** Earned counts only ids that exist today (an unknown id from an older catalog is ignored). */
export function summarize(earned: Iterable<string>, defs: readonly AchievementDef[] = ACHIEVEMENTS): Summary {
  const have = new Set(earned);
  const got = defs.filter((d) => have.has(d.id));
  const total = defs.length;
  return {
    earned: got.length,
    total,
    percent: total ? Math.floor((100 * got.length) / total) : 0,
    coins: got.reduce((s, d) => s + d.coins, 0),
    gems: got.reduce((s, d) => s + d.gems, 0),
    titles: got.filter((d) => d.item).length,
  };
}

export function groupCounts(units: readonly Unit[]): Record<Group | "all", { done: number; total: number }> {
  const out = { all: { done: 0, total: 0 } } as Record<Group | "all", { done: number; total: number }>;
  for (const g of GROUPS) out[g.id] = { done: 0, total: 0 };
  for (const u of units)
    for (const s of u.stages) {
      out[u.group].total++;
      out.all.total++;
      if (s.done) out[u.group].done++, out.all.done++;
    }
  return out;
}

/**
 * Receipt grants carry only a label (`업적 · <label>`, see rewards.ts `unlockAchievements`). Labels are unique,
 * so the icon of a just-earned achievement is found from the label alone.
 */
export function achievementIdFromGrantLabel(label: string, defs: readonly AchievementDef[] = ACHIEVEMENTS): string | null {
  const name = label.replace(/^업적\s*·\s*/, "");
  return defs.find((d) => d.label === name)?.id ?? null;
}

/* ---------------------------------------------------------- "new" markers (per account) ---------------------------------------------------------- */
const SEEN_PREFIX = "yachtlab.achievements.seen.";
type SeenStore = Pick<Storage, "getItem" | "setItem">;
const storage = (): SeenStore | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

/** The account part of a session (`s1.u_<id>.<sig>`), never the signature; signed-out players share "guest". */
export function seenOwner(session: string | null): string {
  const m = session?.match(/^s1\.(u_[A-Za-z0-9_-]{22})\./);
  return m ? m[1] : "guest";
}

/**
 * Earned achievements this account has not looked at yet on this device. The first visit on a device marks
 * everything already earned as seen (no wall of "NEW" badges for an old account).
 */
export function unseen(owner: string, earned: readonly string[], store: SeenStore | null = storage()): string[] {
  if (!store) return [];
  try {
    const raw = store.getItem(SEEN_PREFIX + owner);
    if (raw === null) return [];
    const seen = new Set(JSON.parse(raw) as unknown[]);
    return earned.filter((id) => !seen.has(id));
  } catch {
    return [];
  }
}

export function markSeen(owner: string, earned: readonly string[], store: SeenStore | null = storage()) {
  try {
    store?.setItem(SEEN_PREFIX + owner, JSON.stringify([...new Set(earned)]));
  } catch {
    /* private mode or full storage: the badge just shows again next time */
  }
}
