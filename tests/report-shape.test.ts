import { describe, expect, it } from "vitest";
import { buildReport, filterAudience, SECTIONS, type ReportInput } from "../worker/src/admin/report";
import { compactReport, selectView } from "../src/admin/report/shape";
import { toMarkdown, type ReportJson } from "../src/admin/report/format";

/** AUDIENCE-1 / REPORT-EXPORT: audience filter, the behavior section, summary/changes views and the compact form. */
const R = (day: string, key: string, n: number) => ({ day, key, n });
const rows = [
  R("2026-12-02", "visit|member|new|0|phone|ko", 30), R("2026-12-02", "visit|guest|new|0|phone|ko", 80), R("2026-12-02", "visit|guest|return|1|phone|ko", 40),
  R("2026-12-02", "visit|member|return|7-13|phone|ko", 20), R("2026-12-02", "game.start|solo|2|-|guest", 90), R("2026-12-02", "game.finish|solo|2|-|win|guest", 54),
  R("2026-12-02", "game.start|solo|2|-|member", 40), R("2026-12-02", "game.finish|solo|2|-|win|member", 36), R("2026-12-02", "game.abandon|solo|2|-|guest", 20),
  R("2026-12-02", "feature|tutorial.start|guest", 60), R("2026-12-02", "feature|tutorial.finish|guest", 30), R("2026-12-02", "perf|lcp|good", 70), R("2026-12-02", "perf|lcp|poor", 30),
  R("2026-11-29", "visit|guest|new|0|phone|ko", 50), R("2026-11-29", "game.start|solo|2|-|guest", 60), R("2026-11-29", "game.finish|solo|2|-|win|guest", 20),
];
const input = (o: Partial<ReportInput> = {}): ReportInput => ({
  now: Date.parse("2026-12-03T10:00:00Z"), sections: [...SECTIONS], compare: true,
  range: { from: "2026-12-01", to: "2026-12-03", days: 3 }, prev: { from: "2026-11-28", to: "2026-11-30" },
  hub: [{ day: "2026-12-02", basis: "kst", "finished.random.completed": 30, "econ.coins": 900, "guest.econ.coins": 120, "guest.econ.gems": 0, "guest.merge": 7 }],
  hubPrev: [{ day: "2026-11-30", basis: "kst", "finished.random.completed": 10, "guest.econ.coins": 100, "guest.merge": 7 }], hourlySince: "2026-11-30",
  act: [{ day: "2026-12-02", dau: 25, wau: 25, mau: 25, signups: 2, deleted: 0, returns: {} }], actPrev: [], indexed: 40, actSince: "2026-11-30", ledger: null, ledgerPrev: null,
  play: { status: "ok", rows }, usage: null, ...o,
});
const find = (r: { metrics: { id: string }[] }, id: string) => r.metrics.find((m) => m.id === id) as never as { value: number | null; status: string; previous?: number | null };

describe("audience", () => {
  it("filterAudience keeps metrics without a member/guest dimension", () => {
    const g = filterAudience(rows, "guest");
    expect(g.some((r) => r.key.startsWith("perf|"))).toBe(true);
    expect(g.some((r) => r.key.includes("|member"))).toBe(false);
    expect(filterAudience(rows, "all")).toBe(rows);
  });
  it("splits the behavior metrics by audience and keeps guest-wallet counters as server counters", () => {
    const all = buildReport(input()), guest = buildReport(input({ audience: "guest" })), member = buildReport(input({ audience: "member" }));
    expect(find(all, "behavior.game.completion").value).toBeCloseTo(90 / 130, 3);
    expect(find(guest, "behavior.game.completion").value).toBeCloseTo(0.6, 3);
    expect(find(member, "behavior.game.completion").value).toBeCloseTo(0.9, 3);
    expect(find(guest, "behavior.tutorial.completion").value).toBeCloseTo(0.5, 3);
    expect(find(guest, "behavior.guest.merges")).toMatchObject({ value: 7, status: "measured" });
    expect(find(guest, "behavior.perf.poor").value).toBeCloseTo(0.3, 3);
  });
  it("for guests drops member-account server metrics and the series", () => {
    const g = buildReport(input({ audience: "guest" }));
    expect(g.metrics.some((m) => m.id === "users.dau.avg" || m.id.startsWith("economy.coins"))).toBe(false);
    expect(Object.keys(g.series)).toEqual([]);
    expect(g.audience.selected).toBe("guest");
    expect(buildReport(input()).metrics.some((m) => m.id === "users.dau.avg")).toBe(true);
  });
  it("shows PLAY_STATS-off behavior metrics as disabled, never 0", () => {
    const off = buildReport(input({ play: { status: "off", rows: [] } }));
    expect(find(off, "behavior.tutorial.completion")).toMatchObject({ value: null, status: "disabled" });
  });
  it("hides small return-age cells", () => {
    const r = buildReport(input({ play: { status: "ok", rows: [R("2026-12-02", "visit|member|return|7-13|phone|ko", 3), ...rows.slice(0, 2)] } }));
    expect(find(r, "behavior.return.age.7-13").status).toBe("suppressed");
  });
});

describe("views and compact form", () => {
  const full = buildReport(input()) as unknown as ReportJson;
  it("summary drops grouped breakdowns and series; changes keeps only moved metrics", () => {
    const s = selectView(full, "summary");
    expect(s.metrics.every((m) => !m.group)).toBe(true);
    expect(s.series).toEqual({});
    const c = selectView(full, "changes");
    expect(c.metrics.length).toBeGreaterThan(0);
    expect(c.metrics.length).toBeLessThan(full.metrics.length);
    expect(c.metrics.every((m) => m.previous !== undefined)).toBe(true);
    expect(selectView(full, "full")).toBe(full);
  });
  it("compact keeps every value, status and basis and stores texts once", () => {
    const c = compactReport(full);
    expect(c.metrics.map((m) => [m.id, m.value, m.status, m.basis])).toEqual(full.metrics.map((m) => [m.id, m.value, m.status, m.basis]));
    const texts = full.metrics.flatMap((m) => [m.definition, m.note]).filter(Boolean) as string[];
    expect(Object.keys(c.texts).length).toBeLessThan(texts.length);
    for (const m of c.metrics) { if (m.defRef) expect(c.texts[m.defRef]).toBeTruthy(); if (m.noteRef) expect(c.texts[m.noteRef]).toBeTruthy(); }
    expect(Object.keys(c.basisLegend).every((k) => full.metrics.some((m) => m.basis === k))).toBe(true);
  });
  it("is smaller: measured sizes (characters; tokens are about chars/3 for mixed Korean/JSON — an estimate)", () => {
    const size = (v: unknown) => JSON.stringify(v).length;
    const pretty = JSON.stringify(full, null, 2).length, compactFull = size(compactReport(full));
    const summary = size(compactReport(selectView(full, "summary"))), changes = size(compactReport(selectView(full, "changes")));
    console.info(`REPORT-SIZES pretty-full=${pretty} compact-full=${compactFull} compact-summary=${summary} compact-changes=${changes}`);
    expect(compactFull).toBeLessThan(pretty * 0.7);
    expect(summary).toBeLessThan(compactFull);
    expect(changes).toBeLessThan(compactFull);
  });
  it("markdown still renders from a summary view", () => {
    expect(toMarkdown(selectView(full, "summary"))).toContain("이용 행동·온보딩");
  });
});
