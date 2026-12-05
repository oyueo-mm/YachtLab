#!/usr/bin/env node
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fetchWithRetry, parseSitemap, SITE } from "./seo-lib.mjs";

const query = "?utm_source=seo-audit&encoded=a%2Fb&empty=&repeat=1&repeat=2";

const curl = promisify(execFile);

async function redirectResponse(url) {
  const { stdout } = await curl("curl", [
    "--disable", "--globoff", "--silent", "--show-error", "--max-time", "10", "--retry", "1",
    "--output", "/dev/null", "--write-out", "%{http_code}\n%{redirect_url}", url,
  ]);
  const [status, location] = stdout.split("\n");
  return { status: Number(status), location };
}

export async function verifyRedirects(urls, request = redirectResponse) {
  const primary = new URL(SITE);
  const www = new URL(primary);
  www.hostname = `www.${primary.hostname}`;
  const aliases = [
    primary.origin.replace(/^https:/, "http:"),
    www.origin.replace(/^https:/, "http:"),
    www.origin,
  ];
  const errors = [];
  let checks = 0;
  for (const url of urls) {
    const canonical = new URL(url);
    if (canonical.origin !== primary.origin || canonical.search || canonical.hash) {
      errors.push(`Unexpected sitemap address: ${url}`);
      continue;
    }
    canonical.search = query;
    const target = canonical.href;
    const path = canonical.pathname + canonical.search;
    const cases = [[target, false], ...aliases.map((origin) => [origin + path, true])];
    for (const [address, redirect] of cases) {
      checks++;
      try {
        const { status, location } = await request(address);
        const valid = redirect
          ? (status === 301 || status === 308) && location === target
          : status === 200 && !location;
        if (!valid) errors.push(`${address}: HTTP ${status}${location ? ` → ${location}` : ""}`);
      } catch {
        errors.push(`${address}: request failed`);
      }
    }
  }
  return { checks, errors };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sitemap = new URL("sitemap.xml", SITE);
  const { res, body } = await fetchWithRetry(sitemap.href);
  const urls = res?.ok ? parseSitemap(body).map(({ loc }) => loc) : [];
  if (urls.length === 0) {
    console.error("Official sitemap has no URLs to verify");
    process.exitCode = 1;
  } else {
    const report = await verifyRedirects(urls);
    console.log(`Checked ${report.checks} official host and path variants`);
    for (const issue of report.errors) console.error(issue);
    if (report.errors.length) process.exitCode = 1;
  }
}
