import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { diceMaterialSpec, liteSpec } from "./dice-material";
import { buildDieMaterials } from "./die-materials";
import { studioScene } from "./studio-env";
import { CLASSIC_DICE, type DiceColors } from "./stage";
import { BUILD_ID } from "../version";
import { isDiceBusy, waitForDice } from "../dice-motion";
import { staticStill } from "./static-stills";
import { loadDieMaterial } from "./next/material";
import { dieGeometry } from "./next/geometry";
import { markNextDieFailed, nextDieOf } from "./next/rollout";

/**
 * Static 3D dice thumbnails (FX-1, for UI-2's shop cards). One die at a ¾ view (faces 5 · 3 · 1 visible),
 * rendered once with the match's materials and cached as a data URL per look and size. Cost model:
 *  - one shared WebGL context, created on the first request and released (forceContextLoss) 8 s after the
 *    last one — a shop page never keeps an extra context alive while the player is in a match;
 *  - requests run one at a time; each render ≈ face painting (6 × 256²) + one draw;
 *  - results are memoised in memory (and in sessionStorage up to ~1.5 MB) so scrolling does not repaint.
 * Callers should keep the existing 2D canvas thumbnail (`paintFace`) as the instant placeholder and as the
 * fallback when WebGL is unavailable (this function then resolves to null).
 */
const cache = new Map<string, string>();
/** With the build id: a tab that was open across a deploy must not show the stills of the older dice. */
const SESSION_KEY = `yachtlab.dice-thumbs.${BUILD_ID}`;
let renderer: THREE.WebGLRenderer | null = null;
let env: THREE.Texture | null = null;
let releaseTimer = 0;
let chain: Promise<unknown> = Promise.resolve();

function loadSession() {
  if (cache.size) return;
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    // a blob: URL (a build-time still, D-1281) dies with the page, so it is never restored: an <img> pointing at it would show as broken
    if (raw) for (const [k, v] of Object.entries(JSON.parse(raw) as Record<string, string>)) if (typeof v === "string" && !v.startsWith("blob:")) cache.set(k, v);
  } catch {
    /* private mode */
  }
}
/** Never while dice are in the air: a still is one long task (the draw and its readback), and a throw drawn over it stands still and then jumps. */
const calm = (): Promise<void> => waitForDice().then(yieldToMain).then((): void | Promise<void> => (isDiceBusy() ? calm() : undefined));
/** Waits for an idle moment (at most 400 ms), so a still's render (a long task) does not land in the middle of a tap, a dialog opening or a tab switch. */
const yieldToMain = () =>
  new Promise<void>((done) => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(() => done(), { timeout: 400 });
    else window.setTimeout(done, 0);
  });
let saveTimer = 0;
/** One write after the queue goes quiet (it used to serialise up to 1.5 MB after every single still). */
function saveSession() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(writeSession, 400);
}
function writeSession() {
  try {
    let total = 0;
    const out: Record<string, string> = {};
    for (const [k, v] of [...cache].reverse()) {
      if (v.startsWith("blob:")) continue; // see loadSession: only self-contained data URLs survive a reload
      total += v.length;
      if (total > 1_500_000) break;
      out[k] = v;
    }
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(out));
  } catch {
    /* quota / private mode */
  }
}
/**
 * MOBILE-PERF-1 (D-1271): the stills also live in IndexedDB, so a return visit (or a new tab) paints the shop's dice cards without
 * rendering anything — the WebGL context, the studio environment map and the WebP encode were the main-thread cost of every visit
 * (the sessionStorage copy above only helps within one tab session). Entries are keyed like the memory cache (look + size) and by
 * `STILL_VERSION` (the build id: a new deploy renders again). At most `IDB_MAX` stills are kept, oldest first out.
 */
// The build id is part of the version: a deploy that touches dice materials or board art (other threads change them) never shows an old still.
const STILL_VERSION = BUILD_ID;
const IDB_MAX = 160;
let idbReady: Promise<void> | null = null;
function idb(): Promise<IDBDatabase | null> {
  return new Promise((done) => {
    try {
      const open = indexedDB.open("yachtlab-dice-stills", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("s");
      open.onsuccess = () => done(open.result);
      open.onerror = () => done(null);
      open.onblocked = () => done(null);
    } catch {
      done(null);
    }
  });
}
/** Reads the stored stills into the memory cache once (never rejects; without IndexedDB nothing changes). */
function loadStored(): Promise<void> {
  idbReady ??= (BUILD_ID === "dev" ? Promise.resolve(null) : idb()).then(
    (db) =>
      new Promise<void>((done) => {
        if (!db) return done();
        try {
          const rows = db.transaction("s").objectStore("s").getAll();
          const keys = db.transaction("s").objectStore("s").getAllKeys();
          rows.onsuccess = () => {
            keys.onsuccess = () => {
              (rows.result as { v: string; url: string }[]).forEach((r, i) => {
                const key = String(keys.result[i]);
                if (r?.v === STILL_VERSION && typeof r.url === "string" && !cache.has(key)) cache.set(key, r.url);
              });
              db.close();
              done();
            };
            keys.onerror = () => done();
          };
          rows.onerror = () => done();
        } catch {
          done();
        }
      }),
  );
  // a database that never answers (blocked upgrade, odd embedded browsers) must not hold the queue: after 1.5 s the shop renders as before
  return Promise.race([idbReady, new Promise<void>((done) => window.setTimeout(done, 1500))]);
}
let storeQueue: [string, string][] = [];
let storeTimer = 0;
function store(key: string, url: string) {
  if (BUILD_ID === "dev") return;
  storeQueue.push([key, url]);
  window.clearTimeout(storeTimer);
  storeTimer = window.setTimeout(async () => {
    const batch = storeQueue;
    storeQueue = [];
    const db = await idb();
    if (!db) return;
    try {
      const tx = db.transaction("s", "readwrite");
      const os = tx.objectStore("s");
      for (const [k, url] of batch) os.put({ v: STILL_VERSION, url, at: Date.now() }, k);
      const all = os.getAll();
      const keys = os.getAllKeys();
      all.onsuccess = () => {
        keys.onsuccess = () => {
          const rows = (all.result as { at?: number }[]).map((r, i) => [keys.result[i], r?.at ?? 0] as const).sort((a, b) => a[1] - b[1]);
          for (const [k] of rows.slice(0, Math.max(0, rows.length - IDB_MAX))) os.delete(k);
        };
      };
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
    }
  }, 1500);
}
function release() {
  env?.dispose();
  env = null;
  renderer?.dispose();
  renderer?.forceContextLoss();
  renderer = null;
}

/** The cache key of a still (also the input of its build-time file name); the generator in scripts/perf/build-dice-stills.mjs uses it. */
export function diceThumbnailKey(look: DiceColors | null | undefined, px = 128, opts: { physical?: boolean } = {}): string {
  return `${px}|${(opts.physical ?? true) ? 1 : 0}|${JSON.stringify(look ?? CLASSIC_DICE)}`;
}

/** Drops a still that failed to display (a dead URL) so the next request fetches or renders it again. */
export function forgetDiceThumbnail(look: DiceColors | null | undefined, px = 128, opts: { physical?: boolean } = {}) {
  cache.delete(diceThumbnailKey(look, px, opts));
}

/** Data URL of a 3D thumbnail of `look` (null without WebGL). `px` is the bitmap size (e.g. 2 × CSS size). */
export function diceThumbnail(look: DiceColors | null | undefined, px = 128, opts: { physical?: boolean; cancelled?: () => boolean } = {}): Promise<string | null> {
  const l = look ?? CLASSIC_DICE;
  const physical = opts.physical ?? true;
  const key = diceThumbnailKey(l, px, opts);
  loadSession();
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  // Order: memory → IndexedDB (an earlier visit, D-1271) → the still made at build time (D-1281, fetched in parallel, not queued) → render here.
  // Renders run one at a time and wait a macrotask turn between two stills (D-1270), so taps and frames run between them.
  const render1 = () => {
    // A card that left the screen while it waited (another shop tab, a closed dialog) is not rendered: its still would only delay the
    // cards that are on screen now (each render is a long task). The next card to ask for it renders it then.
    const job = chain.then(() => calm()).then(() => cache.get(key) ?? (opts.cancelled?.() ? null : render(l, px, physical, key)));
    chain = job.catch(() => null);
    return job;
  };
  return loadStored()
    .then(() => cache.get(key) ?? staticStill(key))
    .then((url) => {
      if (!url) return render1();
      cache.set(key, url);
      return url;
    });
}

async function render(look: DiceColors, px: number, physical: boolean, key: string): Promise<string | null> {
  window.clearTimeout(releaseTimer);
  try {
    if (!renderer) {
      const canvas = document.createElement("canvas");
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);
    }
    const r = renderer;
    const environment = () => {
      if (!env) {
        const pmrem = new THREE.PMREMGenerator(r);
        const studio = studioScene();
        env = pmrem.fromScene(studio.scene, 0.03).texture;
        studio.dispose();
        pmrem.dispose();
      }
      return env;
    };
    const ref = nextDieOf(look);
    const next = ref ? await loadDieMaterial(ref.name, environment(), ref.level).catch((e) => void markNextDieFailed(ref.name, e)) : null;
    if (next) await calm(); // the pictures took a while: a throw may have started meanwhile
    r.setSize(px, px, false);
    const paint = () => {
      const raw = diceMaterialSpec(look, look.fx);
      const usePhysical = physical && (raw.clearcoat > 0 || raw.iridescence > 0 || raw.sheen > 0);
      return buildDieMaterials(look, physical ? raw : liteSpec(raw), { physical: usePhysical, anisotropy: Math.min(8, r.capabilities.getMaxAnisotropy?.() ?? 4), env: environment });
    };
    let built = next ? null : paint();
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xa8a8a8, 1.45));
    const key1 = new THREE.DirectionalLight(0xffffff, 0.95);
    key1.position.set(-2.5, 6, 3);
    const rim = new THREE.DirectionalLight(0xdfe8ff, 0.32);
    rim.position.set(3, 4, -4);
    scene.add(key1, rim);
    let geometry: THREE.BufferGeometry = next ? dieGeometry("high") : new RoundedBoxGeometry(1, 1, 1, 3, 0.085);
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>(geometry, next ? next.material : built!.materials);
    // MATERIAL_ORDER puts 5 on +y; turn so 3 and 1 show on the two lit sides (presentation only)
    mesh.rotation.set(0.62, -0.72, 0.18);
    scene.add(mesh);
    const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
    camera.position.set(0, 0.9, 3.9);
    camera.lookAt(0, 0, 0);
    let broken = "";
    r.debug.onShaderError = (gl, _program, _vs, fs) => { broken = gl.getShaderInfoLog(fs) || "link"; };
    r.render(scene, camera);
    if (next && broken) {
      markNextDieFailed(ref!.name, broken);
      geometry.dispose();
      built = paint();
      mesh.geometry = geometry = new RoundedBoxGeometry(1, 1, 1, 3, 0.085);
      mesh.material = built.materials;
      r.render(scene, camera);
    }
    const url = r.domElement.toDataURL("image/webp", 0.9);
    geometry.dispose();
    built?.materials.forEach((m) => m.dispose());
    built?.textures.forEach((t) => t.dispose());
    next?.dispose();
    cache.set(key, url);
    saveSession();
    store(key, url);
    return url;
  } catch {
    return null;
  } finally {
    releaseTimer = window.setTimeout(release, 8000);
  }
}
