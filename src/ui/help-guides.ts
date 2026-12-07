import type { Route } from "../routes";
import type { MessageKey } from "../i18n";

/**
 * ONBOARDING-3 (D-1162): the guides the settings help can replay. `id` is the `useCoach` id of the page's guide
 * (src/ui/Coach.tsx); the page opens it when it is on screen (`requestGuide`). To list a new page guide, add one
 * row here; its content lives with the page (feature-guides.ts and the page's own steps).
 */
export type HelpGuide = { id: string; title: MessageKey; route: Route };
export const HELP_GUIDES: readonly HelpGuide[] = [
  { id: "daily", title: "help.guide.daily", route: "daily" },
  { id: "shop", title: "help.guide.shop", route: "shop" },
  { id: "draw", title: "help.guide.draw", route: "draw" },
  { id: "inventory", title: "help.guide.inventory", route: "inventory" },
  { id: "quests", title: "help.guide.quests", route: "quests" },
  { id: "achievements", title: "help.guide.achievements", route: "achievements" },
];
