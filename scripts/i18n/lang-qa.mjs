// LANG-EN-1: scripted per-language layout check (no screenshots). For every language x viewport x page it records
// horizontal overflow, clipped text (scrollWidth > clientWidth with hidden overflow) and leftover Hangul. Only failures
// need a human/AI look: the report lists them with a selector and text. Usage:
//   npx vite --host 127.0.0.1 --port 5173 &   then   node scripts/i18n/lang-qa.mjs [--langs en,ja] [--out report.json]
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const langs = arg("langs", "en,ja,zh-Hans,zh-Hant,es,pt,de,fr").split(",");
const pages = arg("pages", "home,shop,draw,inventory,quests,achievements,rewards,friends,records,profile,daily,learn,tutorial").split(",");
const base = arg("base", "http://127.0.0.1:5173/YachtLab/");
const views = [{ n: "320x568", w: 320, h: 568 }, { n: "390x844", w: 390, h: 844 }, { n: "844x390", w: 844, h: 390 }];
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || "/opt/pw-browsers/chromium" });
const report = [];
for (const lang of langs) {
  for (const v of views) {
    const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, isMobile: v.w < 500 });
    let p = await ctx.newPage();
    for (const pg of pages) {
      let r;
      try {
      await p.goto(`${base}?lang=${lang}#${pg === "home" ? "" : pg}`, { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(700);
      r = await p.evaluate(() => {
        const out = { overflowX: document.documentElement.scrollWidth - innerWidth, clipped: [], hangul: [] };
        for (const el of document.querySelectorAll("button, a, h1, h2, h3, label, span, p, li, summary")) {
          const cs = getComputedStyle(el);
          if (cs.visibility === "hidden" || cs.display === "none" || !el.offsetParent) continue;
          const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
          if (!own) continue;
          if (/[가-힣]/.test(own) && out.hangul.length < 8) out.hangul.push(own.slice(0, 40));
          const hidden = cs.overflowX === "hidden" || cs.textOverflow === "ellipsis";
          if (hidden && el.clientWidth > 2 && el.scrollWidth > el.clientWidth + 1 && out.clipped.length < 8 && !el.classList.contains("sr-only")) out.clipped.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 30)}: ${own.slice(0, 40)}`);
        }
        return out;
      });
      } catch (e) {
        report.push({ lang, view: v.n, page: pg, crashed: String(e.message).split("\n")[0] });
        try { await p.close(); } catch {}
        p = await ctx.newPage();
        continue;
      }
      if (r.overflowX > 1 || r.clipped.length || r.hangul.length) report.push({ lang, view: v.n, page: pg, ...r });
    }
    await ctx.close();
  }
}
await browser.close();
const out = arg("out", "");
if (out) writeFileSync(out, JSON.stringify(report, null, 1));
const by = {};
for (const r of report) { const k = r.lang; by[k] ??= { overflow: 0, clipped: 0, hangul: 0 }; if (r.crashed) { by[k].crashed = (by[k].crashed ?? 0) + 1; continue; } if (r.overflowX > 1) by[k].overflow++; by[k].clipped += r.clipped.length; by[k].hangul += r.hangul.length; }
console.log(JSON.stringify(by, null, 1));
