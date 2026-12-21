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

describe("동의 카드 14세 확인·철회 시 유입 정보 삭제", () => {
  it("동의 버튼이 만 14세 이상 확인을 담고 문구에서 부정확한 IP 표현을 뺀다", async () => {
    const { ko } = await import("../src/i18n/messages");
    expect(ko["stats.consent.accept"]).toMatch(/14세 이상/);
    expect(ko["stats.consent.body"]).toMatch(/만 14세 이상/);
    expect(ko["stats.consent.body"]).not.toMatch(/IP/);
    // 개인정보 보호법 제15조 제2항: 목적·항목·보유기간·거부할 권리와 불이익 없음이 카드에 있다
    expect(ko["stats.consent.body"]).toMatch(/서비스 개선/);
    expect(ko["stats.consent.body"]).toMatch(/합계/);
    expect(ko["stats.consent.body"]).toMatch(/90일/);
    expect(ko["stats.consent.body"]).toMatch(/동의하지 않아도/);
  });
  it("clearAttribution은 저장된 첫·마지막 유입 정보를 지운다", async () => {
    const store = new Map<string, string>();
    const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    (globalThis as { localStorage?: unknown }).localStorage = ls;
    try {
      const { clearAttribution, readAttribution } = await import("../src/analytics/attribution");
      ls.setItem("yachtlab.attribution.v1", JSON.stringify({ first: { source: "x", t: 1 }, last: { source: "y", t: 2 } }));
      expect(readAttribution().first).not.toBeNull();
      clearAttribution();
      expect(readAttribution()).toEqual({ first: null, last: null });
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});
