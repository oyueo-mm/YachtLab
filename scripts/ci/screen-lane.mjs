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

// Dirs whose code moves money, identity, personal data or talks to the server. Importing from one makes a screen file not screen-only.
const SERVICE = "admin|identity|economy|online|rewards|offline|records-sync|legal|monetization|ads|analytics|move|pwa|share|chat";
/** Never screen-only, whatever else matches: money, identity, admin, online play, legal texts, the game's rules. */
const DENY = [
  new RegExp(`^src/(${SERVICE}|rules)/`),
  /^src\/play\/(Online|Social)/,
  /^src\/shell\/(shop|draw|wallet|quests|achievements)\//,
  /^src\/shell\/(EconomyPages|DrawPanel|ShopRail|ItemViews|MatchRewards|profile-economy|login-resume|StatsConsentCard|Friends|FriendsPanel|friend-invite|SettingsDialog|Profile|ProfileSections)\b/,
  /^src\/(engine|match|multi-engine|rulesets|human-turn|hold-order|setup|client|routes|settings|main|App)\.[tj]sx?$/,
  /^src\/pwa-worker\.js$/,
  /^src\/[\w./-]*(gate|auth|login)[\w.-]*$/i,
  // bundled into the Worker: a change can ship to the live server, so it keeps the server's checks
  /^src\/(emote-fx[\w-]*|fx-texts)\.ts$/,
  /^src\/i18n\/[\w.-]*(draw|ads|economy|shop|privacy|consent|account|admin|wallet|reward|pay|legal|online|social|settings|profile|quest|achiev|server|error)[\w.-]*$/i,
];
/** What a screen change is made of. */
const ALLOW = [
  /^src\/(play|shell|dice3d|lab|design|ui|audio|emote-art|fx-preview|i18n)\//,
  /^src\/[\w.-]+\.(css|tsx)$/,
  /^src\/(fx-[\w-]+|board-fx|board-grain|score-fx|game-feel|dice-motion|combo)\.ts$/,
  /^public\/.+\.(svg|png|webp|jpe?g|gif|woff2?|mp3|ogg|wav)$/,
  /^docs\/(context\/(tasks|decisions)|design|art|ui)\//,
  /^docs\/context\/POLICIES\.md$/, // only a decision-number reservation row, checked below
  // screen browser specs only; the ones that guard money, accounts, admin or data stay on the normal path. Unit tests stay
  // there too: many reach game rules and server code that the screen rule cannot judge from the test file
  /^tests\/ui\/(?![\w./-]*(econom|account|admin|gate|login|auth|online|social|friend|chat|shop|draw|wallet|reward|quest|ads|analytic|stats|privacy|consent|legal|record|offline|pwa))[\w./-]+(\.spec\.ts|\.png)$/i,
  /^(art-packs|scripts\/art3d|scripts\/crane)\//, // source art and the offline tools that make it (no build step runs them)
];
const CODE = /\.(m?[jt]sx?|css|json|html)$/i;
const COMMENT = /^\s*(\/\/.*|\/\*(?:(?!\*\/).)*\*\/\s*)$/;
// substrings on purpose (claimReward, setCoins, saveToken); Korean words cover consent, odds and price wording
const SENSITIVE = /fetch|xmlhttp|websocket|eventsource|sendbeacon|storage|indexeddb|grant|payout|reward|wallet|ledger|coins?(?![a-z])|coins?[A-Z]|price|purchase|passkey|webauthn|oauth|oidc|token|secret|password|credential|admin|privacy|consent|innerhtml|\beval\b|submit|ticket|claim|server|api\b|Api[A-Z]|window\s*\[|globalThis|document\s*(\.\s*(cookie|domain|location|write|forms)|\[)|location\s*\.\s*(href|assign|replace)|\brequire\(|\bimport\s*\(\s*[^"'\s]/i;
const SENSITIVE_KO = /확률|가격|코인|동의|개인정보|결제|구매|환불|로그인|계정|보상|관리자|삭제|약관|만 ?14/;
const SERVICE_IMPORT = new RegExp(`(?:\\bfrom|\\bimport)\\s*\\(?\\s*["']\\.{1,2}/(?:[^"']*/)?(?:(?:${SERVICE})(?:/[^"']*)?|client)["']`);
/** A wording line: a quoted string, or a list of them, under a key. Nothing that runs. */
const STR = `(?:"(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*')`;
const WORDING = new RegExp(`^\\s*(?:${STR}|[\\w$]+)\\s*:\\s*(?:${STR}|\\[\\s*${STR}(?:\\s*,\\s*${STR})*\\s*,?\\s*\\])\\s*,?\\s*$`);
const TEST_IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*["'](?:\.\.\/)+(worker|server|helpers|scripts\/(?!art3d|crane)|harness)/;
/** Ways to stop a test, or its checks, from running or counting. */
const TEST_OFF = /\.(skip|only|fixme|todo|skipIf|runIf|fails?)\b|\[\s*["'`](skip|only|fixme|todo|skipIf|runIf|fails?)["'`]|\bx(it|test|describe)\s*\(|\breturn\s*(;|$)|\/\*/;
const RESERVATION = /^[+-]\| \| \| D-\d/;
const SVG_ACTIVE = /<script|<foreignObject|\son\w+\s*=|javascript:|href\s*=\s*["']\s*https?:/i;

/** Whole text of the new version is needed to judge these (imports, scripts inside an image). */
export const needsSource = (f) => f.status !== "removed" && (/^(src|tests)\/.+\.[tj]sx?$/.test(f.filename) || /^public\/.+\.svg$/.test(f.filename));
export const pathAllowed = (p) => !DENY.some((re) => re.test(p)) && ALLOW.some((re) => re.test(p));

/** @param {{filename: string, previous_filename?: string, patch?: string, status?: string, source?: string}[]} files */
export function screenOnly(files) {
  const reasons = [];
  const list = (files ?? []).filter((f) => f && typeof f.filename === "string");
  if (!list.length) return { screen: false, reasons: ["no change list"] };
  let shown = false;
  for (const f of list) {
    const p = f.filename;
    const old = f.previous_filename;
    if (old && !pathAllowed(old)) { reasons.push(`moved from a sensitive or non-screen file: ${old}`); continue; }
    if (DENY.some((re) => re.test(p))) reasons.push(`sensitive area: ${p}`);
    else if (!ALLOW.some((re) => re.test(p))) reasons.push(`not a screen file: ${p}`);
    else {
      if (/^(src|public)\//.test(p)) shown = true;
      if (p === "docs/context/POLICIES.md") {
        // decision-number reservation rows may be added or updated, never just dropped; nothing else in the file may change
        const changed = (f.patch ?? "").split("\n").filter((l) => /^[+-](?![+-]{2} )/.test(l));
        const count = (sign) => changed.filter((l) => l.startsWith(sign)).length;
        if (typeof f.patch !== "string" || changed.some((l) => !RESERVATION.test(l)) || count("-") > count("+")) reasons.push(`a policy changes: ${p}`);
        continue;
      }
      if (/^tests\//.test(p)) {
        if (f.status === "removed") { reasons.push(`a test is removed: ${p}`); continue; }
        if (!/\.ts$/.test(p)) continue;
        const lines = (sign) => (f.patch ?? "").split("\n").filter((l) => l.startsWith(sign) && !/^[+-]{3} /.test(l)).map((l) => l.slice(1));
        const checks = (sign) => lines(sign).filter((l) => !COMMENT.test(l) && /\bexpect\b/.test(l.replace(/\/\/.*$/, ""))).length;
        if (typeof f.patch !== "string" || typeof f.source !== "string") reasons.push(`a test cannot be read: ${p}`);
        else if (SERVICE_IMPORT.test(f.source) || TEST_IMPORT.test(f.source)) reasons.push(`a test of account, money, server or pipeline code: ${p}`);
        else if (checks("-") > checks("+") || lines("+").some((l) => TEST_OFF.test(l))) reasons.push(`a test loses checks or is switched off: ${p}`);
        continue;
      }
      if (needsSource(f) && typeof f.source !== "string") { reasons.push(`file not readable: ${p}`); continue; }
      if (/^public\//.test(p)) { if (needsSource(f) && SVG_ACTIVE.test(f.source)) reasons.push(`an image that can run or load something: ${p}`); continue; }
      if (!/^src\//.test(p) || !CODE.test(p)) continue;
      if (f.source && SERVICE_IMPORT.test(f.source)) { reasons.push(`imports account, money or server code: ${p}`); continue; }
      // a stylesheet cannot run anything; only one that loads from elsewhere counts
      const css = /\.css$/i.test(p);
      if (typeof f.patch !== "string") { if (f.status !== "renamed") reasons.push(`diff not readable: ${p}`); continue; }
      const changed = f.patch.split("\n").filter((l) => /^[+-](?![+-]{2} )/.test(l)).map((l) => l.slice(1));
      const wording = /^src\/i18n\//.test(p);
      const hit = changed.find((l) => l.trim() && !COMMENT.test(l) && (css ? /url\(\s*["']?(https?:)?\/\//i.test(l)
        : SENSITIVE_KO.test(l) || (wording ? !WORDING.test(l) || /coin|price|odds|consent|privacy|log ?in|sign ?in|account|reward|purchase|refund|delete/i.test(l) : SENSITIVE.test(l) || SERVICE_IMPORT.test(l))));
      if (hit !== undefined) reasons.push(`sensitive line in ${p}: ${hit.slice(0, 100).trim()}`);
    }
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
    const f = { filename, status: { A: "added", D: "removed" }[parts[i]] ?? "modified", ...(at < 0 ? {} : { patch: text.slice(at + 1) }) };
    if (needsSource(f)) f.source = git("show", `${head}:${filename}`);
    files.push(f);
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
