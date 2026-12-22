import { ONBOARDING_POLICY, MISSIONS, applyMission, inWindow, newOnboardingState, type MissionId, type OnboardingState } from "../../src/economy/onboarding/policy";
import type { EconSql } from "./economy";
import type { GrantRecord, RewardGrants } from "./grants";

/**
 * ONBOARDING-1 new-player missions of ONE account (docs/economy/ONBOARDING-MISSIONS-1.md). Runs in the account's SQLite
 * Durable Object next to `RewardGrants`: one row of state, every payment a `RewardGrants.issue` with a deterministic tx id
 * (`onboarding:<mission>` / `onboarding:complete`) in the SAME transaction as the state step, so a retry pays nothing twice.
 * Pays only while the Worker enables the `onboarding` grant source (`ONBOARDING=on`, default off, needs the approval record).
 */
export type OnboardingView = {
  enabled: boolean;
  eligible: boolean;
  policy: string;
  expiresAt: number;
  missions: { id: MissionId; kind: string; coins: number; gems: number; existing: boolean; route: string; done: boolean }[];
  completion: { coins: number; gems: number; paid: boolean };
};

export class OnboardingStore {
  constructor(private readonly sql: EconSql, private readonly grants: RewardGrants) {}

  init() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS onboarding (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL, updated_at INTEGER NOT NULL)");
  }
  private load(): OnboardingState {
    const raw = this.sql.exec<{ data: string }>("SELECT data FROM onboarding WHERE id = 1").toArray()[0]?.data;
    if (!raw) return newOnboardingState();
    try {
      const s = JSON.parse(raw) as OnboardingState;
      return s?.v === 1 && s.done && typeof s.done === "object" ? s : newOnboardingState();
    } catch {
      return newOnboardingState();
    }
  }
  get enabled() {
    return this.grants.isEnabled("onboarding");
  }

  /** Record one mission event (and pay what it earns). Returns the new grants; empty when off, outside the window or repeated. */
  event(userId: string, createdAt: number, id: MissionId, now: number): GrantRecord[] {
    if (!this.enabled) return [];
    return this.sql.transaction(() => {
      const step = applyMission(this.load(), id, createdAt, now);
      if (!step.changed) return [];
      const paid: GrantRecord[] = [];
      for (const g of step.grants) {
        const r = this.grants.issue(userId, { txId: g.txId, source: "onboarding", coins: g.coins, gems: g.gems, policyVersion: ONBOARDING_POLICY.version, label: g.label, actor: "system", delivery: "direct" }, now);
        // Every precondition is checked before any write: a refusal means a corrupt store, so the step must not commit half-way.
        if (!r.ok) throw Error(`onboarding grant refused: ${r.code}`);
        if (!r.duplicate) paid.push(r.record);
      }
      this.sql.exec("INSERT INTO onboarding (id, data, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at", JSON.stringify(step.state), now);
      return paid;
    });
  }

  view(createdAt: number, now: number): OnboardingView {
    const s = this.load();
    return {
      enabled: this.enabled,
      eligible: inWindow(createdAt, now) || Object.keys(s.done).length > 0,
      policy: ONBOARDING_POLICY.version,
      expiresAt: createdAt + ONBOARDING_POLICY.windowMs,
      missions: MISSIONS.map((m) => ({ id: m.id, kind: m.kind, coins: m.coins, gems: m.gems, existing: !!m.existing, route: m.route, done: !!s.done[m.id] })),
      completion: { ...ONBOARDING_POLICY.completion, paid: s.bonus },
    };
  }
}
