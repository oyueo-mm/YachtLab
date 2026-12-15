import { AD_SLOTS, slotAllowedOn, type AdMode, type AdRemoteConfig, type AdSlotId } from "./config";
import type { AdProvider } from "./provider";
import type { AdConsent } from "./consent";

export type AdRequestStatus =
  | "off" | "killed" | "slot_disabled" | "blocked_route" | "no_consent" | "no_provider"
  | "filled" | "empty" | "blocked" | "failed" | "timeout";

export type SlotStats = { requests: number; filled: number; empty: number; blocked: number; failed: number; skipped: number };

export type AdManagerOptions = {
  mode: AdMode;
  provider?: AdProvider | null;
  /** Whether a decision is needed before a provider loads. Always true for a real provider. */
  consentRequired?: boolean;
  getConsent?: () => AdConsent;
  getRemote?: () => AdRemoteConfig | null;
  loadTimeoutMs?: number;
  /** A real provider must also see the server switch on (`features.ads === true`); the mock does not. */
  requireServerOn?: boolean;
};

const empty = (): SlotStats => ({ requests: 0, filled: 0, empty: 0, blocked: 0, failed: 0, skipped: 0 });

/**
 * Decides whether a slot may load and keeps per-slot counters (the basis of the admin ad report: impressions are
 * counted by the provider's own report, these counters only measure fill/failure/skip). Never throws.
 */
export class AdManager {
  private readonly stats = new Map<AdSlotId, SlotStats>();
  private serverOn: boolean | null = null;
  private version = 0;
  private readonly listeners = new Set<() => void>();
  constructor(private readonly o: AdManagerOptions) {}

  /**
   * The server's ad switch (`/api/features` → `ads`, Worker `ADS_DISPLAY`). `null` = unknown (no server, or not loaded).
   * An explicit false from the server stops every slot at once; a real provider also needs an explicit true.
   * Subscribers (the slots) re-evaluate when it changes.
   */
  setServerFeature(features: { ads?: unknown } | null) {
    const next = features ? features.ads === true : null;
    if (next === this.serverOn) return;
    this.serverOn = next;
    this.version++;
    this.listeners.forEach((l) => l());
  }
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  getVersion = () => this.version;

  /** True when ads can be shown at all in this build (a mode other than off and a provider). The settings switch uses this. */
  get configured() {
    return this.o.mode !== "off" && !!this.o.provider && (this.o.consentRequired ?? true);
  }
  /** Tell the slots to re-evaluate (the ad consent changed). */
  refresh() {
    this.version++;
    this.listeners.forEach((l) => l());
  }
  /**
   * True only when the single reason this slot shows nothing is that nobody has been asked yet: ads on, server on,
   * allowed screen, provider ready, no decision recorded. A decline (or any other gate) never prompts.
   */
  needsConsentPrompt(slot: AdSlotId, route: string): boolean {
    return this.active(slot, route) === "no_consent" && this.o.getConsent?.() === null;
  }

  /** Cheap pre-check used by the UI: when false the slot renders nothing and reserves no space. */
  active(slot: AdSlotId, route: string): AdRequestStatus | "ok" {
    if (this.o.mode === "off") return "off";
    const remote = this.o.getRemote?.() ?? null;
    if (remote?.killed || this.serverOn === false || (this.o.requireServerOn && this.serverOn !== true)) return "killed";
    if (remote?.disabledSlots?.includes(slot)) return "slot_disabled";
    if (!AD_SLOTS[slot] || !slotAllowedOn(slot, route)) return "blocked_route";
    if (!this.o.provider) return "no_provider";
    if ((this.o.consentRequired ?? true) && this.o.getConsent?.() !== "granted") return "no_consent";
    return "ok";
  }

  async request(slot: AdSlotId, route: string, container: HTMLElement): Promise<AdRequestStatus> {
    const s = this.bucket(slot);
    const gate = this.active(slot, route);
    if (gate !== "ok") {
      s.skipped++;
      return gate;
    }
    s.requests++;
    try {
      const timeout = new Promise<"timeout">((r) => setTimeout(() => r("timeout"), this.o.loadTimeoutMs ?? 4000));
      const res = await Promise.race([this.o.provider!.load(AD_SLOTS[slot], container), timeout]);
      if (res === "timeout") {
        s.failed++;
        return "timeout";
      }
      s[res.status]++;
      return res.status;
    } catch {
      s.failed++;
      return "failed";
    }
  }

  release(container: HTMLElement) {
    try {
      this.o.provider?.destroy(container);
    } catch {
      /* ignore */
    }
  }

  snapshot(): Record<AdSlotId, SlotStats> {
    const out = {} as Record<AdSlotId, SlotStats>;
    for (const id of Object.keys(AD_SLOTS) as AdSlotId[]) out[id] = { ...this.bucket(id) };
    return out;
  }

  private bucket(slot: AdSlotId): SlotStats {
    let b = this.stats.get(slot);
    if (!b) this.stats.set(slot, (b = empty()));
    return b;
  }
}
