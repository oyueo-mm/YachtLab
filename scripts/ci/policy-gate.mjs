#!/usr/bin/env node
/**
 * D-143 policy gate: economy/reward code may be released automatically, but a release whose POLICY (reward amounts,
 * prices, draw odds, grant sources and limits, retention and daily reward approval) or policy SWITCHES (payouts,
 * admin functions) are not recorded as approved in `docs/operations/policy-approvals.json` must not be.
 *
 *  - `policySnapshot(root)` (credential-free prepare job / tests) bundles the policy modules with esbuild, evaluates
 *    them and fingerprints their exported DATA plus a fixed behaviour probe of the live match rewards. Refactors that
 *    keep the data and the probe's grants unchanged keep the fingerprint; any change to what players are paid,
 *    charged or offered changes it.
 *  - `checkPolicy(snapshot, vars, ledger)` compares a snapshot and the Worker `[vars]` with the ledger. Already
 *    approved states pass without asking again; anything else is a problem (→ manual release, and red unit tests).
 *
 * Ledger entries are added only with the owner's recorded approval (`ref` = the owner's message or decision).
 * `status: "inert"` accepts a fingerprint of reward rules that cannot pay out under the candidate's switches (see
 * GROUPS); turning such a group on therefore needs an `approved` entry for its exact fingerprint.
 *
 * Usage: node scripts/ci/policy-gate.mjs   prints the snapshot of the working tree and checks it.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../..");
export const LEDGER = "docs/operations/policy-approvals.json";
export const LEDGER_SCHEMA = "yachtlab-policy-approvals-v1";

const on = (get, name) => get(name) === "on";
/**
 * Policy groups → modules, whether the group is GATED (an automatic release needs a ledger entry for its exact
 * fingerprint) and when it can pay anything (the Worker's own runtime gates). D-219: a group that cannot pay needs no
 * entry at all; once it can pay it needs an `approved` entry with owner approval evidence for its exact fingerprint.
 *  - rewards: match rewards, quests, achievements, offline-play rewards (amounts) — always live, gated.
 *  - draw: draw cost, hands, tiers and odds — live while ECONOMY and DICE_DRAW are on, gated.
 *  - catalog: shop prices, tier prices, upgrade costs, slots, season items — RECORDED, NOT GATED (D-219, owner
 *    2026-11-29: catalog, prices and upgrade costs are released automatically after verification and CI).
 *  - grants: the non-match payout engine (sources, limits); pays only through the C5 master switch
 *    (ECONOMY and RETENTION on) or admin writes.
 *  - retention: C5 amounts (APPROVED_POLICY); pays only when ECONOMY and RETENTION are on.
 *  - daily: daily-content reward approval; pays only when the module itself says DAILY_REWARDS_APPROVED.
 */
export const GROUPS = {
  rewards: { modules: ["src/economy/live/config.ts", "src/economy/live/rewards.ts", "src/economy/live/offline.ts"], gated: true, active: () => true },
  draw: { modules: ["src/economy/live/draw.ts", "src/economy/live/seasons.ts"], gated: true, active: (get) => on(get, "ECONOMY") && on(get, "DICE_DRAW") },
  catalog: { modules: ["src/economy/live/catalog.ts", "src/economy/live/config.ts", "src/economy/live/seasons.ts"], gated: false, active: () => true },
  grants: { modules: ["worker/src/grants.ts"], gated: true, active: (get) => (on(get, "ECONOMY") && on(get, "RETENTION")) || on(get, "ADMIN_WRITES") },
  retention: { modules: ["src/economy/retention/policy.ts"], gated: true, active: (get) => on(get, "ECONOMY") && on(get, "RETENTION") },
  daily: { modules: ["src/daily/contract.ts"], gated: true, active: (_get, flag) => flag === true },
};

/**
 * Worker switches that start payouts or admin functions. The Worker treats them as active only for the value shown
 * (`=== "on"`, or any non-empty ADMIN_REWARD_POLICY); every other value is off and always allowed (kill switch).
 */
/** History only: D-219 split "economy" into rewards / draw / catalog. Its entries are kept and never matched. */
export const RETIRED_GROUPS = ["economy"];

export const POLICY_VARS = {
  FEEDBACK_BOARD: (v) => v === "on", // suggestion board with adoption rewards (admin function)
  NOTICES: (v) => v === "on", // admin-authored public notices
  ECONOMY: (v) => v === "on",
  DICE_DRAW: (v) => v === "on",
  RETENTION: (v) => v === "on",
  MAILBOX: (v) => v === "on",
  ADMIN_WRITES: (v) => v === "on",
  ADMIN_REWARD_POLICY: (v) => (v ?? "").trim() !== "",
  GUEST_WALLET: (v) => v === "on", // guest wallet earning, shop and link (D-198; GW-P3@1)
  OFFLINE_REWARDS: (v) => v === "on", // verified offline play rewards (D-233; OFF-O2@1)
  ONBOARDING: (v) => v === "on", // ONBOARDING-1 new-player mission rewards (ONB-1; needs OWNER-confirmed amounts)
  REFERRAL: (v) => v === "on", // REFERRAL-1 friend referral reward (REF-1; 500 coins each side, default off)
  PLAY_STATS: (v) => v === "on", // ANALYTICS-2 anonymous play statistics intake (personal-data collection switch; D-1478, needs the owner's approved manual release)
};

/** Stable JSON: sorted keys, Sets/Maps as sorted arrays, functions and classes dropped. */
export function canonical(value) {
  const walk = (v) => {
    if (typeof v === "function" || typeof v === "symbol" || v === undefined) return undefined;
    if (v instanceof Set) return [...v].map(walk).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
    if (v instanceof Map) return [...v.entries()].map(([k, x]) => [walk(k), walk(x)]).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
    if (v instanceof RegExp) return v.toString();
    if (Array.isArray(v)) return v.map((x) => (walk(x) === undefined ? null : walk(x)));
    if (v && typeof v === "object") {
      const out = {};
      for (const k of Object.keys(v).sort()) {
        const x = walk(v[k]);
        if (x !== undefined) out[k] = x;
      }
      return out;
    }
    return v;
  };
  return JSON.stringify(walk(value));
}
const sha = (text) => createHash("sha256").update(text).digest("hex");

async function load(root) {
  const { build } = await import("esbuild");
  const names = Object.values(GROUPS).flatMap((g) => g.modules);
  const contents = names.map((m, i) => `export * as m${i} from ${JSON.stringify("./" + m)};`).join("\n");
  const result = await build({
    absWorkingDir: root,
    stdin: { contents, resolveDir: root, loader: "ts" },
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    logLevel: "silent",
    mainFields: ["module", "main"],
  });
  const code = result.outputFiles[0].text;
  const mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  return Object.fromEntries(names.map((m, i) => [m, mod[`m${i}`]]));
}

/** What the live match rewards pay over a fixed set of accounts, modes and outcomes (8 KST days, 45 matches a day). */
function rewardProbe(rewards) {
  const { newEconState, applyMatch } = rewards;
  const start = Date.UTC(2026, 0, 5, 0, 0, 0); // a Monday, 09:00 KST
  const card = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 30, choice: 25, four: 24, full: 23, small: 15, large: 30, yacht: 50 };
  const stats = { firstRollYachts: 1, firstRollLarge: 1, finalRoundYacht: true, yachtFaces: [6], comeback30: true };
  const cases = [];
  for (const age of ["new", "old"]) {
    for (const kind of ["random", "friend", "ai"]) {
      for (const [outcome, endReason] of [["win", "completed"], ["draw", "completed"], ["loss", "completed"], ["win", "left"], ["loss", "resign"]]) {
        const userId = `u_probe_${age}_${kind}`;
        const account = { userId, createdAt: age === "new" ? start - 3_600_000 : start - 400 * 86_400_000 };
        let state = newEconState(userId, start);
        const grants = [];
        for (let day = 0; day < 8; day++) {
          for (let n = 0; n < 45; n++) {
            const endedAt = start + day * 86_400_000 + n * 60_000;
            const r = applyMatch(state, { matchId: `p${day}-${n}`, kind, outcome, endReason, score: 220 - (n % 3) * 40, card, opponentUserId: kind === "random" ? `u_opp${n % 5}` : undefined, stats, endedAt }, account);
            state = r.state;
            for (const g of r.grants) grants.push([day, n, g.kind, g.coins, g.gems, g.item ?? null, g.key.replace(/:p\d+-\d+$/, "")]);
          }
        }
        cases.push({ age, kind, outcome, endReason, grants });
      }
    }
  }
  return cases;
}

/** @returns {Promise<Record<string, { fingerprint: string, flag?: boolean }>>}  flag: the daily module's own approval */
export async function policySnapshot(root = ROOT) {
  const m = await load(root);
  const config = m["src/economy/live/config.ts"], draw = m["src/economy/live/draw.ts"], catalog = m["src/economy/live/catalog.ts"];
  const seasons = m["src/economy/live/seasons.ts"].SEASONS;
  const rewards = {
    economy: config.ECONOMY, quests: config.QUESTS, achievements: config.ACHIEVEMENTS, reset: config.RESET_OFFSET_MS,
    offline: m["src/economy/live/offline.ts"].OFFLINE,
    probe: rewardProbe(m["src/economy/live/rewards.ts"]),
  };
  const drawPolicy = { ...draw, odds: ["standard", ...Object.keys(seasons)].map((p) => strippedOdds(draw.drawOdds(p))) };
  const catalogPolicy = { tiers: config.TIERS, tierPrices: config.TIER_PRICES, upgradeCoins: config.UPGRADE_COINS, maxLevel: config.MAX_LEVEL, slots: config.SLOTS, seasons, prices: priceProbe(catalog, config) };
  const out = {
    rewards: { fingerprint: sha(canonical(rewards)) },
    draw: { fingerprint: sha(canonical(drawPolicy)) },
    catalog: { fingerprint: sha(canonical(catalogPolicy)) },
    grants: { fingerprint: sha(canonical(m["worker/src/grants.ts"])) },
    retention: { fingerprint: sha(canonical(m["src/economy/retention/policy.ts"])) },
  };
  const daily = m["src/daily/contract.ts"];
  out.daily = { fingerprint: sha(canonical({ ...daily, proposals: daily.NO_DAILY_REWARDS.proposals({}) })), flag: daily.DAILY_REWARDS_APPROVED === true };
  return out;
}
/**
 * Prices: the rules over their whole input domain (synthetic items) AND the economic values of every real item — id,
 * tier, acquisition, retired, default (free) grant, coin/gem price, upgrade costs, draw exclusion, season. Item data
 * lives partly outside the guarded catalog.ts (content-items.ts, social/catalog.ts), so a tier, price or free-grant
 * change there changes this fingerprint (#151 verification H-2). A new shop item therefore needs a ledger entry,
 * i.e. one owner-approved manual release.
 */
function priceProbe(catalog, config) {
  const tiers = config.TIERS.map((t) => t.id), categories = catalog.CATEGORIES.map((c) => c.id);
  const acquisitions = ["default", "coins", "gems", "either", "achievement", "symbolic"];
  const rules = [];
  for (const category of categories) for (const tier of tiers) for (const acquisition of acquisitions) for (const retired of [false, true]) {
    const item = { id: "probe", category, tier, acquisition, maxLevel: 3, look: {}, name: "probe", ...(retired ? { retired } : {}) };
    rules.push([category, tier, acquisition, retired, catalog.priceOf(item, "coins"), catalog.priceOf(item, "gems"), [0, 1, 2, 3, 4].map((l) => catalog.upgradeCost(item, l)), catalog.upgradeCost({ ...item, maxLevel: 2 }, 1), catalog.upgradeCost({ ...item, maxLevel: 1 }, 1)]);
  }
  const slots = ["emote", "chat"].map((kind) => Array.from({ length: 21 }, (_, owned) => [catalog.slotPrice(kind, owned, "coins"), catalog.slotPrice(kind, owned, "gems")]));
  const items = catalog.ITEMS.map((i) => [i.id, i.category, i.tier, i.acquisition, !!i.retired, catalog.isDefaultItem(i), catalog.priceOf(i, "coins"), catalog.priceOf(i, "gems"), i.maxLevel, [1, 2].map((l) => catalog.upgradeCost(i, l)), !!i.drawExcluded, i.season ?? null, i.rev ?? 1, i.upgradeRev ?? null]);
  return { rules, slots, items, catalogRev: catalog.CATALOG_REV };
}
/** Draw odds without item lists and the version hash over them (which items exist is content; tiers and odds are policy). */
function strippedOdds(o) {
  return { pool: o.pool, cost: o.cost, duplicateCoins: o.duplicateCoins, dailyLimit: o.dailyLimit, combinations: o.combinations, tiers: o.tiers.map((t) => ({ tier: t.tier, combos: t.combos })) };
}

/** Problems with the ledger itself (shape, references). */
export function ledgerProblems(ledger) {
  const problems = [];
  if (ledger?.schema !== LEDGER_SCHEMA) return ["policy ledger: unknown schema"];
  const entry = (where, e, extra) => {
    if (!e || typeof e !== "object") return problems.push(`${where}: not an object`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date ?? "")) problems.push(`${where}: date YYYY-MM-DD required`);
    if (typeof e.ref !== "string" || e.ref.trim().length < 8) problems.push(`${where}: ref (the owner's approval) required`);
    if (!["owner", "claude"].includes(e.by)) problems.push(`${where}: by must be "owner" or "claude"`);
    if (e.by === "claude" && e.status !== undefined && e.status !== "proposed") problems.push(`${where}: Claude may only propose (status proposed)`);
    extra(e);
  };
  for (const [group, list] of Object.entries(ledger.groups ?? {})) {
    if (!GROUPS[group] && !RETIRED_GROUPS.includes(group)) problems.push(`groups.${group}: unknown group`);
    for (const [i, e] of (Array.isArray(list) ? list : []).entries()) entry(`groups.${group}[${i}]`, e, (x) => {
      if (!/^[0-9a-f]{64}$/.test(x.fingerprint ?? "")) problems.push(`groups.${group}[${i}]: fingerprint required`);
      if (!["approved", "inert", "proposed"].includes(x.status)) problems.push(`groups.${group}[${i}]: status approved|inert|proposed`);
      if (x.status === "inert" && group === "rewards") problems.push(`groups.${group}[${i}]: live match rewards always pay, they cannot be inert`);
      if (x.approval !== undefined && !(Number.isSafeInteger(x.approval?.run) && x.approval.run > 0)) problems.push(`groups.${group}[${i}]: approval.run must be a run id`);
    });
  }
  for (const [name, list] of Object.entries(ledger.vars ?? {})) {
    if (!POLICY_VARS[name]) problems.push(`vars.${name}: not a policy switch`);
    for (const [i, e] of (Array.isArray(list) ? list : []).entries()) entry(`vars.${name}[${i}]`, e, (x) => {
      if (typeof x.value !== "string") problems.push(`vars.${name}[${i}]: value required`);
      if (x.approval !== undefined && !(Number.isSafeInteger(x.approval?.run) && x.approval.run > 0)) problems.push(`vars.${name}[${i}]: approval.run must be a run id`);
    });
  }
  return problems;
}

/**
 * @param {Record<string, { fingerprint: string, flag?: boolean }>} snapshot
 * @param {Map<string, string> | Record<string, string>} vars  Worker [vars] of the release candidate
 * @param {object} ledger
 * @param {(kind: "group" | "var", name: string, entry: object) => boolean} [trusted]  D-219: whether an entry carries
 *   owner approval evidence (policy-trust.mjs); default: every entry (unit tests, the CLI)
 * @returns {{ ok: boolean, problems: string[], approved: string[] }}
 */
export function checkPolicy(snapshot, vars, ledger, trusted = () => true) {
  const problems = [...ledgerProblems(ledger)];
  const approved = [];
  if (problems.length) return { ok: false, problems, approved };
  const get = (k) => (vars instanceof Map ? vars.get(k) : vars?.[k]);
  for (const [group, def] of Object.entries(GROUPS)) {
    const s = snapshot?.[group];
    if (!s || !/^[0-9a-f]{64}$/.test(s.fingerprint ?? "")) { problems.push(`${group}: no fingerprint`); continue; }
    const short = s.fingerprint.slice(0, 12);
    if (!def.gated) { approved.push(`${group}=${short} (recorded, released automatically)`); continue; }
    if (!def.active(get, s.flag)) { approved.push(`${group}=${short} (cannot pay under these switches)`); continue; }
    const hits = (ledger.groups?.[group] ?? []).filter((e) => e.fingerprint === s.fingerprint && (e.status === "approved" || e.status === "proposed"));
    const hit = hits.find((e) => trusted("group", group, e));
    if (!hit) {
      problems.push(hits.length ? `${group} policy ${short} is in the ledger without owner approval evidence` : `${group} policy ${short} is not approved`);
      continue;
    }
    approved.push(`${group}=${short} (${hit.status}, ${hit.date})`);
  }
  for (const [name, active] of Object.entries(POLICY_VARS)) {
    const value = get(name);
    if (!active(value)) continue;
    const hits = (ledger.vars?.[name] ?? []).filter((e) => e.value === value);
    const hit = hits.find((e) => trusted("var", name, e));
    if (!hit) { problems.push(hits.length ? `${name}=${JSON.stringify(value)} is in the ledger without owner approval evidence` : `${name}=${JSON.stringify(value)} is not approved`); continue; }
    approved.push(`${name}=${value} (${hit.date})`);
  }
  return { ok: problems.length === 0, problems, approved };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { tomlVars } = await import("./worker-release-plan.mjs");
  const snapshot = await policySnapshot();
  const vars = tomlVars(readFileSync(join(ROOT, "worker/wrangler.toml"), "utf8"));
  const result = checkPolicy(snapshot, vars ?? new Map(), JSON.parse(readFileSync(join(ROOT, LEDGER), "utf8")));
  console.log(JSON.stringify({ snapshot, ...result }, null, 2));
  process.exit(vars && result.ok ? 0 : 1);
}
