/**
 * SOCIAL-LATENCY-1 measurement (D-800). Real Chromium, real local Worker (wrangler dev) and Vite dev
 * server, two guest players in a quick match. The browsers' WebSocket is wrapped so every frame in each
 * direction is delayed by a fixed number of ms (emulated network: round trip = 2 x one-way). Nothing here
 * touches production. Run: `npx tsx scripts/perf/social-latency.ts [--json out.json]`.
 *
 * Measured per emulated one-way delay:
 *  - tap -> own screen shows the message          (own)
 *  - tap -> other player's screen shows it        (other)
 *  - how many of 4 DIFFERENT reactions tapped 120 ms apart were actually sent / shown (blocking)
 * Localhost has ~0 ms real latency, so the emulated delay is what makes the numbers meaningful; real
 * mobile RTT is NOT measured here.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium, devices, type Page } from "@playwright/test";
import { startLocalWorker } from "../../tests/helpers/wrangler";
import { returningVisitorState } from "../../tests/ui/visitor";

const ORIGIN = "http://127.0.0.1:5173";
const SHIM = () => {
  const Native = window.WebSocket;
  const w = window as unknown as { __delay: number; __sent: { t: number; id: string }[] };
  w.__delay = 0;
  w.__sent = [];
  window.WebSocket = new Proxy(Native, {
    construct(target, args: [string, (string | string[])?]) {
      const ws = new target(...args);
      const send = ws.send.bind(ws);
      ws.send = (d: string) => {
        try {
          const m = JSON.parse(String(d));
          if (m.t === "say") w.__sent.push({ t: performance.timeOrigin + performance.now(), id: m.id });
        } catch { /* binary */ }
        const t = w.__delay;
        if (t) setTimeout(() => send(d), t);
        else send(d);
      };
      let handler: ((e: MessageEvent) => void) | null = null;
      let hooked = false;
      Object.defineProperty(ws, "onmessage", {
        get: () => handler,
        set(h) {
          handler = h;
          if (hooked) return;
          hooked = true;
          ws.addEventListener("message", (e) => {
            const t = w.__delay;
            if (t) setTimeout(() => handler?.(e), t);
            else handler?.(e);
          });
        },
      });
      return ws;
    },
  });
};

/** Records when message nodes appear in the feed (own = `.mine`). */
const WATCH = () => {
  const w = window as unknown as { __seen: { t: number; mine: boolean; text: string }[] };
  w.__seen = [];
  const seenNodes = new WeakSet<Element>();
  new MutationObserver(() => {
    document.querySelectorAll(".table-feed .feed-msg").forEach((n) => {
      if (seenNodes.has(n)) return;
      seenNodes.add(n);
      w.__seen.push({ t: performance.timeOrigin + performance.now(), mine: n.classList.contains("mine"), text: n.querySelector(".feed-text")?.textContent ?? "" });
    });
  }).observe(document.body, { subtree: true, childList: true });
};

const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : NaN; };
const stats = (xs: number[]) => ({ n: xs.length, p50: Math.round(pct(xs, 50)), p90: Math.round(pct(xs, 90)), max: Math.round(Math.max(...xs)) });

async function main() {
  const jsonOut = process.argv.includes("--json") ? process.argv[process.argv.indexOf("--json") + 1] : null;
  const worker = await startLocalWorker({ ALLOWED_ORIGINS: ORIGIN, TURN_TIMEOUT_MS: "0", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500" });
  let vite: ChildProcess | null = null;
  try {
    vite = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "5173", "--strictPort"], { stdio: "ignore", detached: true });
    for (let i = 0; i < 60; i++) { try { if ((await fetch(ORIGIN + "/YachtLab/")).ok) break; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 500)); }
    const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
    const mk = async (phone: boolean) => {
      const ctx = await browser.newContext({ storageState: returningVisitorState(), ...(phone ? devices["Pixel 7"] : { viewport: { width: 1366, height: 900 } }), baseURL: ORIGIN + "/YachtLab/", reducedMotion: "reduce" });
      await ctx.addInitScript("window.__name = (f) => f;");
      await ctx.addInitScript(SHIM);
      return ctx.newPage();
    };
    const a = await mk(false), b = await mk(false);
    for (const [p, n] of [[a, "에이"], [b, "비"]] as [Page, string][]) {
      await p.goto(`?online-server=${encodeURIComponent(worker.url)}#online`);
      await p.evaluate((nm) => { localStorage.setItem("yachtlab.online.name", nm); window.dispatchEvent(new Event("yachtlab-nickname")); }, n);
      await p.getByRole("button", { name: "빠른 대전 시작" }).click();
    }
    for (const p of [a, b]) await p.locator(".roll-button").waitFor({ timeout: 20_000 }).catch(async (e) => { console.log((await p.locator("body").innerText()).slice(0, 600)); throw e; });
    for (const p of [a, b]) await p.evaluate("window.__name = (f) => f;").then(() => p.evaluate(WATCH));
    const setDelay = (ms: number) => Promise.all([a, b].map((p) => p.evaluate((d) => ((window as unknown as { __delay: number }).__delay = d), ms)));
    const labels = ["미소", "축하", "박수", "좋아요"];
    const tap = (p: Page, label: string) => p.evaluate((l) => { (window as unknown as { __tap: number }).__tap = performance.timeOrigin + performance.now(); (document.querySelector(`.dock-row [aria-label="${l}"]`) as HTMLButtonElement).click(); }, label);
    const result: Record<string, unknown> = {};
    for (const oneWay of [0, 40, 100, 250]) {
      await setDelay(oneWay);
      await a.waitForTimeout(2500 + 4 * oneWay);
      const own: number[] = [], other: number[] = [];
      for (let i = 0; i < 12; i++) {
        await a.evaluate(() => ((window as unknown as { __seen: unknown[] }).__seen.length = 0));
        await b.evaluate(() => ((window as unknown as { __seen: unknown[] }).__seen.length = 0));
        await tap(a, labels[i % labels.length]);
        await a.waitForTimeout(900 + 4 * oneWay);
        const t0 = await a.evaluate(() => (window as unknown as { __tap: number }).__tap);
        const sa = await a.evaluate(() => (window as unknown as { __seen: { t: number; mine: boolean }[] }).__seen.find((s) => s.mine)?.t);
        const sb = await b.evaluate(() => (window as unknown as { __seen: { t: number; mine: boolean }[] }).__seen.find((s) => !s.mine)?.t);
        if (sa) own.push(sa - t0);
        if (sb) other.push(sb - t0);
        await a.waitForTimeout(1700);
      }
      // blocking: 4 different reactions 120 ms apart (a natural quick burst), counted after everything settles
      await a.waitForTimeout(8000);
      await a.evaluate(() => { const w = window as unknown as { __sent: unknown[]; __seen: unknown[] }; w.__sent.length = 0; w.__seen.length = 0; });
      for (const l of labels) { await tap(a, l); await a.waitForTimeout(120); }
      await a.waitForTimeout(1500 + 4 * oneWay);
      const sent = await a.evaluate(() => (window as unknown as { __sent: unknown[] }).__sent.length);
      const shownOwn = await a.evaluate(() => (window as unknown as { __seen: { mine: boolean }[] }).__seen.filter((s) => s.mine).length);
      const shownOther = await b.evaluate(() => (window as unknown as { __seen: { mine: boolean }[] }).__seen.filter((s) => !s.mine).length);
      result["oneWay" + oneWay] = { roundTripMs: oneWay * 2, own: stats(own), other: stats(other), burst4: { tapped: 4, sentToServer: sent, shownOnOwnScreen: shownOwn, shownOnOtherScreen: shownOther } };
      console.log(oneWay, JSON.stringify(result["oneWay" + oneWay]));
      await a.waitForTimeout(8000);
    }
    if (jsonOut) writeFileSync(jsonOut, JSON.stringify(result, null, 2));
    await browser.close();
  } finally {
    if (vite?.pid) try { process.kill(-vite.pid); } catch { /* gone */ }
    await worker.stop();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
