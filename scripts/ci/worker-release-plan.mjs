#!/usr/bin/env node
/**
 * CI-1.2: decides whether a main commit needs a production Worker release, and whether the automatic path may
 * do it (D-100). Pure functions are exported for tests; the CLI is used by deploy-online-worker-auto.yml.
 *
 *  - Worker inputs = every file esbuild bundles from worker/src/index.ts (type-only imports are erased, so a
 *    UI-only change to a shared type file does not count) + the Worker config; the dependency lock only when
 *    the bundle contains npm packages.
 *  - Guarded inputs need the manual release workflow (D-143, narrowing D-100): only what a release cannot take back
 *    or what touches secrets and permissions. `worker/wrangler.toml` is guarded unless the ONLY change is a value
 *    of ALLOW-LISTED feature flags / bounded limits in `[vars]` (AUTO_VARS, see `configChange`); bindings,
 *    Durable Object migrations, compatibility settings, routes, security variables (origins, sign-in return
 *    address, admin approval, anything secret-like), data-deleting switches (cleanup flags), removed variables and
 *    unknown variables stay manual. Admin roles/permissions, the payout/pricing implementation files and the policy
 *    approval ledger stay manual. Other economy code is released automatically; policy-gate.mjs additionally
 *    requires the policy fingerprints and switches to be recorded as approved.
 *
 * Usage: node scripts/ci/worker-release-plan.mjs <deployed sha> <head sha>
 *   prints `worker=<none|auto|manual>` and the matching paths; exits 1 when the range cannot be read.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { relative, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../..");

/** Always Worker inputs even though esbuild does not report them. */
export const WORKER_EXTRA_INPUTS = ["worker/wrangler.toml", "worker/tsconfig.json"];
/** Added only when the bundle contains npm packages (today it bundles none: the lock only pins the toolchain). */
export const PACKAGE_INPUTS = ["package-lock.json", "package.json"];

/** Inputs whose change needs a reviewed manual release (D-100, narrowed by D-143). */
export const GUARDED = [
  /^worker\/wrangler\.toml$/, // bindings, DO migrations, security vars; allow-listed [vars] edits are released automatically
  /^worker\/src\/admin\/roles\.ts$/, // admin roles and permissions (who may approve payouts) — permission change
  // Payout and pricing IMPLEMENTATION: a code change here cannot be proven payout-neutral by a fingerprint
  // (independent verification of #151, H-1), so it keeps the owner's manual approval.
  /^worker\/src\/economy\.ts$/, // ledger, welcome/new-user grants, draw duplicates
  /^src\/economy\/live\/(config|rewards|draw|catalog)\.ts$/, // match rewards, quests, achievements, prices, draw odds, price rules (H-2)
  /^worker\/src\/(grants|retention)\.ts$/, // non-match grant engine, retention payouts
  /^src\/economy\/retention\/policy\.ts$/, // attendance / streak amounts
  /^worker\/src\/admin\/grant-port\.ts$/, // admin payouts
  /^src\/daily\/contract\.ts$/, // daily reward approval
];
/** The policy approval ledger (D-143): a change to it is itself an approval, so it is released only by the owner. */
export const LEDGER_PATH = "docs/operations/policy-approvals.json";

export const WRANGLER = "worker/wrangler.toml";
/**
 * `[vars]` keys that are not plain feature flags: security settings, and switches that delete data (an irreversible
 * cleanup such as FRIEND_RESIDUE_CLEANUP). Changing, adding or removing them stays on the manual path.
 */
export const GUARDED_VARS = ["ALLOWED_ORIGINS", "APP_URL", "ADMIN_APPROVAL", "DAILY_SECRET_FROM", "FRIEND_RESIDUE_CLEANUP"];
const SECRET_LIKE = /SECRET|TOKEN|PASSWORD|CREDENTIAL|PRIVATE|_KEY$|^KEY_|ACCOUNT|AUTH|ORIGIN|URL|CLEANUP|DELETE|PURGE|WIPE|ERASE|RESIDUE|CLIENT/;
const flag = (...values) => (v) => values.includes(v);
const limit = (min, max) => (v) => /^[1-9][0-9]{0,9}$/.test(v) && Number(v) >= min && Number(v) <= max;
/**
 * ALLOW-LIST of `[vars]` the automatic path may change (#151 verification M-3): known feature flags with their
 * accepted values and service limits within Workers-Free-safe bounds (about 2× today's value at most). Any other
 * name — a new variable, a secret-like name — or a value outside these rules stays manual. Policy switches here are
 * additionally checked against the approval ledger (policy-gate.mjs).
 */
export const AUTO_VARS = {
  ECONOMY: flag("on", "off"), DICE_DRAW: flag("on", "off"), RETENTION: flag("on", "off"), DAILY: flag("on", "off"),
  ADMIN_WRITES: flag("on", "off"), FEEDBACK_BOARD: flag("on", "off"), MAILBOX: flag("on", "off"), NOTICES: flag("on", "off"),
  SOCIAL_V2: flag("on", "off"), SERVER_AI: flag("on", "off"), ECONOMY_QUOTE: flag("required", "off"),
  ADMIN_REWARD_POLICY: (v) => /^[A-Za-z0-9._-]{1,40}$/.test(v),
  TURN_TIMEOUT_MS: limit(15_000, 300_000), MAX_ROOMS: limit(1, 100), DAILY_ROOM_LIMIT: limit(1, 600), DAILY_AI_LIMIT: limit(1, 200),
  DAILY_PARTICIPANT_LIMIT: limit(1, 1_000), DAILY_PRACTICE_PER_DAY: limit(1, 10), CREATE_PER_MINUTE: limit(1, 10), JOIN_PER_MINUTE: limit(1, 60),
  LOBBY_IDLE_MS: limit(60_000, 3_600_000), FINISHED_IDLE_MS: limit(60_000, 3_600_000), PLAYING_IDLE_MS: limit(600_000, 172_800_000),
  ROOM_MAX_AGE_MS: limit(3_600_000, 345_600_000),
};
const PLAIN_VAR = /^([A-Z][A-Z0-9_]*) = "([^"\\]*)"$/;

/** Strict reading of wrangler.toml: everything outside `[vars]` as text, and the plain `[vars]` entries. null = unreadable. */
export function parseConfig(text) {
  if (typeof text !== "string") return null;
  if (/"""|'''/.test(text)) return null;
  const lines = text.replace(/\r\n/g, "\n").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const outside = [], vars = new Map();
  let inVars = false, seen = 0;
  for (const line of lines) {
    if (line.startsWith("[")) {
      inVars = line === "[vars]";
      if (inVars && ++seen > 1) return null;
      if (!inVars) outside.push(line);
      continue;
    }
    if (!inVars) { outside.push(line); continue; }
    const m = PLAIN_VAR.exec(line);
    if (!m || vars.has(m[1])) return null;
    vars.set(m[1], m[2]);
  }
  if (outside.some((l) => /^vars\s*[.=]/.test(l) || /^\[[^\]]*\bvars\b/.test(l))) return null;
  return { outside: outside.join("\n"), vars };
}

/** The plain `[vars]` of a wrangler.toml, or null when it cannot be read strictly. */
export const tomlVars = (text) => parseConfig(text)?.vars ?? null;

/**
 * Classifies a `worker/wrangler.toml` change. Returns "vars" only when everything outside the `[vars]` table is
 * identical (comments and blank lines ignored) and every changed, added or removed variable is a plain
 * `NAME = "value"` line whose name is not a security setting. Anything it cannot read that strictly — multi-line
 * strings, a second `[vars]`, inline tables, dotted keys, odd lines — is "guarded" (fail closed).
 * @param {string | null | undefined} before  file at the active release commit (null: missing)
 * @param {string | null | undefined} after   file at the release candidate
 * @returns {{ kind: "same" | "vars" | "guarded", vars: string[], reason?: string }}
 */
export function configChange(before, after) {
  const read = parseConfig;
  const a = read(before), b = read(after);
  if (!a || !b) return { kind: "guarded", vars: [], reason: "Worker config could not be read strictly" };
  if (a.outside !== b.outside) return { kind: "guarded", vars: [], reason: "Worker config outside [vars] changed (bindings, migrations or settings)" };
  const names = [...new Set([...a.vars.keys(), ...b.vars.keys()])].filter((k) => a.vars.get(k) !== b.vars.get(k)).sort();
  if (names.length === 0) return { kind: "same", vars: [] };
  const security = names.filter((k) => GUARDED_VARS.includes(k) || SECRET_LIKE.test(k));
  if (security.length) return { kind: "guarded", vars: names, reason: `security variables changed (${security.join(", ")})` };
  // releases run `wrangler deploy --keep-vars`: a variable removed from the file stays live, so a removal is manual
  const removed = names.filter((k) => !b.vars.has(k));
  if (removed.length) return { kind: "guarded", vars: names, reason: `variables removed (${removed.join(", ")}); --keep-vars keeps them live` };
  const outside = names.filter((k) => !AUTO_VARS[k]?.(b.vars.get(k)));
  if (outside.length) return { kind: "guarded", vars: names, reason: `variables outside the automatic allow-list or its bounds (${outside.join(", ")})` };
  return { kind: "vars", vars: names };
}

export async function workerInputs(root = ROOT) {
  const { build } = await import("esbuild");
  const result = await build({
    absWorkingDir: root,
    entryPoints: ["worker/src/index.ts"],
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    logLevel: "silent",
    external: ["cloudflare:*", "node:*"],
    mainFields: ["module", "main"],
    conditions: ["workerd", "worker", "browser"],
  });
  const all = Object.keys(result.metafile.inputs).map((f) => relative(root, resolve(root, f)));
  const files = all.filter((f) => !f.startsWith("node_modules/") && !f.startsWith(".."));
  const packages = all.some((f) => f.startsWith("node_modules/")) ? PACKAGE_INPUTS : [];
  return [...new Set([...files, ...WORKER_EXTRA_INPUTS, ...packages])].sort();
}

/**
 * @param {string[]} changed  paths changed between the active release and the candidate
 * @param {string[]} inputs   Worker inputs of the candidate
 * @param {(path: string) => { before: string | null, after: string | null }} [readConfig]  file contents at both
 *   commits; without it a Worker config change is always guarded (fail closed)
 * @returns {{ kind: "none" | "auto" | "manual", worker: string[], guarded: string[], vars: string[] }}
 */
export function planRelease(changed, inputs, readConfig) {
  const set = new Set([...inputs, LEDGER_PATH]);
  const worker = changed.filter((f) => set.has(f));
  const vars = [];
  const guarded = worker.filter((f) => {
    if (f === LEDGER_PATH) return true;
    if (!GUARDED.some((re) => re.test(f))) return false;
    if (f !== WRANGLER || !readConfig) return true;
    let change;
    try {
      const { before, after } = readConfig(f);
      change = configChange(before, after);
    } catch {
      return true;
    }
    vars.push(...change.vars);
    return change.kind === "guarded";
  });
  return { kind: worker.length === 0 ? "none" : guarded.length ? "manual" : "auto", worker, guarded, vars };
}

/** Reads a file at two commits with git (null when it does not exist there). */
export function gitConfigReader(git, from, to) {
  const show = (sha, path) => {
    const r = git("show", `${sha}:${path}`);
    return r.status === 0 ? r.stdout : null;
  };
  return (path) => ({ before: show(from, path), after: show(to, path) });
}

/**
 * The commit (full SHA or a 16-hex prefix, resolved with git by the caller) recorded by this pipeline's release
 * annotation, or null. Formats:
 *  - `git:<16 hex> r:<run>/<attempt>` (current, short enough for Cloudflare's annotation limit);
 *  - `git:<40 hex> actions:<run>/<attempt>` (before 2026-11-28), and Cloudflare's truncation of it, which keeps the
 *    full SHA and cuts somewhere inside ` actions:<run>/<attempt>` (INT-1 run 46181152673).
 * Anything else (dashboard deploys, rollbacks, a bare `git:<sha>`) ⇒ null.
 */
export function deployedCommit(message) {
  const text = message ?? "";
  const short = /^git:([0-9a-f]{16}) r:\d+\/\d+$/.exec(text);
  if (short) return short[1];
  const long = /^git:([0-9a-f]{40})( .*)$/.exec(text);
  if (!long) return null;
  const rest = long[2];
  const full = /^ actions:\d+\/\d+$/.test(rest);
  const truncated = " actions:".startsWith(rest) || /^ actions:\d+(\/\d*)?$/.test(rest);
  return full || truncated ? long[1] : null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [from, to] = process.argv.slice(2);
  let changed;
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", from, to], { cwd: ROOT, stdio: "ignore" });
    changed = execFileSync("git", ["diff", "--no-renames", "--name-only", from, to], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
  } catch {
    console.error(`Cannot read the range ${from}..${to} (not an ancestor or missing history).`);
    process.exit(1);
  }
  const git = (...args) => spawnSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const plan = planRelease(changed, await workerInputs(), gitConfigReader(git, from, to));
  console.log(`worker=${plan.kind}`);
  if (plan.vars.length) console.error(`vars    ${plan.vars.join(", ")}`);
  for (const f of plan.worker) console.error(`${plan.guarded.includes(f) ? "guarded" : "worker "} ${f}`);
}
