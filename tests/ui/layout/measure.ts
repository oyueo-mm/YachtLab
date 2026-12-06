import type { Page, TestInfo } from "@playwright/test";
import type { LayoutSnapshot } from "./rules";

/**
 * VISUAL-QA-1: reads the laid-out screen in a real browser. Everything here is measurement; judging is rules.ts.
 *
 * The in-page function must stay self-contained (it is serialised into the page): no imports, no closures over module scope.
 */

/** Selectors of the screens' parts. One place to update when a class is renamed (the unit test of the matrix checks they still match). */
export const SELECTORS = {
  header: "header",
  board: ".game-board",
  /** First match wins. */
  tray: [".game-board .physical-dice", ".game-board .dice-table-stage", ".game-board .dice-themed"],
  canvas: ".game-board canvas",
  roll: ".game-board .roll-button",
  quickBar: ".game-board .quick-dock",
  /** Labels judged for wrapping: the quick-bar reactions and the nicknames on the seat chips / score headers. */
  quickText: ".quick-dock .quick-text",
  nameText: ".player-name, .col-name, .score-col-name",
};

export type CollectOptions = {
  /** Skip the board metrics (pages without a game board). */
  boardless?: boolean;
};

export async function collectLayout(page: Page, options: CollectOptions = {}): Promise<LayoutSnapshot> {
  return page.evaluate(
    ({ sel, boardless }) => {
      const vw = window.innerWidth, vh = window.innerHeight;
      const rectOf = (e: Element) => {
        const r = e.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      };
      const isShown = (e: Element) => {
        const r = e.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return false;
        for (let n: Element | null = e; n; n = n.parentElement) {
          const cs = getComputedStyle(n);
          if (cs.display === "none" || cs.visibility === "hidden" || (n === e && Number(cs.opacity) === 0)) return false;
        }
        return true;
      };
      const nameOf = (e: Element) => {
        const label = e.getAttribute("aria-label") || (e.textContent ?? "").replace(/\s+/g, " ").trim();
        return (label || e.className?.toString() || e.tagName).slice(0, 40);
      };
      const first = (selectors: string | string[]) => {
        for (const s of Array.isArray(selectors) ? selectors : [selectors]) {
          const e = Array.from(document.querySelectorAll(s)).find(isShown);
          if (e) return e;
        }
        return null;
      };

      // --- header
      const headerEl = first(sel.header);
      const header = headerEl
        ? {
            rect: rectOf(headerEl),
            scrollW: (headerEl as HTMLElement).scrollWidth,
            clientW: (headerEl as HTMLElement).clientWidth,
            items: Array.from(headerEl.querySelectorAll("button, a[href], [role=button], [role=tab]"))
              .filter(isShown)
              .map((e) => ({ name: nameOf(e), rect: rectOf(e) })),
          }
        : null;

      // --- controls (everything tappable that is shown and reaches the screen)
      const zoneOf = (e: Element) =>
        e.closest("dialog, [role=dialog]") ? "dialog" : e.closest("header") ? "header" : e.closest(".game-tools") ? "tools" : e.closest(".physical-dice") ? "dice" : e.closest(".game-board") ? "board" : "page";
      // A page that is scrolled slides its content under the sticky header: what lies (even partly) behind the header is scrolled away, not
      // "covered" (the player scrolls it back), so it is not judged. At scrollY 0 nothing may sit under the header.
      const headerBottom = headerEl && window.scrollY > 0 ? headerEl.getBoundingClientRect().bottom : 0;
      // The part of a control that can actually be seen: a score row scrolled out of its own scroll box (overflow hidden/auto) is cut
      // away, so it is neither tappable there nor "overlapping" the buttons that sit under that box.
      const clippedRect = (e: Element) => {
        let { left: l, top: t, right: r, bottom: b } = e.getBoundingClientRect();
        for (let a = e.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
          const cs = getComputedStyle(a);
          if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
          const ar = a.getBoundingClientRect();
          if (cs.overflowX !== "visible") { l = Math.max(l, ar.left); r = Math.min(r, ar.right); }
          if (cs.overflowY !== "visible") { t = Math.max(t, ar.top); b = Math.min(b, ar.bottom); }
        }
        return { x: Math.round(l), y: Math.round(t), w: Math.max(0, Math.round(r - l)), h: Math.max(0, Math.round(b - t)) };
      };
      const controls = Array.from(document.querySelectorAll("button, a[href], [role=button], [role=tab], input:not([type=hidden]), select, summary"))
        .filter(isShown)
        .filter((e) => {
          const r = e.getBoundingClientRect();
          if (headerBottom > 0 && !e.closest("header, dialog, [role=dialog]") && r.top < headerBottom - 0.5) return false;
          if (e.closest("dialog, [role=dialog], header") === null) { const c = clippedRect(e); if (c.w < 1 || c.h < 1) return false; }
          return r.right > 0 && r.left < vw && !e.closest("[aria-hidden=true], [inert]"); // an off-canvas drawer is not on the screen
        })
        .map((e) => {
          const rect = clippedRect(e);
          const cx = Math.round(rect.x + rect.w / 2), cy = Math.round(rect.y + rect.h / 2);
          let coveredBy: string | undefined;
          if (cx >= 0 && cx < vw && cy >= 0 && cy < vh) {
            const top = document.elementFromPoint(cx, cy);
            // an open popup covers what is under it on purpose
            if (top && top !== e && !e.contains(top) && !top.contains(e) && !top.closest("dialog, [role=dialog]") && !e.closest("dialog, [role=dialog]")) coveredBy = nameOf(top);
          }
          return { name: nameOf(e), zone: zoneOf(e) as "header" | "board" | "tools" | "dice" | "dialog" | "page", rect, coveredBy };
        });

      // --- the board
      let board: unknown = null;
      const boardEl = boardless ? null : first(sel.board);
      if (boardEl) {
        const br = rectOf(boardEl);
        const trayEl = first(sel.tray);
        const canvasEl = first(sel.canvas) as HTMLCanvasElement | null;
        const rollEl = first(sel.roll);
        const quickEl = first(sel.quickBar);
        // empty area: a grid over the board, a cell is covered when a painted, non-decorative element covers its centre
        const CELL = 4;
        const cols = Math.max(1, Math.floor(br.w / CELL)), rows = Math.max(1, Math.floor(br.h / CELL));
        const grid = new Uint8Array(cols * rows);
        const painted = (e: Element) => {
          const t = e.tagName.toLowerCase();
          if (t === "canvas" || t === "svg" || t === "img" || t === "button" || t === "input" || t === "select") return true;
          for (const n of Array.from(e.childNodes)) if (n.nodeType === 3 && (n.textContent ?? "").trim()) return true;
          const cs = getComputedStyle(e);
          if (cs.backgroundImage !== "none") return true;
          const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
          if (m) {
            const p = m[1].split(/[ ,/]+/).map(Number);
            if ((p.length > 3 ? p[3] : 1) > 0.06) return true;
          }
          return parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none" && !/rgba?\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)/.test(cs.borderTopColor);
        };
        for (const e of Array.from(boardEl.querySelectorAll("*"))) {
          if (!isShown(e) || !painted(e)) continue;
          const r = e.getBoundingClientRect();
          if (r.width <= 1 || r.height <= 1) continue; // sr-only
          const cs = getComputedStyle(e);
          // decorative layers (an overlay over the whole board) would hide every hole
          if ((cs.position === "absolute" || cs.position === "fixed") && r.width >= br.w * 0.9 && r.height >= br.h * 0.9) continue;
          if (cs.pointerEvents === "none" && (cs.position === "absolute" || cs.position === "fixed") && e.tagName !== "SPAN") continue;
          if (e.tagName === "CANVAS" && e !== canvasEl && r.width >= br.w * 0.9 && r.height >= br.h * 0.9) continue;
          const c0 = Math.max(0, Math.floor((r.left - br.x) / CELL)), c1 = Math.min(cols, Math.ceil((r.right - br.x) / CELL));
          const r0 = Math.max(0, Math.floor((r.top - br.y) / CELL)), r1 = Math.min(rows, Math.ceil((r.bottom - br.y) / CELL));
          for (let y = r0; y < r1; y++) grid.fill(1, y * cols + c0, y * cols + c1);
        }
        let empty = 0;
        const heights = new Array<number>(cols).fill(0);
        let bestArea = 0, bestW = 0, bestH = 0;
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const covered = grid[y * cols + x] === 1;
            if (!covered) empty++;
            heights[x] = covered ? 0 : heights[x] + 1;
          }
          // largest rectangle in the histogram of this row
          const stack: number[] = [];
          for (let x = 0; x <= cols; x++) {
            const hx = x === cols ? 0 : heights[x];
            while (stack.length && heights[stack[stack.length - 1]] >= hx) {
              const hh = heights[stack.pop()!];
              const left = stack.length ? stack[stack.length - 1] + 1 : 0;
              const w = x - left;
              if (hh * w > bestArea) { bestArea = hh * w; bestW = w; bestH = hh; }
            }
            stack.push(x);
          }
        }
        board = {
          rect: br,
          tray: trayEl ? rectOf(trayEl) : null,
          canvas: canvasEl ? { css: rectOf(canvasEl), backingW: canvasEl.width, backingH: canvasEl.height } : null,
          roll: rollEl ? rectOf(rollEl) : null,
          quickBar: quickEl ? rectOf(quickEl) : null,
          empty: { ratio: empty / (cols * rows), rectW: bestW * CELL, rectH: bestH * CELL, rectAreaRatio: bestArea / (cols * rows) },
        };
      }

      // --- one-line labels: how many lines they take and what each line says
      const linesOf = (e: Element) => {
        const rows: { top: number; text: string }[] = [];
        const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
          const s = n.textContent ?? "";
          for (let i = 0; i < s.length; i++) {
            if (!s[i].trim()) continue;
            range.setStart(n, i);
            range.setEnd(n, i + 1);
            const rc = range.getClientRects()[0];
            if (!rc || rc.width === 0) continue;
            let row = rows.find((r) => Math.abs(r.top - rc.top) < 4);
            if (!row) { row = { top: rc.top, text: "" }; rows.push(row); }
            row.text += s[i];
          }
        }
        rows.sort((a, b) => a.top - b.top);
        return rows.map((r) => r.text);
      };
      const monitor = (selector: string, kind: "quick" | "name" | "label") =>
        Array.from(document.querySelectorAll(selector))
          .filter(isShown)
          .map((e) => {
            const rows = linesOf(e);
            const cs = getComputedStyle(e);
            const h = e as HTMLElement;
            // -webkit-line-clamp / text-overflow: ellipsis show "…" on purpose; only silent cuts count
            const ellipsis = cs.textOverflow === "ellipsis" || cs.webkitLineClamp !== "none";
            const clipped = !ellipsis && (h.scrollWidth > h.clientWidth + 1 || h.scrollHeight > h.clientHeight + 1) && cs.overflow !== "visible";
            return { kind, text: (e.textContent ?? "").replace(/\s+/g, " ").trim(), lines: rows.length, rows, clipped };
          });
      const texts = [...monitor(sel.quickText, "quick"), ...monitor(sel.nameText, "name")];

      const dialogs = Array.from(document.querySelectorAll("dialog[open], [role=dialog]"))
        .filter(isShown)
        .map((e) => ({ name: nameOf(e), rect: rectOf(e) }));

      return {
        dialogs,
        viewport: { w: vw, h: vh, dpr: window.devicePixelRatio },
        doc: { scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, scrollX: window.scrollX, scrollY: window.scrollY },
        header,
        board,
        controls,
        texts,
      } as unknown as LayoutSnapshot;
    },
    { sel: SELECTORS, boardless: options.boardless ?? false },
  );
}

/** Frame intervals over `ms` of animation (rAF). Informational: software rendering in CI makes absolute values unreliable. */
export async function sampleFrames(page: Page, ms = 1500): Promise<{ frames: number; mean: number; p95: number; max: number; over33: number }> {
  return page.evaluate(
    (duration) =>
      new Promise<{ frames: number; mean: number; p95: number; max: number; over33: number }>((resolve) => {
        const gaps: number[] = [];
        let last = performance.now();
        const start = last;
        const tick = (now: number) => {
          gaps.push(now - last);
          last = now;
          if (now - start < duration) requestAnimationFrame(tick);
          else {
            const sorted = [...gaps].sort((a, b) => a - b);
            const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
            resolve({
              frames: gaps.length,
              mean: gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length),
              p95: at(0.95),
              max: sorted[sorted.length - 1] ?? 0,
              over33: gaps.filter((g) => g > 33.4).length / Math.max(1, gaps.length),
            });
          }
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

/** Attach a screenshot and the snapshot JSON to the test (the report stage and the reviewer read them). */
export async function attachEvidence(page: Page, testInfo: TestInfo, name: string, snapshot: LayoutSnapshot, violations: unknown[] = []) {
  await testInfo.attach(`${name}.png`, { body: await page.screenshot(), contentType: "image/png" });
  await testInfo.attach(`${name}.json`, { body: JSON.stringify({ snapshot, violations }, null, 1), contentType: "application/json" });
}
