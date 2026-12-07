import { DAY, STAT_LIMITS, dayNumber, kstDay, sanitizeBatch, type StatBatch, type StatMetric } from "../../src/analytics/play-stats-contract";

/**
 * ANALYTICS-2 (D-610~D-619) — the logic of the one global `PlayStats` Durable Object (runtime-free; node:sqlite in tests).
 *
 *  - Stores DAILY COUNTERS only: (KST day, metric key) → n. No row holds an account id, a guest id, a device id, an IP
 *    (raw or hashed), a user agent or a nickname, so there is no per-guest (or per-member) activity to show anyone (LEGAL-1).
 *  - Every row is CLIENT-REPORTED (`trust` in the summary): never a basis for rankings or currency (D-612).
 *  - Workers Free row budget (PR #275 verification M-2, D-619): an accepted batch costs ONE row write (`stat_batches`, which
 *    is also the duplicate check). A fold (alarm, at most every FOLD_DELAY_MS, or before a summary) adds the queued batches
 *    into `stat_counts` with one write per distinct (day, key) touched, plus one cursor write — so the per-request cost
 *    no longer grows with the batch size, and a burst of identical batches costs their keys once.
 *  - Bounded: distinct keys per day (`stat_meta` counter, no COUNT scans), utm keys per day, batches per day, and per
 *    client / service-wide requests per minute (this object's memory: it is the single global object, so the limit is global
 *    while it is awake; no client key is ever stored).
 *  - Day window and fold budget (M-2b): a queued batch counts only days up to 6 days before its intake day (older days are
 *    dropped), and the folds spend at most INTAKE_LIMITS.foldWritesPerDay row writes per KST day, so junk keys across many days
 *    cannot burn the account's free write allowance; the rest waits for the next day.
 *  - Retention: day rows older than STAT_LIMITS.serverDays (90) days and queued batches older than BATCH_TTL_MS are deleted.
 */
export interface StatsSql {
  exec<T = Record<string, unknown>>(query: string, ...params: unknown[]): { toArray(): T[] };
  transaction?<T>(fn: () => T): T;
}
export const BATCH_TTL_MS = 3 * 86_400_000;
export const FOLD_DELAY_MS = 10 * 60_000;
export const PURGE_EVERY_MS = 86_400_000;
export const INTAKE_LIMITS = {
  /** Requests per client key per minute (memory only). */
  perClientMinute: 6,
  /** Requests per minute for the whole service (memory only). */
  perMinute: 600,
  /** Accepted batches per KST day (about 1/5 of the account's free daily row writes at most). */
  batchesPerDay: 20_000,
  /** Distinct utm keys per day (part of serverKeysPerDay). */
  utmKeysPerDay: 300,
  /** Queued batches folded in one pass. */
  foldBatch: 2_000,
  /** A queued batch counts only days within this many days before its intake day (the device queue keeps 14; older days are dropped, M-2b). */
  dayWindow: 6,
  /** Row writes the folds may spend per KST day; the rest waits for the next day (PR #275 M-2b). */
  foldWritesPerDay: 15_000,
} as const;
export type IngestResult = { status: "counted" | "duplicate" | "limited"; keys: number };
export type FoldResult = { batches: number; keys: number; dropped: number };
export type StatsSummary = {
  trust: "client-reported";
  timezone: "Asia/Seoul";
  from: string;
  to: string;
  /** Oldest day still kept (older rows are deleted after 90 days). */
  keptFrom: string;
  rows: { day: string; key: string; n: number }[];
};

export class PlayStatsCore {
  private minute = { at: -1, total: 0, clients: new Map<string, number>() };
  private batchesToday = { day: "", n: -1 };
  constructor(private sql: StatsSql) {}

  init() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS stat_counts (day TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, key))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS stat_batches (id TEXT PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL, country TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS stat_meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL)");
  }

  private tx<T>(fn: () => T): T {
    return this.sql.transaction ? this.sql.transaction(fn) : fn();
  }
  private meta(k: string): number {
    return Number(this.sql.exec<{ v: number }>("SELECT v FROM stat_meta WHERE k = ?", k).toArray()[0]?.v ?? 0);
  }
  private setMeta(k: string, v: number) {
    this.sql.exec("INSERT INTO stat_meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", k, v);
  }

  /** Memory-only request limits (per client key and service-wide), per wall-clock minute. */
  limited(client: string, now: number): boolean {
    const m = Math.floor(now / 60_000);
    if (this.minute.at !== m) this.minute = { at: m, total: 0, clients: new Map() };
    const c = (this.minute.clients.get(client) ?? 0) + 1;
    this.minute.clients.set(client, c);
    this.minute.total++;
    return c > INTAKE_LIMITS.perClientMinute || this.minute.total > INTAKE_LIMITS.perMinute;
  }

  /**
   * One device batch: checked, then queued as ONE row (the batch id is the primary key, so a repeat is a duplicate).
   * `country` comes from the server's edge (request.cf.country), never from the body; the fold counts it once per batch
   * that carries a visit, as `visit.country|XX`, and it is deleted with the queued batch after 3 days.
   */
  ingest(raw: unknown, now: number, country: string | null, client = ""): IngestResult | null {
    const batch = sanitizeBatch(raw, now);
    if (!batch) return null;
    if (this.limited(client, now)) return { status: "limited", keys: 0 };
    const today = kstDay(now);
    if (this.batchesToday.day !== today) this.batchesToday = { day: today, n: this.meta("batches:" + today) };
    if (this.batchesToday.n >= INTAKE_LIMITS.batchesPerDay) return { status: "limited", keys: 0 };
    if (this.sql.exec("SELECT 1 FROM stat_batches WHERE id = ?", batch.id).toArray().length) return { status: "duplicate", keys: 0 };
    const cc = country && /^[A-Z]{2}$/.test(country) && country !== "XX" && country !== "T1" ? country : "--";
    this.sql.exec("INSERT INTO stat_batches (id, at, body, country) VALUES (?, ?, ?, ?)", batch.id, now, JSON.stringify(batch.days), cc);
    this.batchesToday.n++;
    return { status: "counted", keys: Object.values(batch.days).reduce((a, d) => a + Object.keys(d).length, 0) };
  }

  /** True while queued batches wait for a fold. */
  pending(): boolean {
    const cursor = this.meta("foldedRowid");
    return this.sql.exec("SELECT 1 FROM stat_batches WHERE rowid > ? LIMIT 1", cursor).toArray().length > 0;
  }

  /** Adds queued batches into the daily counters (one write per distinct key touched). Call until batches = 0 when draining. */
  fold(now: number): FoldResult {
    return this.tx(() => {
      const cursor = this.meta("foldedRowid");
      const budgetKey = "foldWrites:" + kstDay(now);
      const spent = this.meta(budgetKey);
      if (spent >= INTAKE_LIMITS.foldWritesPerDay) return { batches: 0, keys: 0, dropped: 0 };
      const rows = this.sql
        .exec<{ r: number; body: string; country: string; at: number }>("SELECT rowid AS r, body, country, at FROM stat_batches WHERE rowid > ? ORDER BY rowid LIMIT ?", cursor, INTAKE_LIMITS.foldBatch)
        .toArray();
      if (!rows.length) return { batches: 0, keys: 0, dropped: 0 };
      const sums = new Map<string, Map<string, number>>();
      const add = (day: string, key: string, n: number) => {
        const d = sums.get(day) ?? sums.set(day, new Map()).get(day)!;
        d.set(key, (d.get(key) ?? 0) + n);
      };
      const perDay = new Map<string, number>();
      const keep = oldestKept(now);
      for (const row of rows) {
        let days: StatBatch["days"];
        try {
          days = JSON.parse(row.body) as StatBatch["days"];
        } catch {
          continue;
        }
        let visitDay: string | null = null;
        const oldest = kstDay(Number(row.at) - INTAKE_LIMITS.dayWindow * 86_400_000);
        for (const [day, counts] of Object.entries(days)) {
          if (!DAY.test(day) || day < keep || day < oldest) continue;
          perDay.set(day, (perDay.get(day) ?? 0) + 1);
          for (const [key, n] of Object.entries(counts)) {
            if (!Number.isInteger(n) || n < 1) continue;
            add(day, key, n);
            if (key.startsWith("visit|")) visitDay = day;
          }
        }
        if (visitDay) add(visitDay, "visit.country|" + row.country, 1);
      }
      let keys = 0,
        dropped = 0;
      for (const [day, counts] of sums) {
        let used = this.meta("keys:" + day),
          utm = this.meta("utm:" + day);
        const before = { used, utm };
        for (const [key, n] of counts) {
          // the budget is checked per write, not only before the fold: a flood of new keys cannot overshoot it (M-2b)
          if (spent + keys + 3 >= INTAKE_LIMITS.foldWritesPerDay) {
            dropped++;
            continue;
          }
          const exists = this.sql.exec("SELECT 1 FROM stat_counts WHERE day = ? AND key = ?", day, key).toArray().length > 0;
          if (!exists) {
            // campaign keys (GROWTH-ANALYTICS-2) share the utm budget: their id space (c000–c999 × k000–k999 × sources) must not fill the day's key limit
            const isUtm = /^(?:utm\.cmp|utm|acq\.first_game)\|/.test(key);
            if (used >= STAT_LIMITS.serverKeysPerDay || (isUtm && utm >= INTAKE_LIMITS.utmKeysPerDay)) {
              dropped++;
              continue;
            }
            used++;
            if (isUtm) utm++;
          }
          this.sql.exec("INSERT INTO stat_counts (day, key, n) VALUES (?, ?, ?) ON CONFLICT (day, key) DO UPDATE SET n = n + excluded.n", day, key, n);
          keys++;
        }
        if (used !== before.used) this.setMeta("keys:" + day, used);
        if (utm !== before.utm) this.setMeta("utm:" + day, utm);
      }
      // batches accepted per KST day of intake (the daily intake cap survives a restart of this object)
      const byIntake = new Map<string, number>();
      for (const row of this.sql.exec<{ at: number }>("SELECT at FROM stat_batches WHERE rowid > ? AND rowid <= ?", cursor, rows[rows.length - 1].r).toArray()) {
        const d = kstDay(Number(row.at));
        byIntake.set(d, (byIntake.get(d) ?? 0) + 1);
      }
      for (const [d, n] of byIntake) this.setMeta("batches:" + d, this.meta("batches:" + d) + n);
      this.setMeta("foldedRowid", rows[rows.length - 1].r);
      this.setMeta(budgetKey, spent + keys + 3);
      if (now - this.meta("purgedAt") >= PURGE_EVERY_MS) this.purge(now);
      return { batches: rows.length, keys, dropped };
    });
  }

  /** Daily rows between two KST days (inclusive, at most 92 days), optionally only some metrics. For the admin API (ANALYTICS-1 / ADMIN-6). */
  summary(from: string, to: string, metrics: readonly StatMetric[] | null, now: number): StatsSummary | null {
    if (!DAY.test(from) || !DAY.test(to) || dayNumber(to) < dayNumber(from) || dayNumber(to) - dayNumber(from) > 92) return null;
    while (this.fold(now).batches > 0);
    const rows = this.sql
      .exec<{ day: string; key: string; n: number }>("SELECT day, key, n FROM stat_counts WHERE day >= ? AND day <= ? ORDER BY day, key", from, to)
      .toArray()
      .filter((r) => !metrics || metrics.includes(r.key.split("|")[0] as StatMetric))
      .map((r) => ({ day: r.day, key: r.key, n: Number(r.n) }));
    return { trust: "client-reported", timezone: "Asia/Seoul", from, to, keptFrom: oldestKept(now), rows };
  }

  /** Deletes day rows older than 90 days, their meta counters, and queued batches older than BATCH_TTL_MS (folded first). */
  purge(now: number): { days: number; batches: number } {
    return this.tx(() => {
      const keep = oldestKept(now);
      const cursor = this.meta("foldedRowid");
      const days = Number(this.sql.exec<{ c: number }>("SELECT COUNT(*) AS c FROM stat_counts WHERE day < ?", keep).toArray()[0]?.c ?? 0);
      this.sql.exec("DELETE FROM stat_counts WHERE day < ?", keep);
      this.sql.exec("DELETE FROM stat_meta WHERE (k LIKE 'keys:%' OR k LIKE 'utm:%' OR k LIKE 'batches:%' OR k LIKE 'foldWrites:%') AND substr(k, instr(k, ':') + 1) < ?", keep);
      // Only folded batches are deleted, and never the newest folded one (rowid < cursor): the highest rowid stays in the
      // table so SQLite never hands out a rowid at or below the cursor again (no AUTOINCREMENT table needed).
      const batches = Number(this.sql.exec<{ c: number }>("SELECT COUNT(*) AS c FROM stat_batches WHERE at < ? AND rowid < ?", now - BATCH_TTL_MS, cursor).toArray()[0]?.c ?? 0);
      this.sql.exec("DELETE FROM stat_batches WHERE at < ? AND rowid < ?", now - BATCH_TTL_MS, cursor);
      this.setMeta("purgedAt", now);
      return { days, batches };
    });
  }

  /** True while anything is stored (the alarm keeps running until everything has aged out). */
  hasData(): boolean {
    return this.sql.exec("SELECT 1 FROM stat_counts LIMIT 1").toArray().length > 0 || this.sql.exec("SELECT 1 FROM stat_batches LIMIT 1").toArray().length > 0;
  }
}

/** First KST day kept: today − 89 (90 days including today). */
export function oldestKept(now: number): string {
  return kstDay(now - (STAT_LIMITS.serverDays - 1) * 86_400_000);
}
