import type { Insight } from "./explain";

/**
 * PASS-1 prototype: who may receive a deep strategy insight (EXPLAIN-2 §7). Pure functions, no I/O, NOT connected
 * to any route — activation needs the payment/legal prerequisites in docs/monetization/PASS-1-INSIGHT.md.
 *
 * The rule the design rests on: the insight text and numbers exist only on the server. A locked client receives a
 * "teaser" that names the KINDS of analysis available and nothing else (no numbers, no text, no evidence), so the
 * lock cannot be bypassed by reading the page. The gate decides on server-side facts only.
 */
export type AccessContext = {
  /** Feature switch (Worker variable); anything but exactly "on" is off. */
  flag: string | undefined;
  /** The caller is a signed-in member (insights are never served to guests). */
  member: boolean;
  /** The member holds an active (not revoked) insight entitlement. */
  entitled: boolean;
  /** The member's own answer is already stored, or the puzzle's day is closed — the same rule that releases the answer key. */
  answerReleased: boolean;
  /** The puzzle was withdrawn by an operator. */
  withdrawn: boolean;
};
export type AccessDecision =
  | { access: "full" }
  | { access: "teaser"; reason: "not-entitled" }
  | { access: "none"; reason: "off" | "guest" | "answer-not-released" | "withdrawn" };

export function decideInsightAccess(c: AccessContext): AccessDecision {
  if (c.flag !== "on") return { access: "none", reason: "off" };
  if (c.withdrawn) return { access: "none", reason: "withdrawn" };
  if (!c.member) return { access: "none", reason: "guest" };
  // never before the answer is released: the insight reveals the best action
  if (!c.answerReleased) return { access: "none", reason: "answer-not-released" };
  return c.entitled ? { access: "full" } : { access: "teaser", reason: "not-entitled" };
}

export type Teaser = { kinds: { kind: string; label: string }[]; count: number };
const LABELS: Record<string, string> = {
  accounting: "차이가 어디서 나오는지", bonus: "상단 보너스 확률", spread: "점수 변동성", reach: "족보 달성 확률",
  counterfactual: "조건을 바꾸면 달라지는 정답", cell: "칸의 가치", "win-tradeoff": "평균과 승률의 차이", "switch-point": "정답이 바뀌는 상대 점수",
};
/** What a locked client may see: kinds only. Deliberately drops text, evidence and checks. */
export function teaserOf(insight: Insight): Teaser {
  const kinds = [...new Set(insight.claims.map((c) => c.kind).filter((k) => k !== "need"))].map((kind) => ({ kind, label: LABELS[kind] ?? kind }));
  return { kinds, count: kinds.length };
}
