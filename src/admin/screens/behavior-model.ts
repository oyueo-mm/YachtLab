/**
 * CF-ANALYTICS-1 (D-1173): aggregation of the client-reported PLAY_STATS counters for the admin "이용 행동" screen.
 * Pure functions over `{ day, key, n }` rows (keys are `metric|d1|d2…`, see src/analytics/play-stats-contract.ts). Every
 * figure is a sum of counters — there is no per-visitor record, so unique browsers, people and true cohorts cannot be
 * derived and are never shown. A ratio is `null` (not 0) when its denominator is missing.
 */
export type StatRow = { day: string; key: string; n: number };
export type Who = "all" | "member" | "guest";
export type Cat = { label: string; value: number };

const parts = (key: string) => key.split("|");
/** Sum of the rows of `metric` whose dimensions pass `test(dims)`. */
export function sumOf(rows: StatRow[], metric: string, test: (d: string[]) => boolean = () => true): number {
  let s = 0;
  for (const r of rows) { const p = parts(r.key); if (p[0] === metric && test(p.slice(1))) s += r.n; }
  return s;
}
/** Group the rows of `metric` by dimension `at` (after the optional filter), largest first. */
export function groupBy(rows: StatRow[], metric: string, at: number, test: (d: string[]) => boolean = () => true): Cat[] {
  const m = new Map<string, number>();
  for (const r of rows) { const p = parts(r.key); if (p[0] === metric && test(p.slice(1))) m.set(p[1 + at]!, (m.get(p[1 + at]!) ?? 0) + r.n); }
  return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}
export const ordered = (cats: Cat[], order: readonly string[]): Cat[] => order.map((label) => ({ label, value: cats.find((c) => c.label === label)?.value ?? 0 }));
export const share = (n: number, d: number): number | null => (d > 0 ? n / d : null);

/** Which dimension of a metric carries member/guest (-1 = the metric has none, so the filter cannot apply). */
export const WHO_AT: Record<string, number> = { visit: 0, "game.start": 3, "game.finish": 4, "game.abandon": 3, feature: 1, "screen.view": 1, session: 0 };
export const whoFilter = (metric: string, who: Who) => (d: string[]) => who === "all" || WHO_AT[metric] === undefined || d[WHO_AT[metric]!] === who;
export const whoApplies = (metric: string) => WHO_AT[metric] !== undefined;

export function daily(rows: StatRow[], metric: string, test: (d: string[]) => boolean = () => true): { day: string; value: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) { const p = parts(r.key); if (p[0] === metric && test(p.slice(1))) m.set(r.day, (m.get(r.day) ?? 0) + r.n); }
  return [...m].map(([day, value]) => ({ day, value })).sort((a, b) => a.day.localeCompare(b.day));
}

export type Model = ReturnType<typeof buildModel>;
export function buildModel(rows: StatRow[], who: Who) {
  const f = (metric: string) => whoFilter(metric, who);
  const visits = sumOf(rows, "visit", f("visit"));
  const newVisits = sumOf(rows, "visit", (d) => f("visit")(d) && d[1] === "new");
  const sessions = sumOf(rows, "session", f("session"));
  const bounce = sumOf(rows, "session", (d) => f("session")(d) && d[2] === "1");
  const starts = sumOf(rows, "game.start", f("game.start"));
  const finishes = sumOf(rows, "game.finish", f("game.finish"));
  const abandons = sumOf(rows, "game.abandon", f("game.abandon"));
  const tutStart = sumOf(rows, "feature", (d) => d[0] === "tutorial.start" && f("feature")(d));
  const tutFinish = sumOf(rows, "feature", (d) => d[0] === "tutorial.finish" && f("feature")(d));
  const modes = [...new Set(rows.flatMap((r) => { const p = parts(r.key); return p[0] === "game.start" ? [p[1]!] : []; }))].sort();
  const flows = rows.reduce((m, r) => { const p = parts(r.key); if (p[0] === "screen.flow" && p[1] !== p[2]) m.set(`${p[1]} → ${p[2]}`, (m.get(`${p[1]} → ${p[2]}`) ?? 0) + r.n); return m; }, new Map<string, number>());
  const campaigns = (() => {
    const m = new Map<string, { source: string; campaign: string; visitors: number; firstGame: number }>();
    const get = (s: string, c: string) => { const k = `${s}|${c}`; if (!m.has(k)) m.set(k, { source: s, campaign: c, visitors: 0, firstGame: 0 }); return m.get(k)!; };
    for (const r of rows) { const p = parts(r.key); if (p[0] === "utm.cmp") get(p[1]!, p[2]!).visitors += r.n; else if (p[0] === "acq.first_game") get(p[1]!, p[2]!).firstGame += r.n; }
    return [...m.values()].sort((a, b) => b.visitors - a.visitors);
  })();
  return {
    visits, newVisits, returnVisits: visits - newVisits, sessions, bounce, bounceRate: share(bounce, sessions),
    visitDaily: daily(rows, "visit", f("visit")),
    visitDevice: groupBy(rows, "visit", 3, f("visit")), visitLang: groupBy(rows, "visit", 4, f("visit")),
    returnAge: ordered(groupBy(rows, "visit", 2, (d) => f("visit")(d) && d[1] === "return"), ["1", "2-6", "7-13", "14-29", "30+"]),
    sessionDur: ordered(groupBy(rows, "session", 1, f("session")), ["<30s", "30s-2m", "2-5m", "5-15m", "15-30m", "30m+"]),
    sessionPages: ordered(groupBy(rows, "session", 2, f("session")), ["1", "2-3", "4-7", "8+"]),
    entry: groupBy(rows, "session.entry", 0), exit: groupBy(rows, "session.exit", 0),
    flows: [...flows].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
    screenViews: groupBy(rows, "screen.view", 0, f("screen.view")),
    screenTime: (() => {
      const routes = [...new Set(rows.flatMap((r) => { const p = parts(r.key); return p[0] === "screen.time" ? [p[1]!] : []; }))];
      const order = ["<10s", "10-30s", "30-60s", "1-3m", "3m+"] as const;
      return routes.map((route) => {
        const by = ordered(groupBy(rows, "screen.time", 1, (d) => d[0] === route), order);
        const total = by.reduce((a, c) => a + c.value, 0);
        return { route, total, longShare: share(by[3]!.value + by[4]!.value, total), by };
      }).sort((a, b) => b.total - a.total);
    })(),
    starts, finishes, abandons, completion: share(finishes, starts), abandonRate: share(abandons, starts),
    byMode: modes.map((mode) => {
      const s = sumOf(rows, "game.start", (d) => d[0] === mode && f("game.start")(d));
      const fi = sumOf(rows, "game.finish", (d) => d[0] === mode && f("game.finish")(d));
      const ab = sumOf(rows, "game.abandon", (d) => d[0] === mode && f("game.abandon")(d));
      return { mode, starts: s, finishes: fi, abandons: ab, completion: share(fi, s), abandonRate: share(ab, s) };
    }).sort((a, b) => b.starts - a.starts),
    aiLevels: groupBy(rows, "game.start", 2, (d) => d[2] !== "-" && f("game.start")(d)),
    durations: ordered(groupBy(rows, "game.duration", 1), ["<3m", "3-6m", "6-10m", "10-20m", "20m+"]),
    tutorialSteps: groupBy(rows, "tutorial.step", 0).sort((a, b) => Number(a.label) - Number(b.label)),
    tutStart, tutFinish, tutCompletion: share(tutFinish, tutStart),
    features: groupBy(rows, "feature", 0, f("feature")),
    sources: groupBy(rows, "utm", 0), campaigns,
    firstGameRate: share(sumOf(rows, "acq.first_game"), sumOf(rows, "utm.cmp")),
    vitals: ["lcp", "cls", "ttfb"].map((v) => ({ vital: v, bands: ordered(groupBy(rows, "perf", 1, (d) => d[0] === v), ["good", "ni", "poor"]) })),
    countries: groupBy(rows, "visit.country", 0),
  };
}
