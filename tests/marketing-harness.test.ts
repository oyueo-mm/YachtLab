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
    posted.approval = { need: "delegated", state: "pending" };
    const bad = h.validate(d).join("\n");
    expect(bad).toContain("cost must be 0");
    expect(bad).toContain("c999 is not in CAMPAIGN-REGISTRY");
    expect(bad).toContain("mystery not in the closed list");
    expect(bad).toContain("geeknews: posted needs an approved approval with a ref");
  });

  it("delegates posting: the OWNER bundle lists only OWNER-owned steps and drafted channels without one are ready", () => {
    const d = data();
    for (const c of d.channels) if (!["dropped", "measuring", "posted"].includes(c.status)) expect(c.approval.ref).toBe("cmsg_012b5mPN1bhJJ1JNbsYDmRxeTnBT2bs2RErfUKsWivV3Wh");
    const bundle = h.approvals(d);
    expect(bundle).not.toContain("승인 전에는");
    expect(bundle).toContain("OWNER만 할 수 있는 일");
    const q = h.queue(d);
    expect(q.owner.every((c: { owner_steps?: string[] }) => (c.owner_steps ?? []).length > 0)).toBe(true);
    const free = d.channels.find((c: { status: string; owner_steps?: string[] }) => c.status === "drafted");
    if (free) {
      free.owner_steps = [];
      expect(h.queue(d).ready.map((c: { id: string }) => c.id)).toContain(free.id);
    }
  });

  it("refuses posting into a channel whose rules the OWNER has not confirmed", () => {
    const d = data();
    const c = d.channels.find((x: { id: string }) => x.id === "naver-cafe");
    c.status = "approved";
    c.approval = { need: "owner-rules+post", state: "approved", ref: "cmsg_x" };
    expect(h.validate(d).join("\n")).toContain("naver-cafe: channel rules unconfirmed");
  });

  it("builds links from closed vocabularies only", () => {
    const c = h.loadChannels().channels.find((x: { id: string }) => x.id === "youtube-shorts");
    expect(h.link(c)).toBe("https://yachtdicelab.app/?utm_source=youtube&utm_medium=video&utm_campaign=c002&utm_content=k023");
    expect(h.pasteLink(c, "k024")).toBe("https://yachtdicelab.app/go/youtube-shorts/k024/");
    const gn = h.loadChannels().channels.find((x: { id: string }) => x.id === "geeknews");
    expect(h.pasteLink(gn)).toContain("utm_source=geeknews"); // redirects and short links are banned there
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

  it("ranks by ICE without data and re-scores live channels by measured inflow (stop weak, boost strong)", () => {
    const d = data();
    for (const id of ["dreamboat", "slowden"]) d.channels.find((c: { id: string }) => c.id === id).posted_at = "2026-12-01";
    const none = h.prioritize(d, null, { now: Date.parse("2026-12-23") });
    expect(none.basis).toContain("ICE만");
    expect(none.channels.find((c: { id: string }) => c.id === "boardlife")).toBeUndefined();
    const snap = { http: { range: { days: 7 }, campaigns: [{ key: "dreamboat|referral|c001|k001", count: 80, sampleInterval: 1 }, { key: "slowden|referral|c001|k002", count: 1, sampleInterval: 1 }] } };
    const r = h.prioritize(d, snap, { now: Date.parse("2026-12-23") });
    const get = (id: string) => r.channels.find((c: { id: string }) => c.id === id);
    expect(get("dreamboat").score).toBeGreaterThan(get("dreamboat").ice);
    expect(get("slowden").score).toBeLessThan(get("slowden").ice);
    expect(get("slowden").action).toContain("중단");
    expect(r.content[0]).toEqual({ content: "k001", requests: 80 });
  });

  it("reports a missing campaign section instead of zeros", () => {
    expect(h.report(h.loadChannels(), { http: {} }).error).toContain("no http.campaigns or http.goLinks");
  });
});

// @ts-expect-error plain ESM module
import { gates } from "../scripts/marketing/play-stats-readiness.mjs";

describe("PLAY_STATS readiness", () => {
  it("reads the real gates: switch on (D-1478), opt-in and age wording closed, release var unreadable here", () => {
    const g = Object.fromEntries(gates().map((x: { id: string; state: string }) => [x.id, x.state]));
    expect(g["server-switch"]).toBe("on");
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

// @ts-expect-error plain ESM module
import * as go from "../scripts/marketing/build-go-pages.mjs";
// @ts-expect-error plain ESM module
import * as cfs from "../scripts/analytics/cloudflare-analytics.mjs";

describe("short entry pages and their counting", () => {
  it("keeps public/go in sync with the channel registry and only for channels that allow redirects", () => {
    expect(go.diff()).toEqual([]);
    const files = [...go.expected().keys()] as string[];
    expect(files.some((f) => f.startsWith("geeknews/") || f.startsWith("hackernews/") || f.startsWith("boardlife/"))).toBe(false);
    expect(files).toContain("youtube-shorts/k023/index.html");
  });

  it("opens the home with the utm values and no storage, cookie or extra request", () => {
    const c = h.loadChannels().channels.find((x: { id: string }) => x.id === "instagram-reels");
    const html = go.pageHtml(c, "k023");
    expect(html).toContain("../../../?utm_source=instagram&amp;utm_medium=video&amp;utm_campaign=c002&amp;utm_content=k023");
    expect(html).toContain('content="noindex, nofollow"');
    expect(html).not.toMatch(/localStorage|document\.cookie|fetch\(|XMLHttpRequest|sendBeacon|<img|<link/);
    // Every distinct inline <script> adds one CSP hash to the site's _headers line, and Cloudflare rejects a line over 2000 characters
    // (the first /go build made the official-site deploy fail with code 100324). Redirect with the meta refresh only.
    for (const body of go.expected().values()) expect(String(body)).not.toMatch(/<script/i);
  });

  it("opens a language channel in that language and counts its path separately", () => {
    const c = h.loadChannels().channels.find((x: { id: string }) => x.id === "youtube-shorts-en");
    expect(go.pageHtml(c, "k037")).toContain("utm_content=k037&amp;lang=en#quick");
    expect(go.pageHtml(h.loadChannels().channels.find((x: { id: string }) => x.id === "youtube-shorts"), "k037")).not.toContain("&lang=");
    expect(cfs.goLinkKey("/go/youtube-shorts-en/k037/", cfs.registryChannelIds())).toBe("youtube-shorts-en|k037");
  });

  it("keeps only registered channel ids and creative codes from request paths (anyone can request any path)", () => {
    const ids = cfs.registryChannelIds() as Set<string>;
    expect(ids.has("youtube-shorts")).toBe(true);
    expect(cfs.goLinkKey("/go/youtube-shorts/k023/", ids)).toBe("youtube-shorts|k023");
    expect(cfs.goLinkKey("/go/youtube-shorts/k023", ids)).toBe("youtube-shorts|k023");
    expect(cfs.goLinkKey("/go/evil-channel/k023/", ids)).toBeNull();
    expect(cfs.goLinkKey("/go/youtube-shorts/free-text/", ids)).toBeNull();
    expect(cfs.goLinkKey("/go/youtube-shorts/k023/extra", ids)).toBeNull();
  });

  it("counts a channel by the larger of its short-path and utm readings, never their sum", () => {
    const d = data();
    const yt = d.channels.find((c: { id: string }) => c.id === "youtube-shorts");
    yt.status = "posted"; yt.posted_at = "2026-12-20T00:00:00Z";
    const snap = { http: { range: { days: 7 }, goLinks: [{ key: "youtube-shorts|k023", count: 12, sampleInterval: 1 }], campaigns: [{ key: "youtube|video|c002|k023", count: 9, sampleInterval: 1 }] } };
    const row = h.report(d, snap, { now: Date.parse("2026-12-30") }).channels.find((c: { id: string }) => c.id === "youtube-shorts");
    expect(row.requests).toBe(12);
    const onlyUtm = h.report(d, { http: { range: { days: 7 }, campaigns: snap.http.campaigns } }).channels.find((c: { id: string }) => c.id === "youtube-shorts");
    expect(onlyUtm.requests).toBe(9);
  });

  it("keeps requests from before the posting day (tests) out of a channel's result and shows them apart", () => {
    const d = data();
    const yt = d.channels.find((c: { id: string }) => c.id === "youtube-shorts");
    const tt = d.channels.find((c: { id: string }) => c.id === "tiktok");
    yt.status = "posted"; yt.posted_at = "2026-12-20T00:00:00Z";
    const snap = { http: { range: { days: 7 }, goLinks: [{ key: "youtube-shorts|k023", count: 8, sampleInterval: 1 }, { key: "tiktok|k023", count: 3, sampleInterval: 1 }],
      goLinksDaily: [{ key: "2026-12-16|youtube-shorts|k023", count: 3, sampleInterval: 1 }, { key: "2026-12-21|youtube-shorts|k023", count: 5, sampleInterval: 1 }, { key: "2026-12-16|tiktok|k023", count: 3, sampleInterval: 1 }] } };
    const rep = h.report(d, snap, { now: Date.parse("2026-12-22") });
    const a = rep.channels.find((c: { id: string }) => c.id === yt.id), b = rep.channels.find((c: { id: string }) => c.id === tt.id);
    expect([a.requests, a.testRequests]).toEqual([5, 3]);
    expect([b.requests, b.testRequests]).toEqual([0, 3]);
  });
});
