// FIRST-LOAD-3: the algorithm names without the algorithms. ai.ts carries the trained PPO/v4 weights and the DP kernel
// (about 110 KB compressed); screens that only need the names import this file, so the home screen does not download them.
import distilledStatus from "./distilled-status.json";
const allAlgorithms = [
  "Random",
  "Greedy",
  "Expectimax",
  "MCTS",
  "PPO",
  "DP Expert",
  "Win DP",
  "Win DP v2",
  "Win DP v4-D",
  "Distilled Policy",
  "Distilled PPO",
] as const;
export type Algorithm = (typeof allAlgorithms)[number];
export const algorithms = allAlgorithms.filter((a) =>
  a === "Distilled Policy" || a === "Distilled PPO" ? distilledStatus[a] : true,
);
