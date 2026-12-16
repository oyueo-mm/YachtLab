import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs tool
import * as v from "../scripts/marketing/voc.mjs";

const good = { src: "https://example.com/r", app: "A", platform: "ios", lang: "en", date: "2024-05", rating: 4, sentiment: "pos", kind: "praise", themes: ["ads"], gist: "의역 요약", claim_type: null };

describe("VOC-1 records", () => {
  it("committed records are valid (closed themes, no identity fields)", () => {
    const recs = v.read();
    expect(recs.length).toBeGreaterThan(300);
    expect(v.validate(recs)).toEqual([]);
  });
  it("rejects identity fields, unknown themes and long verbatim text", () => {
    expect(v.validate([{ ...good, username: "x" }]).join()).toMatch(/identity-like/);
    expect(v.validate([{ ...good, themes: ["nope"] }]).join()).toMatch(/closed list/);
    expect(v.validate([{ ...good, gist: "x".repeat(200) }]).join()).toMatch(/gist/);
  });
  it("report states target progress honestly and merge dedupes", () => {
    const r = v.report([good, { ...good, app: "B", themes: ["fairness_rng"], sentiment: "neg" }]);
    expect(r.target.records_pct).toBeLessThan(1);
    expect(r.target.apps_met).toBe(false);
    expect(r.themes.ads.pos).toBe(1);
    expect(r.themes.fairness_rng.neg).toBe(1);
  });
});
