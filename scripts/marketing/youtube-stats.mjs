#!/usr/bin/env node
/**
 * Public view counts of the official YachtDiceLab channel from YouTube's RSS feed (one HTTP request, no login, no browser).
 *
 *   NODE_USE_ENV_PROXY=1 node scripts/marketing/youtube-stats.mjs   # print the table (Node needs the flag behind the agent proxy)
 *   NODE_USE_ENV_PROXY=1 node scripts/marketing/youtube-stats.mjs --log     # also append a snapshot to docs/growth/marketing/youtube-stats.log.json
 *
 * The feed carries media:statistics views and a star-rating count per video. Watch time, impressions and click-through
 * need the logged-in Studio and are not read here. Nothing secret is used.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const CHANNEL_ID = "UCn9QZD-AwZloA5aXKKEl5jg";
export const FEED = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;
const LOG = new URL("../../docs/growth/marketing/youtube-stats.log.json", import.meta.url);
const UPLOADS = new URL("../../docs/growth/marketing/youtube-uploads.log.json", import.meta.url);

/** @returns {{videoId:string,title:string,published:string,views:number,likes:number}[]} */
export function parseFeed(xml) {
  const out = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1];
    const get = (re) => (e.match(re) || [])[1];
    const videoId = get(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    if (!videoId) continue;
    out.push({
      videoId,
      title: (get(/<title>([^<]*)<\/title>/) || "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"'),
      published: get(/<published>([^<]+)<\/published>/) || "",
      views: Number(get(/<media:statistics views="(\d+)"/) ?? NaN),
      likes: Number(get(/<media:starRating count="(\d+)"/) ?? 0),
    });
  }
  return out;
}

async function main() {
  const res = await fetch(FEED);
  if (!res.ok) throw new Error(`feed HTTP ${res.status}`);
  const rows = parseFeed(await res.text());
  const k = existsSync(UPLOADS) ? Object.fromEntries(JSON.parse(readFileSync(UPLOADS, "utf8")).uploads.map((u) => [u.videoId, `${u.id} ${u.k}`])) : {};
  for (const r of rows) console.log(`${String(r.views).padStart(6)} views  ${String(r.likes).padStart(3)} likes  ${r.videoId}  ${k[r.videoId] ?? ""}  ${r.title}`);
  console.log(`total views ${rows.reduce((a, r) => a + (r.views || 0), 0)} across ${rows.length} videos`);
  if (process.argv.includes("--log")) {
    const log = existsSync(LOG) ? JSON.parse(readFileSync(LOG, "utf8")) : { snapshots: [] };
    log.snapshots.push({ at: new Date().toISOString(), videos: rows.map(({ videoId, views, likes }) => ({ videoId, views, likes })) });
    writeFileSync(LOG, JSON.stringify(log, null, 2) + "\n");
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
