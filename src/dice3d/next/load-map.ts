import * as THREE from "three";

/**
 * A bundled file's bytes. The build puts files under 4 KB into the script as `data:` addresses, and the site's security policy (connect-src) refuses to
 * fetch those, so they are unpacked here instead of asked for: every loader of bundled art goes through this.
 */
export async function assetBlob(url: string): Promise<Blob> {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url);
  if (m) {
    const text = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
    return new Blob([m[2] ? Uint8Array.from(text, (c) => c.charCodeAt(0)) : text], { type: m[1] });
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.blob();
}
async function bitmap(url: string) {
  return createImageBitmap(await assetBlob(url), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}
/** A picture as a texture, decoded off the main thread, top row first. */
export async function loadMap(url: string, srgb: boolean, channel = 0): Promise<THREE.Texture> {
  const t = new THREE.Texture(await bitmap(url));
  t.flipY = false; t.channel = channel; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
