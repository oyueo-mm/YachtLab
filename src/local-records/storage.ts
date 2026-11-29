import { MAX_LOCAL_MATCH_RECORDS, sanitizeLocalMatchRecord, type LocalMatchRecord } from "./records";
import { soloOwner } from "../solo/storage";

/** Browser storage of local multi-player records (this device). Same owner rule as 1인 플레이 (src/solo/storage.ts). */
const KEY = "yachtlab.local-records.v1";
export const LOCAL_RECORDS_EVENT = "yachtlab-local-records";

/** Every record on this device (all owners). */
export function allLocalMatchRecords(): LocalMatchRecord[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.map((r) => sanitizeLocalMatchRecord(r)).filter((r): r is LocalMatchRecord => !!r) : [];
  } catch {
    return [];
  }
}
/** The records of whoever is using the site now: the account's own, or the guest's (no owner). */
export function localMatchRecords(owner: string | null = soloOwner()): LocalMatchRecord[] {
  return allLocalMatchRecords().filter((r) => (r.owner ?? null) === owner);
}
function write(list: LocalMatchRecord[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.sort((a, b) => b.endedAt - a.endedAt).slice(0, MAX_LOCAL_MATCH_RECORDS)));
  } catch {
    /* storage full or blocked: the game itself still finished */
  }
  window.dispatchEvent(new Event(LOCAL_RECORDS_EVENT));
}
/** Save a finished game (idempotent by record id), tagged with the account signed in now. */
export function saveLocalMatchRecord(record: LocalMatchRecord) {
  const owner = soloOwner();
  const { owner: _ignored, ...rest } = record;
  write([{ ...rest, ...(owner ? { owner } : {}) }, ...allLocalMatchRecords().filter((r) => r.recordId !== record.recordId)]);
}
/** Merge records from the account (same id = same game; never duplicated). */
export function mergeLocalMatchRecords(records: unknown[], owner: string) {
  const map = new Map(allLocalMatchRecords().map((r) => [r.recordId, r]));
  let added = 0;
  for (const raw of records) {
    const clean = sanitizeLocalMatchRecord(raw);
    if (!clean) continue;
    const before = map.get(clean.recordId);
    // a record another account owns on this device is never re-labelled
    if (before && (before.owner ?? null) !== owner && before.owner) continue;
    if (!before) added++;
    map.set(clean.recordId, { ...clean, owner });
  }
  if (added) write([...map.values()]);
  return added;
}
