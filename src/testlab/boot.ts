import { labSlot } from "./mode";
import { installLabIsolation } from "./isolation";

/**
 * TEST-LAB-1: imported FIRST by src/main.tsx so the storage isolation is in place before any other module is evaluated.
 * `labBoot` is null on every normal page.
 */
const slot = labSlot();
const failure = slot ? installLabIsolation(slot) : null;
if (slot) {
  try {
    window.parent.__ylLabHost?.report(slot.slot, failure ? { ok: false, reason: failure } : { ok: true });
  } catch {
    /* the console is gone */
  }
}
export const labBoot: { slot: number; failure: string | null } | null = slot ? { slot: slot.slot, failure } : null;
