#!/usr/bin/env node
/**
 * Event-only PR watcher (TOKEN-EFFICIENCY-1, D-901). A plain program, no model calls.
 *
 *   node scripts/ci/pr-events.mjs watch [--loop SEC] [--max-minutes M] [--agent-only] [--repo owner/name]
 *   node scripts/ci/pr-events.mjs once  [--agent-only]
 *
 * Why: an agent that re-reads "gh pr list / checks" every few minutes pays the whole thread context on every turn
 * (cache reads were 98% of the project's tokens) to learn that nothing changed. This script does the reading and
 * prints one line ONLY when something changed. Run it as a background Monitor (stdout line = one notification) and end
 * the turn; the agent wakes only on a line. Read-only: it merges, updates and enables nothing (merge-watch.mjs drain
 * does the safe write step, also without a model).
 *
 * A line is marked ACT when a person/agent must do something (author fix, verification record, hold removal);
 * everything else (CI running, behind, ready, merged) is INFO and hidden by --agent-only.
 */
import { loadOpen } from "./merge-watch.mjs";
import { primaryCause } from "./merge-queue.mjs";

const ACT_CAUSES = new Set(["fix", "verify"]);

/** What identifies a PR's situation; any change of this is an event. */
export function snapshot(results) {
  const snap = {};
  for (const r of results) {
    const { cause, codes } = primaryCause(r);
    snap[r.number] = { head: String(r.head ?? "").slice(0, 7), cause, codes: [...codes].sort().join(","), auto: r.autoMerge === true, title: String(r.title ?? "").slice(0, 50) };
  }
  return snap;
}

/** Events between two snapshots. `prev` null = first pass (no events, just the baseline). */
export function diffSnapshots(prev, next) {
  if (!prev) return [];
  const ev = [];
  for (const [n, now] of Object.entries(next)) {
    const was = prev[n];
    if (!was) { ev.push({ pr: n, level: "INFO", text: `new ${now.title} [${now.cause}${now.codes ? ": " + now.codes : ""}]` }); continue; }
    if (was.cause === now.cause && was.codes === now.codes && was.head === now.head && was.auto === now.auto) continue;
    const act = ACT_CAUSES.has(now.cause) && (was.cause !== now.cause || was.codes !== now.codes || was.head !== now.head);
    const parts = [];
    if (was.head !== now.head) parts.push(`head ${was.head}->${now.head}`);
    if (was.cause !== now.cause || was.codes !== now.codes) parts.push(`${was.cause}->${now.cause}${now.codes ? " (" + now.codes + ")" : ""}`);
    if (was.auto !== now.auto) parts.push(`auto-merge ${now.auto ? "on" : "off"}`);
    ev.push({ pr: n, level: act ? "ACT" : "INFO", text: `${now.title} ${parts.join("; ")}` });
  }
  for (const [n, was] of Object.entries(prev)) if (!next[n]) ev.push({ pr: n, level: "INFO", text: `closed or merged (${was.title})` });
  return ev;
}

export const formatEvent = (e, now = new Date()) => `${now.toISOString().slice(11, 19)} ${e.level} #${e.pr} ${e.text}`;

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const repo = args.includes("--repo") ? args[args.indexOf("--repo") + 1] : process.env.GITHUB_REPOSITORY ?? "oyueo-mm/YachtLab";
  const agentOnly = args.includes("--agent-only");
  const loopSec = Math.max(120, Number(args[args.indexOf("--loop") + 1]) || 180);
  const maxMin = args.includes("--max-minutes") ? Number(args[args.indexOf("--max-minutes") + 1]) : 240;
  if (cmd !== "watch" && cmd !== "once") { console.error("usage: pr-events.mjs watch [--loop SEC] [--max-minutes M] [--agent-only] | once"); process.exit(2); }
  const until = Date.now() + maxMin * 60000;
  let prev = null;
  for (;;) {
    try {
      const { results } = await loadOpen(repo);
      const next = snapshot(results);
      if (!prev) console.log(`${new Date().toISOString().slice(11, 19)} BASE ${Object.keys(next).length} open PR(s); ACT=${Object.entries(next).filter(([, s]) => ACT_CAUSES.has(s.cause)).map(([n]) => "#" + n).join(" ") || "none"}`);
      for (const e of diffSnapshots(prev, next)) if (!agentOnly || e.level === "ACT") console.log(formatEvent(e));
      prev = next;
    } catch (err) {
      console.log(`${new Date().toISOString().slice(11, 19)} WARN read failed: ${String(err.message).split("\n")[0].slice(0, 120)}`);
    }
    if (cmd === "once" || Date.now() + loopSec * 1000 > until) break;
    await new Promise((r) => setTimeout(r, loopSec * 1000));
  }
}
