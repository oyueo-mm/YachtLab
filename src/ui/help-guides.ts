import type { Route } from "../routes";

/**
 * ONBOARDING-3 (D-1162): the guides the settings help can replay. `id` is the `useCoach` id of the page's guide
 * (src/ui/Coach.tsx); the page opens it when it is on screen (`requestGuide`). To list a new page guide, add one
 * row here; its content lives with the page (feature-guides.ts and the page's own steps).
 */
export type HelpGuide = { id: string; title: string; route: Route };
export const HELP_GUIDES: readonly HelpGuide[] = [
  { id: "daily", title: "오늘의 요트", route: "daily" },
  { id: "shop", title: "상점", route: "shop" },
  { id: "draw", title: "뽑기", route: "draw" },
  { id: "inventory", title: "인벤토리", route: "inventory" },
  { id: "quests", title: "퀘스트", route: "quests" },
  { id: "achievements", title: "업적", route: "achievements" },
];
