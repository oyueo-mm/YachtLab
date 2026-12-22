#!/usr/bin/env node
/**
 * CI-1.2: decides whether a main commit needs a production Worker release, and whether the automatic path may
 * do it (D-100). Pure functions are exported for tests; the CLI is used by deploy-online-worker-auto.yml.
 *
 *  - Worker inputs = every file esbuild bundles from worker/src/index.ts (type-only imports are erased, so a
 *    UI-only change to a shared type file does not count) + the Worker config; the dependency lock only when
 *    the bundle contains npm packages.
 *  - Guarded lines (RA-SO-4): in any other Worker source file, a changed line that reads a security variable, a
 *    data-deleting or payout switch, or wires the payout engine (`guardedLine`) also needs the manual release.
 *  - Guarded inputs need the manual release workflow (D-143, narrowing D-100): only what a release cannot take back
 *    or what touches secrets and permissions. `worker/wrangler.toml` is guarded unless the ONLY change is a value
 *    of ALLOW-LISTED feature flags / bounded limits in `[vars]` (AUTO_VARS), or an additive Durable Object change
 *    (new SQLite classes with exactly their new bindings, D-144; see `configChange`/`additiveMigration`); other bindings,
 *    Durable Object migrations, compatibility settings, routes, security variables (origins, sign-in return
 *    address, admin approval, anything secret-like), data-deleting switches (cleanup flags), removed variables and
 *    unknown variables stay manual. Admin roles/permissions and payout code outside every policy fingerprint stay
 *    manual. D-300: economy code, including payout files whose policy is fingerprinted (PAYOUT_CODE), is released
 *    automatically; policy-gate.mjs requires every live policy fingerprint and switch to carry owner approval
 *    evidence, and guarded lines (payout wiring, D-301 destructive storage lines) stay manual.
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

/** Inputs whose change needs a reviewed manual release (D-100, narrowed by D-143, D-219 and D-300). */
export const GUARDED = [
  /^worker\/wrangler\.toml$/, // bindings, DO migrations, security vars; plain [vars] edits and additive DO classes are automatic
  /^worker\/src\/admin\/roles\.ts$/, // admin roles and permissions (who may approve payouts) — permission change
  // D-307 (QA after #198): the sign-in and admin re-authentication trust boundary. A change here can remove an identity,
  // session or re-auth check without touching a secret name or a payout line, so it is a security policy change.
  /^worker\/src\/oidc\.ts$/, // Google OIDC verification, tokens, hashing
  /^worker\/src\/accounts-api\.ts$/, // sign-in, sessions, admin re-auth endpoints
  /^worker\/src\/admin\/api\.ts$/, // admin endpoints and their re-auth / role checks
  /^worker\/src\/admin\/store\.ts$/, // admin sessions and re-auth records
  /^worker\/src\/account\.ts$/, // member sessions, login codes, session lifetime and cap (D-307 revised)
  // D-300 (PR #198 verification H-1): payout code that NO policy fingerprint covers stays manual. Its amounts, one-time
  // limits and in-file policy constants (welcome grants, guest wallet policy, admin payouts) can change without any
  // fingerprint or guarded line changing, so an automatic release could issue unapproved currency (a D-220 owner item).
  /^worker\/src\/economy\.ts$/, // ledger, welcome/new-user grants, draw duplicates
  /^worker\/src\/grants\.ts$/, // grant engine: the fingerprint covers its exported sources/limits, not the code enforcing them (#198 H-1b)
  // #198 H-1c: the fingerprint drops functions and the probe runs only applyMatch, so payout FUNCTIONS (offline rewards,
  // achievements, quest rerolls, attendance once-per-day) are not covered: these two stay manual like on main
  /^src\/economy\/live\/rewards\.ts$/, // match rewards, quests, achievements, applyOffline
  /^src\/economy\/retention\/policy\.ts$/, // claimAttendance and streak logic
  /^worker\/src\/retention\.ts$/, // retention payout store (amounts come from the fingerprinted policy, limits live here)
  /^worker\/src\/admin\/grant-port\.ts$/, // admin payouts
  /^worker\/src\/guest-wallet\.ts$/, // guest wallet trust/welcome/merge, GUEST_WALLET_POLICY (not fingerprinted)
  /^worker\/src\/offline-play\.ts$/, // offline tickets and replay
];
/**
 * D-300 (owner 2026-11-29, DEVOPS-2 "Worker 코드 … 자동 배포"): payout files that export only DATA a policy fingerprint
 * covers completely are released automatically like other Worker code (rule, #198 H-1c: a file is automatic only when
 * every exported payout function is probed; the fingerprint drops functions), under three conditions the release enforces:
 *  1. the policy gate passes: the fingerprint of the file's own policy group (rewards: offline.ts; daily: daily/contract.ts) and every live payout switch carry
 *     owner approval evidence (policy-gate.mjs, policy-trust.mjs);
 *  2. RA-SO-4 guarded lines are unchanged (payout wiring such as GRANT_SOURCES, APPROVED_POLICY, `new RewardGrants`);
 *  3. CI, the economy ledger integrity tests and the independent verification thread (guide §4) stay required.
 * Everything with payout logic in functions (rewards.ts, retention/policy.ts and the Worker payout files) stays in
 * GUARDED. The release summary and record name the automatic files ("payout code changed").
 */
export const PAYOUT_CODE = [
  /^src\/economy\/live\/offline\.ts$/, // offline amounts (data only): `rewards` fingerprint (OFFLINE)
  /^src\/daily\/contract\.ts$/, // daily reward approval (data only): `daily` fingerprint
];
/** D-219 switched guards: guest-wallet.ts and offline-play.ts are always guarded since D-300 (their switches are on). */
export const SWITCHED_GUARDS = [];
/**
 * The policy approval ledger (D-143). D-219: a change to it is no longer a guarded input; each entry must carry owner
 * approval evidence instead (policy-trust.mjs), so editing the ledger alone approves nothing.
 */
export const LEDGER_PATH = "docs/operations/policy-approvals.json";

export const WRANGLER = "worker/wrangler.toml";
/**
 * `[vars]` keys that are not plain feature flags: security settings, and switches that delete data (an irreversible
 * cleanup such as FRIEND_RESIDUE_CLEANUP). Changing, adding or removing them stays on the manual path.
 */
export const GUARDED_VARS = ["ALLOWED_ORIGINS", "APP_URL", "ADMIN_APPROVAL", "DAILY_SECRET_FROM", "FRIEND_RESIDUE_CLEANUP"];
// D-143 names any variable containing KEY (RA-SO-4: was only `_KEY$|^KEY_`); OIDC/ISSUER cover the sign-in issuer.
const SECRET_LIKE = /SECRET|TOKEN|PASSWORD|CREDENTIAL|PRIVATE|KEY|ACCOUNT|AUTH|ORIGIN|URL|CLEANUP|DELETE|PURGE|WIPE|ERASE|RESIDUE|CLIENT|OIDC|ISSUER/;
/** D-219 (PR #171 verification L-2): an UNKNOWN variable named like a permission or bypass is never automatic. */
const PERMISSION_LIKE = /ADMIN|ROLE|OWNER|PERMISSION|BYPASS|SKIP|ALLOW/;
/** Worker secrets set in the Cloudflare dashboard (never in wrangler.toml). */
export const KNOWN_SECRETS = ["ADMIN_ACCOUNTS", "AUTH_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "DAILY_SECRET", "DAILY_SECRET_PREVIOUS"];
const flag = (...values) => (v) => values.includes(v);
const limit = (min, max) => (v) => /^[1-9][0-9]{0,9}$/.test(v) && Number(v) >= min && Number(v) <= max;
/**
 * ALLOW-LIST of `[vars]` the automatic path may change (#151 verification M-3): known feature flags with their
 * accepted values and service limits within Workers-Free-safe bounds (about 2× today's value at most). Any other
 * name — a new variable, a secret-like name — or a value outside these rules stays manual. Policy switches here are
 * additionally checked against the approval ledger (policy-gate.mjs).
 */
export const AUTO_VARS = {
  ECONOMY: flag("on", "off"), DICE_DRAW: flag("on", "off"), RETENTION: flag("on", "off"), DAILY: flag("on", "off"), DAILY_RANKING: flag("on", "off"),
  GUEST_WALLET: flag("on", "off"), OFFLINE_REWARDS: flag("on", "off"),
  ADMIN_WRITES: flag("on", "off"), FEEDBACK_BOARD: flag("on", "off"), MAILBOX: flag("on", "off"), NOTICES: flag("on", "off"),
  SOCIAL_V2: flag("on", "off"), SERVER_AI: flag("on", "off"), ECONOMY_QUOTE: flag("required", "off"),
  ADMIN_REWARD_POLICY: (v) => /^[A-Za-z0-9._-]{1,40}$/.test(v),
  TURN_TIMEOUT_MS: limit(15_000, 300_000), MAX_ROOMS: limit(1, 100), DAILY_ROOM_LIMIT: limit(1, 600), DAILY_AI_LIMIT: limit(1, 200),
  DAILY_PARTICIPANT_LIMIT: limit(1, 1_000), DAILY_PRACTICE_PER_DAY: limit(1, 10), CREATE_PER_MINUTE: limit(1, 10), JOIN_PER_MINUTE: limit(1, 60),
  LOBBY_IDLE_MS: limit(60_000, 3_600_000), FINISHED_IDLE_MS: limit(60_000, 3_600_000), PLAYING_IDLE_MS: limit(600_000, 172_800_000),
  ROOM_MAX_AGE_MS: limit(3_600_000, 345_600_000),
};
/** Payout/policy switches whose `=== "on"` meaning the policy gate relies on (policy-gate.mjs POLICY_VARS). */
export const POLICY_SWITCHES = ["ECONOMY", "DICE_DRAW", "RETENTION", "MAILBOX", "ADMIN_WRITES", "ADMIN_REWARD_POLICY", "FEEDBACK_BOARD", "NOTICES", "GUEST_WALLET", "OFFLINE_REWARDS", "ONBOARDING", "REFERRAL", "PLAY_STATS"];
/**
 * RA-SO-4: guarded LINES of otherwise automatic Worker code. The manual path protects the VALUE of security variables,
 * data-deleting switches and payout switches, and the payout engine files; but the code that reads those values (e.g.
 * the FRIEND_RESIDUE_CLEANUP default, the TEST_OIDC_ISSUER check) and that wires the payout engine (approved grant
 * sources, retention policy, the C5 master switch handed to admin payouts) lives in ordinary Worker files. A change
 * that adds, removes or edits such a line is manual; a file that cannot be read at both commits is manual (fail closed).
 */
export function guardedLine(raw) {
  // a leading block comment does not make the rest of the line a comment (#161 verification M-1)
  const line = raw.replace(/^\s*(\/\*.*?\*\/\s*)+/, "");
  if (!line.trim() || /^\s*(\/\/|\/\*|\*)/.test(line)) return false; // comment-only lines
  const sensitive = (name) => GUARDED_VARS.includes(name) || KNOWN_SECRETS.includes(name) || POLICY_SWITCHES.includes(name) || SECRET_LIKE.test(name);
  // env.X, env?.X, env["X"] / env['X']
  for (const m of line.matchAll(/\benv\s*(?:\?\.|\.)\s*([A-Z][A-Z0-9_]*)\b|\benv\s*(?:\?\.)?\[\s*["'`]([A-Z][A-Z0-9_]*)["'`]\s*\]/g)) {
    if (sensitive(m[1] ?? m[2])) return true;
  }
  // any other use on a line that names `env` (destructuring `{ AUTH_SECRET: key } = env`, spreads `{ ...env, X: … }`)
  if (/\benv\b/.test(line) && [...line.matchAll(/\b([A-Z][A-Z0-9_]{2,})\b/g)].some((m) => sensitive(m[1]))) return true;
  // the names of secrets and security variables are specific enough to guard on any line (multi-line destructuring)
  if ([...line.matchAll(/\b([A-Z][A-Z0-9_]{2,})\b/g)].some((m) => GUARDED_VARS.includes(m[1]) || KNOWN_SECRETS.includes(m[1]))) return true;
  if (destructiveStorageLine(line)) return true;
  return /\bnew\s+(RewardGrants|RetentionStore|EconomyStore)\b|\b(APPROVED_SOURCES|APPROVED_POLICY|GRANT_SOURCES)\b|\brewardsOn\s*:/.test(line);
}

/**
 * D-301: stored-data changes inside Durable Objects. Additive schema changes in code — `CREATE TABLE/INDEX [IF NOT
 * EXISTS]`, `ALTER TABLE … ADD COLUMN`, new keys — are released automatically (they cannot remove data and older code
 * ignores them). A changed line that can DESTROY or rewrite stored data in bulk is a guarded line (manual release,
 * "비가역 데이터 변경"): `DROP TABLE/INDEX/VIEW/TRIGGER`, `ALTER TABLE … DROP|RENAME`, `DELETE FROM <t>`
 * without a WHERE on the same line, `UPDATE <t> SET …` without a WHERE on the same line, and the Durable Object
 * storage call `deleteAll()`. Per-row deletes and updates with a WHERE stay automatic (account deletion, expiry purges).
 * A multi-line statement whose WHERE is on another line is treated as destructive (fail closed, only when changed).
 */
export function destructiveStorageLine(line) {
  const sql = line.toUpperCase();
  if (/\bDROP\s+(TABLE|INDEX|VIEW|TRIGGER)\b/.test(sql)) return true;
  if (/\bALTER\s+TABLE\b[^;]*\b(DROP|RENAME)\b/.test(sql)) return true;
  if (/\bDELETE\s+FROM\s+["`]?[A-Z_][A-Z0-9_]*["`]?/.test(sql) && !/\bWHERE\b/.test(sql)) return true;
  if (/\bUPDATE\s+["`]?[A-Z_][A-Z0-9_]*["`]?\s+SET\b/.test(sql) && !/\bWHERE\b/.test(sql)) return true;
  return /\.\s*deleteAll\s*\(/.test(line);
}
/**
 * D-307 (revised after QA): auth code inside the big Worker entry file. Two layers, both fail closed:
 * - `line`: any added, removed or edited line naming an auth identifier (comments included);
 * - `regions`: every line (trimmed) between `// release-guard:auth begin` and `// release-guard:auth end` markers, so an edit
 *   with no keyword (`return false` -> `return true`) inside an auth block is manual too. A marker that is added,
 *   removed or unbalanced changes the region list and is manual as well.
 * Residual: an auth check written outside the markers without any listed identifier is caught only by review.
 */
export const FILE_LINE_GUARDS = [
  {
    file: /^worker\/src\/index\.ts$/,
    line: /authenticat|adminReauth|adminSettings|sessionUser|handleAdminRoute|authConfig|sameText|ADMIN_TOKEN|ADMIN_ACCOUNTS|legacyTokenRoutes|authorization|\bauth\b|!me\b|release-guard/i,
    regions: true,
  },
];
const REGION_BEGIN = /\/\/\s*release-guard:auth begin\b/, REGION_END = /\/\/\s*release-guard:auth end\b/;
/** The text of each marked auth region in order; null when the markers are unbalanced (fail closed). */
export function authRegions(text) {
  const out = [];
  let cur = null;
  for (const raw of (text ?? "").replace(/\r\n/g, "\n").split("\n")) {
    if (REGION_BEGIN.test(raw)) {
      if (cur) return null;
      cur = [];
    } else if (REGION_END.test(raw)) {
      if (!cur) return null;
      out.push(cur.join("\n"));
      cur = null;
    } else if (cur) cur.push(raw.trim());
  }
  return cur ? null : out;
}
function regionsChanged(before, after) {
  const a = authRegions(before), b = authRegions(after);
  if (!a || !b) return true;
  return a.length !== b.length || a.some((r, i) => r !== b[i]);
}
const guardedLines = (text) => (text ?? "").replace(/\r\n/g, "\n").split("\n").map((l) => l.trim()).filter(guardedLine).sort();
/** D-307: whether the lines matching `re` (comments included: fail closed) differ between the two versions. */
function fileLinesChanged(before, after, re) {
  const pick = (text) => (text ?? "").replace(/\r\n/g, "\n").split("\n").map((l) => l.trim()).filter((l) => re.test(l)).sort();
  const a = pick(before), b = pick(after);
  return a.length !== b.length || a.some((l, i) => l !== b[i]);
}
/** True when the guarded lines of a Worker source file differ between the two versions. */
export function guardedLinesChanged(before, after) {
  const a = guardedLines(before), b = guardedLines(after);
  return a.length !== b.length || a.some((l, i) => l !== b[i]);
}
const SOURCE = /\.(ts|tsx|js|mjs|cjs|mts|cts)$/;

/** D-219: a value a new plain variable may take automatically (flags, modes, small numbers, short ids). */
const PLAIN_VALUE = /^[A-Za-z0-9._:-]{0,64}$/;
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
 * @returns {{ kind: "same" | "vars" | "migration" | "guarded", vars: string[], migrations: string[], reason?: string }}
 */
export function configChange(before, after) {
  const read = parseConfig;
  const a = read(before), b = read(after);
  if (!a || !b) return { kind: "guarded", vars: [], migrations: [], reason: "Worker config could not be read strictly" };
  let migrations = [];
  if (a.outside !== b.outside) {
    const added = additiveMigration(a.outside, b.outside);
    if (!added) return { kind: "guarded", vars: [], migrations: [], reason: "Worker config outside [vars] changed (bindings, migrations or settings)" };
    // a new binding must not take the name of a variable, a secret or anything secret-like (#151 verification M-4)
    const taken = new Set([...a.vars.keys(), ...b.vars.keys(), ...GUARDED_VARS, ...Object.keys(AUTO_VARS), ...KNOWN_SECRETS]);
    const clash = added.bindings.filter((n) => !/^[A-Z][A-Z0-9_]*$/.test(n) || taken.has(n) || SECRET_LIKE.test(n));
    if (clash.length) return { kind: "guarded", vars: [], migrations: [], reason: `new binding names clash with variables or secrets (${clash.join(", ")})` };
    migrations = added.migrations;
  }
  const names = [...new Set([...a.vars.keys(), ...b.vars.keys()])].filter((k) => a.vars.get(k) !== b.vars.get(k)).sort();
  const security = names.filter((k) => GUARDED_VARS.includes(k) || SECRET_LIKE.test(k));
  if (security.length) return { kind: "guarded", vars: names, migrations, reason: `security variables changed (${security.join(", ")})` };
  // releases run `wrangler deploy --keep-vars`: a variable removed from the file stays live, so a removal is manual
  const removed = names.filter((k) => !b.vars.has(k));
  if (removed.length) return { kind: "guarded", vars: names, migrations, reason: `variables removed (${removed.join(", ")}); --keep-vars keeps them live` };
  // D-219: allow-listed flags and limits keep their rules; any OTHER plain variable (not security-like, a short plain
  // value) may be added or changed automatically. Policy switches are checked against the ledger as well.
  const outside = names.filter((k) => (AUTO_VARS[k] ? !AUTO_VARS[k](b.vars.get(k)) : !PLAIN_VALUE.test(b.vars.get(k)) || KNOWN_SECRETS.includes(k) || PERMISSION_LIKE.test(k)));
  if (outside.length) return { kind: "guarded", vars: names, migrations, reason: `variables outside the automatic rules or their bounds (${outside.join(", ")})` };
  if (migrations.length) return { kind: "migration", vars: names, migrations };
  if (names.length === 0) return { kind: "same", vars: [], migrations: [] };
  return { kind: "vars", vars: names, migrations: [] };
}

const BINDING_HEADER = "[[durable_objects.bindings]]";
const MIGRATION_HEADER = "[[migrations]]";
const STR = /^([a-z_]+) = "([A-Za-z][A-Za-z0-9_]*)"$/;
const CLASS_LIST = /^(new_sqlite_classes|new_classes) = \[\s*((?:"[A-Za-z][A-Za-z0-9_]*"\s*,?\s*)+)\]$/;
const classList = (line) => {
  const m = CLASS_LIST.exec(line);
  return m ? { kind: m[1], classes: [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]) } : null;
};
function blocks(outside) {
  const out = [{ header: "", lines: [] }];
  for (const line of outside.split("\n").filter(Boolean)) {
    if (line.startsWith("[")) out.push({ header: line, lines: [] });
    else out[out.length - 1].lines.push(line);
  }
  return out;
}
const same = (x, y) => x.header === y.header && x.lines.join("\n") === y.lines.join("\n");

/**
 * D-144: an ADDITIVE Durable Object change — every existing table of the Worker config is unchanged and in place, and
 * the only additions are new `[[durable_objects.bindings]]` tables (exactly `name` + `class_name`) and new trailing
 * `[[migrations]]` tables (exactly `tag` + `new_sqlite_classes`) that create exactly the classes those bindings use.
 * Such a release cannot delete, rename or move stored data (only `deleted_classes` destroys data; renames and
 * transfers move it), but it does move the rollback floor: Cloudflare refuses rollbacks to versions before a class
 * lifecycle change. Anything else — deleted/renamed/transferred classes, KV-backed `new_classes`, edited or reordered
 * tables, a binding to an existing class, `exports` — returns null (manual).
 * @returns {{ migrations: string[], bindings: string[] } | null}  "tag: Class, Class" per added migration and the new
 *   binding names, or null
 */
export function additiveMigration(beforeOutside, afterOutside) {
  const A = blocks(beforeOutside), B = blocks(afterOutside);
  const added = [];
  let i = 0;
  for (const block of B) {
    if (i < A.length && same(A[i], block)) { i++; continue; }
    added.push(block);
  }
  if (i !== A.length || added.length === 0) return null;
  if (B.some((b) => /^\[+exports\b/.test(b.header) || b.lines.some((l) => /^exports\b/.test(l)))) return null;
  const known = new Set(A.flatMap((b) => b.lines.map(classList).filter(Boolean).flatMap((c) => c.classes)));
  const tags = new Set(A.filter((b) => b.header === MIGRATION_HEADER).flatMap((b) => b.lines.map((l) => STR.exec(l)).filter((m) => m?.[1] === "tag").map((m) => m[2])));
  const bindingNames = new Set(A.filter((b) => b.header === BINDING_HEADER).flatMap((b) => b.lines.map((l) => STR.exec(l)).filter((m) => m?.[1] === "name").map((m) => m[2])));
  const boundClasses = [], createdClasses = [], out = [], newBindings = [];
  for (const block of added) {
    if (block.lines.length !== 2) return null;
    if (block.header === BINDING_HEADER) {
      const kv = Object.fromEntries(block.lines.map((l) => STR.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
      if (Object.keys(kv).sort().join() !== "class_name,name" || bindingNames.has(kv.name)) return null;
      bindingNames.add(kv.name);
      newBindings.push(kv.name);
      boundClasses.push(kv.class_name);
    } else if (block.header === MIGRATION_HEADER) {
      const tag = block.lines.map((l) => STR.exec(l)).find((m) => m?.[1] === "tag")?.[2];
      const list = block.lines.map(classList).find(Boolean);
      if (!tag || !list || list.kind !== "new_sqlite_classes" || tags.has(tag)) return null;
      tags.add(tag);
      createdClasses.push(...list.classes);
      out.push(`${tag}: ${list.classes.join(", ")}`);
    } else return null;
  }
  // new migrations must come after every existing one (they apply in file order)
  const order = B.filter((b) => b.header === MIGRATION_HEADER);
  const firstNew = order.findIndex((b) => added.includes(b));
  if (firstNew >= 0 && order.slice(firstNew).some((b) => !added.includes(b))) return null;
  const created = new Set(createdClasses);
  if (created.size !== createdClasses.length || createdClasses.some((c) => known.has(c))) return null;
  if (boundClasses.length !== created.size || boundClasses.some((c) => !created.has(c)) || new Set(boundClasses).size !== boundClasses.length) return null;
  return { migrations: out, bindings: newBindings };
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
 *   commits; without it a Worker config change and any Worker source change are guarded (fail closed)
 * @returns {{ kind: "none" | "auto" | "manual", worker: string[], guarded: string[], vars: string[], migrations: string[], payout: string[] }}
 */
export function planRelease(changed, inputs, readConfig) {
  const set = new Set(inputs);
  const worker = changed.filter((f) => set.has(f));
  const vars = [], migrations = [];
  const guarded = worker.filter((f) => {
    if (!GUARDED.some((re) => re.test(f))) {
      if (!SOURCE.test(f)) return false;
      if (!readConfig) return true; // RA-SO-4: cannot compare the guarded lines (fail closed)
      try {
        const { before, after } = readConfig(f);
        if (guardedLinesChanged(before, after)) return true;
        const local = FILE_LINE_GUARDS.find((g) => g.file.test(f));
        if (!local) return false;
        return fileLinesChanged(before, after, local.line) || (!!local.regions && regionsChanged(before, after));
      } catch {
        return true;
      }
    }
    if (f !== WRANGLER || !readConfig) return true;
    let change;
    try {
      const { before, after } = readConfig(f);
      change = configChange(before, after);
    } catch {
      return true;
    }
    vars.push(...change.vars);
    migrations.push(...(change.migrations ?? []));
    return change.kind === "guarded";
  });
  // D-300: payout implementation released automatically (policy gate + guarded lines); named in the summary and record
  const payout = worker.filter((f) => PAYOUT_CODE.some((re) => re.test(f)) && !guarded.includes(f));
  return { kind: worker.length === 0 ? "none" : guarded.length ? "manual" : "auto", worker, guarded, vars, migrations, payout };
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

/**
 * D-215: the run that made a deployment, from this pipeline's short annotation `git:<16 hex> r:<run>/<attempt>`
 * (complete, never truncated: a shortened run id could name another run). Older or truncated annotations → null.
 */
export function releaseRun(message) {
  const m = /^git:([0-9a-f]{16}) r:([1-9]\d{0,19})\/([1-9]\d{0,3})$/.exec(message ?? "");
  return m ? { commit: m[1], run: Number(m[2]), attempt: Number(m[3]) } : null;
}

/**
 * D-215/D-219: the files that decide whether and how a release happens (the trust boundary). The automatic path
 * releases only while each of them is byte-identical to the commit of the last owner-approved manual release, so a
 * commit cannot weaken a gate and release itself in the same run. The approval ledger is no longer one of them
 * (D-219): its entries need owner approval evidence of their own (policy-trust.mjs).
 */
export const RELEASE_CONTROLS = [
  "scripts/ci/auto-deploy-online-worker.mjs",
  "scripts/ci/deploy-online-worker.mjs",
  "scripts/ci/worker-release-plan.mjs",
  "scripts/ci/worker-release-lock.mjs",
  "scripts/ci/policy-gate.mjs",
  "scripts/ci/policy-trust.mjs",
  "scripts/ci/policy-approval.mjs",
  "scripts/ci/worker-artifact.mjs",
  "scripts/ci/worker-public-checks.mjs",
  "scripts/ci/release-review.mjs",
  "scripts/ci/release-controls.mjs",
  "scripts/ci/wait-pages.mjs",
  "scripts/ci/workers-plan.mjs",
  "scripts/ci/classify-changes.mjs",
  ".github/workflows/deploy-online-worker-auto.yml",
  ".github/workflows/deploy-online-worker.yml",
  ".github/workflows/policy-approval.yml",
];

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
  for (const m of plan.migrations) console.error(`migration (additive) ${m}`);
  for (const f of plan.worker) console.error(`${plan.guarded.includes(f) ? "guarded" : "worker "} ${f}`);
}
