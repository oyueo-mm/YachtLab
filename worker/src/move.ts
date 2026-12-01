/**
 * DOMAIN-2 (D-694): one-time hand-over of a browser's saved data from one origin to another.
 *
 * localStorage belongs to one origin, so moving the site to a new address would leave a player's guest key, device
 * records and settings behind. The old page encrypts them (AES-GCM, key never sent to any server) and parks the
 * ciphertext here for ten minutes; the new page takes it once. This module only ever sees opaque base64url text:
 * no account and no plaintext is stored. Each row carries only the sender's keyed hash (the value the rate limiter
 * already uses, never the address) so that one sender cannot fill the box; rows are deleted on first read and swept
 * after the time limit.
 */
export const MOVE_TTL_MS = 10 * 60_000;
/** Largest ciphertext (base64url characters) a client may park. Gzip keeps a full 500-record history far below it. */
export const MOVE_MAX_BLOB = 900_000;
/** Request body limit: the blob plus its JSON wrapper. */
export const MOVE_MAX_BODY = MOVE_MAX_BLOB + 64;
/** Parked rows at one time (a burst of moves cannot fill the object's storage). */
export const MOVE_MAX_ROWS = 100;
/** Rows one sender may have parked at once (a few retries; a real move needs one). */
export const MOVE_PER_CLIENT = 5;
export const MOVE_ID = /^[A-Za-z0-9_-]{22}$/;
export const MOVE_BLOB = /^[A-Za-z0-9_-]{40,}$/;

export type MoveSql = { exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] } };

export function migrateMove(sql: MoveSql) {
  sql.exec("CREATE TABLE IF NOT EXISTS move_box (id TEXT PRIMARY KEY, blob TEXT NOT NULL, expires_at INTEGER NOT NULL)");
  const has = sql.exec("SELECT name FROM pragma_table_info('move_box') WHERE name = 'client'").toArray().length > 0;
  if (!has) sql.exec("ALTER TABLE move_box ADD COLUMN client TEXT NOT NULL DEFAULT ''");
}

export function sweepMove(sql: MoveSql, now: number) {
  sql.exec("DELETE FROM move_box WHERE expires_at <= ?", now);
}

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Park a ciphertext for `client` (the sender's keyed hash). Returns its id, or null when this sender already has
 * {@link MOVE_PER_CLIENT} rows parked or the blob is not acceptable. When the whole box is full the oldest row of the
 * sender holding the most rows is dropped to make room, so a flood from a few senders cannot lock everyone else out.
 */
export function saveMove(sql: MoveSql, blob: string, now: number, client = ""): string | null {
  if (!MOVE_BLOB.test(blob) || blob.length > MOVE_MAX_BLOB) return null;
  sweepMove(sql, now);
  const mine = Number(sql.exec("SELECT COUNT(*) AS n FROM move_box WHERE client = ?", client).toArray()[0]?.n ?? 0);
  if (mine >= MOVE_PER_CLIENT) return null;
  const rows = Number(sql.exec("SELECT COUNT(*) AS n FROM move_box").toArray()[0]?.n ?? 0);
  if (rows >= MOVE_MAX_ROWS) {
    const heaviest = sql.exec("SELECT client FROM move_box GROUP BY client ORDER BY COUNT(*) DESC, MIN(expires_at) ASC LIMIT 1").toArray()[0];
    if (!heaviest) return null;
    sql.exec("DELETE FROM move_box WHERE id = (SELECT id FROM move_box WHERE client = ? ORDER BY expires_at ASC LIMIT 1)", String(heaviest.client));
  }
  const id = randomId();
  sql.exec("INSERT INTO move_box (id, blob, expires_at, client) VALUES (?, ?, ?, ?)", id, blob, now + MOVE_TTL_MS, client);
  return id;
}

/** Take a ciphertext exactly once: it is deleted whether or not it was still valid. */
export function takeMove(sql: MoveSql, id: string, now: number): string | null {
  if (!MOVE_ID.test(id)) return null;
  const row = sql.exec("SELECT blob, expires_at FROM move_box WHERE id = ?", id).toArray()[0];
  if (!row) return null;
  sql.exec("DELETE FROM move_box WHERE id = ?", id);
  return Number(row.expires_at) > now ? String(row.blob) : null;
}
