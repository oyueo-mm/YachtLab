import { labSlot } from "./mode";
import { installLabIsolation } from "./isolation";
import { installFaults } from "./faults";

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
if (slot && !failure) {
  installFaults();
  // Errors of this seat page go to the console's diagnostics report (never the request / response bodies, never storage).
  const send = (kind: string, text: string) => {
    try {
      window.parent.__ylLabHost?.log?.(slot.slot, kind, text.slice(0, 500));
    } catch {
      /* the console is gone */
    }
  };
  window.addEventListener("error", (e) => send("page-error", `${e.message} @${(e.filename ?? "").split("/").pop()}:${e.lineno ?? 0}`));
  window.addEventListener("unhandledrejection", (e) => send("page-rejection", String((e.reason as Error)?.message ?? e.reason)));
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    send("console.error", args.map((a) => (a instanceof Error ? a.message : typeof a === "string" ? a : "[object]")).join(" "));
    original(...args);
  };
}
export const labBoot: { slot: number; failure: string | null } | null = slot ? { slot: slot.slot, failure } : null;

/** The message a seat page shows when its storage could not be isolated (kept here: internal tool text). */
export function labFailureText(failure: string): string {
  return `이 브라우저는 연구실 참가자 화면의 저장소 분리를 지원하지 않아요. (${failure})`;
}
