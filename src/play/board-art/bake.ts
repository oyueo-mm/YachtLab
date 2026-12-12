/**
 * Floors of the redrawn boards (BOARD-ART-1), baked once into a bitmap and handed to CSS as `--art-<key>` on :root
 * (same idea as board-grain.ts / volcano-bake.ts): the flagstone lane and the seabed are the Lv.1 floor everywhere,
 * thumbnails and previews included. Until a bitmap is ready the board shows its plain gradient; nothing waits.
 * The drawing code loads lazily (it is also the board layer's chunk).
 */
import { BUILD_ID } from "../../version";

const FLOORS: Record<string, { sel: string; make: () => Promise<HTMLCanvasElement>; png?: boolean }> = {
  sakura: { sel: ".bd-sakura", make: async () => (await import("./sakura")).sakuraFloor(640, 400, 1.25) },
  volcano: { sel: ".bd-volcano", make: async () => (await import("./volcano-plus")).volcanoRiver(640, 400, 1), png: true },
  neon: { sel: ".bd-neon", make: async () => (await import("./neon")).neonFloor() },
  gold: { sel: ".bd-gold", make: async () => (await import("./gold")).goldFloor() },
  space: { sel: ".bd-space", make: async () => (await import("./space")).spaceFloor() },
  aurora: { sel: ".bd-aurora", make: async () => (await import("./aurora")).auroraFloor() },
  storm: { sel: ".bd-storm", make: async () => (await import("./storm")).stormFloor() },
  marble: { sel: ".bd-marble", make: async () => (await import("./marble")).marbleFloor() },
  zen: { sel: ".bd-zen", make: async () => (await import("./zen")).zenFloor() },
  chart: { sel: ".bd-seachart", make: async () => (await import("./chart")).chartFloor() },
  silver: { sel: ".bd-silverplate", make: async () => (await import("./metal")).metalFloor("silver") },
  bronze: { sel: ".bd-bronzeplate", make: async () => (await import("./metal")).metalFloor("bronze") },
  vault: { sel: ".bd-goldvault", make: async () => (await import("./vault")).vaultFloor() },
  grid: { sel: ".bd-neongrid", make: async () => (await import("./grid")).gridFloor() },
  ink: { sel: ".bd-ink", make: async () => (await import("./ink")).inkFloor() },
  deep: { sel: ".bd-deepsea", make: async () => (await import("./deep")).deepFloor(640, 400, 1) },
};
const started = new Set<string>();

const FLOOR_OF: Record<string, string> = { "board.sakura": "sakura", "board.volcano": "volcano", "board.neon": "neon", "board.gold_table": "gold", "board.space": "space", "board.aurora": "aurora", "board.storm": "storm", "board.deep_sea": "deep", "board.marble": "marble", "board.zen_garden": "zen", "board.sea_chart": "chart", "board.ink_landscape": "ink", "board.gold_vault": "vault", "board.neon_grid": "grid", "board.silver_plate": "silver", "board.bronze_plate": "bronze" };
/** A fresh 640×400 bitmap of a redrawn board's floor (GACHA-ART-FINAL: the reveal stage lays it on a slab); null for boards without art. */
export async function boardFloorCanvas(boardId: string): Promise<HTMLCanvasElement | null> {
  const key = FLOOR_OF[boardId];
  return key ? FLOORS[key].make().catch(() => null) : null;
}

/**
 * MOBILE-PERF-1 (D-1271): the encoded floor is kept in IndexedDB under the build id, so a return visit sets `--art-<key>` from the stored
 * bitmap and paints nothing (each floor was 0.3-0.5 s of drawing plus an encode on a phone at 4x CPU). A new deploy paints again, so board
 * art changed by another thread is never shown stale. Any storage problem falls back to painting, exactly as before.
 */
const floorStore = (mode: IDBTransactionMode) =>
  new Promise<IDBObjectStore | null>((done) => {
    if (BUILD_ID === "dev") return done(null);
    try {
      const open = indexedDB.open("yachtlab-board-floors", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("f");
      open.onsuccess = () => done(open.result.transaction("f", mode).objectStore("f"));
      open.onerror = () => done(null);
      open.onblocked = () => done(null);
    } catch {
      done(null);
    }
  });
const storedFloor = async (key: string) => {
  const os = await floorStore("readonly");
  if (!os) return null;
  return new Promise<Blob | null>((done) => {
    const r = os.get(key);
    r.onsuccess = () => done((r.result as { v: string; blob: Blob } | undefined)?.v === BUILD_ID ? (r.result as { blob: Blob }).blob : null);
    r.onerror = () => done(null);
  });
};
const keepFloor = async (key: string, blob: Blob) => {
  const os = await floorStore("readwrite");
  if (os) os.put({ v: BUILD_ID, blob }, key);
};

async function bake(key: string) {
  if (started.has(key)) return;
  started.add(key);
  try {
    // a database that never answers must not stop the floor: after 1.5 s it is painted as before
    let blob = await Promise.race([storedFloor(key).catch(() => null), new Promise<null>((done) => window.setTimeout(() => done(null), 1500))]);
    if (!blob) {
      const canvas = await FLOORS[key].make();
      blob = await new Promise<Blob | null>((res) => (FLOORS[key].png ? canvas.toBlob(res, "image/png") : canvas.toBlob(res, "image/jpeg", 0.9)));
      if (blob) void keepFloor(key, blob).catch(() => undefined);
    }
    if (blob) document.documentElement.style.setProperty(`--art-${key}`, `url("${URL.createObjectURL(blob)}")`);
  } catch {
    started.delete(key);
  }
}

/** Does this board have a redrawn floor, and is its bitmap already on :root? (`--art-<key>`) */
export function boardFloorPending(boardId: string | null | undefined): boolean {
  const key = boardId ? FLOOR_OF[boardId] : undefined;
  return !!key && typeof document !== "undefined" && !document.documentElement.style.getPropertyValue(`--art-${key}`);
}
/**
 * ART-NEXT-GENERATION-1 §6: the item detail needs the current floor now, not at the next idle slot behind whatever the shop list queued.
 * Resolves once `--art-<key>` is set (or the bake failed), so the preview can show the latest still art first and never an older fallback.
 */
export async function bakeBoardFloorNow(boardId: string | null | undefined): Promise<void> {
  const key = boardId ? FLOOR_OF[boardId] : undefined;
  if (!key || !boardFloorPending(boardId)) return;
  started.delete(key);
  await bake(key);
}

/**
 * Bake a floor when a board that uses it first comes (nearly) on screen.
 * MOBILE-PERF-1 (D-1270): it used to bake as soon as any element with the class existed, so the shop home (a card per board, most of them
 * far off screen) painted all twelve 640×400 floors — 0.3–0.5 s each on a phone at 4x CPU, one after another. Now an element counts only once the
 * viewport is within 200px of it, and floors bake one per idle slot, in the order they were seen.
 */
export function installBoardArt() {
  if (typeof document === "undefined") return;
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  const idle = (fn: () => void) => (w.requestIdleCallback ? w.requestIdleCallback(fn, { timeout: 2000 }) : window.setTimeout(fn, 200));
  const queue: string[] = [];
  let running = false;
  const pump = () => {
    if (running) return;
    const key = queue.shift();
    if (!key) return;
    running = true;
    idle(() => void bake(key).finally(() => { running = false; pump(); }));
  };
  const want = (key: string) => {
    if (started.has(key) || queue.includes(key)) return;
    queue.push(key);
    pump();
  };
  const seen = new WeakSet<Element>();
  const io =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver((entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            io!.unobserve(e.target);
            const key = (e.target as HTMLElement & { __artKey?: string }).__artKey;
            if (key) want(key);
          }
        }, { rootMargin: "200px" });
  const scan = () => {
    for (const [key, f] of Object.entries(FLOORS)) {
      if (started.has(key)) continue;
      for (const el of document.querySelectorAll(f.sel)) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (!io) return want(key);
        (el as HTMLElement & { __artKey?: string }).__artKey = key;
        io.observe(el);
      }
    }
  };
  scan();
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  }).observe(document.documentElement, { childList: true, subtree: true });
}
