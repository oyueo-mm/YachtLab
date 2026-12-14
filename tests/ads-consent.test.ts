import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { AD_CONSENT_KEY, needsAdConsentPrompt, readAdConsent, subscribeAdConsent, writeAdConsent } from "../src/ads/consent";
import { AdManager } from "../src/ads/manager";
import { createMockProvider } from "../src/ads/provider";
import { AD_FORBIDDEN_ROUTES } from "../src/ads/config";
import AdConsentNotice from "../src/ads/AdConsentNotice";
import { adsKo } from "../src/i18n/ads";

/** D-1483: the ad consent question and withdrawal. Everything stays off unless ads are on AND the player agreed. */
function store() {
  const map = new Map<string, string>();
  return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
}
const real = () => new AdManager({ mode: "mock", provider: createMockProvider(), consentRequired: true, requireServerOn: true, getConsent: readAdConsent });
const el = () => ({ ownerDocument: { createElement: () => ({ setAttribute() {}, style: {} }) }, appendChild() {}, replaceChildren() {} }) as never as HTMLElement;

describe("광고 동의 (D-1483)", () => {
  let ls: ReturnType<typeof store>;
  beforeEach(() => {
    ls = store();
    vi.stubGlobal("localStorage", ls);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("결정이 없으면 광고도 안 나오고(기본 거부) 질문은 한 번만 뜬다", async () => {
    const m = real();
    m.setServerFeature({ ads: true });
    expect(readAdConsent()).toBeNull();
    expect(m.active("home_banner", "home")).toBe("no_consent");
    expect(m.needsConsentPrompt("home_banner", "home")).toBe(true);
    expect(await m.request("home_banner", "home", el())).toBe("no_consent");
    writeAdConsent("declined");
    expect(m.needsConsentPrompt("home_banner", "home")).toBe(false); // never asked again
    expect(needsAdConsentPrompt()).toBe(false);
    expect(await m.request("home_banner", "home", el())).toBe("no_consent");
    expect(ls.map.get(AD_CONSENT_KEY)).toBe("declined");
  });

  it("질문은 광고가 실제로 나올 수 있을 때만: 광고 꺼짐·서버 꺼짐·킬 스위치·금지 화면·공급자 없음에서는 뜨지 않는다", () => {
    const off = new AdManager({ mode: "off", provider: null, getConsent: readAdConsent });
    expect(off.needsConsentPrompt("home_banner", "home")).toBe(false);
    expect(off.configured).toBe(false);
    const m = real();
    expect(m.needsConsentPrompt("home_banner", "home")).toBe(false); // server answer not known yet (requireServerOn)
    m.setServerFeature({ ads: false });
    expect(m.needsConsentPrompt("home_banner", "home")).toBe(false);
    m.setServerFeature({ ads: true });
    for (const r of AD_FORBIDDEN_ROUTES) expect(m.needsConsentPrompt("home_banner", r), r).toBe(false);
    expect(new AdManager({ mode: "mock", provider: null, getConsent: readAdConsent }).needsConsentPrompt("home_banner", "home")).toBe(false);
    expect(new AdManager({ mode: "mock", provider: createMockProvider(), getRemote: () => ({ killed: true }), getConsent: readAdConsent, requireServerOn: true }).needsConsentPrompt("home_banner", "home")).toBe(false);
    expect(real().configured).toBe(true);
  });

  it("동의하면 광고가 나오고, 철회하면 다시 막히며 구독자에게 알린다", async () => {
    const m = real();
    m.setServerFeature({ ads: true });
    let calls = 0;
    const off = subscribeAdConsent(() => void calls++);
    writeAdConsent("granted");
    expect(m.active("home_banner", "home")).toBe("ok");
    expect(await m.request("home_banner", "home", el())).toBe("filled");
    writeAdConsent("declined");
    expect(calls).toBe(2);
    expect(m.active("home_banner", "home")).toBe("no_consent");
    off();
    writeAdConsent("granted");
    expect(calls).toBe(2);
  });

  it("저장소를 못 쓰면(차단) 동의가 없는 것으로 본다", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    expect(readAdConsent()).toBeNull();
    expect(() => writeAdConsent("granted")).not.toThrow();
    expect(readAdConsent()).toBeNull();
  });

  it("알 수 없는 저장 값은 결정으로 치지 않는다", () => {
    ls.setItem(AD_CONSENT_KEY, "yes");
    expect(readAdConsent()).toBeNull();
  });

  it("질문 화면: 두 버튼이 같은 모양이고 14세 이상 조건·거절해도 이용 가능함을 적는다", () => {
    const html = renderToStaticMarkup(createElement(AdConsentNotice, { onDecide: () => {} }));
    const buttons = [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0]);
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toBe(buttons[1]); // same class, same style: no visual push toward "동의"
    expect(html).toContain(adsKo["ads.consent.decline"]);
    expect(html).toContain(adsKo["ads.consent.accept"]);
    expect(adsKo["ads.consent.body"]).toMatch(/만 14세 이상/);
    expect(adsKo["ads.consent.body"]).toMatch(/동의하지 않아도 게임은 그대로/);
    expect(html).not.toMatch(/checked|autofocus|보상|코인|젬/);
  });
});
