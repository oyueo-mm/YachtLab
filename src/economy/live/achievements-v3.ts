/**
 * QUEST-ACHIEVE-EXPAND-1 (D-1500, OWNER 12-16): 34 new achievements — Today's Yacht, Today's Puzzle, mode experience,
 * special hands, scores and the monthly challenge. Hand-written (not generated). `expected` is the design value E of the
 * live reward formula (gems = round(1.5·√E), cap 100, coins = 7·gems) that `config.ts` applies with the ACHIEVE-2 scale
 * (coins ×1, gems ×0.5). Counters are kept from the activation on (rewards.ts); earned achievements are never revoked.
 * Labels live in the message dictionary (`ach.<id>`, src/i18n/quests.ts; Korean is the ledger text, the screens use `t`).
 */
export type A3Row = { id: string; group: "activity" | "play" | "skill"; key: string; count: number; expected: number };
export const ACHIEVEMENTS_V3_ROWS: readonly A3Row[] = [
  { id: "dy.1", group: "activity", key: "dyDays", count: 1, expected: 2 },
  { id: "dy.7", group: "activity", key: "dyDays", count: 7, expected: 9 },
  { id: "dy.30", group: "activity", key: "dyDays", count: 30, expected: 35 },
  { id: "dy.100", group: "activity", key: "dyDays", count: 100, expected: 120 },
  { id: "dy.250", group: "activity", key: "dyDays", count: 250, expected: 350 },
  { id: "dy.s200.1", group: "activity", key: "dyS200", count: 1, expected: 8 },
  { id: "dy.s200.20", group: "activity", key: "dyS200", count: 20, expected: 120 },
  { id: "pz.1", group: "activity", key: "pzSolved", count: 1, expected: 2 },
  { id: "pz.10", group: "activity", key: "pzSolved", count: 10, expected: 14 },
  { id: "pz.50", group: "activity", key: "pzSolved", count: 50, expected: 60 },
  { id: "pz.200", group: "activity", key: "pzSolved", count: 200, expected: 230 },
  { id: "pz.600", group: "activity", key: "pzSolved", count: 600, expected: 700 },
  { id: "pz.clr.1", group: "activity", key: "pzClear", count: 1, expected: 7 },
  { id: "pz.clr.5", group: "activity", key: "pzClear", count: 5, expected: 33 },
  { id: "pz.clr.15", group: "activity", key: "pzClear", count: 15, expected: 100 },
  { id: "pz.clr.40", group: "activity", key: "pzClear", count: 40, expected: 267 },
  { id: "mode.all", group: "play", key: "modesAll", count: 1, expected: 30 },
  { id: "sp.small.25", group: "skill", key: "small", count: 25, expected: 30 },
  { id: "sp.small.250", group: "skill", key: "small", count: 250, expected: 260 },
  { id: "sp.four.10", group: "skill", key: "four", count: 10, expected: 25 },
  { id: "sp.four.100", group: "skill", key: "four", count: 100, expected: 220 },
  { id: "sp.large.250", group: "skill", key: "large", count: 250, expected: 300 },
  { id: "sp.full.250", group: "skill", key: "full", count: 250, expected: 280 },
  { id: "sc.180.25", group: "skill", key: "t180", count: 25, expected: 60 },
  { id: "sc.180.100", group: "skill", key: "t180", count: 100, expected: 230 },
  { id: "sc.220.5", group: "skill", key: "t220", count: 5, expected: 70 },
  { id: "sc.220.25", group: "skill", key: "t220", count: 25, expected: 330 },
  { id: "sc.upper.25", group: "skill", key: "upperBonus", count: 25, expected: 60 },
  { id: "sc.upper.50", group: "skill", key: "upperBonus", count: 50, expected: 130 },
  { id: "mo.all.1", group: "activity", key: "monthlyAll", count: 1, expected: 60 },
  { id: "mo.all.6", group: "activity", key: "monthlyAll", count: 6, expected: 360 },
  { id: "mo.all.12", group: "activity", key: "monthlyAll", count: 12, expected: 700 },
  { id: "mo.any.3", group: "activity", key: "monthlySlots", count: 3, expected: 45 },
  { id: "mo.any.12", group: "activity", key: "monthlySlots", count: 12, expected: 200 },
];
