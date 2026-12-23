/**
 * Notices, final B (OWNER 12-22: no notice covers content or a control). Outside a game every notice lies in one dock at the bottom edge and the
 * page is that much shorter; open notices stack. During a game the short ones are read in the header band instead (notices.css).
 */
const DOCKED = [".mm-match", ".update-notice", ".install-banner", ".stats-consent", ".invite-toasts", ".match-rewards", ".ui-toasts"];
const GAP = 8;

export function startNoticeDock() {
  const root = document.documentElement;
  const seen = new Set<Element>();
  const size = new ResizeObserver(() => place());
  function place() {
    const inGame = !!document.querySelector(".app-shell.shell-game");
    let from = 0;
    for (const selector of DOCKED) {
      const node = document.querySelector<HTMLElement>(selector);
      if (!node) continue;
      if (!seen.has(node)) { seen.add(node); size.observe(node); }
      const height = node.offsetHeight;
      if (!height || (inGame && selector === ".ui-toasts")) continue;
      node.style.setProperty("--dock", `${from + GAP}px`);
      from += height + GAP;
    }
    for (const node of seen) if (!node.isConnected) { size.unobserve(node); seen.delete(node); }
    if (from) root.dataset.noticeDock = from > 100 ? "tall" : "low";
    else delete root.dataset.noticeDock;
    root.style.setProperty("--dock-space", `${from ? from + GAP : 0}px`);
  }
  // Notices are portals: children of <body>. The toast host is one node of the app that is always there.
  new MutationObserver(place).observe(document.body, { childList: true });
  addEventListener("hashchange", () => requestAnimationFrame(place));
  const host = setInterval(() => { if (document.querySelector(".ui-toasts")) { clearInterval(host); place(); } }, 300);
  place();
}
