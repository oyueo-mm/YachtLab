/**
 * DOMAIN-2 (D-694): one-time hand-over of a browser's saved data from one origin to another.
 *
 * localStorage belongs to one origin, so moving the site to a new address would leave a player's guest key, device
 * records and settings behind. The old page encrypts them (AES-GCM, key never sent to any server) and parks the
 * ciphertext here for ten minutes; the new page takes it once. This module only ever sees opaque base64url text:
 * no account, no IP and no plaintext is stored, rows are deleted on first read and swept after the time limit.
 */
export const MOVE_TTL_MS = 10 * 60_000;
/** Largest ciphertext (base64url characters) a client may park. Gzip keeps a full 500-record history far below it. */
export const MOVE_MAX_BLOB = 900_000;
/** Request body limit: the blob plus its JSON wrapper. */
export const MOVE_MAX_BODY = MOVE_MAX_BLOB + 64;
/** Parked rows at one time (a burst of moves cannot fill the object's storage). */
export const MOVE_MAX_ROWS = 100;
export const MOVE_ID = /^[A-Za-z0-9_-]{22}$/;
export const MOVE_BLOB = /^[A-Za-z0-9_-]{40,}$/;

export type MoveSql = { exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] } };

export function migrateMove(sql: MoveSql) {
  sql.exec("CREATE TABLE IF NOT EXISTS move_box (id TEXT PRIMARY KEY, blob TEXT NOT NULL, expires_at INTEGER NOT NULL)");
}

export function sweepMove(sql: MoveSql, now: number) {
  sql.exec("DELETE FROM move_box WHERE expires_at <= ?", now);
}

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Park a ciphertext. Returns its id, or null when the box is full. */
export function saveMove(sql: MoveSql, blob: string, now: number): string | null {
  if (!MOVE_BLOB.test(blob) || blob.length > MOVE_MAX_BLOB) return null;
  sweepMove(sql, now);
  const rows = Number(sql.exec("SELECT COUNT(*) AS n FROM move_box").toArray()[0]?.n ?? 0);
  if (rows >= MOVE_MAX_ROWS) return null;
  const id = randomId();
  sql.exec("INSERT INTO move_box (id, blob, expires_at) VALUES (?, ?, ?)", id, blob, now + MOVE_TTL_MS);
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
