#!/usr/bin/env node
/**
 * Screen-only changes (DEVOPS-10, OWNER 12-24 "화면 변경만 바로 올리기"): may this change merge on the short check and be
 * tested in full AFTER it is live? Yes only when EVERY changed file is a screen, graphics or wording file and no changed
 * line touches money, identity, privacy, storage or the network. Anything unknown is "no" (the normal path: full suite,
 * independent verification, up to date with main).
 *
 * Used by deploy.yml (the base commit's copy, so a PR cannot widen its own path), after-merge.yml and merge-readiness.mjs.
 * Standalone on purpose: no imports besides Node, so `git show <base>:scripts/ci/screen-lane.mjs` runs by itself.
 *
 * Usage: node screen-lane.mjs <base sha> <head sha>   → prints screen=true|false and the reasons
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Never screen-only, whatever else matches: money, identity, admin, online play, legal texts, the game's rules. */
const DENY = [
  /^src\/(admin|identity|economy|online|rewards|offline|records-sync|legal|monetization|ads|analytics|move|pwa|share|chat|rules)\//,
  /^src\/play\/(Online|Social)/,
  /^src\/shell\/(shop|draw|wallet|quests|achievements)\//,
  /^src\/shell\/(EconomyPages|DrawPanel|ShopRail|ItemViews|MatchRewards|profile-economy|login-resume|StatsConsentCard|Friends|FriendsPanel|friend-invite|SettingsDialog|Profile|ProfileSections)\b/,
  /^src\/(engine|match|multi-engine|rulesets|human-turn|hold-order|setup|client|routes|settings|main|App)\.[tj]sx?$/,
  /^src\/pwa-worker\.js$/,
];
/** What a screen change is made of. */
const ALLOW = [
  /^src\/(play|shell|dice3d|lab|design|ui|audio|emote-art|fx-preview|i18n)\//,
  /^src\/[\w.-]+\.(css|tsx)$/,
  /^src\/(fx-[\w-]+|board-fx|board-grain|score-fx|emote-fx[\w-]*|game-feel|dice-motion|combo)\.ts$/,
  /^public\/.+\.(svg|png|webp|jpe?g|gif|woff2?|mp3|ogg|wav)$/,
  /^docs\/(?!operations\/policy-approvals\.json$).+/,
  /^tests\/(ui\/)?[\w./-]+\.(ts|png)$/,
  /^(art-packs|scripts\/art3d|scripts\/crane)\//, // source art and the offline tools that make it (no build step runs them)
];
const CODE = /\.(m?[jt]sx?|css|json|html)$/i;
const COMMENT = /^\s*(\/\/|\/\*|\*\/?(\s|$))/;
const SENSITIVE = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|cookie|grant\w*|payout|reward\w*|wallet|ledger|coins?|price|purchase|passkey|webauthn|oauth|oidc|token|secret|password|credential|isAdmin|privacy|consent|dangerouslySetInnerHTML|innerHTML|eval)\b/i;

/** @param {{filename: string, patch?: string, status?: string}[]} files */
export function screenOnly(files) {
  const reasons = [];
  const list = (files ?? []).filter((f) => f && typeof f.filename === "string");
  if (!list.length) return { screen: false, reasons: ["no change list"] };
  let shown = false;
  for (const f of list) {
    const p = f.filename;
    if (DENY.some((re) => re.test(p))) reasons.push(`sensitive area: ${p}`);
    else if (!ALLOW.some((re) => re.test(p))) reasons.push(`not a screen file: ${p}`);
    else if (/^tests\//.test(p) && f.status === "removed") reasons.push(`a test is removed: ${p}`);
    else if (/^src\//.test(p)) {
      shown = true;
      if (!CODE.test(p)) continue;
      // a stylesheet cannot run anything; only one that loads from elsewhere counts
      const css = /\.css$/i.test(p);
      if (typeof f.patch !== "string") { if (f.status !== "renamed") reasons.push(`diff not readable: ${p}`); continue; }
      const hit = f.patch.split("\n")
        .find((l) => /^[+-](?![+-]{2} )/.test(l) && !COMMENT.test(l.slice(1)) && (css ? /url\(\s*["']?(https?:)?\/\//i : SENSITIVE).test(l));
      if (hit) reasons.push(`sensitive line in ${p}: ${hit.slice(0, 100).trim()}`);
    } else if (/^public\//.test(p)) shown = true;
  }
  // docs or tests alone have their own cheap lanes already
  if (!reasons.length && !shown) reasons.push("nothing a user sees");
  return { screen: reasons.length === 0, reasons };
}

/** The changed files of base...head with their patches, from git. Throws when git cannot answer. */
export function gitFiles(base, head, cwd = process.cwd()) {
  const git = (...a) => execFileSync("git", a, { cwd, encoding: "utf8", maxBuffer: 512 << 20 });
  const parts = git("diff", "--no-renames", "--name-status", "-z", `${base}...${head}`).split("\0").filter(Boolean);
  const files = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const filename = parts[i + 1];
    const text = git("diff", "--no-renames", "--no-color", `${base}...${head}`, "--", filename);
    const at = text.indexOf("\n@@");
    files.push({ filename, status: { A: "added", D: "removed" }[parts[i]] ?? "modified", ...(at < 0 ? {} : { patch: text.slice(at + 1) }) });
  }
  return files;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  let r = { screen: false, reasons: ["could not read the change"] };
  try {
    const [base, head] = process.argv.slice(2);
    if (base && head) r = screenOnly(gitFiles(base, head));
  } catch (e) { r.reasons.push(String(e.message).split("\n")[0]); }
  console.log(`screen=${r.screen}`);
  for (const why of r.reasons.slice(0, 10)) console.error(`screen: ${why}`);
}
