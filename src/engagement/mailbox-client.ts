import { useEffect, useState } from "react";
import { api, session } from "../identity/account-client";

/**
 * UI-3 통합 보관함 data (D-380~389). One place that knows where each kind of entry comes from:
 *  - 공지  GET /api/notices (public, shown when the server reports `features.notices`)
 *  - 알림  GET /api/me/mailbox (operator messages, suggestion answers, sanction notices — members)
 *  - 선물  GET /api/me/rewards inbox (the C5 reward inbox: the ONLY place a reward is claimed; D-109)
 * Read state (notices "n:<id>", messages "m:<id>") is member state on the server (POST /api/me/mailbox/read)
 * and, for guests or an older Worker without that route, this browser's copy. Read state never changes
 * whether a reward was claimed: that is the C5 grant row.
 */
export type MailNotice = { id: string; kind: string; title: string; body: string; important: boolean; publishAt: number };
export type MailItem = { id: string; kind: string; title: string; body: string; expiresAt: number | null; at: number; expired?: boolean; revoked?: boolean };
export type MailboxBox = { items: MailItem[]; unclaimed: number; read?: string[] };

const LOCAL_KEY = "yachtlab.mailbox-read.v1";
/** The server keeps 8 KiB request bodies for these routes: 60 ids of at most 82 characters fit. */
const BATCH = 60;

function localRead(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]");
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}
function saveLocalRead(ids: Iterable<string>) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify([...ids].slice(-400)));
  } catch {
    /* private mode: read state lasts for this page only */
  }
}

export const noticeKey = (n: { id: string }) => "n:" + n.id;
export const messageKey = (m: { id: string }) => "m:" + m.id;
const changed = () => window.dispatchEvent(new Event("yachtlab-mailbox"));

/** Mark entries read: this browser at once, then the account (a failure or an old Worker keeps the local copy). */
export async function markRead(server: string | null, ids: string[]) {
  if (!ids.length) return;
  const local = localRead();
  for (const id of ids) local.add(id);
  saveLocalRead(local);
  changed();
  if (!server || !session()) return;
  for (let i = 0; i < ids.length; i += BATCH) {
    await api(server, "/api/me/mailbox/read", { body: { ids: ids.slice(i, i + BATCH) } }).catch(() => undefined);
  }
}

export async function loadNotices(server: string): Promise<MailNotice[]> {
  return api<{ notices: MailNotice[] }>(server, "/api/notices").then((r) => r.notices ?? []).catch(() => []);
}
export async function loadBox(server: string): Promise<MailboxBox | null> {
  if (!session()) return null;
  return api<MailboxBox>(server, "/api/me/mailbox").catch(() => null);
}
/** Server read ids ∪ this browser's. */
export const readSet = (box: MailboxBox | null) => new Set([...(box?.read ?? []), ...localRead()]);

/**
 * Header badge: unclaimed gifts + unread messages + unread notices. Fetched on mount, on route change
 * (`tick`) and after a mailbox action — never on a timer (Workers Free budget).
 */
export function useMailboxBadge(server: string | null, enabled: { notices: boolean; member: boolean }, tick: unknown) {
  const [count, setCount] = useState(0);
  const [bump, setBump] = useState(0);
  useEffect(() => {
    const on = () => setBump((n) => n + 1);
    window.addEventListener("yachtlab-mailbox", on);
    window.addEventListener("yachtlab-economy", on);
    return () => {
      window.removeEventListener("yachtlab-mailbox", on);
      window.removeEventListener("yachtlab-economy", on);
    };
  }, []);
  useEffect(() => {
    if (!server || (!enabled.notices && !enabled.member)) return setCount(0);
    let live = true;
    void Promise.all([enabled.notices ? loadNotices(server) : Promise.resolve([]), enabled.member ? loadBox(server) : Promise.resolve(null)]).then(([notices, box]) => {
      if (!live) return;
      setCount(unreadCount(notices, box));
    });
    return () => { live = false; };
  }, [server, enabled.notices, enabled.member, tick, bump]);
  return count;
}

export function unreadCount(notices: MailNotice[], box: MailboxBox | null) {
  const read = readSet(box);
  const messages = (box?.items ?? []).filter((m) => m.kind !== "reward" && !m.revoked && !read.has(messageKey(m))).length;
  return (box?.unclaimed ?? 0) + messages + notices.filter((n) => !read.has(noticeKey(n))).length;
}
