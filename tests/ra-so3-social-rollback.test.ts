import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { SOCIAL_LIMITS, SocialStore, type SocialSql } from "../worker/src/social";

/**
 * RA-SO-3 residual rollback risks of SOC-1 data (unit level; the real-Worker flag-off check is
 * tests/ra-so3-flag-worker.test.ts).
 */
function db() {
  const d = new DatabaseSync(":memory:");
  const sql: SocialSql = {
    exec: (q: string, ...p: unknown[]) => {
      const st = d.prepare(q);
      const rows = /^\s*(SELECT|WITH)/i.test(q) ? (st.all(...(p as never[])) as never[]) : (st.run(...(p as never[])), [] as never[]);
      return { toArray: () => rows };
    },
  };
  const tables = () => (d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map((r) => r.name);
  return { sql, tables };
}
const T0 = Date.UTC(2026, 10, 28, 12);
const peer = { code: "ABCD2345", nickname: "받는이" };

describe("RA-SO-3 · stored presence choice for the per-account path (SOCIAL_V2 off)", () => {
  it("reads the hidden choice without creating SOC-1 tables in accounts that never used them", () => {
    const { sql, tables } = db();
    const s = new SocialStore(sql);
    expect(s.storedHidden()).toBe(false);
    expect(tables()).toEqual([]); // no write to an untouched account
    expect(s.setSettings({ presence: "hidden" }, T0)).toMatchObject({ ok: true, presenceChanged: true });
    expect(new SocialStore(sql).storedHidden()).toBe(true); // a fresh object (after eviction) reads the stored row
    s.setSettings({ presence: "friends" }, T0 + 1);
    expect(new SocialStore(sql).storedHidden()).toBe(false);
  });

  it("the per-account presence answers offline for a hidden member", () => {
    const src = readFileSync(new URL("../worker/src/index.ts", import.meta.url), "utf8");
    const fn = src.slice(src.indexOf("  async presence(viewer?: string) {"), src.indexOf("  async ping() {"));
    expect(fn).toContain("this.socialStore.storedHidden()");
  });
});

describe("RA-SO-3 · sent invites outside the shown window are not kept", () => {
  it("a recipient's nickname left behind (e.g. forget missed during a rollback) goes on the next read", () => {
    const { sql } = db();
    const s = new SocialStore(sql);
    s.recordSent({ id: "inv_" + "a".repeat(16), to: peer, room: "ROOM01", at: T0, expires: T0 + 60_000, kind: "room" }, "u_" + "p".repeat(22));
    expect(s.sent(T0 + 1)).toHaveLength(1);
    expect(s.sent(T0 + SOCIAL_LIMITS.sentShownMs + 1)).toEqual([]);
    expect(sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM soc_sent").toArray()[0].n).toBe(0);
  });
});
