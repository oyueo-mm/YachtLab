/**
 * LAB-UX-1: how the board picker sorts the lab's boards into groups. The registries (scenes, lab-prototypes) stay as they are: a board that
 * no rule names lands in "기타", so a candidate another thread adds shows up without touching this file.
 */
export type BoardGroup = "nature" | "heavenhell" | "theme" | "other" | "past";
export const GROUP_LABEL: Record<BoardGroup, string> = { nature: "자연", heavenhell: "천국·지옥", theme: "소재·테마", other: "기타 후보", past: "지난 시안" };
export const GROUP_ORDER: BoardGroup[] = ["nature", "heavenhell", "theme", "other", "past"];

const NATURE = /^board\.(deep_sea|ocean|forest|meadow|flower_field|sakura|ice|desert|volcano|aurora|storm|space|zen_garden|ink_landscape)$/;
const THEME = /^board\.(felt|felt_\w+|navy|christmas|wood_\w+|leather_\w+|gold_table|marble|silver_plate|bronze_plate|gold_vault|cafe|arcade_screen|neon|neon_grid|sea_chart)$/;
const PAST = /(\.v[12]|_v1|\.r3)$/;

export function boardGroup(id: string): BoardGroup {
  if (PAST.test(id)) return "past";
  if (NATURE.test(id)) return "nature";
  if (/^board\.(heaven|hell)(\.|$)/.test(id)) return "heavenhell";
  if (THEME.test(id)) return "theme";
  return "other";
}

/** Case-insensitive match on the name; spaces in the query are ignored. */
export const matchesQuery = (name: string, q: string) => name.replace(/\s/g, "").toLowerCase().includes(q.replace(/\s/g, "").toLowerCase());
