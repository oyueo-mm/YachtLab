import * as THREE from "three";

async function bitmap(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}
/** A picture as a texture, decoded off the main thread, top row first. */
export async function loadMap(url: string, srgb: boolean, channel = 0): Promise<THREE.Texture> {
  const t = new THREE.Texture(await bitmap(url));
  t.flipY = false; t.channel = channel; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
