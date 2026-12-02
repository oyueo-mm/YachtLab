#!/usr/bin/env node
/**
 * Change impact and risk level for the draft-PR fast lane (DEVOPS-3, D-581·D-582).
 *
 * Prints `level=<0-4>`, `quick=<all|list>` and the spec files a draft PR's browser run needs. It never decides what a
 * merge needs: a PR that is ready for review, main, the nightly run and manual runs always take the full suite
 * (scripts/ci/classify-changes.mjs, unchanged). So a wrong mapping here can only delay feedback to the "ready" run.
 *
 * Levels (highest one wins):
 *   0 docs · 1 styles/images · 2 ordinary feature · 3 core game/online · 4 auth/security/permissions/economy/deploy
 * A draft at level 4, an unreadable change list, or any changed path no rule knows ⇒ quick=all (full browser suite).
 *
 * Usage: node scripts/ci/impact.mjs <changed path list (NUL or newline separated) | -> [--json]
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Always run in the fast lane: app start, solo game, online entry, mobile layout, PWA (about 2 runner-minutes). */
export const SMOKE = ["solo.spec.ts", "online-entry.spec.ts", "responsive.spec.ts", "pwa.spec.ts", "game-shell.spec.ts"];

const S = (...names) => new RegExp(`^(${names.join("|")})`);
/** Domain rules: changed path pattern → level and the browser specs (file name prefix) that exercise it. */
export const RULES = [
  // Level 4 — auth, security, permissions, economy/payouts, deploy and CI. Always the full suite.
  { domain: "deploy-ci", level: 4, path: /^(\.github\/|scripts\/ci\/|docs\/operations\/policy-approvals\.json$|worker\/wrangler\.toml$)/, specs: "all" },
  { domain: "build-config", level: 4, path: /^(package(-lock)?\.json|vite\.config\.[jt]s|playwright\.config\.[jt]s|tsconfig[\w.]*\.json|index\.html)$/, specs: "all" },
  { domain: "auth-admin", level: 4, path: /^(worker\/src\/(oidc|account|accounts-api|account-cleanup|limits|config)\.ts|worker\/src\/admin\/|src\/admin\/|src\/identity\/)/, specs: "all" },
  { domain: "economy", level: 4, path: /^(worker\/src\/(economy|grants|retention|guest-wallet|offline-play)\.ts|worker\/src\/(live|retention|daily)\/|src\/economy\/|src\/rewards\/|src\/shell\/(shop|draw|wallet|quests)\/|src\/shell\/(EconomyPages|DrawPanel|ShopRail|ItemViews|MatchRewards|profile-economy)\.|src\/offline\/)/, specs: "all" },
  // Level 3 — core game engine and online play.
  { domain: "engine", level: 3, path: /^src\/(engine|match|multi-engine|rulesets|human-turn|hold-order|setup)\.ts$/, specs: "all" },
  { domain: "online", level: 3, path: /^(worker\/src\/|server\/|src\/online\/|src\/records-sync\/|src\/play\/(Online\w*|MatchPopup|SeatChips)\.|src\/client\.ts$)/,
    specs: S("visual-qa", "online", "quick-match", "multi-online", "ghost-rooms", "room-recovery", "a2-online", "a2-members", "pvp", "rematch-mobile", "a3-", "chat", "friends", "a4-", "next2-social", "soc1-flag", "dice-sel", "stability", "local-live-economy", "match-rewards") },
  { domain: "dice", level: 3, path: /^src\/(dice3d\/|Dice\.tsx|DiceArea\.tsx|PhysicalDice\.tsx|dice-motion\.ts|dice3d-loader\.ts|useDiceBusy\.ts)/,
    specs: S("visual-qa", "dice-", "game-flow", "game-ux", "game-fx", "effects", "fx-", "a1-board-fx", "stability", "sound-unlock", "mobile-play", "landscape", "solo", "app") },
  // Level 2 — ordinary features.
  { domain: "review", level: 2, path: /^src\/(review\/|ReplayViewer|MultiReplayViewer|replay|multi-replay|playback)/, specs: S("review", "replay", "preview-replay", "a3-match-result", "profile") },
  { domain: "fx-sound", level: 2, path: /^src\/(audio\/|sound|fx-|score-fx|board-fx|board-grain|bonus-moment|yacht-moment|emote-fx|game-feel|combo|use-just-achieved|fx-preview\/|play\/(BoardFx|FxBurst|SynergyFx|board-|EmoteGlyph))/,
    specs: S("effects", "sound-unlock", "audio-mix", "game-fx", "fx", "game-moments", "a1-board-fx", "a2-cosmetics", "next1-thumb", "game-flow", "polish") },
  { domain: "ai-lab", level: 2, path: /^src\/(lab\/|research-|product-ai\/|ai|ppo|dp|win-dp|distilled|strategy|model-|neural-|selfplay-|psro-|qr-|competitive-|conditional-|external-|discovered-|ResearchResults|AlgorithmDropdown|GameDifficulty|worker\.ts)/,
    specs: S("product-ai", "dp", "distilled", "app", "economy-lab", "v04", "table-v4") },
  { domain: "tutorial", level: 2, path: /^src\/(play\/(Tutorial|TutorialRules|Onboarding|tutorial-progress)|ui\/(Coach|coach|feature-guides))/, specs: S("onboarding", "coach") },
  { domain: "daily", level: 2, path: /^src\/daily\//, specs: S("daily") },
  { domain: "social", level: 2, path: /^src\/(chat\/|social\/|shell\/(Friends|FriendsPanel)|play\/(Social|SocialDock|ChatMessage|Looks|own-look))/, specs: S("chat", "friends", "a4-friends", "next2-social", "soc1-flag", "a2-members") },
  { domain: "engagement", level: 2, path: /^src\/engagement\/|^src\/shell\/achievements\//, specs: S("achievements", "ui3-mailbox", "feedback", "admin-feedback") },
  { domain: "profile", level: 2, path: /^src\/(shell\/(Profile|ProfileSections|MatchHistory|profile-matches|scroll-memory)|MyGames|local-records\/)/, specs: S("profile", "a4-profile", "review") },
  { domain: "solo-play", level: 2, path: /^src\/(play\/(SoloGame|SoloRecordsSection|SoloStats|HumanGame|surface|rect-cache|tray-attach|solo)|solo\/|LocalGame|Scoreboard|MultiScoreboard|MobileQuickScore|MobileScoreSheet|QuickPicks|CategoryHelp)/,
    specs: S("visual-qa", "solo", "a2-solo", "a2-bonus", "game-", "mobile-play", "mobile-zero", "landscape", "multi", "app", "ui1", "table-v4", "confirm-dialog") },
  { domain: "pwa-seo", level: 2, path: /^(src\/pwa\/|public\/)/, specs: S("pwa", "seo", "landscape-pages") },
  // Level 1 — tests and pure style/asset changes keep their own mapping below; anything else under src/ is unmapped.
];

const STYLE = /\.(css|svg|png|webp|jpg|woff2?)$/i;

function helperUsers(helper) {
  const name = helper.replace(/^tests\/ui\//, "").replace(/\.ts$/, "");
  const dir = join(root, "tests/ui");
  return readdirSync(dir).filter((f) => f.endsWith(".spec.ts") && new RegExp(`from "\\./${name}"`).test(readFileSync(join(dir, f), "utf8")));
}

export function impact(paths, specs = readdirSync(join(root, "tests/ui")).filter((f) => f.endsWith(".spec.ts"))) {
  const list = paths.map((p) => p.trim()).filter(Boolean);
  const out = { level: 0, quick: new Set(), all: false, domains: new Set(), unmapped: [] };
  if (list.length === 0) return { ...out, level: 4, all: true, unmapped: ["(empty change list)"] };
  const raise = (l) => (out.level = Math.max(out.level, l));
  for (const p of list) {
    if ((/^docs\//.test(p) && !/^docs\/operations\/policy-approvals\.json$/.test(p)) || (/\.md$/i.test(p) && !/^(src|public|worker|server)\//.test(p))) continue;
    if (/^tests\/ui\/[\w.-]+\.spec\.ts$/.test(p)) { raise(2); out.domains.add("e2e-test"); if (specs.includes(p.slice(9))) out.quick.add(p.slice(9)); continue; }
    // VISUAL-QA-1: the layout library behind tests/ui/visual-qa*.spec.ts (measure, rules, scenarios, known issues)
    if (/^tests\/ui\/layout\//.test(p)) { raise(2); out.domains.add("e2e-layout-lib"); specs.filter((f) => f.startsWith("visual-qa")).forEach((u) => out.quick.add(u)); continue; }
    if (/^tests\/ui\/[\w.-]+\.ts$/.test(p)) { raise(2); out.domains.add("e2e-helper"); const users = helperUsers(p); if (!users.length) out.all = true; users.forEach((u) => out.quick.add(u)); continue; }
    if (/^tests\//.test(p)) { raise(2); out.domains.add("unit-test"); continue; }
    const rule = RULES.find((r) => r.path.test(p));
    if (rule) {
      raise(rule.level); out.domains.add(rule.domain);
      if (rule.specs === "all") out.all = true; else specs.filter((s) => rule.specs.test(s)).forEach((s) => out.quick.add(s));
      continue;
    }
    if (/^src\//.test(p) && STYLE.test(p)) { raise(1); out.domains.add("style"); out.all = true; continue; } // shared styles reach every screen
    raise(2); out.domains.add("unmapped"); out.unmapped.push(p); out.all = true; // unknown impact ⇒ everything
  }
  if (out.level >= 4) out.all = true;
  if (out.level > 0 && !out.all) SMOKE.filter((s) => specs.includes(s)).forEach((s) => out.quick.add(s));
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2] === "--smoke") {
    console.log(SMOKE.map((s) => `tests/ui/${s}`).join(" "));
    process.exit(0);
  }
  const source = process.argv[2] ?? "-";
  let text = "";
  try { text = readFileSync(source === "-" ? 0 : source, "utf8"); } catch { text = ""; }
  const r = impact(text.split(text.includes("\0") ? "\0" : /\r?\n/));
  if (process.argv.includes("--json")) console.log(JSON.stringify({ ...r, quick: [...r.quick].sort(), domains: [...r.domains] }));
  else {
    console.log(`level=${r.level}`);
    console.log(`quick=${r.all ? "all" : [...r.quick].sort().map((s) => `tests/ui/${s}`).join(" ")}`);
    console.log(`domains=${[...r.domains].join(",")}`);
  }
}
