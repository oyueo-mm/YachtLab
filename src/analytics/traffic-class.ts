/**
 * CF-ANALYTICS-1 / TRAFFIC-SEPARATION-1 (D-1171): keep the operator's own devices and automated browsers out of the
 * player statistics without adding any tracking.
 *
 * Two local-only signals decide it, and both can only REDUCE collection:
 *  - a device marked internal: opening `/?traffic=internal` stores one flag in this browser (`/?traffic=public`
 *    removes it). Nothing is sent; it is not an identifier and nothing reads it except the counters' off switch.
 *  - an automated browser: `navigator.webdriver === true`, the standard flag WebDriver-controlled browsers (Playwright,
 *    Selenium, headless CI runs) set about themselves. No fingerprint, no user-agent matching.
 * Such devices report no counters at all (the same switch as "이용 통계 보내지 않기"), so they never reach the server
 * and no separate "internal" series exists to be re-identified. Cloudflare's own Web Analytics beacon is outside this
 * code and cannot be switched off per device, so Cloudflare numbers keep including these visits.
 */
import { ADMIN_FRAMED } from "../lab/lab-frame";

// LAB-INTEGRATED-1: a lab running inside the admin console (ADMIN_FRAMED) reports nothing either.
const KEY = "yachtlab.traffic-class.v1";

export type TrafficFlag = "internal" | "public" | null;

export function parseTrafficFlag(search: string): TrafficFlag {
  const v = new URLSearchParams(search).get("traffic");
  return v === "internal" || v === "public" ? v : null;
}

export function isInternalDevice(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): boolean {
  try { return storage?.getItem(KEY) === "internal"; } catch { return false; }
}

export function isAutomated(nav: { webdriver?: boolean } | undefined = globalThis.navigator): boolean {
  return nav?.webdriver === true;
}

/** True when this browser must not report play statistics (operator device or automation). */
export const excludedFromStats = () => isInternalDevice() || isAutomated() || ADMIN_FRAMED;

/** Read the `traffic` link parameter once, remember or forget the flag, and tidy the address bar. */
export function captureTrafficClass(search = globalThis.location?.search ?? "", storage: Pick<Storage, "setItem" | "removeItem"> | undefined = globalThis.localStorage): TrafficFlag {
  const flag = parseTrafficFlag(search);
  if (!flag) return null;
  try {
    if (flag === "internal") storage?.setItem(KEY, "internal");
    else storage?.removeItem(KEY);
  } catch { /* storage unavailable: the flag simply does not stick */ }
  try {
    const url = new URL(globalThis.location.href);
    url.searchParams.delete("traffic");
    globalThis.history?.replaceState(globalThis.history.state, "", url.pathname + url.search + url.hash);
  } catch { /* not in a browser */ }
  return flag;
}
