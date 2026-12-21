import { EconomyError, reportOnboarding, signedIn } from "../../identity/economy-client";
import { onlineServerUrl } from "../../online/client";

/**
 * ONBOARDING-1: tell the server about a client-side experience (tutorial, shop preview, review) once. Fire and forget:
 * a Worker without missions answers 404 (`RETENTION_OFF`), which only stops further tries for this page session. The
 * server is authoritative (once per account, 14-day window), so the local flag only saves requests.
 */
type Reportable = "tutorial" | "preview" | "review";
const KEY = "yachtlab.onboarding-reported.v1";
const tried = new Set<Reportable>();

const read = (): Partial<Record<Reportable, number>> => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
};

/**
 * A preview must not touch the account (shop tests assert it sends no request), so it only leaves a local note;
 * the checklist card reports the noted mission when it opens.
 */
const NOTE_KEY = "yachtlab.onboarding-noted.v1";
export function noteMission(id: Reportable) {
  try {
    if (!read()[id]) localStorage.setItem(NOTE_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(NOTE_KEY) ?? "{}"), [id]: 1 }));
  } catch {}
}
export function flushNotedMissions() {
  try {
    const noted = JSON.parse(localStorage.getItem(NOTE_KEY) ?? "{}") as Partial<Record<Reportable, number>>;
    for (const id of ["tutorial", "preview", "review"] as const) if (noted[id]) reportMission(id);
  } catch {}
}

export function reportMission(id: Reportable) {
  try {
    if (tried.has(id) || !signedIn() || read()[id]) return;
    const server = onlineServerUrl();
    if (!server) return;
    tried.add(id);
    void reportOnboarding(server, id).then(
      () => {
        try {
          localStorage.setItem(KEY, JSON.stringify({ ...read(), [id]: Date.now() }));
        } catch {}
      },
      (e) => {
        // off / not found: leave the flag unset (the switch may turn on later); anything else: allow one more try this session
        if (!(e instanceof EconomyError && ["RETENTION_OFF", "NOT_FOUND", "ECONOMY_OFF"].includes(e.code))) tried.delete(id);
      },
    );
  } catch {}
}
