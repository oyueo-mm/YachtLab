#!/usr/bin/env node
/**
 * VOC-1: Google Play listing metadata (title, rating, rating count, star histogram counts) for yacht/yatzy/yahtzee apps — public listing pages only
 * (read-only GET of the search page and each app's details page, JSON-LD aggregateRating). No review text, no accounts, no scraping of
 * the private review endpoint. Output feeds the market-size table in docs/growth/voc/VOC-1.md.
 *   NODE_USE_ENV_PROXY=1 node scripts/marketing/voc-play-meta.mjs > docs/growth/voc/PLAY-APPS-<date>.json
 * Host: play.google.com (OWNER-approved read-only allowlist 12-17).
 */
const NAME_RE = /yacht|yatzy|yahtzee|요트|야추|야찌|ヨット|ヤッツィー|yams/i;
const UA = { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) research-readonly" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (u) => { try { const r = await fetch(u, { headers: UA }); return r.ok ? await r.text() : null; } catch { return null; } };
const ids = new Set();
for (const q of ["요트다이스", "요트 다이스", "야추", "야찌", "yacht dice", "yatzy", "yahtzee", "ヨットダイス"]) {
  const h = await get(`https://play.google.com/store/search?q=${encodeURIComponent(q)}&c=apps&hl=ko&gl=KR`);
  for (const m of h?.matchAll(/\/store\/apps\/details\?id=([A-Za-z0-9._]+)/g) ?? []) ids.add(m[1]);
  await sleep(500);
}
const out = [];
for (const id of ids) {
  const h = await get(`https://play.google.com/store/apps/details?id=${id}&hl=ko&gl=KR`);
  await sleep(500);
  if (!h) continue;
  const ld = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(h)?.[1];
  let j = null; try { j = ld ? JSON.parse(ld) : null; } catch { /* ignore */ }
  const name = j?.name ?? /<title[^>]*>(.*?) - Google Play/s.exec(h)?.[1] ?? null;
  if (!name || !NAME_RE.test(name + id)) continue;
  const rv = /"ratingValue":"([\d.]+)"/.exec(h)?.[1] ?? /별표 5개 만점에 ([\d.]+)개/.exec(h)?.[1];
  const rc = /"ratingCount":"(\d+)"/.exec(h)?.[1];
  const hist = Object.fromEntries([...h.matchAll(/별표 평점이 (\d)인 리뷰 ([\d,]+)개/g)].map((m) => [m[1], Number(m[2].replace(/,/g, ""))]));
  out.push({ id, name, rating: rv ? Number(rv) : null, rating_count: rc ? Number(rc) : null, star_histogram: Object.keys(hist).length ? hist : null, author: j?.author?.name ?? null });
}
out.sort((a, b) => (b.rating_count ?? 0) - (a.rating_count ?? 0));
console.log(JSON.stringify({ collected: new Date().toISOString().slice(0, 10), source: "Google Play public listing pages (ko-KR)", apps: out }, null, 1));
