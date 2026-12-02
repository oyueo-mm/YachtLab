import { useLayoutEffect, useRef } from "react";

/**
 * MOBILE-S21-1 (D-860): the top bar never clips or overlaps, on any phone width, text size or browser zoom.
 *
 * Why: the header is one flex row of ~8 controls (menu, logo, shop, inventory, friends, wallet, mailbox, profile).
 * At 360 CSS px (Galaxy S21) it fitted with 0px to spare; a larger system font (the wallet is text), a smaller
 * "screen size" setting (320–340 px) or a six-digit balance pushed the row past the screen, so the wallet was
 * squeezed under the friends icon and the profile button slid off the right edge.
 *
 * How: after every layout change we measure the row and set `data-fit` on the header (0 = everything, 1 = inventory
 * steps aside, 2 = friends too, 3 = shop too). The CSS in header-fit.css hides `[data-header-item]` per level; the
 * hidden destinations stay one tap away in the side menu. The wallet, 보관함 and profile never hide, and nothing is
 * scaled below the 44px touch target.
 */
export const HEADER_FIT_MAX = 3;

/** True when the visible header controls sit in order, left to right, inside the screen without overlapping. */
export function headerFits(header: HTMLElement): boolean {
  const controls = [...header.querySelectorAll<HTMLElement>(".shell-top-left > *, .shell-top-right > *")]
    .filter((node) => node.offsetParent !== null || getComputedStyle(node).position === "fixed");
  const width = header.clientWidth;
  let edge = 0;
  for (const node of controls) {
    const box = node.getBoundingClientRect();
    if (box.width === 0) continue;
    if (box.left < edge - 0.5) return false;
    edge = box.right;
  }
  if (edge > width + 0.5) return false;
  return true;
}

export function fitHeader(header: HTMLElement): number {
  let level = 0;
  for (; level <= HEADER_FIT_MAX; level++) {
    header.dataset.fit = String(level);
    if (headerFits(header)) return level;
  }
  header.dataset.fit = String(HEADER_FIT_MAX);
  return HEADER_FIT_MAX;
}

export function useHeaderFit() {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const header = ref.current;
    if (!header) return;
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        fitHeader(header);
      });
    };
    fitHeader(header);
    const resize = new ResizeObserver(schedule);
    resize.observe(header);
    // balances, badges and the mailbox button appear after the first paint
    const mutate = new MutationObserver(schedule);
    mutate.observe(header, { childList: true, characterData: true, subtree: true });
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    void document.fonts?.ready.then(schedule);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutate.disconnect();
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
    };
  }, []);
  return ref;
}
