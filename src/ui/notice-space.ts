/** Height each open notice takes from the bottom edge of the screen; the page keeps the largest one free (notice-space.css). */
const taken = new Map<Element, number>();
function publish() {
  const root = document.documentElement;
  const most = Math.max(0, ...taken.values());
  root.toggleAttribute("data-notice-space", most > 0);
  if (most) root.style.setProperty("--notice-space", `${most}px`);
  else root.style.removeProperty("--notice-space");
}

/**
 * `ref` of a notice at the bottom of the screen. It floats over the page, so while it is open the page is longer by its height and the last
 * buttons and links can always be scrolled out from under it (the quick-match bar does the same with --match-bar-space).
 */
export function keepNoticeSpace(node: HTMLElement | null) {
  if (!node) return;
  const measure = () => {
    const { height, top } = node.getBoundingClientRect();
    if (height) taken.set(node, Math.ceil(window.innerHeight - top + 8));
    else taken.delete(node);
    publish();
  };
  measure();
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
  observer?.observe(node);
  window.addEventListener("resize", measure);
  return () => {
    observer?.disconnect();
    window.removeEventListener("resize", measure);
    taken.delete(node);
    publish();
  };
}
