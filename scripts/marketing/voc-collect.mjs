#!/usr/bin/env node
/**
 * VOC-1 collector for the OFFICIAL public review feeds (read-only, $0): Apple customer-review RSS/JSON and Steam appreviews.
 *   node scripts/marketing/voc-collect.mjs --out /tmp/voc-new [--countries kr,us,jp,gb] [--pages 10] [--steam-per-app 300]
 * Writes <out>/auto-apple.jsonl and <out>/auto-steam.jsonl; fold them in with `voc.mjs merge <out>`.
 * Privacy: reviewer names/ids are never read into a record; the review text is only matched against keyword rules and then dropped.
 * `gist` is a machine label (themes + rating), not a copy of the text. Records are marked "[자동]" so human-read and auto records stay separable.
 * Hosts needed (OWNER-approved read-only allowlist, 12-17): itunes.apple.com, store.steampowered.com.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
const rid = (src, text) => createHash("sha1").update(src + "\u0000" + text).digest("hex").slice(0, 12); // dedupe key only; the text itself is not stored

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const OUT = opt("--out", "/tmp/voc-new");
const COUNTRIES = opt("--countries", "kr,us,jp,gb,au,ca").split(",");
const PAGES = Number(opt("--pages", "10"));
const STEAM_PER_APP = Number(opt("--steam-per-app", "300"));
const NAME_RE = /yacht|yatzy|yahtzee|yatzee|요트|야추|야찌|야티|ヨット|ヤッツィー|ヤッツイ|yams|kniffel|generala/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = async (url) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(url, { redirect: "follow" }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch { /* retry */ } await sleep(800 * (i + 1)); } return null; };

// Keyword rules (ko / en / ja). A theme is added when any pattern matches the review text. Text is not kept.
const RULES = {
  ads: /광고|ad[s]?\b|advert|commercial|広告|ads? every|pop-?up/i,
  monetization: /결제|구독|인앱|구매|돈|유료|pay|paid|subscription|purchase|in-?app|microtransaction|課金|有料/i,
  price_paywall: /광고 제거|광고제거|remove ads|ad-?free|paywall|too expensive|비싸|高い/i,
  fairness_rng: /조작|rigged|cheat|fix(ed)?\b|not random|random.{0,12}(bad|broken)|확률.{0,6}(이상|낮)|불공정|unfair|不正|操作/i,
  ai_quality: /ai|컴퓨터|cpu|bot|봇|컴퓨터가|computer (always|cheats)|ＣＰＵ|コンピュータ/i,
  online_pvp: /온라인|멀티|대전|친구|multiplayer|online|opponent|matchmaking|pvp|対戦|オンライン/i,
  matchmaking: /매칭|매치|대기|queue|waiting for|match ?making|マッチング/i,
  ui_ux: /ui|디자인|화면|버튼|레이아웃|interface|layout|design|confus|hard to (see|read)|見づらい|操作/i,
  performance_bugs: /버그|오류|튕|멈|렉|느려|crash|bug|freez|lag|glitch|battery|배터리|loading|不具合|落ちる|フリーズ/i,
  rules_variants: /규칙|룰|변형|rules?\b|variant|house rule|scoring|ルール/i,
  offline_play: /오프라인|혼자|offline|solo|no internet|wifi|オフライン/i,
  progression_rewards: /보상|레벨|출석|퀘스트|업적|reward|level|achievement|daily|quest|リワード|ミッション/i,
  social: /채팅|이모티콘|친구|chat|friend|emoji|social|チャット|フレンド/i,
  customization: /꾸미|테마|스킨|주사위 (모양|디자인)|theme|skin|customi[sz]e|dice (look|color)|テーマ|スキン/i,
  tutorial: /튜토리얼|설명|tutorial|how to play|instructions|チュートリアル/i,
  undo_hints: /되돌리|취소|undo|hint|힌트|取り消し/i,
  sync_accounts: /로그인|계정|기기 변경|백업|저장|login|account|sync|restore|lost (my )?(progress|data)|引き継ぎ|ログイン/i,
  content_variety: /모드|다양|종류|more (games|modes)|variety|modes?\b|モード/i,
  daily_content: /매일|일일|오늘|daily|everyday|毎日/i,
  privacy: /개인정보|권한|privacy|permission|tracking|プライバシー/i,
  accessibility: /글씨|작아|색맹|accessib|font size|colou?r ?blind|文字が小/i,
};
const REQUEST_RE = /했으면|추가해|바랍니다|해주세요|please add|wish|would be nice|should (add|have)|need(s)? (a|an|to)|요청|追加して|欲しい/i;
const CHURN_RE = /삭제|지웠|탈퇴|uninstall|deleted (the )?app|delete(d)? it|switch(ed)? to|アンインストール/i;

export function classify(text, rating) {
  const themes = Object.entries(RULES).filter(([, re]) => re.test(text)).map(([t]) => t);
  const t = themes.length ? themes : ["other"];
  const sentiment = rating >= 4 ? "pos" : rating <= 2 ? "neg" : "mixed";
  const kind = CHURN_RE.test(text) ? "churn" : REQUEST_RE.test(text) ? "request" : rating >= 4 ? "praise" : "complaint";
  const claim_type = t.includes("fairness_rng") ? "suspicion" : null;
  return { themes: t, sentiment, kind, claim_type };
}
const ym = (s) => (/^(\d{4})-(\d{2})/.exec(s ?? "") ? `${RegExp.$1}-${RegExp.$2}` : null);
const langOf = (cc) => ({ kr: "ko", jp: "ja", us: "en", gb: "en", au: "en", ca: "en" }[cc] ?? "en");

async function apple() {
  const apps = new Map();
  const terms = ["yacht dice", "yatzy", "yahtzee", "요트 다이스", "야추", "요트다이스", "ヨット ダイス", "ヤッツィー"];
  for (const cc of COUNTRIES) for (const term of terms) {
    const d = await getJson(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=software&country=${cc}&limit=50`);
    for (const a of d?.results ?? []) if (NAME_RE.test(a.trackName) && !apps.has(a.trackId)) apps.set(a.trackId, { id: a.trackId, name: a.trackName, avg: a.averageUserRating ?? null, count: a.userRatingCount ?? null });
    await sleep(150);
  }
  const records = [], sources = [];
  const tasks = [...apps].flatMap(([id, app]) => COUNTRIES.map((cc) => ({ id, app, cc })));
  const work = async ({ id, app, cc }) => {
    let n = 0;
    for (let p = 1; p <= PAGES; p++) {
      const d = await getJson(`https://itunes.apple.com/${cc}/rss/customerreviews/page=${p}/id=${id}/sortby=mostrecent/json`);
      const entries = [].concat(d?.feed?.entry ?? []).filter((e) => e["im:rating"]);
      if (!entries.length) break;
      for (const e of entries) {
        const rating = Number(e["im:rating"].label);
        const text = `${e.title?.label ?? ""} ${e.content?.label ?? ""}`;
        const c = classify(text, rating);
        records.push({ src: `https://apps.apple.com/${cc}/app/id${id}`, app: app.name, platform: "ios", lang: langOf(cc), date: ym(e.updated?.label), rating, sentiment: c.sentiment, kind: c.kind, themes: c.themes, gist: `[자동] ${c.themes.join("·")} · ${rating}점 (${cc})`, claim_type: c.claim_type, rid: rid(`${cc}${id}`, text) });
        n++;
      }
    }
    if (n) sources.push({ url: `https://itunes.apple.com/${cc}/rss/customerreviews/id=${id}`, status: "ok", n, app: app.name, avg: app.avg, rating_count: app.count });
  };
  let next = 0;
  await Promise.all(Array.from({ length: 10 }, async () => { while (next < tasks.length) await work(tasks[next++]); }));
  return { records, sources, apps: apps.size };
}

async function steam() {
  const apps = new Map();
  for (const term of ["yacht dice", "yahtzee", "yatzy", "요트 다이스", "yacht"]) for (const l of ["en", "koreana"]) {
    const d = await getJson(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&cc=us&l=${l}`);
    for (const a of d?.items ?? []) if (NAME_RE.test(a.name) && !apps.has(a.id)) apps.set(a.id, a.name);
    await sleep(200);
  }
  const records = [], sources = [];
  for (const [id, name] of apps) for (const lang of ["koreana", "english"]) {
    let cursor = "*", n = 0;
    while (n < STEAM_PER_APP) {
      const d = await getJson(`https://store.steampowered.com/appreviews/${id}?json=1&filter=recent&language=${lang}&num_per_page=100&purchase_type=all&cursor=${encodeURIComponent(cursor)}`);
      const rs = d?.reviews ?? [];
      if (!rs.length) break;
      for (const r of rs) {
        const rating = r.voted_up ? 5 : 1; // Steam is thumbs up/down: mapped to 5/1
        const c = classify(r.review ?? "", rating);
        records.push({ src: `https://store.steampowered.com/app/${id}`, app: name, platform: "steam", lang: lang === "koreana" ? "ko" : "en", date: ym(new Date((r.timestamp_created ?? 0) * 1000).toISOString()), rating: null, sentiment: c.sentiment, kind: c.kind, themes: c.themes, gist: `[자동] ${c.themes.join("·")} · ${r.voted_up ? "추천" : "비추천"}`, claim_type: c.claim_type, rid: rid(`steam${id}`, r.review ?? "") });
        n++;
      }
      if (!d.cursor || d.cursor === cursor) break;
      cursor = d.cursor;
      await sleep(250);
    }
    if (n) sources.push({ url: `https://store.steampowered.com/appreviews/${id}`, status: "ok", n, app: name, avg: null, rating_count: null, note: lang });
  }
  return { records, sources, apps: apps.size };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync(OUT, { recursive: true });
  const a = await apple(), s = await steam();
  const dump = (f, rs) => writeFileSync(path.join(OUT, f), rs.map((r) => JSON.stringify(r)).join("\n") + (rs.length ? "\n" : ""));
  dump("auto-apple.jsonl", a.records); dump("auto-steam.jsonl", s.records);
  writeFileSync(path.join(OUT, "auto-sources.json"), JSON.stringify([...a.sources, ...s.sources], null, 1));
  console.log(JSON.stringify({ apple: { apps: a.apps, records: a.records.length }, steam: { apps: s.apps, records: s.records.length } }));
}
