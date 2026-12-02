#!/usr/bin/env node
/**
 * VISUAL-QA-1: which slice of the full layout matrix a change needs (D-855~, docs/operations/UI-QUALITY-POLICY.md §4).
 *
 * The per-PR browser run already includes the core layout checks (tests/ui/visual-qa*.spec.ts: 6 sizes). The full matrix
 * (17 sizes × 7 modes + popups + long names, tests/visual-qa/matrix.spec.ts) is a separate stage so CI time does not grow with
 * every combination. This picks the part of it a change can affect, from the changed paths:
 *
 *   scope=none   nothing that draws the board changed (docs, server, tests of other areas, non-visual code): the core checks are enough
 *   scope=slice  modes=<comma list> classes=<comma list>: only those modes at those screen classes
 *   scope=full   the whole matrix (shared layout CSS, the layout tests themselves, unknown CSS)
 *
 * A path no rule knows is judged by its kind: unknown CSS → a smoke slice (solo-ai + online-1v1 on phone portrait and desktop);
 * unknown code → none. A wrong "none" only skips the extra stage; the core checks and the nightly full matrix still run, so a
 * regression is caught at the latest by the nightly run.
 *
 * Usage: node scripts/ci/visual-qa-plan.mjs <changed path list (NUL or newline separated) | -> [--json]
 */
import { readFileSync } from "node:fs";

export const MODES = ["solo-ai", "local-2", "local-4", "online-1v1", "online-3p", "online-4p", "spectate"];
export const CLASSES = ["phone-portrait", "phone-landscape", "tablet", "desktop"];
const ONLINE = ["online-1v1", "online-3p", "online-4p", "spectate"];
const OFFLINE = ["solo-ai", "local-2", "local-4"];

/** Highest-priority rule first. `full` beats every slice. */
export const RULES = [
  { id: "layout-tests", path: /^(tests\/ui\/layout\/|tests\/visual-qa\/|playwright\.visual-qa\.config\.ts$|scripts\/ci\/visual-qa-|\.github\/workflows\/visual-qa-)/, full: true },
  { id: "shared-layout-css", path: /^src\/(styles|responsive|play-table|table-v4|game-flow|matte|shell)\.css$|^src\/ui\/(layout-base|kit|ui1-common|score-align)\.css$/, full: true },
  { id: "portrait", path: /^src\/(ui\/portrait|mobile-play|mobile-play-v2|mobile-2026-11|mobile-a4)\.css$/, modes: MODES, classes: ["phone-portrait"] },
  { id: "landscape", path: /^src\/ui\/landscape[\w-]*\.css$/, modes: MODES, classes: ["phone-landscape", "tablet"] },
  { id: "header", path: /^src\/shell\/(header[\w-]*|navigation)\.css$|^src\/shell\/(Header|Nav)\w*\.tsx$/, modes: ["solo-ai", "online-1v1"], classes: CLASSES },
  { id: "online-board", path: /^src\/online\.css$|^src\/play\/(Online\w*|SeatChips|TableSeats|online-entry\.css)/, modes: ONLINE, classes: CLASSES },
  { id: "quick-bar", path: /^src\/(social\/(quick-bar\.css|quick\.ts)|play\/SocialDock\.tsx)$/, modes: ["online-1v1", "online-3p", "online-4p"], classes: CLASSES },
  { id: "multi", path: /^src\/play\/multi-[\w-]+\.css$|^src\/(MultiScoreboard|LocalGame)\.tsx$/, modes: ["local-4", "online-3p", "online-4p"], classes: CLASSES },
  { id: "solo-board", path: /^src\/play\/(solo\.css|SoloGame\.tsx|HumanGame\.tsx)$|^src\/(Scoreboard|MobileScoreSheet|MobileQuickScore|QuickPicks)\.tsx$/, modes: OFFLINE, classes: CLASSES },
  { id: "dice-canvas", path: /^src\/(dice3d\/|DiceArea\.tsx|PhysicalDice\.tsx|dice-motion\.ts|dice3d-loader\.ts|play\/tray-canvas\.ts)/, modes: ["solo-ai", "online-1v1"], classes: ["phone-portrait", "phone-landscape", "desktop"] },
  { id: "cosmetics", path: /^src\/(cosmetics-[\w-]+|items[\w-]*)\.css$|^src\/(board-fx|board-grain|fx-clock|fx-quality)\.ts$/, modes: ["solo-ai", "online-1v1"], classes: ["phone-portrait", "desktop"] },
  { id: "match-result", path: /^src\/(match-result\/|ui\/match-(popup|result)\.css)/, modes: ["solo-ai", "local-2"], classes: CLASSES },
];

const STYLE_ONLY = /^src\/.*\.css$/;

/** → { scope, modes, classes, reasons } for a list of changed paths. */
export function plan(paths) {
  const list = paths.map((p) => p.trim()).filter(Boolean);
  const out = { scope: "none", modes: new Set(), classes: new Set(), reasons: [] };
  const take = (modes, classes, why) => {
    out.scope = out.scope === "full" ? "full" : "slice";
    modes.forEach((m) => out.modes.add(m));
    classes.forEach((c) => out.classes.add(c));
    out.reasons.push(why);
  };
  if (list.length === 0) return { scope: "full", modes: MODES, classes: CLASSES, reasons: ["empty change list"] };
  for (const p of list) {
    const rule = RULES.find((r) => r.path.test(p));
    if (rule?.full) { out.scope = "full"; out.reasons.push(`${p}: ${rule.id}`); continue; }
    if (rule) { take(rule.modes, rule.classes, `${p}: ${rule.id}`); continue; }
    if (STYLE_ONLY.test(p)) take(["solo-ai", "online-1v1"], ["phone-portrait", "desktop"], `${p}: unknown stylesheet → smoke slice`);
  }
  if (out.scope === "full") return { scope: "full", modes: MODES, classes: CLASSES, reasons: out.reasons };
  return { scope: out.scope, modes: MODES.filter((m) => out.modes.has(m)), classes: CLASSES.filter((c) => out.classes.has(c)), reasons: out.reasons };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const source = process.argv[2] ?? "-";
  let text = "";
  try { text = readFileSync(source === "-" ? 0 : source, "utf8"); } catch { text = ""; }
  const r = plan(text.split(text.includes("\0") ? "\0" : /\r?\n/));
  if (process.argv.includes("--json")) console.log(JSON.stringify(r));
  else {
    console.log(`scope=${r.scope}`);
    console.log(`modes=${r.scope === "full" ? "" : r.modes.join(",")}`);
    console.log(`classes=${r.scope === "full" ? "" : r.classes.join(",")}`);
    // file names are untrusted text: keep the log line to a safe alphabet (no workflow commands, no line breaks)
    console.log(`reasons=${r.reasons.slice(0, 8).join("; ").replace(/[^\w./@+ :;,-]/g, "?").replace(/::/g, ": ")}`);
  }
}
