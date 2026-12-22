#!/usr/bin/env node
/**
 * YouTube Data API upload for the official YachtDiceLab channel (OWNER delegation 12-17, cost $0).
 *
 *   node scripts/marketing/youtube-upload.mjs auth-url            # prints the consent URL (PKCE, loopback redirect)
 *   node scripts/marketing/youtube-upload.mjs exchange '<redirected url or code>'   # stores the refresh token (never printed)
 *   node scripts/marketing/youtube-upload.mjs plan               # validates the manifest, prints what would be uploaded
 *   node scripts/marketing/youtube-upload.mjs upload [--only id] [--privacy public|unlisted|private]
 *
 * Secrets stay out of the repo: client id/secret come from YT_CLIENT_ID / YT_CLIENT_SECRET or the config file,
 * the refresh token lives in the token file (default ~/.config/yachtdicelab/youtube-token.json, mode 600).
 * Uploaded video ids are appended to docs/growth/marketing/youtube-uploads.log.json (ids and urls only).
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync, chmodSync, createReadStream } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { registryCodes } from "./harness.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const MANIFEST = join(ROOT, "docs/growth/marketing/youtube-uploads.json");
export const LOG = join(ROOT, "docs/growth/marketing/youtube-uploads.log.json");
const CONFIG_DIR = process.env.YT_CONFIG_DIR ?? join(homedir(), ".config", "yachtdicelab");
const CLIENT_FILE = join(CONFIG_DIR, "youtube-client.json");
const TOKEN_FILE = join(CONFIG_DIR, "youtube-token.json");
const PKCE_FILE = join(CONFIG_DIR, "youtube-pkce.json");
export const REDIRECT = "http://127.0.0.1:8765/";
const SCOPE = "https://www.googleapis.com/auth/youtube.upload";
const SITE = "https://yachtdicelab.app";
/** The official channel (@YachtDiceLab). A video that lands anywhere else stops the run (PR #753 verification note). */
export const OFFICIAL_CHANNEL_ID = "UCn9QZD-AwZloA5aXKKEl5jg";

const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const pkcePair = () => { const verifier = b64url(randomBytes(48)); return { verifier, challenge: b64url(createHash("sha256").update(verifier).digest()) }; };

/** Description = hook + short link + disclosures. The link is the registered /go path, so the visit is counted per channel/creative. */
export function buildDescription(v, channelId = v.channel ?? "youtube-shorts") {
  const link = `${SITE}/go/${channelId}/${v.k}/`;
  // 영상이 보여 주는 기능이 로그인을 요구하면(cta 지정) "가입 없이"를 붙이지 않는다. 링크가 여는 곳은 가입 없는 AI 대전이다.
  const parts = [v.hook, "", `${v.cta ?? "무료 · 가입 없이 바로 플레이"}: ${link}`];
  if (v.note) parts.push("", v.note);
  parts.push("", (v.tags ?? []).map((t) => `#${t}`).join(" "));
  return parts.join("\n").trim();
}

/** Returns a list of problems (empty = valid). */
export function validateManifest(m, codes = registryCodes(), exists = existsSync) {
  const bad = [];
  if (!Array.isArray(m.videos) || m.videos.length === 0) bad.push("videos must be a non-empty array");
  const ids = new Set();
  for (const v of m.videos ?? []) {
    const at = `${v.id}:`;
    if (ids.has(v.id)) bad.push(`${at} duplicate id`);
    ids.add(v.id);
    if (!/^[a-z0-9_]{2,30}$/.test(v.id ?? "")) bad.push(`${at} id must be lowercase letters, digits and underscores`);
    if (!codes.has(v.k)) bad.push(`${at} content ${v.k} is not in CAMPAIGN-REGISTRY.md`);
    if (!v.title || v.title.length > 100 || /[<>]/.test(v.title)) bad.push(`${at} title must be 1..100 chars without < >`);
    const desc = buildDescription(v);
    if (desc.length > 4900 || /[<>]/.test(desc)) bad.push(`${at} description too long or contains < >`);
    if ((v.tags ?? []).join(",").length > 450) bad.push(`${at} tags too long`);
    if (!v.file || !exists(v.file)) bad.push(`${at} file missing: ${v.file}`);
    if (!["public", "unlisted", "private"].includes(v.privacy ?? "public")) bad.push(`${at} bad privacy`);
  }
  return bad;
}

export function buildResource(v, privacy) {
  return {
    snippet: { title: v.title, description: buildDescription(v), tags: v.tags ?? [], categoryId: "20", defaultLanguage: v.lang ?? "ko", defaultAudioLanguage: v.lang ?? "ko" },
    status: { privacyStatus: privacy ?? v.privacy ?? "public", selfDeclaredMadeForKids: false, embeddable: true, license: "youtube" }
  };
}

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
function writeSecret(p, obj) { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(obj), { mode: 0o600 }); try { chmodSync(p, 0o600); } catch {} }
function client() {
  const id = process.env.YT_CLIENT_ID, secret = process.env.YT_CLIENT_SECRET;
  if (id && secret) return { id, secret };
  if (existsSync(CLIENT_FILE)) { const c = readJson(CLIENT_FILE); return { id: c.client_id ?? c.id, secret: c.client_secret ?? c.secret }; }
  throw new Error(`no client: set YT_CLIENT_ID/YT_CLIENT_SECRET or create ${CLIENT_FILE}`);
}

async function tokenRequest(params) {
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params) });
  const j = await r.json();
  if (!r.ok) throw new Error(`token endpoint ${r.status}: ${j.error ?? ""} ${j.error_description ?? ""}`.trim());
  return j;
}

async function accessToken() {
  const c = client();
  const t = process.env.YT_REFRESH_TOKEN ? { refresh_token: process.env.YT_REFRESH_TOKEN } : readJson(TOKEN_FILE);
  const j = await tokenRequest({ client_id: c.id, client_secret: c.secret, refresh_token: t.refresh_token, grant_type: "refresh_token" });
  return j.access_token;
}

async function uploadOne(v, token, privacy) {
  const size = statSync(v.file).size;
  const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=UTF-8", "x-upload-content-length": String(size), "x-upload-content-type": "video/mp4" },
    body: JSON.stringify(buildResource(v, privacy))
  });
  if (!init.ok) throw new Error(`init ${init.status}: ${(await init.text()).slice(0, 300)}`);
  const url = init.headers.get("location");
  const put = await fetch(url, { method: "PUT", headers: { "content-type": "video/mp4", "content-length": String(size) }, body: createReadStream(v.file), duplex: "half" });
  const body = await put.json().catch(() => ({}));
  if (!put.ok) throw new Error(`upload ${put.status}: ${JSON.stringify(body).slice(0, 300)}`);
  if (body.snippet?.channelId !== OFFICIAL_CHANNEL_ID) throw new Error(`uploaded ${body.id} to channel ${body.snippet?.channelId}, expected ${OFFICIAL_CHANNEL_ID}; stopping`);
  return body.id;
}

function appendLog(entry) {
  const log = existsSync(LOG) ? readJson(LOG) : { uploads: [] };
  log.uploads.push(entry);
  writeFileSync(LOG, JSON.stringify(log, null, 1) + "\n");
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  const flag = (n) => { const i = rest.indexOf(`--${n}`); return i >= 0 ? rest[i + 1] : undefined; };
  if (cmd === "auth-url") {
    const c = client(); const { verifier, challenge } = pkcePair();
    writeSecret(PKCE_FILE, { verifier });
    const q = new URLSearchParams({ client_id: c.id, redirect_uri: REDIRECT, response_type: "code", scope: SCOPE, access_type: "offline", prompt: "consent", code_challenge: challenge, code_challenge_method: "S256", login_hint: "yachtdicelab@gmail.com" });
    console.log(`https://accounts.google.com/o/oauth2/v2/auth?${q}`); return 0;
  }
  if (cmd === "exchange") {
    const raw = rest[0] ?? ""; const code = raw.includes("code=") ? new URL(raw).searchParams.get("code") : raw;
    if (!code) throw new Error("no code");
    const c = client(); const { verifier } = readJson(PKCE_FILE);
    const j = await tokenRequest({ client_id: c.id, client_secret: c.secret, code, code_verifier: verifier, redirect_uri: REDIRECT, grant_type: "authorization_code" });
    if (!j.refresh_token) throw new Error("no refresh_token in response");
    writeSecret(TOKEN_FILE, { refresh_token: j.refresh_token, scope: j.scope, saved_at: new Date().toISOString() });
    console.log(`ok: refresh token stored in ${TOKEN_FILE} (scope ${j.scope})`); return 0;
  }
  const m = readJson(MANIFEST);
  const bad = validateManifest(m);
  if (cmd === "plan") { for (const v of m.videos) console.log(`${v.id}\t${v.privacy ?? "public"}\t${v.file}\t${v.title}`); if (bad.length) { console.error(bad.join("\n")); return 1; } console.log(`ok: ${m.videos.length} videos`); return 0; }
  if (cmd === "upload") {
    if (bad.length) { console.error(bad.join("\n")); return 1; }
    const only = flag("only"); const privacy = flag("privacy");
    const done = new Set((existsSync(LOG) ? readJson(LOG).uploads : []).map((u) => u.id));
    const token = await accessToken();
    for (const v of m.videos.filter((x) => !only || x.id === only)) {
      if (done.has(v.id)) { console.log(`skip ${v.id}: already uploaded`); continue; }
      const videoId = await uploadOne(v, token, privacy);
      appendLog({ id: v.id, videoId, url: `https://www.youtube.com/watch?v=${videoId}`, k: v.k, privacy: privacy ?? v.privacy ?? "public", at: new Date().toISOString() });
      console.log(`${v.id}\t${videoId}\thttps://www.youtube.com/watch?v=${videoId}`);
    }
    return 0;
  }
  console.log("usage: youtube-upload.mjs auth-url | exchange <url|code> | plan | upload [--only id] [--privacy public|unlisted|private]");
  return 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2)).then((c) => process.exit(c)).catch((e) => { console.error(String(e.message ?? e)); process.exit(1); });
