import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useServerFeatures } from "../shell/entries";
import { t } from "../i18n";
import { AD_SLOTS, type AdSlotId } from "./config";
import { subscribeAdConsent, writeAdConsent } from "./consent";
import AdConsentNotice from "./AdConsentNotice";
import type { AdManager } from "./manager";

/**
 * Renders nothing (no element, no space) while ads are off, so shipping this component changes no screen.
 * When a slot is active it reserves its size up front; a failed or empty load keeps the reserved box collapsed
 * state decided by the caller, never resizing neighbours after paint.
 */
export function AdSlot({ slot, route, manager, server = null }: { slot: AdSlotId; route: string; manager: AdManager; server?: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const features = useServerFeatures(server);
  useEffect(() => manager.setServerFeature(features), [features, manager]);
  useSyncExternalStore(manager.subscribe, manager.getVersion);
  useEffect(() => subscribeAdConsent(() => manager.refresh()), [manager]);
  const gate = manager.active(slot, route);
  const min = AD_SLOTS[slot].minViewport;
  const fitsNow = () => !min || (window.innerWidth >= min.width && window.innerHeight >= min.height);
  const [fits, setFits] = useState(fitsNow);
  useEffect(() => {
    if (!min) return;
    const on = () => setFits(fitsNow());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [min]);
  useEffect(() => {
    const el = ref.current;
    if (!el || gate !== "ok" || !fits) return;
    void manager.request(slot, route, el);
    return () => manager.release(el);
  }, [gate, fits, manager, route, slot]);
  const { width, height } = AD_SLOTS[slot].reserve;
  // D-1483: nobody has been asked yet: the question takes the slot's reserved box (same size, nothing moves)
  if (fits && manager.needsConsentPrompt(slot, route))
    return (
      <aside aria-label={t("ads.label")} data-ad-consent={slot} style={{ width: "100%", maxWidth: width, minHeight: height, margin: "12px auto", contain: "layout" }}>
        <AdConsentNotice onDecide={(granted) => writeAdConsent(granted ? "granted" : "declined")} />
      </aside>
    );
  if (gate !== "ok" || !fits) return null;
  return (
    <aside aria-label={t("ads.label")} data-ad-slot={slot} style={{ width: "100%", maxWidth: width, minHeight: height, margin: "12px auto", contain: "layout" }}>
      <div ref={ref} style={{ minHeight: height }} />
    </aside>
  );
}
