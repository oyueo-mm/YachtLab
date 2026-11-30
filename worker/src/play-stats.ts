import { BATCH_ID, DAY, STAT_LIMITS, dayNumber, kstDay, sanitizeBatch, validKey, type StatMetric } from "../../src/analytics/play-stats-contract";

/**
 * ANALYTICS-2 (D-610~D-619) — the logic of the one global `PlayStats` Durable Object (runtime-free; node:sqlite in tests).
 *
 *  - Stores DAILY COUNTERS only: (KST day, metric key) → n. No row holds an account id, a guest id, a device id, an IP
 *    (raw or hashed), a user agent or a nickname, so there is no per-guest or per-member activity to show anyone (LEGAL-1).
 *  - Every row is CLIENT-REPORTED (`trust` in the summary): never a basis for rankings or currency (D-612).
 *  - Idempotent per batch: the batch id is remembered for BATCH_TTL_MS; a repeated id is answered `duplicate` and not
 *    counted again (the device keeps the same id until the server accepts it, D-615).
 *  - Bounded: at most STAT_LIMITS.serverKeysPerDay distinct keys per day (new junk keys beyond it are dropped, existing
 *    keys still count), and rows older than STAT_LIMITS.serverDays (90) days are deleted by the purge (alarm + lazily on intake).
 */
export interface StatsSql {
  exec<T = Record<string, unknown>>(query: string, ...params: unknown[]): { toArray(): T[] };
  transaction?<T>(fn: () => T): T;
}
export const BATCH_TTL_MS = 3 * 86_400_000;
export const PURGE_EVERY_MS = 86_400_000;
export type IngestResult = { status: "counted" | "duplicate"; keys: number; dropped: number };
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
  constructor(private sql: StatsSql) {}

  init() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS stat_counts (day TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, key))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS stat_batches (id TEXT PRIMARY KEY, at INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS stat_meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL)");
  }

  private tx<T>(fn: () => T): T {
    return this.sql.transaction ? this.sql.transaction(fn) : fn();
  }

  /**
   * One device batch. `country` comes from the server's edge (request.cf.country), never from the body; it is counted
   * once per batch that carries a visit, as `visit.country|XX`, and stored nowhere else.
   */
  ingest(raw: unknown, now: number, country: string | null): IngestResult | null {
    const batch = sanitizeBatch(raw, now);
    if (!batch) return null;
    this.purgeIfDue(now);
    return this.tx(() => {
      if (this.sql.exec("SELECT 1 FROM stat_batches WHERE id = ?", batch.id).toArray().length) return { status: "duplicate" as const, keys: 0, dropped: 0 };
      this.sql.exec("INSERT INTO stat_batches (id, at) VALUES (?, ?)", batch.id, now);
      let keys = 0,
        dropped = 0;
      const add = (day: string, key: string, n: number) => {
        const exists = this.sql.exec("SELECT 1 FROM stat_counts WHERE day = ? AND key = ?", day, key).toArray().length > 0;
        if (!exists) {
          const used = Number(this.sql.exec<{ c: number }>("SELECT COUNT(*) AS c FROM stat_counts WHERE day = ?", day).toArray()[0]?.c ?? 0);
          if (used >= STAT_LIMITS.serverKeysPerDay) {
            dropped++;
            return;
          }
        }
        this.sql.exec("INSERT INTO stat_counts (day, key, n) VALUES (?, ?, ?) ON CONFLICT (day, key) DO UPDATE SET n = n + excluded.n", day, key, n);
        keys++;
      };
      let visitDay: string | null = null;
      for (const [day, counts] of Object.entries(batch.days))
        for (const [key, n] of Object.entries(counts)) {
          add(day, key, n);
          if (key.startsWith("visit|")) visitDay = day;
        }
      const cc = country && /^[A-Z]{2}$/.test(country) && country !== "XX" && country !== "T1" ? country : "--";
      if (visitDay) add(visitDay, "visit.country|" + cc, 1);
      return { status: "counted" as const, keys, dropped };
    });
  }

  /** Daily rows between two KST days (inclusive, at most 92 days), optionally only some metrics. For the admin API (ANALYTICS-1 / ADMIN-6). */
  summary(from: string, to: string, metrics: readonly StatMetric[] | null, now: number): StatsSummary | null {
    if (!DAY.test(from) || !DAY.test(to) || dayNumber(to) < dayNumber(from) || dayNumber(to) - dayNumber(from) > 92) return null;
    const rows = this.sql
      .exec<{ day: string; key: string; n: number }>("SELECT day, key, n FROM stat_counts WHERE day >= ? AND day <= ? ORDER BY day, key", from, to)
      .toArray()
      .filter((r) => !metrics || metrics.includes(r.key.split("|")[0] as StatMetric))
      .map((r) => ({ day: r.day, key: r.key, n: Number(r.n) }));
    return { trust: "client-reported", timezone: "Asia/Seoul", from, to, keptFrom: oldestKept(now), rows };
  }

  /** Deletes day rows older than 90 days and batch ids older than BATCH_TTL_MS. Returns the rows removed. */
  purge(now: number): { days: number; batches: number } {
    return this.tx(() => {
      const keep = oldestKept(now);
      const days = Number(this.sql.exec<{ c: number }>("SELECT COUNT(*) AS c FROM stat_counts WHERE day < ?", keep).toArray()[0]?.c ?? 0);
      this.sql.exec("DELETE FROM stat_counts WHERE day < ?", keep);
      const batches = Number(this.sql.exec<{ c: number }>("SELECT COUNT(*) AS c FROM stat_batches WHERE at < ?", now - BATCH_TTL_MS).toArray()[0]?.c ?? 0);
      this.sql.exec("DELETE FROM stat_batches WHERE at < ?", now - BATCH_TTL_MS);
      this.sql.exec("INSERT INTO stat_meta (k, v) VALUES ('purgedAt', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", now);
      return { days, batches };
    });
  }

  private purgeIfDue(now: number) {
    const last = Number(this.sql.exec<{ v: number }>("SELECT v FROM stat_meta WHERE k = 'purgedAt'").toArray()[0]?.v ?? 0);
    if (now - last >= PURGE_EVERY_MS) this.purge(now);
  }
}

/** First KST day kept: today − 89 (90 days including today). */
export function oldestKept(now: number): string {
  return kstDay(now - (STAT_LIMITS.serverDays - 1) * 86_400_000);
}

export const validStatKey = validKey;
export const validBatchId = (id: unknown) => typeof id === "string" && BATCH_ID.test(id);
