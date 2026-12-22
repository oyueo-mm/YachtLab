import { SCENARIOS } from "../match-result/fixtures";
import { MatchResultPanel } from "../match-result/MatchResultPanel";
import type { ReviewStats } from "../match-result/result-review";

/** `?scene=<fixture id>`: the real result popup with the example matches of src/match-result/fixtures.ts (no real match, no analysis). */
export default function ResultScene({ id }: { id: string }) {
  const scenario = SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
  const { input } = scenario;
  const solo = input.mode === "solo";
  const values = [{ accuracy: 92.4, luck: 12.5 }, { accuracy: 78.1, luck: -8.2 }, { accuracy: 88.6, luck: 3.1 }, { accuracy: 64.9, luck: -3.2 }];
  const stats: ReviewStats = { state: "ready", unit: solo ? "pt" : "%p", seats: input.seats.map((_, i) => values[i % values.length]) };
  const none = () => undefined;
  return (
    <main className="design-result-scene">
      <MatchResultPanel input={input} reviewStats={stats} sound="off" actions={{ onRematch: none, onReview: none, onShare: none, onHome: none }} />
    </main>
  );
}
