import { describe, expect, it } from "vitest";
import { handleAdminRoute } from "../worker/src/admin/api";
import { buildReport, MIN_CELL, type ReportInput } from "../worker/src/admin/report";
import { reportToCsv, toMarkdown, type ReportJson } from "../src/admin/report/format";
import { reply, req, world } from "./helpers/admin-fakes";

/** ADMIN-REPORT-1: the aggregate report — status vocabulary (0 ≠ not collected ≠ disabled), small cells, no identifiers. */
const base = (o: Partial<ReportInput> = {}): ReportInput => ({
  now: Date.parse("2026-12-03T10:00:00Z"), sections: ["users", "games", "economy", "gacha", "shop", "growth", "ops"], compare: true,
  range: { from: "2026-12-01", to: "2026-12-03", days: 3 }, prev: { from: "2026-11-28", to: "2026-11-30" },
  hub: [
    { day: "2026-12-01", basis: "kst", "finished.random.completed": 30, "finished.random.forfeit": 2, "duration.random.totalSec": 30 * 600, "queue.join": 40, "shop.draw": 12, "draw.duplicate": 3, "draw.hand.yacht": 2, "draw.hand.full": 4, "econ.coins": 5000, "spend.coins": 2500, "buy.rare": 7, "item.die_a": 3 },
    { day: "2026-12-02", basis: "kst", "finished.random.completed": 0 },
  ],
  hubPrev: [{ day: "2026-11-30", basis: "kst", "finished.random.completed": 10, "finished.random.forfeit": 0 }], hourlySince: "2026-11-30",
  act: [{ day: "2026-12-01", dau: 3, wau: 3, mau: 3, signups: 1, deleted: 0, returns: { "1d": 2, "2-7d": 9 } }, { day: "2026-12-02", dau: 25, wau: 25, mau: 25, signups: 0, deleted: 0, returns: {} }],
  actPrev: [], indexed: 40, actSince: "2026-11-30", ledger: null, ledgerPrev: null, play: { status: "off", rows: [] }, usage: { roomsToday: 3, note: "x" }, ...o,
});
const find = (r: ReturnType<typeof buildReport>, id: string) => r.metrics.find((m) => m.id === id)!;

describe("buildReport", () => {
  it("separates a real zero, a missing counter and a disabled collection", () => {
    const r = buildReport(base());
    expect(find(r, "games.kind.random.forfeit")).toMatchObject({ value: 2, status: "measured" });
    expect(find(r, "games.kind.ai.total")).toMatchObject({ value: 0, status: "zero" });
    expect(find(r, "economy.coins.spent").status).toBe("measured");
    expect(find(r, "users.visits.total")).toMatchObject({ value: null, status: "disabled", basis: "none" });
    expect(find(r, "growth.search")).toMatchObject({ value: null, status: "not_collected" });
    expect(find(r, "users.retention.d7")).toMatchObject({ value: null, status: "not_collected" });
    expect(find(r, "gacha.users").value).toBeNull();
    expect(r.collection.clientReported.status).toBe("off");
  });
  it("hides non-zero breakdown cells under the minimum, keeps zero", () => {
    const r = buildReport(base());
    expect(find(r, "users.return.1d")).toMatchObject({ value: null, status: "suppressed" });
    expect(find(r, "users.return.2-7d")).toMatchObject({ value: 9, status: "measured" });
    expect(find(r, "shop.item.die_a")).toMatchObject({ value: null, status: "suppressed" });
    expect(find(r, "gacha.hand.yacht").status).toBe("suppressed");
    expect(r.series["users.dau"][0]).toMatchObject({ value: null, status: "suppressed" });
    expect(MIN_CELL).toBe(5);
  });
  it("hides the total next to a breakdown that has a hidden cell (no recovery by subtraction)", () => {
    const hub = [{ day: "2026-12-01", basis: "kst", "buy.rare": 3, "buy.common": 40, "shop.draw": 30, "draw.hand.yacht": 30 }];
    const r = buildReport(base({ hub, hubPrev: hub }));
    expect(find(r, "shop.tier.rare").status).toBe("suppressed");
    expect(find(r, "shop.purchases.total")).toMatchObject({ value: null, status: "suppressed" });
    expect(find(r, "shop.purchases.total").previous).toBeUndefined();
    expect(find(r, "shop.tier.common")).toMatchObject({ value: 40 });
    // no hidden cell → the total stays
    const ok = buildReport(base({ hub: [{ day: "2026-12-01", basis: "kst", "buy.rare": 8, "buy.common": 40 }] }));
    expect(find(ok, "shop.purchases.total")).toMatchObject({ value: 48, status: "measured" });
  });
  it("gives no ratio on a tiny denominator and compares with the previous period", () => {
    const r = buildReport(base());
    expect(find(r, "games.kind.random.completionRate")).toMatchObject({ status: "measured", denominator: 32 });
    expect(find(r, "games.kind.random.completionRate").value).toBeCloseTo(30 / 32, 3);
    expect(find(r, "games.kind.random.completed")).toMatchObject({ previous: 10, change: 20 });
    expect(find(r, "gacha.duplicateRate").status).toBe("insufficient");
    expect(buildReport(base({ compare: false })).previousPeriod).toBeNull();
  });
  it("reads client-reported counters only when collection is on, with their own basis", () => {
    const rows = [{ day: "2026-12-02", key: "visit|guest|new|0|phone|ko", n: 30 }, { day: "2026-12-02", key: "utm|geeknews|post", n: 12 }, { day: "2026-12-02", key: "game.start|ai|1|2|member", n: 25 }, { day: "2026-12-02", key: "game.finish|ai|1|2|win|member", n: 20 }];
    const r = buildReport(base({ play: { status: "ok", rows } }));
    expect(find(r, "users.visits.guest")).toMatchObject({ value: 30, basis: "client-reported" });
    expect(find(r, "growth.channel.geeknews.post")).toMatchObject({ value: 12, status: "measured" });
    expect(find(r, "games.ai.2.winRate")).toMatchObject({ status: "measured", basis: "client-reported" });
  });
  it("carries the metadata an AI needs and no identifier fields", () => {
    const r = buildReport(base());
    expect(r).toMatchObject({ schema: "yachtdicelab.admin-report", schemaVersion: 1, timezone: "Asia/Seoul", period: { days: 3 } });
    expect(r.references.definitions).toContain("docs/analytics/GROWTH-ANALYTICS-1.md");
    expect(JSON.stringify(r)).not.toMatch(/u_[A-Za-z0-9_-]{22}|@|"ip"|userId|nickname/);
  });
  it("renders Markdown and CSV without turning a null into 0", () => {
    const r = buildReport(base()) as unknown as ReportJson;
    const md = toMarkdown(r);
    expect(md).toContain("미수집·수집 꺼짐은 0이 아닙니다");
    expect(md).toMatch(/\| 방문 수\(회원\+게스트\) \| 수집 꺼짐 \|/);
    expect(md).toMatch(/\| 종료된 서버 경기\(온라인\) \| 32 \|/);
    const csv = reportToCsv(r).split("\r\n");
    expect(csv[0]).toContain("section,group,id,label,value");
    expect(csv.find((l) => l.includes("users.visits.total"))).toMatch(/,visits,disabled,none,/);
  });
});

describe("GET /api/admin/report", () => {
  const ADMINS = "u_AAAAAAAAAAAAAAAAAAAAAA:owner";
  it("needs an admin session and records the export in the audit log", async () => {
    const w = world({ ADMIN_ACCOUNTS: ADMINS });
    const path = "/api/admin/report?days=7";
    const no = await handleAdminRoute(req(path, null), new URL("https://w.example" + path), w.backends(), reply);
    expect([401, 403, 404]).toContain(no.status);
    const t = (await w.adminLogin(w.account("u_AAAAAAAAAAAAAAAAAAAAAA").session)).token!;
    const ok = await handleAdminRoute(req(path, t), new URL("https://w.example" + path), w.backends(), reply);
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as ReturnType<typeof buildReport>;
    expect(body.schema).toBe("yachtdicelab.admin-report");
    expect(body.collection.clientReported.status).toBe("off");
    expect(JSON.stringify(body)).not.toMatch(/u_AAAAAAAAAAAAAAAAAAAAAA|닉AAA/);
    expect(w.admin.auditLog({ action: "stats.report" }).entries.length).toBe(1);
  });
  it("limits to the chosen sections", async () => {
    const w = world({ ADMIN_ACCOUNTS: ADMINS });
    const t = (await w.adminLogin(w.account("u_AAAAAAAAAAAAAAAAAAAAAA").session)).token!;
    const path = "/api/admin/report?from=2026-11-20&to=2026-11-28&sections=games,bogus&compare=0";
    const r = (await (await handleAdminRoute(req(path, t), new URL("https://w.example" + path), w.backends(), reply)).json()) as ReturnType<typeof buildReport>;
    expect(r.sections).toEqual(["games"]);
    expect(r.metrics.every((m) => m.section === "games")).toBe(true);
    expect(r.previousPeriod).toBeNull();
  });
});

describe("behavior: onboarding and referral payout counters", () => {
  it("reports server payout counters per mission and the inviter payout, zero when none, null-safe without hub data", () => {
    const r = buildReport(base({ sections: ["behavior"], hub: [{ day: "2026-12-01", basis: "kst", "onboarding.mission.tutorial": 6, "referral.inviter.paid": 2 }] }));
    expect(find(r, "behavior.mission.tutorial")).toMatchObject({ value: 6, basis: "server-counter" });
    expect(find(r, "behavior.mission.equip").value).toBe(0);
    expect(find(r, "behavior.referral.paid").value).toBe(2);
    expect(JSON.stringify(r)).not.toMatch(/u_[A-Za-z0-9]{22}/);
  });
});
