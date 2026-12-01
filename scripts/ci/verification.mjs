/**
 * Verification-record helpers shared by merge-readiness.mjs and delivery-api.mjs (kept apart so the two do not import
 * each other). See merge-readiness.mjs for the record format and rules.
 */
import { RISKS } from "./pr-risk.mjs";

export const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
export const VERIFY_LINE = /^YACHTLAB-VERIFY\s+((?:[a-z_]+=\S+\s*)+)$/m;
export function parseVerification(body) {
  const m = VERIFY_LINE.exec(String(body ?? ""));
  if (!m) return null;
  const kv = Object.fromEntries(m[1].trim().split(/\s+/).map((p) => p.split(/=(.*)/s).slice(0, 2)));
  if (!/^[0-9a-f]{40}$/.test(kv.sha ?? "") || !RISKS.includes(kv.risk) || !/^\d+$/.test(kv.blockers ?? "")) return null;
  return { sha: kv.sha, risk: kv.risk, result: kv.result, blockers: Number(kv.blockers), scope: kv.scope ?? "" };
}

/** Latest valid record for exactly this head from trusted authors (others and stale heads are reported, not used). */
export function findVerification(comments, headSha) {
  const records = [];
  for (const c of comments ?? []) {
    if (!TRUSTED.has(c.author_association)) continue;
    const v = parseVerification(c.body);
    if (v) records.push({ ...v, at: c.created_at, url: c.html_url ?? null });
  }
  const forHead = records.filter((r) => r.sha === headSha).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { current: forHead[0] ?? null, stale: records.filter((r) => r.sha !== headSha).length };
}

/**
 * Documentation files whose merge conflicts are placement only: decisions, lessons, one task record each. For these the
 * comparison ignores the order and blank lines of the added/removed lines and the `updated_at` timestamp, so resolving
 * an append-at-the-end conflict (or taking the newer timestamp) does not count as a change of the PR's own work. The
 * SET of added and removed lines must still be identical. Code, workflows, scripts, tests and anything else keep the
 * exact comparison (D-679).
 */
export const PLACEMENT_ONLY = [
  /^docs\/context\/(DECISIONS|LESSONS)\.md$/,
  /^docs\/context\/decisions\/D-[A-Za-z0-9-]+\.md$/,
  /^docs\/context\/tasks\/[A-Z0-9-]+\.json$/,
];
const isPlacementOnly = (name) => PLACEMENT_ONLY.some((re) => re.test(name));

/** Added/removed lines per file with hunk headers dropped (line numbers move when main changes above the PR's hunks). */
export function changeFingerprint(files) {
  const out = new Map();
  for (const f of files ?? []) {
    if (typeof f.patch !== "string") return null; // unreadable diff ⇒ cannot compare
    let lines = f.patch.split("\n").filter((l) => /^[+-]/.test(l));
    if (isPlacementOnly(f.filename)) {
      lines = lines
        .map((l) => l.replace(/\s+$/, ""))
        .filter((l) => l.slice(1).trim() !== "" && !/^"updated_at"\s*:/.test(l.slice(1).trim()))
        .sort();
    }
    out.set(f.filename, `${f.status ?? ""}|${f.previous_filename ?? ""}\n${lines.join("\n")}`); // a rename is part of the change
  }
  return out;
}

/**
 * True when the PR's own change (its diff against its merge base) is identical at two heads: the later head only
 * brought main in. Anything unreadable, truncated or different is false (do not inherit when unsure).
 */
export function samePrChange(filesThen, filesNow, { complete = true } = {}) {
  if (!complete) return false;
  const a = changeFingerprint(filesThen), b = changeFingerprint(filesNow);
  if (!a || !b || a.size === 0 || a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

/**
 * The record a later head may inherit: the NEWEST trusted record for any other commit, and only if it is a pass with
 * no open blockers. A later fail (or blocked) record for any earlier commit wins over an older pass, so a PR that
 * failed verification once is never carried over by a main merge. Null when unsure.
 */
export function pickInheritable(comments, headSha) {
  const records = [];
  for (const c of comments ?? []) {
    if (!TRUSTED.has(c.author_association)) continue;
    const v = parseVerification(c.body);
    if (v) records.push({ ...v, at: c.created_at });
  }
  if (records.some((r) => r.sha === headSha)) return null; // the head has its own record
  const newest = records.sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  return newest && newest.result === "pass" && newest.blockers === 0 ? newest : null;
}
