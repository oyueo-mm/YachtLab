#!/usr/bin/env node
/**
 * PUZZLE-4 follow-up (OWNER 12-16): watch the daily puzzle banks so they never run dry. Read-only.
 *   node scripts/daily/bank-runway.mjs check [--today YYYY-MM-DD] [--warn 21] [--fail 14] [--json]
 * Counts the scheduled days left after today (KST) in the main bank and in the 4th-puzzle overlay (src/daily/puzzles/slot4-bank.json),
 * the shorter one counts. Also looks for gaps (a date from the overlay start to the main bank's end without its 4th puzzle) and for
 * fingerprint duplicates across the three banks. Exit 1 below --fail days, a gap or a duplicate; a warning annotation below --warn.
 * Extending: npx tsx scripts/daily/seal-puzzles.ts   (PUZZLE-SEAL-1: adds a batch after the last sealed day, keeps the earlier ones)
 * The plain banks below are frozen; their generators stay for the reproducibility tests:
 *   npx tsx scripts/daily/generate-puzzles.ts --days <N>   (existing days stay byte-identical; the duel overlay's main-bank fingerprint then changes: regenerate with generate-duel-puzzles.ts --check)
 *   npx tsx scripts/daily/generate-slot4-puzzles.ts        (4th puzzles for every main-bank date; --check verifies reproducibility)
 *   npx vitest run tests/daily-puzzles.test.ts tests/daily-puzzle4.test.ts   (exact solver, duplicates, 보통 4th puzzle checks)
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p) => JSON.parse(readFileSync(new URL("../../" + p, import.meta.url), "utf8"));
const day = (d) => Date.parse(d + "T00:00:00Z") / 86_400_000;
export const kstToday = (now = Date.now()) => new Date(now + 9 * 3600_000).toISOString().slice(0, 10);

/** @param {{main:any, duel:any, slot4:any, sealed?:any}} banks */
export function runway({ sealed, ...banks }, today, { warn = 21, fail = 14 } = {}) {
  const mainDates = Object.keys(banks.main.schedule).sort();
  const slot4Dates = Object.keys(banks.slot4.schedule).sort();
  const mainLast = mainDates.at(-1), slot4Last = slot4Dates.at(-1);
  const gaps = [];
  for (let d = slot4Dates[0]; d && d <= mainLast; d = new Date(Date.parse(d + "T00:00:00Z") + 86_400_000).toISOString().slice(0, 10)) if (!banks.slot4.schedule[d]) gaps.push(d);
  const seen = new Map(), dups = [];
  for (const [name, b] of Object.entries(banks)) for (const p of Object.values(b.puzzles)) {
    if (seen.has(p.fingerprint) && seen.get(p.fingerprint) !== p.id) dups.push(`${name}:${p.id} = ${seen.get(p.fingerprint)}`);
    else seen.set(p.fingerprint, p.id);
  }
  // PUZZLE-SEAL-1: sealed days are complete (all four puzzles, checked when they were made); only their dates are readable
  const sealedDates = (sealed?.batches ?? []).flatMap((b) => Object.keys(b.days)).sort(), sealedLast = sealedDates.at(-1) ?? null;
  for (let i = 1; i < sealedDates.length; i++) if (day(sealedDates[i]) !== day(sealedDates[i - 1]) + 1) gaps.push(`sealed after ${sealedDates[i - 1]}`);
  const plainLast = slot4Last && slot4Last < mainLast ? slot4Last : mainLast;
  if (sealedLast && day(sealedDates[0]) > day(plainLast) + 1) gaps.push(`between ${plainLast} and ${sealedDates[0]}`);
  const lastCovered = sealedLast && sealedLast > plainLast ? sealedLast : plainLast;
  const daysLeft = Math.max(0, day(lastCovered) - day(today));
  const level = gaps.length || dups.length || daysLeft < fail ? "fail" : daysLeft < warn ? "warn" : "ok";
  return { today, mainLast, slot4Last: slot4Last ?? null, sealedLast, daysLeft, gaps, dups, level, warn, fail };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const opt = (n, d) => (a.includes("--" + n) ? a[a.indexOf("--" + n) + 1] : d);
  const r = runway({ main: read("src/daily/puzzles/bank.json"), duel: read("src/daily/puzzles/duel-bank.json"), slot4: read("src/daily/puzzles/slot4-bank.json"), sealed: read("src/daily/puzzles/sealed-bank.json") }, opt("today", kstToday()), { warn: Number(opt("warn", 21)), fail: Number(opt("fail", 14)) });
  if (a.includes("--json")) console.log(JSON.stringify(r));
  else console.log(`puzzle banks: ${r.daysLeft} day(s) left (main until ${r.mainLast}, 4th puzzle until ${r.slot4Last}, sealed until ${r.sealedLast ?? "-"}) · ${r.level}${r.gaps.length ? ` · gaps ${r.gaps.join(",")}` : ""}${r.dups.length ? ` · duplicates ${r.dups.join("; ")}` : ""}`);
  if (r.level === "warn") console.log(`::warning::Puzzle bank has ${r.daysLeft} days left (warn below ${r.warn}). Extend it: see scripts/daily/bank-runway.mjs header.`);
  if (r.level === "fail") {
    console.log(`::error::Puzzle bank runway is below ${r.fail} days or has gaps/duplicates. Extend it: see scripts/daily/bank-runway.mjs header.`);
    process.exit(1);
  }
}
