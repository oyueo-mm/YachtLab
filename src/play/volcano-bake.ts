import { renderVolcano, type VolcanoBitmaps } from "./volcano-render";

/**
 * Pre-rendered, cached volcano board background (VOLCANO-DESIGN-3, 2026-12-01). The bitmaps come from
 * volcano-render.ts, are made ONCE per size bucket in a worker (idle-time main thread as the fallback) as soon as a
 * volcano board shows up anywhere (shop thumbnail, preview, a match), and are handed to CSS as `--volcano-rock` /
 * `--volcano-hot` on :root. The same canvases serve the shop preview and the real match, so both look identical.
 * Until they are ready the board shows its plain gradient (like the other grains in board-grain.ts); nothing waits.
 *
 * The Lv.2/3 canvas scene reads `volcanoBake()` for the crack MASK (`mask` is the `hot` bitmap: its alpha is the crack).
 */
export type VolcanoBake = { size: number; mask: HTMLCanvasElement };
let baked: VolcanoBake | null = null;
let started = false;
const listeners = new Set<() => void>();
/** The baked crack mask, or null while it is not ready. */
export const volcanoBake = () => baked;
export function onVolcanoBake(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** 512 px for phones, 768 px for wide screens (the bitmap is stretched with `cover`, so one size serves every tray). */
export const bakeSize = () => (typeof window !== "undefined" && Math.max(window.innerWidth, window.innerHeight) > 760 ? 768 : 512);

function canvasOf(size: number, px: Uint8ClampedArray) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  c.getContext("2d")!.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, size, size), 0, 0);
  return c;
}
async function publish(b: VolcanoBitmaps) {
  const rock = canvasOf(b.size, b.rock);
  const hot = canvasOf(b.size, b.hot);
  const toBlob = (c: HTMLCanvasElement) => new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
  const [rb, hb] = await Promise.all([toBlob(rock), toBlob(hot)]);
  if (!rb || !hb) return;
  const root = document.documentElement.style;
  root.setProperty("--volcano-rock", `url("${URL.createObjectURL(rb)}")`);
  root.setProperty("--volcano-hot", `url("${URL.createObjectURL(hb)}")`);
  baked = { size: b.size, mask: hot };
  listeners.forEach((fn) => fn());
}

/** Start the bake (once). Safe to call many times. */
export function ensureVolcanoBake() {
  if (started || typeof document === "undefined") return;
  started = true;
  const size = bakeSize();
  const mainThread = () => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const run = () => void publish(renderVolcano(size, 7));
    if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 2000 });
    else window.setTimeout(run, 400);
  };
  try {
    const worker = new Worker(new URL("./volcano-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<VolcanoBitmaps>) => {
      worker.terminate();
      void publish(e.data);
    };
    worker.onerror = () => {
      worker.terminate();
      mainThread();
    };
    worker.postMessage({ size, seed: 7 });
  } catch {
    mainThread();
  }
}

/** Bake when a volcano board first appears in the page (a class on any element), without waiting for a component. */
export function installVolcanoBake() {
  if (typeof document === "undefined" || started) return;
  const seen = () => !!document.querySelector(".bd-volcano");
  if (seen()) return ensureVolcanoBake();
  let queued = false;
  const mo = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (seen()) {
        mo.disconnect();
        ensureVolcanoBake();
      }
    });
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
}
