import { useEffect, useState } from "react";
import { Check, Gift } from "lucide-react";
import { onboarding, signedIn, type OnboardingView } from "../identity/economy-client";
import { flushNotedMissions, reportMission } from "../economy/onboarding/report";
import { missionExisting, missionLabel } from "../economy/onboarding/policy";
import { OUTCOME_KEY } from "../play/tutorial-progress";
import type { Route } from "../routes";
import { tr } from "../i18n/tm";

/**
 * ONBOARDING-1 new-player mission checklist (the top card of #rewards). The list and what each step earns come from the
 * server (GET /api/me/onboarding); steps that already have a reward elsewhere show that reward instead of new coins.
 * Hidden when the Worker has no missions, the account is past its 14-day window with nothing done, or everything is done.
 */
const ROUTES: readonly Route[] = ["learn", "online", "daily", "shop", "inventory", "records", "friends"];
const toRoute = (r: string): Route => ((ROUTES as readonly string[]).includes(r) ? (r as Route) : "home");

export default function OnboardingCard({ server, go }: { server: string; go: (r: Route) => void }) {
  const [view, setView] = useState<OnboardingView | null>(null);
  useEffect(() => {
    if (!signedIn()) return;
    let alive = true;
    // A tutorial finished before signing in is reported now (the server counts it once).
    try {
      if (localStorage.getItem(OUTCOME_KEY) === "completed") reportMission("tutorial");
    } catch {}
    flushNotedMissions();
    onboarding(server).then((v) => alive && setView(v), () => undefined);
    return () => {
      alive = false;
    };
  }, [server]);
  if (!view || !view.eligible) return null;
  const done = view.missions.filter((m) => m.done).length;
  if (done === view.missions.length && view.completion.paid) return null;
  const reward = (c: number, g: number) => [c ? tr("{p0}코인", { p0: c }) : "", g ? tr("보석 {gems}", { gems: g }) : ""].filter(Boolean).join(" · ");
  return (
    <section className="rewards-card rw-now onboarding-card" aria-labelledby="onb-title">
      <div className="rw-head">
        <h2 className="econ-sub" id="onb-title"><Gift size={18} aria-hidden="true" /> {tr("신규 미션")} <small>{done}/{view.missions.length}</small></h2>
        {view.enabled && <span className="rw-chip on">{tr("모두 완료 시 {p0}", { p0: reward(view.completion.coins, view.completion.gems) })}</span>}
      </div>
      <ul className="quest-list onboarding-list">
        {view.missions.map((m) => (
          <li key={m.id} className={m.done ? "done" : ""}>
            <button type="button" className="text-button" disabled={m.done} onClick={() => go(toRoute(m.route))}>
              {m.done ? <Check size={16} aria-hidden="true" /> : null} {missionLabel(m.id)}
            </button>
            {view.enabled && !m.done && (m.coins || m.gems ? <small>{reward(m.coins, m.gems)}</small> : m.existing ? <small>{missionExisting(m.id)}</small> : null)}
          </li>
        ))}
      </ul>
    </section>
  );
}
