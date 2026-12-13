#!/usr/bin/env node
// Diagnostic only (temporary): shows how each IndexNow endpoint answers URL-list variants.
import { CONFIG } from "./verify-site.mjs";
const H = "https://yachtdicelab.app";
const variants = {
  "root-alone": [`${H}/`],
  "guide-alone": [`${H}/guide/`],
  "root+guide": [`${H}/`, `${H}/guide/`],
  "root-noslash": [H],
  "root-index": [`${H}/index.html`],
  "bogus-path": [`${H}/does-not-exist-probe/`],
  "github-pages-root": ["https://oyueo-mm.github.io/YachtLab/"],
};
for (const [name, endpoint] of Object.entries(CONFIG.endpoints)) {
  for (const [label, urlList] of Object.entries(variants)) {
    const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify({ host: CONFIG.host, key: CONFIG.key, keyLocation: CONFIG.keyLocation, urlList }) });
    console.log(name, label, res.status, JSON.stringify((await res.text()).slice(0, 200)), JSON.stringify([...res.headers].filter(([k]) => /^(x-|retry|content-type)/i.test(k))));
  }
  const g = await fetch(`${endpoint}?url=${encodeURIComponent(H + "/")}&key=${CONFIG.key}&keyLocation=${encodeURIComponent(CONFIG.keyLocation)}`);
  console.log(name, "GET-root", g.status, JSON.stringify((await g.text()).slice(0, 200)));
}
const ua = await fetch(`${H}/`, { headers: { "user-agent": "Mozilla/5.0 (compatible; Yeti/1.1; +http://naver.me/spd)" } });
console.log("yeti-ua homepage", ua.status);
const rb = await fetch(`${H}/robots.txt`); console.log("robots", rb.status, JSON.stringify((await rb.text()).slice(0, 400)));
