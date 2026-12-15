#!/usr/bin/env node
/**
 * CF-ANALYTICS-1: save the Cloudflare analytics snapshot to the private search-data repository (the same storage and
 * tokens as the Search Console snapshot) and keep a growing daily history, because the API only serves a limited window.
 * GitHub Actions logs are public: this script prints fixed texts only, never a value from either snapshot.
 */
import { readFile } from "node:fs/promises";
import { SCHEMA } from "./cloudflare-analytics.mjs";

export const PATH = "seo-state/cloudflare-analytics.json";
const MAX_BYTES = 512 * 1024;
const HISTORY_DAYS = 400;
class PublishError extends Error {}

function storedSnapshot(file) {
  if (file.encoding !== "base64" || typeof file.content !== "string" || file.size > MAX_BYTES) return null;
  try {
    const data = JSON.parse(Buffer.from(file.content, "base64").toString("utf8"));
    return data?.schema === SCHEMA && data.host === "yachtdicelab.app" ? data : null;
  } catch { return null; }
}

/** Daily rows by date: older snapshots first, the newest values win for a date they all contain. */
export function mergeDaily(...lists) {
  const m = new Map();
  for (const list of lists) for (const r of Array.isArray(list) ? list : []) if (/^\d{4}-\d{2}-\d{2}$/.test(r?.date ?? "")) m.set(r.date, r);
  return [...m.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-HISTORY_DAYS);
}

export function withHistory(current, previous) {
  // A section that could not be collected keeps the previous snapshot's values (its error stays in `errors`), so a failed run
  // never blanks the admin screen; `carriedOver` names what is old.
  const carriedOver = ["rum", "http"].filter((k) => !current[k] && previous?.[k]);
  return {
    ...current,
    ...Object.fromEntries(carriedOver.map((k) => [k, previous[k]])),
    ...(carriedOver.length ? { carriedOver } : {}),
    history: {
      rum: mergeDaily(previous?.history?.rum, previous?.rum?.daily, current.rum?.daily),
      http: mergeDaily(previous?.history?.http, previous?.http?.daily, current.http?.daily),
    },
  };
}

export function warningsFor(current, previous) {
  const warnings = [];
  if (!current.rum) warnings.push("Web Analytics data was not collected. Review the private Cloudflare analytics snapshot.");
  if (!current.http) warnings.push("HTTP analytics data was not collected. Review the private Cloudflare analytics snapshot.");
  if (current.errors.length) warnings.push("Some Cloudflare analytics sections failed. Review the private snapshot.");
  if (previous && Date.parse(current.generatedAt) - Date.parse(previous.generatedAt) > 36 * 60 * 60 * 1000) warnings.push("Cloudflare analytics collection resumed after a delay.");
  return warnings;
}

export async function publishCloudflareAnalytics({ repository, token, payload, fetchFn = fetch }) {
  if (!/^oyueo-mm\/[a-z0-9_.-]+$/i.test(repository ?? "") || repository.split("/")[1] === "." || repository.split("/")[1] === ".." || !token) {
    throw new PublishError("Configure SEO_DATA_REPOSITORY and SEO_DATA_WRITE_TOKEN");
  }
  const raw = payload.toString("utf8");
  const data = JSON.parse(raw);
  if (data?.schema !== SCHEMA || data.host !== "yachtdicelab.app" || !Array.isArray(data.errors) || !Number.isFinite(Date.parse(data.generatedAt)) ||
      /ya29\.|Bearer |eyJ|cfut_|cfat_/.test(raw)) {
    throw new PublishError("Invalid Cloudflare analytics snapshot");
  }
  const base = `https://api.github.com/repos/${repository}`;
  const headers = { accept: "application/vnd.github+json", authorization: `Bearer ${token}` };
  const request = (url, options = {}) => fetchFn(url, { headers, redirect: "error", signal: AbortSignal.timeout(15_000), ...options });
  const info = await request(base);
  if (!info.ok) throw new PublishError(`Storage repository check failed (HTTP ${info.status})`);
  const repo = await info.json();
  if (repo.private !== true || repo.visibility !== "private" || repo.full_name?.toLowerCase() !== repository.toLowerCase()) {
    throw new PublishError("Cloudflare analytics storage must be a private repository");
  }
  const url = `${base}/contents/${PATH}`;
  const existing = await request(url);
  if (existing.status !== 404 && !existing.ok) throw new PublishError(`Storage path check failed (HTTP ${existing.status})`);
  let previousSha;
  let previous = null;
  if (existing.ok) {
    const file = await existing.json();
    if (file.type !== "file" || !/^[0-9a-f]{40}$/i.test(file.sha ?? "")) throw new PublishError("Unexpected storage path response");
    previousSha = file.sha;
    previous = storedSnapshot(file);
  }
  const merged = withHistory(data, previous);
  const body = Buffer.from(JSON.stringify(merged, null, 2) + "\n");
  if (body.length > MAX_BYTES) throw new PublishError("Cloudflare analytics snapshot exceeds size limit");
  const saved = await request(url, {
    method: "PUT", headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ message: "Update Cloudflare analytics snapshot", content: body.toString("base64"), sha: previousSha }),
  });
  if (!saved.ok) throw new PublishError(`Saving the Cloudflare analytics snapshot failed (HTTP ${saved.status})`);
  return warningsFor(data, previous);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const warnings = await publishCloudflareAnalytics({ repository: process.env.SEO_DATA_REPOSITORY, token: process.env.SEO_DATA_WRITE_TOKEN, payload: await readFile(process.argv[2]) });
    console.log("Saved Cloudflare analytics snapshot to private storage");
    for (const w of warnings) console.log(`::warning::${w}`);
  } catch (error) {
    console.error(error instanceof PublishError ? error.message : "Could not publish the Cloudflare analytics snapshot");
    process.exitCode = 1;
  }
}
