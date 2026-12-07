import { t } from "../i18n";
import { allowSocial, newSocialBucket, socialItem, socialRetryMs, type SocialBucket, type SocialItem } from "./catalog";

/**
 * The state machine behind one table's chat (no React, so it can be tested with fake timers).
 * SOCIAL-LATENCY-1 (D-800) — see `useTableChat` in table-chat.ts for the why.
 */
export type Sent = { id: string; key: number };
export type Feedback = { text: string; tone: "info" | "error" } | null;
/** Messages shown under the board (latest first), from the server's `said` relay or the sender's own tap. */
export type FeedEntry = { key: number; from: string; id: string; at: number; /** My own send the server has not echoed yet. */ unconfirmed?: boolean };
export type ResolveItem = (id: unknown) => SocialItem | null;

export const ECHO_TIMEOUT_MS = 4000;
/** After this long without the echo the bar may show "sending" (a slow network); before that nothing blinks. */
export const SLOW_ECHO_MS = 1200;
export const FEED_MS = 4200;
export const FEED_MAX = 2;
const HISTORY_MAX = 20;

export type ChatEnv = {
  now(): number;
  /** The sound of a message shown on the table (own sends play at once, the echo does not repeat it). */
  sound(from: string, id: string, item: SocialItem, mine: boolean): void;
  /** "다른 사람 메시지 숨기기" */
  hideOthers(): boolean;
  later(fn: () => void, ms: number): () => void;
};

export type ChatSnapshot = { feed: FeedEntry[]; history: FeedEntry[]; pending: Sent | null; feedback: Feedback; waitUntil: number };

export class TableChatCore {
  private snap: ChatSnapshot = { feed: [], history: [], pending: null, feedback: null, waitUntil: 0 };
  private listeners = new Set<() => void>();
  private bucket: SocialBucket;
  private seq = 0;
  private noticeId = 0;
  /** My sends the server has not answered yet, oldest first. */
  private outbox: { key: number; id: string; cancel: () => void }[] = [];
  private cancels = new Set<() => void>();
  me: string | null;
  resolve: ResolveItem;

  constructor(private env: ChatEnv, me: string | null, resolve: ResolveItem = socialItem) {
    this.me = me;
    this.resolve = resolve;
    this.bucket = newSocialBucket(env.now());
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  getSnapshot = () => this.snap;
  private set(patch: Partial<ChatSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    for (const l of this.listeners) l();
  }
  private later(fn: () => void, ms: number) {
    const cancel = this.env.later(() => {
      this.cancels.delete(cancel);
      fn();
    }, ms);
    this.cancels.add(cancel);
    return cancel;
  }
  dispose() {
    for (const c of this.cancels) c();
    this.cancels.clear();
  }

  notice(text: string, tone: "info" | "error" = "info") {
    this.set({ feedback: { text, tone } });
    const key = ++this.noticeId;
    // Cleared after a moment unless a newer notice replaced it.
    this.later(() => this.noticeId === key && this.set({ feedback: null }), 2600);
  }

  private show(from: string, id: string, item: SocialItem, mine: boolean, unconfirmed: boolean) {
    const at = this.env.now();
    const key = ++this.seq;
    this.env.sound(from, id, item, mine);
    const entry: FeedEntry = { key, from, id, at, ...(unconfirmed ? { unconfirmed: true } : {}) };
    this.set({ feed: [entry, ...this.snap.feed.filter((e) => e.from !== from)].slice(0, FEED_MAX), history: [entry, ...this.snap.history].slice(0, HISTORY_MAX) });
    this.later(() => this.set({ feed: this.snap.feed.filter((e) => e.key !== key) }), FEED_MS);
    return key;
  }
  private unshow(key: number) {
    this.set({ feed: this.snap.feed.filter((e) => e.key !== key), history: this.snap.history.filter((e) => e.key !== key) });
  }
  private clearPending(key: number) {
    if (this.snap.pending?.key === key) this.set({ pending: null });
  }

  /** A relayed message (`said`): mine confirms my own send; others' respect the hide switch. */
  received = (from: string, id: string) => {
    const item = this.resolve(id);
    if (!item) return;
    const mine = from === this.me;
    if (mine) {
      const at = this.outbox.findIndex((o) => o.id === id);
      if (at >= 0) {
        // The echo of a message already shown: mark it delivered (no second sound, no second bubble).
        const [done] = this.outbox.splice(at, 1);
        done.cancel();
        const confirm = (list: FeedEntry[]) => list.map((e) => (e.key === done.key ? { ...e, unconfirmed: undefined } : e));
        this.set({ feed: confirm(this.snap.feed), history: confirm(this.snap.history), pending: this.snap.pending?.key === done.key ? null : this.snap.pending });
        return;
      }
    } else if (this.env.hideOthers()) return;
    this.show(from, id, item, mine, false);
  };

  /** Take my oldest unanswered send of `id` (else the oldest) back: it was refused or never confirmed. */
  private withdraw(id?: string) {
    const at = Math.max(0, id ? this.outbox.findIndex((o) => o.id === id) : 0);
    const [gone] = this.outbox.splice(at, 1);
    if (!gone) return;
    gone.cancel();
    this.unshow(gone.key);
    this.clearPending(gone.key);
  }

  /** The server refused (rate limit / not equipped): never shown as sent. */
  refused = (code: string, message: string, retryMs?: number, id?: string) => {
    this.withdraw(id);
    if (code === "SOCIAL_RATE_LIMITED") {
      // Re-align the local copy of the bucket with the server's verdict.
      this.bucket = { tokens: 0, at: this.env.now() };
      const wait = Math.max(500, retryMs ?? 2000);
      this.set({ waitUntil: this.env.now() + wait });
      this.notice(t("social.send.tooFast", { n: Math.ceil(wait / 1000) }), "error");
    } else this.notice(message || t("social.send.refused"), "error");
  };

  /** Try to send; returns false (with a visible reason) when it was not sent. Never waits for an earlier send. */
  send = (id: string, transport: (id: string) => boolean) => {
    const now = this.env.now();
    const trial = { ...this.bucket };
    if (!allowSocial(trial, id, now)) {
      const wait = Math.max(300, socialRetryMs(this.bucket, id, now));
      this.set({ waitUntil: now + wait });
      this.notice(t("social.send.wait", { n: Math.ceil(wait / 1000) }));
      return false;
    }
    if (!transport(id)) {
      this.notice(t("social.send.offline"), "error");
      return false;
    }
    this.bucket = trial;
    const item = this.resolve(id);
    // Shown to its sender right away; the echo only confirms it. Without a seat id there is nothing to attribute it to.
    const key = item && this.me ? this.show(this.me, id, item, true, true) : ++this.seq;
    const slow = this.later(() => this.outbox.some((o) => o.key === key) && this.set({ pending: { id, key } }), SLOW_ECHO_MS);
    const lost = this.later(() => {
      const at = this.outbox.findIndex((o) => o.key === key);
      if (at < 0) return;
      this.outbox.splice(at, 1);
      this.unshow(key);
      this.clearPending(key);
      this.notice(t("social.send.lost"), "error");
    }, ECHO_TIMEOUT_MS);
    this.outbox.push({ key, id, cancel: () => { slow(); lost(); } });
    return true;
  };

  /** A new socket starts with a fresh server bucket; sends on the old one are lost. */
  reset = () => {
    const lost = this.outbox.splice(0);
    for (const o of lost) {
      o.cancel();
      this.unshow(o.key);
    }
    this.bucket = newSocialBucket(this.env.now());
    this.set({ pending: null, waitUntil: 0 });
    if (lost.length) this.notice(t("social.send.reconnected"), "error");
  };

  clearFeed = () => this.set({ feed: [], history: [] });
}
