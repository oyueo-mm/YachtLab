import {
  ArrowUpToLine, Award, Bot, Brain, CalendarCheck, CalendarDays, ChevronsRight, Clover, Cpu, Crown, Dice6, Dices,
  Flame, Footprints, Gamepad2, Gem, Grid3x3, Hammer, Hexagon, Hourglass, House, Layers, ListChecks, Medal, Mountain, Package,
  Palette, Repeat, Rocket, Scale, Shapes, ShieldCheck, Shuffle, Sparkles, Star, Swords, Target, Ticket, TrendingUp, Trophy,
  Users, Waves, Zap, type LucideIcon,
} from "lucide-react";
import { achievementById, type AchievementDef } from "../economy/live/config";
import { ACHIEVEMENTS_V2 } from "../economy/live/achievements-v2";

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
  // ACHIEVE-2
  offSolo: Footprints,
  offLocal: Users,
  offAi: Cpu,
  aiPlay: Bot,
  aiWin: Bot,
  aiWinBy100: Rocket,
  aiBest: Target,
  devWin1: Cpu, devWin2: Cpu, devWin3: Cpu, devWin4: Brain, devWin5: Brain, devWinAll: Award,
  upperBonus: ArrowUpToLine,
  upperBest: Mountain,
  upperPar: Grid3x3,
  t250: Repeat,
  tightWin: Scale,
  winBy100: Rocket,
  allSpecial: Shapes,
  lastRoundComeback: TrendingUp,
  firstRollFull: House,
  lastRollYacht: Hourglass,
  yachtRolls2: Dices,
  yachtRolls3: Waves,
  yacht6: Dice6,
  choice28: Clover,
  four28: Layers,
  random: Swords,
  randomWin: Swords,
  friend: Users,
  opponents: Users,
  multi: Users,
  multiWin: Trophy,
  tierEpic: Gem, tierLegendary: Gem, tierMythic: Gem,
  catDice: Dices, catBoard: Grid3x3, catEmote: Sparkles, catAll: Palette,
  lv2: Hammer, lv3: Hammer,
  draws: Ticket,
  weeklyAll: CalendarCheck,
  noZero250: ShieldCheck,
  lowWin120: Shuffle,
  firstRollLarge3: Zap,
};

/** Symbolic score titles (hidden) get a crown instead of the plain best-score target. */
const iconOf = (a: AchievementDef): LucideIcon => (a.group === "special" && a.key === "best" ? Crown : BY_KEY[a.key] ?? Medal);

/** Server achievements, then ACHIEVE-2 device records (they are not server achievements). */
const defOf = (id: string): Pick<AchievementDef, "group" | "key"> | null => achievementById(id) ?? ACHIEVEMENTS_V2.find((a) => a.id === id) ?? null;

export function achievementIcon(id: string): LucideIcon {
  const a = defOf(id);
  return a ? iconOf(a as AchievementDef) : Medal;
}

export type AchievementTone = "red" | "ink" | "gold" | "green" | "violet";
const TONE: Record<AchievementDef["group"], AchievementTone> = {
  cumulative: "red", skill: "ink", luck: "gold", collection: "green", special: "violet",
  play: "red", ai: "ink", online: "red", activity: "green", hidden: "violet",
};

/** Category colour token for the icon tile (`data-tone` in achievements.css). Unknown ids use "ink". */
export function achievementTone(id: string): AchievementTone {
  const a = defOf(id);
  return a ? TONE[a.group] : "ink";
}
