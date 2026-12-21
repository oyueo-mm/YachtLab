/**
 * ONBOARDING-1 rewarded new-player missions (proposal ONB-1, docs/economy/ONBOARDING-MISSIONS-1.md).
 *
 * A checklist of the core experiences a new member should try once. Principle (Dropbox-style activation reward):
 * reward the experience, not the signup. Steps that ALREADY pay (first matches, today's yacht, puzzle, starter pick)
 * only tick off and pay nothing new; the new coins go to steps without a reward plus one completion bonus.
 *
 * Pure rules, no I/O: the Worker (`worker/src/onboarding.ts`) stores the state and pays through `RewardGrants`.
 * NOT approved: the Worker pays only with `ONBOARDING=on`, and that switch needs the policy approval record.
 */
import { tr } from "../../i18n/tm";

export const ONBOARDING_VERSION = "ONB-1";

export type MissionId = "tutorial" | "match" | "daily" | "puzzle" | "preview" | "starter" | "equip" | "review" | "friend";

export type MissionDef = {
  id: MissionId;
  /** "server": the Worker sees the event itself. "client": the page reports it (once, small amount, abuse bounded by once per account). */
  kind: "server" | "client";
  /** New coins / gems paid by this step (0 = the step already has its own reward elsewhere). */
  coins: number;
  gems: number;
  /** The step already has its own reward elsewhere (`missionExisting` names it); it pays nothing new here. */
  existing?: true;
  /** Where the page sends the player. */
  route: string;
};

export const MISSIONS: readonly MissionDef[] = [
  { id: "tutorial", kind: "client", coins: 30, gems: 0, route: "learn" },
  { id: "match", kind: "server", coins: 0, gems: 0, existing: true, route: "online" },
  { id: "daily", kind: "server", coins: 0, gems: 0, existing: true, route: "daily" },
  { id: "puzzle", kind: "server", coins: 0, gems: 0, existing: true, route: "daily" },
  { id: "preview", kind: "client", coins: 20, gems: 0, route: "shop" },
  { id: "starter", kind: "server", coins: 0, gems: 0, existing: true, route: "shop" },
  { id: "equip", kind: "server", coins: 30, gems: 0, route: "inventory" },
  { id: "review", kind: "client", coins: 30, gems: 0, route: "records" },
  { id: "friend", kind: "server", coins: 60, gems: 0, route: "friends" },
];
/** Display text goes through tr() at call time (the locale can change); the Worker runs in Korean. */
export function missionLabel(id: MissionId): string {
  switch (id) {
    case "tutorial": return tr("실전 튜토리얼 끝내기");
    case "match": return tr("첫 정상 완료 경기");
    case "daily": return tr("오늘의 요트 완주");
    case "puzzle": return tr("오늘의 퍼즐 정답");
    case "preview": return tr("상점 상품 미리보기");
    case "starter": return tr("스타터 상품 고르기");
    case "equip": return tr("꾸미기 장착");
    case "review": return tr("경기 복기 보기");
    case "friend": return tr("친구와 대전 완료");
  }
}
/** What already pays for a step that has its own reward (null for steps whose reward is new). */
export function missionExisting(id: MissionId): string | null {
  switch (id) {
    case "match": return tr("첫 경기 보상 +50코인");
    case "daily": return tr("오늘의 요트 보상");
    case "puzzle": return tr("오늘의 퍼즐 보상");
    case "starter": return tr("무료 스타터 상품");
    default: return null;
  }
}
export const MISSION_IDS: readonly MissionId[] = MISSIONS.map((m) => m.id);
export const isMissionId = (v: unknown): v is MissionId => typeof v === "string" && (MISSION_IDS as readonly string[]).includes(v);
export const missionDef = (id: MissionId): MissionDef => MISSIONS.find((m) => m.id === id)!;

export const ONBOARDING_POLICY = {
  version: ONBOARDING_VERSION,
  /** Missions count for this long after the account was created (members only, never a guest wallet). */
  windowMs: 14 * 86_400_000,
  /** Paid once when every mission is done inside the window. */
  completion: { coins: 150, gems: 10 },
} as const;

export type OnboardingState = { v: 1; done: Partial<Record<MissionId, number>>; bonus: boolean };
export const newOnboardingState = (): OnboardingState => ({ v: 1, done: {}, bonus: false });

export type OnboardingGrant = { txId: string; coins: number; gems: number; label: string };
export const missionTxId = (id: MissionId) => `onboarding:${id}`;
export const COMPLETION_TX_ID = "onboarding:complete";

/** Total new coins and gems one account can ever get from the missions. */
export function maxPayout() {
  return {
    coins: MISSIONS.reduce((a, m) => a + m.coins, 0) + ONBOARDING_POLICY.completion.coins,
    gems: MISSIONS.reduce((a, m) => a + m.gems, 0) + ONBOARDING_POLICY.completion.gems,
  };
}

export const inWindow = (createdAt: number, now: number) => now >= createdAt && now - createdAt <= ONBOARDING_POLICY.windowMs;

/**
 * One event. Idempotent: a mission already done changes nothing. Outside the window nothing is recorded or paid.
 * The completion bonus comes with the event that finishes the last mission.
 */
export function applyMission(state: OnboardingState, id: MissionId, createdAt: number, now: number): { state: OnboardingState; grants: OnboardingGrant[]; changed: boolean } {
  if (!inWindow(createdAt, now) || state.done[id]) return { state, grants: [], changed: false };
  const def = missionDef(id);
  const done = { ...state.done, [id]: now };
  const grants: OnboardingGrant[] = [];
  if (def.coins || def.gems) grants.push({ txId: missionTxId(id), coins: def.coins, gems: def.gems, label: tr("신규 미션: {label}", { label: missionLabel(id) }) });
  let bonus = state.bonus;
  if (!bonus && MISSION_IDS.every((m) => done[m])) {
    bonus = true;
    grants.push({ txId: COMPLETION_TX_ID, ...ONBOARDING_POLICY.completion, label: tr("신규 미션 모두 완료") });
  }
  return { state: { v: 1, done, bonus }, grants, changed: true };
}

/** Loadout slots of the "equip" mission: a slot that differs from the default look counts. */
export const ONBOARDING_EQUIP_SLOTS = ["dice", "board", "bubble", "profile", "nameFx", "fx", "title"] as const;
