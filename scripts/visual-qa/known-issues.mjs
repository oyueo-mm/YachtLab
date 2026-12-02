#!/usr/bin/env node
/**
 * VISUAL-QA-1: update tests/ui/layout/known-issues.json from a recorded run.
 *
 *   VQA_RECORD_DIR=/tmp/vqa npx playwright test tests/ui/visual-qa.spec.ts --project=desktop   # records what fires, asserts nothing
 *   node scripts/visual-qa/known-issues.mjs /tmp/vqa            # prints the change (dry run)
 *   gh run download <run> --pattern 'visual-qa-evidence-*' --dir /tmp/ev && node scripts/visual-qa/known-issues.mjs /tmp/ev   # from a CI run: fonts/rendering differ from a laptop, so record the list there
 *   node scripts/visual-qa/known-issues.mjs /tmp/vqa --write    # applies a change that only REMOVES rules (a fix landed)
 *   node scripts/visual-qa/known-issues.mjs /tmp/vqa --write --allow-add --owner <rule>=<track> …   # a new known defect (say why in the PR)
 *
 * The list is a ratchet (tests/ui/layout/known.ts): it may only shrink. Adding needs --allow-add and an owner per new rule.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FILE = join(dirname(fileURLToPath(import.meta.url)), "../../tests/ui/layout/known-issues.json");

export function merge(known, records, { allowAdd = false, owners = {} } = {}) {
  const next = { owners: { ...known.owners, ...owners }, scenarios: { ...known.scenarios } };
  const added = [], removed = [];
  for (const { key, rules } of records) {
    const before = new Set(known.scenarios[key] ?? []);
    const after = new Set(rules);
    for (const r of after) if (!before.has(r)) added.push(`${key}: +${r}`);
    for (const r of before) if (!after.has(r)) removed.push(`${key}: -${r}`);
    if (after.size) next.scenarios[key] = [...after].sort();
    else delete next.scenarios[key];
  }
  const missingOwner = [...new Set(Object.values(next.scenarios).flat())].filter((r) => !next.owners[r]);
  if (added.length && !allowAdd) throw new Error(`the list may only shrink; new rules need --allow-add:\n  ${added.join("\n  ")}`);
  if (missingOwner.length) throw new Error(`no owner for: ${missingOwner.join(", ")} (--owner <rule>=<track>)`);
  const usedOwners = new Set(Object.values(next.scenarios).flat());
  for (const r of Object.keys(next.owners)) if (!usedOwners.has(r)) delete next.owners[r];
  return { next, added, removed };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith("--") && !a.includes("="));
  const owners = Object.fromEntries(args.filter((a) => /^[\w-]+=/.test(a)).map((a) => a.split(/=(.*)/s).slice(0, 2)));
  // `dir` may be a flat record folder (VQA_RECORD_DIR), a downloaded CI evidence tree (…/vqa-records/*.json), or job logs (*.log /
  // a log file) with `VQA-RECORD {"key":…,"rules":[…]}` lines: `gh api repos/<r>/actions/jobs/<id>/logs > shard1.log`
  const files = (d) => (statSync(d).isDirectory() ? readdirSync(d).flatMap((f) => files(join(d, f))) : /\.(json|log|txt)$/.test(d) ? [d] : []);
  const ok = (j) => typeof j?.key === "string" && Array.isArray(j.rules);
  const records = files(dir).flatMap((f) => {
    const text = readFileSync(f, "utf8");
    if (f.endsWith(".json")) { try { const j = JSON.parse(text); return ok(j) ? [j] : []; } catch { return []; } }
    return [...text.matchAll(/VQA-RECORD (\{.*\})/g)].flatMap((m) => { try { const j = JSON.parse(m[1]); return ok(j) ? [j] : []; } catch { return []; } });
  });
  if (!records.length) { console.error(`no scenario records under ${dir}`); process.exit(1); }
  const known = JSON.parse(readFileSync(FILE, "utf8"));
  let result;
  try { result = merge(known, records, { allowAdd: args.includes("--allow-add"), owners }); } catch (e) { console.error(e.message); process.exit(1); }
  console.log(`${result.added.length} added, ${result.removed.length} removed`);
  for (const l of [...result.added, ...result.removed]) console.log("  " + l);
  if (args.includes("--write")) {
    const sorted = { owners: result.next.owners, scenarios: Object.fromEntries(Object.entries(result.next.scenarios).sort(([a], [b]) => a.localeCompare(b))) };
    writeFileSync(FILE, JSON.stringify(sorted, null, 1) + "\n");
    console.log("written " + FILE);
  }
}
