import { t } from "../i18n";
import type { AdSlotDef } from "./config";

export type AdLoadResult = { status: "filled" | "empty" | "blocked" };

/**
 * One ad vendor behind one interface, so no vendor code reaches a game screen. A real adapter (AdSense, a game ad
 * network, AdMob in an app) implements this; none exists yet. `load` may reject or time out: the manager treats that
 * as "no ad" and the page stays usable.
 */
export interface AdProvider {
  readonly id: string;
  load(slot: AdSlotDef, container: HTMLElement): Promise<AdLoadResult>;
  destroy(container: HTMLElement): void;
}

/** Placeholder provider for tests, demos and placement review. Never contacts a network. */
export function createMockProvider(opts: { outcome?: AdLoadResult["status"]; delayMs?: number } = {}): AdProvider {
  const outcome = opts.outcome ?? "filled";
  return {
    id: "mock",
    async load(slot, container) {
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
      if (outcome === "filled") {
        const box = container.ownerDocument.createElement("div");
        box.setAttribute("data-ad-mock", slot.id);
        box.textContent = t("ads.mock");
        box.setAttribute("style", `display:flex;align-items:center;justify-content:center;width:100%;height:${slot.reserve.height}px;border:1px dashed #8a8a8a;border-radius:8px;background:#f4f4f4;color:#666;font-size:13px`);
        container.appendChild(box);
      }
      return { status: outcome };
    },
    destroy(container) {
      container.replaceChildren();
    },
  };
}
