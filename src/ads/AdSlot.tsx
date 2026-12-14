import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { AD_SLOTS, type AdSlotId } from "./config";
import type { AdManager } from "./manager";

/**
 * Renders nothing (no element, no space) while ads are off, so shipping this component changes no screen.
 * When a slot is active it reserves its size up front; a failed or empty load keeps the reserved box collapsed
 * state decided by the caller, never resizing neighbours after paint.
 */
export function AdSlot({ slot, route, manager }: { slot: AdSlotId; route: string; manager: AdManager }) {
  const ref = useRef<HTMLDivElement>(null);
  const [gate] = useState(() => manager.active(slot, route));
  useEffect(() => {
    const el = ref.current;
    if (!el || gate !== "ok") return;
    void manager.request(slot, route, el);
    return () => manager.release(el);
  }, [gate, manager, route, slot]);
  if (gate !== "ok") return null;
  const { width, height } = AD_SLOTS[slot].reserve;
  return (
    <aside aria-label={t("ads.label")} data-ad-slot={slot} style={{ width: "100%", maxWidth: width, minHeight: height, margin: "12px auto", contain: "layout" }}>
      <div ref={ref} style={{ minHeight: height }} />
    </aside>
  );
}
