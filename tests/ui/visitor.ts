// General regression cases start as returning visitors. Onboarding covers a fresh browser separately.
/**
 * Page tours already seen. A first-visit tour opens 0.5 s after the page is ready, so on a slow runner it could
 * open in the middle of an unrelated test (e.g. after a reload in tests/ui/economy.spec.ts) and be counted as
 * a stray dialog. First visits are covered by tests/ui/onboarding-shop.spec.ts (shop, draw) and
 * tests/ui/a4-profile.spec.ts (inventory, quests, achievements), which pass their own list. "rewards" has no first-visit case: its tour opened mid-test on slow runners (rewards-mobile 44px check).
 */
export const SEEN_TOURS = ["shop", "draw", "inventory", "quests", "achievements", "daily", "rewards"] as const;
export function returningVisitorState(origin = "http://127.0.0.1:5173", tours: readonly string[] = SEEN_TOURS) {
  return { cookies: [], origins: [{ origin, localStorage: [
    { name: "yachtlab.visited.v1", value: "1" },
    { name: "yachtlab.coach.v1", value: JSON.stringify(Object.fromEntries(tours.map((id) => [id, 1]))) },
    // The game review tutorial was already seen for both kinds (tests/ui/review-tour.spec.ts covers a first review).
    { name: "yachtlab.review-tour.v1", value: JSON.stringify({ solo: "done", match: "done" }) },
  ] }] };
}
