import { describe, expect, it } from "vitest";
import { needsConsentPrompt, statsOptedOut, statsSwitchOn, STATS_CONSENT_MODE } from "../src/analytics/consent";
import { defaultSettings } from "../src/settings";

describe("이용 통계 동의 방식", () => {
  it("현재는 opt-in(기본 꺼짐)이고 동의 전에는 수집 0", () => {
    expect(STATS_CONSENT_MODE).toBe("opt-in");
    expect(defaultSettings.usageStats).toBe(false);
    expect(needsConsentPrompt()).toBe(true);
    expect(statsOptedOut(true, undefined, null)).toBe(true); // an old saved "on" does not count before agreeing
    expect(statsOptedOut(true, "opt-out", null)).toBe(false);
    expect(statsOptedOut(false, "opt-out", null)).toBe(true);
  });
  it("opt-in: 동의 전·거절·철회·옛 기본값 true는 수집 0", () => {
    expect(statsOptedOut(true, "opt-in", null)).toBe(true);
    expect(statsOptedOut(true, "opt-in", "declined")).toBe(true);
    expect(statsOptedOut(false, "opt-in", "granted")).toBe(true);
    expect(statsOptedOut(true, "opt-in", "granted")).toBe(false);
    expect(statsSwitchOn(true, "opt-in", null)).toBe(false);
  });
  it("opt-in은 결정 전에만 카드를 띄운다", () => {
    expect(needsConsentPrompt("opt-in", null)).toBe(true);
    expect(needsConsentPrompt("opt-in", "declined")).toBe(false);
    expect(needsConsentPrompt("opt-in", "granted")).toBe(false);
  });
});
