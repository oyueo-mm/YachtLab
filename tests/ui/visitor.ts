// General regression cases start as returning visitors. Onboarding covers a fresh browser separately.
export function returningVisitorState(origin = "http://127.0.0.1:5173") {
  return { cookies: [], origins: [{ origin, localStorage: [
    { name: "yachtlab.visited.v1", value: "1" },
    // The shop / draw tours were already seen (tests/ui/onboarding-shop.spec.ts covers a first visit).
    { name: "yachtlab.coach.v1", value: JSON.stringify({ shop: 1, draw: 1 }) },
    // The game review tutorial was already seen for both kinds (tests/ui/review-tour.spec.ts covers a first review).
    { name: "yachtlab.review-tour.v1", value: JSON.stringify({ solo: "done", match: "done" }) },
  ] }] };
}
