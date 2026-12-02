/**
 * VISUAL-QA-1: the ratchet of known layout defects.
 *
 * The first run of the checks on main found real defects that other tracks are fixing (MOBILE-REGRESSION-2, MOBILE-S21-1,
 * QUICK-BAR-UX-2, …). They are listed in `known-issues.json` per scenario (`<mode>|<viewport>` → rules that fire there) so the gate is
 * green today and still strict:
 *   - a rule that fires and is NOT listed          → the test fails (a new regression);
 *   - a listed rule that no longer fires           → the test fails too ("stale entry"): the fix landed, delete the entry so the
 *     rule becomes a hard gate for that scenario. A fix PR therefore carries its own regression test.
 * The list may only shrink. Adding an entry needs an owner and a reason (`owners`), and says so in the PR.
 */
import known from "./known-issues.json" with { type: "json" };

export type KnownIssues = { owners: Record<string, string>; scenarios: Record<string, string[]> };
export const KNOWN: KnownIssues = known as KnownIssues;

export const scenarioKey = (mode: string, viewport: string) => `${mode}|${viewport}`;

export type Judgement = { unexpected: string[]; stale: string[]; known: string[] };

/** `found` = the fail-level rules that fired anywhere in the scenario; `listed` = its entry in known-issues.json. */
export function judge(found: Iterable<string>, listed: readonly string[] = []): Judgement {
  const got = new Set(found);
  const want = new Set(listed);
  return {
    unexpected: [...got].filter((r) => !want.has(r)).sort(),
    stale: [...want].filter((r) => !got.has(r)).sort(),
    known: [...got].filter((r) => want.has(r)).sort(),
  };
}

export function ownerOf(rule: string, issues: KnownIssues = KNOWN): string {
  return issues.owners[rule] ?? "unassigned";
}
