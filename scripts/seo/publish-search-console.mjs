#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { SCHEMA } from "./search-console.mjs";

const PATH = "seo-state/search-console.json";
const MAX_BYTES = 512 * 1024;
class PublishError extends Error {}

export async function publishSearchConsole({ repository, token, payload, fetchFn = fetch }) {
  if (!/^oyueo-mm\/[a-z0-9_.-]+$/i.test(repository ?? "") || repository.split("/")[1] === "." ||
      repository.split("/")[1] === ".." || !token) {
    throw new PublishError("Configure SEO_DATA_REPOSITORY and SEO_DATA_WRITE_TOKEN");
  }
  if (payload.length > MAX_BYTES) throw new PublishError("Search Console snapshot exceeds size limit");
  const data = JSON.parse(payload.toString("utf8"));
  if (data?.schema !== SCHEMA || data.site !== "yachtdicelab.app" || !Array.isArray(data.errors) ||
      !Number.isFinite(Date.parse(data.generatedAt)) || /ya29\.|Bearer |eyJ/.test(JSON.stringify(data))) {
    throw new PublishError("Invalid Search Console snapshot");
  }

  const base = `https://api.github.com/repos/${repository}`;
  const headers = { accept: "application/vnd.github+json", authorization: `Bearer ${token}` };
  const request = (url, options = {}) => fetchFn(url, {
    headers, redirect: "error", signal: AbortSignal.timeout(15_000), ...options,
  });
  const info = await request(base);
  if (!info.ok) throw new PublishError(`Storage repository check failed (HTTP ${info.status})`);
  const repo = await info.json();
  if (repo.private !== true || repo.visibility !== "private" || repo.full_name?.toLowerCase() !== repository.toLowerCase()) {
    throw new PublishError("Search Console storage must be a private repository");
  }

  const url = `${base}/contents/${PATH}`;
  const existing = await request(url);
  if (existing.status !== 404 && !existing.ok) {
    throw new PublishError(`Storage path check failed (HTTP ${existing.status})`);
  }
  let previousSha;
  if (existing.ok) {
    const file = await existing.json();
    if (file.type !== "file" || !/^[0-9a-f]{40}$/i.test(file.sha ?? "")) throw new PublishError("Unexpected storage path response");
    previousSha = file.sha;
  }
  const saved = await request(url, {
    method: "PUT",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({
      message: "Update Search Console snapshot",
      content: payload.toString("base64"),
      sha: previousSha,
    }),
  });
  if (!saved.ok) throw new PublishError(`Saving the Search Console snapshot failed (HTTP ${saved.status})`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const payload = await readFile(process.argv[2]);
    await publishSearchConsole({
      repository: process.env.SEO_DATA_REPOSITORY,
      token: process.env.SEO_DATA_WRITE_TOKEN,
      payload,
    });
    console.log("Saved Search Console snapshot to private storage");
  } catch (error) {
    // Network errors can include request details. Only print the controlled errors from this script.
    const message = error instanceof PublishError ? error.message : "Could not publish the Search Console snapshot";
    console.error(message);
    process.exitCode = 1;
  }
}
