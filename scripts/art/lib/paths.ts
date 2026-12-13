import { isAbsolute, join, relative, resolve } from "node:path";

/** True when `out` is the committed art-packs folder or anywhere below it (test charts must never be written there). */
export function insideArtPacks(root: string, out: string): boolean {
  const rel = relative(join(resolve(root), "art-packs"), resolve(out));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}
