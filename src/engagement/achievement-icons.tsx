import {
  CalendarDays, ChevronsRight, Crown, Dice6, Dices, Flame, Gamepad2, Hexagon, Hourglass, House, ListChecks, Medal,
  Package, Repeat, ShieldCheck, Sparkles, Star, Target, TrendingUp, Trophy, Zap, type LucideIcon,
} from "lucide-react";
import { achievementById, type AchievementDef } from "../economy/live/config";

/**
 * ACHIEVE (D-277): one icon per achievement counter, so every step of a series shares its icon and each
 * one-off achievement has its own. Presentation only: ids, counters and rewards stay in economy/live/config.
 * The profile (대표 업적 카드) imports `achievementIcon` from this path.
 */
const BY_KEY: Record<string, LucideIcon> = {
  match: Gamepad2,
  win: Trophy,
  yacht: Dices,
  large: ChevronsRight,
  full: House,
  best: Target,
  t200: Repeat,
  noZero: ShieldCheck,
  comeback30: TrendingUp,
  streak: Flame,
  firstRollYacht: Sparkles,
  sixes30: Hexagon,
  finalRoundYacht: Hourglass,
  firstRollLarge: Zap,
  yachtFaces: Dice6,
  days: CalendarDays,
  dailyQuests: ListChecks,
  items: Package,
  firstRollYacht2: Star,
};

/** Symbolic score titles (hidden) get a crown instead of the plain best-score target. */
const iconOf = (a: AchievementDef): LucideIcon => (a.group === "special" && a.key === "best" ? Crown : BY_KEY[a.key] ?? Medal);

export function achievementIcon(id: string): LucideIcon {
  const a = achievementById(id);
  return a ? iconOf(a) : Medal;
}

export type AchievementTone = "red" | "ink" | "gold" | "green" | "violet";
const TONE: Record<AchievementDef["group"], AchievementTone> = { cumulative: "red", skill: "ink", luck: "gold", collection: "green", special: "violet" };

/** Category colour token for the icon tile (`data-tone` in achievements.css). Unknown ids use "ink". */
export function achievementTone(id: string): AchievementTone {
  const a = achievementById(id);
  return a ? TONE[a.group] : "ink";
}
