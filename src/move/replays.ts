import { validateMultiReplay } from "../multi-replay";
import { validateReplay } from "../replay";
import { validateReplay13 } from "../rules/replay13";
import type { ReplayRows } from "./transfer";

/**
 * DOMAIN-2: the saved replays (IndexedDB) that go with a move. They are read and written straight from the stores,
 * with the same database names, version and store layout as `replay-storage.ts` / `multi-replay-storage.ts`.
 * Reading does NOT validate (one damaged row must not keep every other replay from moving); writing validates each
 * row with the app's own validators and never replaces a replay the browser already has.
 */
const REPLAYS = "YachtLabReplays";
const MULTI = "YachtLabMultiReplays";
const T13 = "YachtLab13Replays";
const STORE = "replays";

function open(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "metadata.id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("replay store unavailable"));
    request.onblocked = () => reject(new Error("replay store blocked"));
  });
}
const done = <T,>(tx: IDBTransaction, request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(new Error("replay store error"));
  });

async function readAll(name: string): Promise<unknown[]> {
  const db = await open(name);
  try {
    const tx = db.transaction(STORE, "readonly");
    return (await done(tx, tx.objectStore(STORE).getAll())) as unknown[];
  } finally {
    db.close();
  }
}

/** Every saved replay of this browser. Without IndexedDB there is nothing to read; a store that errors throws. */
export async function readReplayRows(): Promise<ReplayRows> {
  if (typeof indexedDB === "undefined") return { replays: [], multi: [], t13: [] };
  return { replays: await readAll(REPLAYS), multi: await readAll(MULTI), t13: await readAll(T13) };
}

async function writeAll(name: string, rows: unknown[], validate: (row: unknown) => { metadata: { id: string } }) {
  const out = { written: 0, same: 0, invalid: 0 };
  if (!rows.length) return out;
  const db = await open(name);
  try {
    for (const row of rows) {
      let valid: { metadata: { id: string } };
      try {
        valid = validate(row);
      } catch {
        out.invalid++;
        continue;
      }
      const have = db.transaction(STORE, "readonly");
      const existing = await done(have, have.objectStore(STORE).get(valid.metadata.id));
      if (existing !== undefined) {
        out.same++;
        continue;
      }
      const put = db.transaction(STORE, "readwrite");
      await done(put, put.objectStore(STORE).put(valid));
      out.written++;
    }
  } finally {
    db.close();
  }
  return out;
}

export async function writeReplayRows(rows: ReplayRows): Promise<{ written: number; same: number; invalid: number }> {
  if (typeof indexedDB === "undefined") return { written: 0, same: 0, invalid: rows.replays.length + rows.multi.length + (rows.t13?.length ?? 0) };
  const a = await writeAll(REPLAYS, rows.replays, validateReplay);
  const b = await writeAll(MULTI, rows.multi, validateMultiReplay);
  const c = await writeAll(T13, rows.t13 ?? [], validateReplay13);
  return { written: a.written + b.written + c.written, same: a.same + b.same + c.same, invalid: a.invalid + b.invalid + c.invalid };
}
