import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM module
import * as h from "../scripts/marketing/harness.mjs";

const data = () => structuredClone(h.loadChannels());

describe("marketing harness", () => {
  it("ships a valid channel registry (codes registered, cost 0, approvals consistent)", () => {
    expect(h.validate(h.loadChannels())).toEqual([]);
  });

  it("refuses paid channels, unregistered codes, unlisted sources and posting without an OWNER reference", () => {
    const d = data();
    d.channels[0].cost = 5;
    d.channels[1].campaign = "c999";
    d.channels[2].source = "mystery";
    const posted = d.channels.find((c: { id: string }) => c.id === "geeknews");
    posted.status = "posted";
    posted.posted_at = "2026-12-20";
    const bad = h.validate(d).join("\n");
    expect(bad).toContain("cost must be 0");
    expect(bad).toContain("c999 is not in CAMPAIGN-REGISTRY");
    expect(bad).toContain("mystery not in the closed list");
    expect(bad).toContain("geeknews: posted needs an approved approval with a ref");
  });

  it("refuses posting into a channel whose rules the OWNER has not confirmed", () => {
    const d = data();
    const c = d.channels.find((x: { id: string }) => x.id === "boardlife");
    c.status = "approved";
    c.approval = { need: "owner-rules+post", state: "approved", ref: "cmsg_x" };
    expect(h.validate(d).join("\n")).toContain("boardlife: channel rules unconfirmed");
  });

  it("builds links from closed vocabularies only", () => {
    const c = h.loadChannels().channels.find((x: { id: string }) => x.id === "youtube-shorts");
    expect(h.link(c)).toBe("https://yachtdicelab.app/?utm_source=youtube&utm_medium=video&utm_campaign=c002&utm_content=k003");
  });

  it("bundles every OWNER action into one table and keeps live channels out of it", () => {
    const md = h.approvals(h.loadChannels());
    expect(md).toContain("GeekNews Show GN");
    expect(md).not.toContain("Dreamboat");
    expect(md.split("\n").filter((l: string) => l.startsWith("| ")).length).toBeGreaterThan(10);
  });

  it("joins campaign inflow to channels, scales by the sampling interval and judges only after 7 days", () => {
    const d = data();
    const g = d.channels.find((c: { id: string }) => c.id === "dreamboat");
    g.posted_at = "2026-12-01";
    const snap = { http: { range: { days: 7 }, campaigns: [
      { key: "dreamboat|referral|c001|k001", count: 2, sampleInterval: 2 },
      { key: "share|referral|c006|k013", count: 40, sampleInterval: 1 },
    ] } };
    const r = h.report(d, snap, { now: Date.parse("2026-12-23") });
    const row = r.channels.find((c: { id: string }) => c.id === "dreamboat");
    expect(row.requests).toBe(4);
    expect(row.verdict).toContain("개선 또는 중단");
    expect(r.unattributed).toBe(40);
    expect(row.firstGameRate).toBeNull();
    const fresh = h.report(d, snap, { now: Date.parse("2026-12-04") }).channels.find((c: { id: string }) => c.id === "dreamboat");
    expect(fresh.verdict).toContain("관찰 중");
  });

  it("computes the first-game rate only from consented rows", () => {
    const d = data();
    const snap = { http: { range: { days: 7 }, campaigns: [{ key: "dreamboat|referral|c001|k001", count: 30, sampleInterval: 1 }] } };
    const stats = [{ key: "utm.cmp|dreamboat|c001|k001", n: 10 }, { key: "acq.first_game|dreamboat|c001", n: 4 }];
    const row = h.report(d, snap, { stats, now: Date.parse("2026-12-30") }).channels.find((c: { id: string }) => c.id === "dreamboat");
    expect(row).toMatchObject({ consentedVisits: 10, firstGames: 4, firstGameRate: 40 });
  });

  it("reports a missing campaign section instead of zeros", () => {
    expect(h.report(h.loadChannels(), { http: {} }).error).toContain("no http.campaigns");
  });
});

// @ts-expect-error plain ESM module
import { gates } from "../scripts/marketing/play-stats-readiness.mjs";

describe("PLAY_STATS readiness", () => {
  it("reads the real gates and never reports activation as ready while the switch is off", () => {
    const g = Object.fromEntries(gates().map((x: { id: string; state: string }) => [x.id, x.state]));
    expect(g["server-switch"]).toBe("off");
    expect(g["opt-in-consent"]).toBe("closed");
    expect(g["consent-age-wording"]).toBe("closed");
    expect(g["legal-release-var"]).toBe("unknown");
  });
  it("flags opt-out mode and a consent card without the age wording", () => {
    const base = { "worker/wrangler.toml": 'PLAY_STATS = "off"', "src/analytics/consent.ts": 'export const STATS_CONSENT_MODE: StatsConsentMode = "opt-out";', "src/i18n/messages.ts": '"stats.consent.body": "합계 숫자"', "src/i18n/en/guide.ts": '"stats.consent.body": "totals"', "docs/operations/policy-approvals.json": "{}", "src/legal/content/a.md": "[[확인 필요: x]]", __legalNames: ["a.md"] };
    const g = Object.fromEntries(gates(base).map((x: { id: string; state: string }) => [x.id, x.state]));
    expect(g).toMatchObject({ "opt-in-consent": "open", "consent-age-wording": "open", "legal-markers": "open", "policy-approval-record": "open" });
  });
});
