import { validateReplay13, type Replay13 } from "./replay13";

/** 13칸 기보 전용 저장소(12칸 `YachtLabMultiReplays`와 분리). 이름·버전·저장소 정의는 `move/replays.ts`(기기 이사)와 같아야 한다. */
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("YachtLab13Replays", 1);
    request.onupgradeneeded = () => { request.result.createObjectStore("replays", { keyPath: "metadata.id" }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(Error("replay13: store unavailable"));
    request.onblocked = () => reject(Error("replay13: store blocked"));
  });
}
async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("replays", mode);
      const req = run(tx.objectStore("replays"));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(Error("replay13: store error"));
      tx.onabort = tx.onerror;
    });
  } finally { db.close(); }
}
export const saveReplay13 = async (replay: Replay13) => void (await transaction("readwrite", (s) => s.put(validateReplay13(replay))));
export const deleteReplay13 = async (id: string) => void (await transaction("readwrite", (s) => s.delete(id)));
export async function listReplays13(): Promise<Replay13[]> {
  const rows = (await transaction("readonly", (s) => s.getAll())) as unknown[];
  const ok: Replay13[] = [];
  for (const row of rows) { try { ok.push(validateReplay13(row)); } catch { /* skip a damaged record */ } }
  return ok.sort((a, b) => b.metadata.createdAt.localeCompare(a.metadata.createdAt));
}
