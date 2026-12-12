import { estimateTextureMB, type ArtPackManifest, type Issue } from "./manifest";

/** A decoded picture. Canvas pixels are premultiplied by the browser; the scene uploads them accordingly. */
export type PackImage = { w: number; h: number; src: HTMLCanvasElement };

/** The four grey maps packed into one RGBA8 array (rows already flipped for GL): R depth, G roughness, B emissive mask, A interact. */
export type PackMaps = {
  w: number;
  h: number;
  data: Uint8Array;
  has: { depth: boolean; roughness: boolean; emissive: boolean; interact: boolean };
};

/** An art pack after loading: context-free (no GL objects), so one pack can be shown by any scene. */
export type ArtPackData = {
  manifest: ArtPackManifest;
  /** Colour pictures by manifest key (base, sprites, particles, overlays, material, normal). */
  images: Map<string, PackImage>;
  maps: PackMaps | null;
  issues: Issue[];
  /** Stable identity for caches (pack id + load counter). */
  key: string;
};

export function packTextureMB(d: ArtPackData): number {
  const sizes: Array<[number, number]> = [...d.images.values()].map((i) => [i.w, i.h]);
  if (d.maps) sizes.push([d.maps.w, d.maps.h]);
  return estimateTextureMB(sizes);
}
