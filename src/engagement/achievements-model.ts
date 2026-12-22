import { t, type MessageKey } from "../i18n";
import { ACHIEVEMENTS, ACHIEVEMENTS_V3, type AchievementDef } from "../economy/live/config";
import { ACHIEVEMENTS_V2, type A2Group, type A2Verify } from "../economy/live/achievements-v2";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * ACHIEVEMENT collection view (D-277). Pure presentation over the existing definitions: achievement ids,
 * counters, thresholds and rewards are read from economy/live/config and never changed here.
 *
 * - A *series* is every visible achievement on the same counter (경기 10 → 100 → 500 → 1000). Hidden symbolic
 *   achievements are never folded into a series, so a locked one never reveals its threshold.
 * - A *single* is any achievement alone on its counter, or a hidden one.
 */
export type Group = AchievementDef["group"] | A2Group;
export const GROUPS: readonly { id: Group; label: string }[] = live(() => ([
  { id: "cumulative", label: tr("누적") },
  { id: "skill", label: tr("실력") },
  { id: "luck", label: tr("행운") },
  { id: "collection", label: tr("수집·장기") },
  { id: "special", label: tr("숨김 도전") },
]));

/** ACHIEVE-2 (D-424) categories of the 140-achievement catalog (GROUPS above are the pre-ACHIEVE-2 groups). */
export const GROUPS_V2: readonly { id: A2Group; label: string }[] = live(() => ([
  { id: "play", label: tr("누적 플레이") },
  { id: "ai", label: tr("AI 도전") },
  { id: "skill", label: tr("전략·실력") },
  { id: "luck", label: tr("주사위·행운") },
  { id: "online", label: tr("온라인·친선") },
  { id: "collection", label: tr("수집·강화") },
  { id: "activity", label: tr("꾸준한 활동") },
  { id: "hidden", label: tr("숨김") },
]));
/** Where each live achievement goes in the ACHIEVE-2 categories (presentation only: ids and groups in config stay). */
export function categoryV2(def: { id: string; group: string; key: string }): A2Group {
  if (def.group === "special") return "hidden";
  if (def.key === "match" || def.key === "win") return "play";
  if (def.key === "streak") return "online";
  if (def.key === "days" || def.key === "dailyQuests") return "activity";
  if (def.key === "items") return "collection";
  if (def.group === "skill") return "skill";
  return "luck"; // yacht / large / full series, l.*, c.yachtfaces
}
export type DefV2 = Omit<AchievementDef, "group"> & { group: Group; verify?: A2Verify };
const DEVICE_LEVELS = live(() => ([tr("매우 쉬움"), tr("쉬움"), tr("보통"), tr("어려움"), tr("매우 어려움")] as const));
/**
 * ACHIEVE-2 device records (D-416): offline AI wins per displayed difficulty, from this device's own records. Shown
 * only; the server never grants or pays for them. Server records (`source: "server"`) are not offline games.
 */
export function deviceCounters(records: readonly { mode: string; source?: string; outcome: string; aiLevel?: string; opponent?: { aiLevel?: string } }[]): Counters {
  const c: Counters = {};
  const levels = new Set<number>();
  for (const r of records) {
    if (r.mode !== "ai" || r.source === "server" || r.outcome !== "win") continue;
    const i = DEVICE_LEVELS.indexOf((r.aiLevel ?? r.opponent?.aiLevel ?? "") as (typeof DEVICE_LEVELS)[number]);
    if (i < 0) continue;
    c[`devWin${i + 1}`] = (c[`devWin${i + 1}`] ?? 0) + 1;
    levels.add(i);
  }
  if (levels.size) c.devWinAll = levels.size;
  return c;
}
/** Device records reached (they have no server id list): every device def whose counter reached its count. */
export function deviceEarned(counters: Counters): string[] {
  return ACHIEVEMENTS_V2.filter((d) => d.verify === "device" && (counters[d.key] ?? 0) >= d.count).map((d) => d.id);
}

const V3_IDS = new Set(ACHIEVEMENTS_V3.map((d) => d.id));
const V2_VERIFY = new Map(ACHIEVEMENTS_V2.map((d) => [d.id, d.verify] as const));
/**
 * All 140 achievements for the collection view: the server's (pre-ACHIEVE-2 ones re-filed into the new categories,
 * ACHIEVE-2 ones with their adopted amounts from config) and the device records, which the server never grants.
 */
export function allDefs(): DefV2[] {
  return [
    ...ACHIEVEMENTS.map((d) => (V2_VERIFY.has(d.id) ? { ...d, verify: V2_VERIFY.get(d.id) } : V3_IDS.has(d.id) ? { ...d, group: d.group as Group } : { ...d, group: categoryV2(d) as Group })),
    ...ACHIEVEMENTS_V2.filter((d) => d.verify === "device").map((d) => ({ id: d.id, group: d.group as Group, label: d.label, key: d.key, count: d.count, gems: 0, coins: 0, expectedMatches: d.expectedMatches, verify: d.verify })),
  ];
}
/** Kept for the ACHIEVE-2 preview tests and links (`?ach2=preview` now shows the same list). */
export const previewDefs = allDefs;

const SERIES_TITLE: Record<string, string> = live(() => ({
  match: tr("경기 완료"),
  win: tr("승리"),
  yacht: tr("요트"),
  large: tr("라지 스트레이트"),
  full: tr("풀 하우스"),
  best: tr("최고 점수"),
  streak: tr("무작위 대전 연승"),
  days: tr("플레이한 날"),
  items: tr("아이템 수집"),
  // ACHIEVE-2
  upperBonus: tr("상단 보너스"),
  t200: tr("200점 이상"),
  noZero: tr("0점 칸 없는 경기"),
  comeback30: tr("역전승"),
  firstRollLarge: tr("첫 굴림 라지 스트레이트"),
  dailyQuests: tr("일일 퀘스트 모두 완료"),
  weeklyAll: tr("주간 퀘스트 모두 완료"),
  offSolo: tr("1인 플레이"),
  offLocal: tr("함께 플레이"),
  offAi: tr("오프라인 AI 대전"),
  aiPlay: tr("서버 AI 대전"),
  aiWin: tr("서버 AI 승리"),
  random: tr("빠른 대전 완료"),
  randomWin: tr("빠른 대전 승리"),
  friend: tr("친구 대전"),
  opponents: tr("만난 회원"),
  tierLegendary: tr("전설 아이템"),
  tierMythic: tr("신화 아이템"),
  lv2: tr("Lv.2 강화"),
  lv3: tr("Lv.3 강화"),
  draws: tr("주사위 뽑기"),
  devWin4: tr("어려움 AI 승리"),
  devWin5: tr("매우 어려움 AI 승리"),
  yacht6: tr("6 요트"),
}));

/** The label of an achievement for screens: the dictionary text of the new ones (English included), else the Korean label. */
export const defLabel = (d: { label: string; labelKey?: string }) => (d.labelKey ? t(d.labelKey as MessageKey) : d.label);

const NEW_SERIES = new Set(["dyDays", "dyS200", "pzSolved", "pzClear", "small", "four", "t180", "t220", "monthlyAll", "monthlySlots"]);
const seriesTitle = (key: string) => (NEW_SERIES.has(key) ? t(`ach.series.${key}` as MessageKey) : SERIES_TITLE[key]);

export type Stage = { def: DefV2; done: boolean };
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
  /** ACHIEVE-2: how the condition is checked ("device" = this device's own record, never rewarded). Live ones: server. */
  verify: A2Verify;
};

export type Counters = Record<string, number>;

const counterValue = (def: DefV2, counters: Counters) => Math.max(0, Math.floor(counters[def.key] ?? 0));

export function buildUnits(earned: Iterable<string>, counters: Counters, defs: readonly DefV2[] = allDefs()): Unit[] {
  const have = new Set(earned);
  // retired achievements (server AI) stay visible once earned and disappear while locked
  defs = defs.filter((d) => !d.retired || have.has(d.id));
  // A series is one counter in one category (best score lives in 전략·실력, ai best in AI 도전).
  const seriesKey = (d: DefV2) => `${d.group}:${d.key}`;
  const bySeries = new Map<string, DefV2[]>();
  for (const d of defs) if (!d.hidden) bySeries.set(seriesKey(d), [...(bySeries.get(seriesKey(d)) ?? []), d]);
  const units: Unit[] = [];
  const placed = new Set<string>();
  for (const d of defs) {
    if (placed.has(d.id)) continue;
    const peers = !d.hidden ? bySeries.get(seriesKey(d)) ?? [d] : [d];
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
      title: series ? seriesTitle(d.key) ?? d.label : defLabel(d),
      iconId: next.def.id,
      stages,
      reached,
      complete,
      locked: !!d.hidden && !complete,
      // A finished stage always reads as full, even if the counter was never stored (older records).
      value: complete ? target : Math.min(target, raw),
      target,
      verify: d.verify ?? "server",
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
export function summarize(earned: Iterable<string>, all: readonly DefV2[] = allDefs()): Summary {
  const have = new Set(earned);
  const defs = all.filter((d) => !d.retired || have.has(d.id));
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

export function groupCounts(units: readonly Unit[], groups: readonly { id: Group }[] = GROUPS_V2): Record<Group | "all", { done: number; total: number }> {
  const out = { all: { done: 0, total: 0 } } as Record<Group | "all", { done: number; total: number }>;
  for (const g of groups) out[g.id] = { done: 0, total: 0 };
  for (const u of units)
    for (const s of u.stages) {
      out[u.group] ??= { done: 0, total: 0 };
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
