/**
 * MOBILE-PERF-3 (D-1281): dice shop stills made at build time. The Pages build renders every sold dice look once (scripts/perf/build-dice-stills.mjs,
 * run by deploy.yml on every deploy, so a material change regenerates them with no manual step) and publishes them as `stills/<name>.webp`
 * with an `stills/index.json` list. A phone then downloads the few stills of the cards on screen (≈3 KB each, on demand) instead of building a
 * WebGL context, the studio environment map and six face textures per look. Anything missing or failing (no flag, no manifest, a 404, offline)
 * returns null and the caller renders at run time exactly as before.
 *
 * Names are a hash of the same key the memory cache uses (size + look), so a still can only be found for the very look that is asked for.
 */
export function stillName(key: string): string {
  // cyrb53: small, synchronous, same result in the page, the generator and the unit test
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const ON = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_DICE_STILLS === "1";
const BASE = (import.meta as { env?: Record<string, string | undefined> }).env?.BASE_URL ?? "/";
let manifest: Promise<Set<string> | null> | null = null;
const load = () =>
  (manifest ??= fetch(`${BASE}stills/index.json`)
    .then((r) => (r.ok ? (r.json() as Promise<{ files?: unknown }>) : null))
    .then((j) => (j && Array.isArray(j.files) ? new Set(j.files.filter((x): x is string => typeof x === "string")) : null))
    .catch(() => null));

/** A blob URL of the build-time still for `key`, or null (always null when the build did not publish stills). */
export async function staticStill(key: string): Promise<string | null> {
  if (!ON || typeof fetch === "undefined") return null;
  try {
    const name = stillName(key);
    const files = await load();
    if (!files?.has(name)) return null;
    const r = await fetch(`${BASE}stills/${name}.webp`);
    if (!r.ok) return null;
    return URL.createObjectURL(await r.blob());
  } catch {
    return null;
  }
}
