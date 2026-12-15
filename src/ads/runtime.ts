import { adMode } from "./config";
import { readAdConsent } from "./consent";
import { AdManager } from "./manager";
import { createMockProvider } from "./provider";

/**
 * The one ad manager the screens use. The mode is a build-time constant (`VITE_ADS_MODE`): a normal build never sets
 * it, so production stays "off" with no provider and an AdSlot renders nothing. "mock" is for local builds that
 * review placement; the mock provider contacts no network, so it needs no consent decision. A real provider must keep
 * `consentRequired` true.
 */
const mode = adMode(import.meta.env.VITE_ADS_MODE);
export const adManager = new AdManager({
  mode,
  provider: mode === "mock" ? createMockProvider() : null,
  consentRequired: mode !== "mock",
  requireServerOn: mode !== "mock",
  getConsent: readAdConsent,
});

/** True only in a build made with VITE_ADS_MODE=mock: the rewarded-ad flows (puzzle retry) show their TEST ad. A normal build never has it. */
export const mockAdsBuild = mode === "mock";
