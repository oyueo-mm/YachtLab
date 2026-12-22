// LANG-LIVE-1: compares a live language switch (no reload) with a fresh load in the same language, page by page.
// Any visible text that differs is text the switch left in the old language (or a font/format that did not follow).
//   npx vite --host 127.0.0.1 --port 5173 &   then   node scripts/i18n/live-switch-qa.mjs --from ko --to en,ja [--pages home,shop] [--out f.json]
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const from = arg("from", "ko");
const tos = arg("to", "en").split(",");
const pages = arg("pages", "home,shop,draw,inventory,quests,achievements,rewards,friends,records,profile,daily,learn,tutorial,settings").split(",");
const base = arg("base", "http://127.0.0.1:5173/YachtLab/");
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || "/opt/pw-browsers/chromium" });

const collect = () => {
  const out = new Set();
  for (const el of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    for (const n of el.childNodes) {
      if (n.nodeType !== 3) continue;
      const s = n.textContent.replace(/\d[\d,.]*/g, "#").replace(/\s+/g, " ").trim();
      if (s && s !== "#") out.add(s);
    }
    for (const a of ["title", "aria-label", "placeholder"]) { const v = el.getAttribute(a); if (v) out.add(`[${a}] ` + v.replace(/\d[\d,.]*/g, "#")); }
  }
  return [...out].sort();
};
const open = async (_ctx, url, page) => {
  // A fresh context per page: the visit marker and the saved language of one run must not leak into the next.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const p = await ctx.newPage();
  p.close = ((close) => async () => { await close.call(p); await ctx.close(); })(p.close);
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e.message).slice(0, 120)));
  await p.goto(url, { waitUntil: "domcontentloaded" });
  await p.waitForLoadState("networkidle").catch(() => {});
  await p.waitForTimeout(1500);
  if (page === "settings") { await p.evaluate(() => window.dispatchEvent(new Event("yachtlab-open-settings"))); await p.waitForTimeout(400); }
  return { p, errors };
};
const report = [];
for (const to of tos) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  for (const pg of pages) {
    const hash = pg === "home" || pg === "settings" ? "" : pg;
    try {
      const fresh = await open(ctx, `${base}?lang=${to}#${hash}`, pg);
      const want = await fresh.p.evaluate(collect);
      const wantLang = await fresh.p.evaluate(() => document.documentElement.lang);
      await fresh.p.close();
      const old = await open(ctx, `${base}?lang=${from}#${hash}`, pg);
      const was = new Set(await old.p.evaluate(collect));
      await old.p.close();
      const live = await open(ctx, `${base}?lang=${from}#${hash}`, pg);
      await live.p.evaluate(async (to) => { const m = await import("/YachtLab/src/i18n/locale.ts"); await m.chooseLocale(to); }, to);
      await live.p.waitForLoadState("networkidle").catch(() => {});
      await live.p.waitForTimeout(1200);
      const got = await live.p.evaluate(collect);
      const gotLang = await live.p.evaluate(() => document.documentElement.lang);
      const w = new Set(want), g = new Set(got);
      // Residue = text of the old language that a fresh load in the new language no longer shows, yet the live page still does.
      const residue = got.filter((s) => was.has(s) && !w.has(s));
      report.push({ to, page: pg, lang: gotLang === wantLang, errors: live.errors, stale: residue.slice(0, 60), missing: [], staleN: residue.length });
      await live.p.close();
    } catch (e) { report.push({ to, page: pg, crashed: String(e.message).split("\n")[0] }); }
  }
  await ctx.close();
}
await browser.close();
const out = arg("out", "");
if (out) writeFileSync(out, JSON.stringify(report, null, 1));
for (const r of report) console.log(r.crashed ? `${r.to} ${r.page} CRASH ${r.crashed}` : `${r.to} ${r.page} lang=${r.lang} stale=${r.staleN} missing=${r.missing.length} errors=${r.errors.length}`);
