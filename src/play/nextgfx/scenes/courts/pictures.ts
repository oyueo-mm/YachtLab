import type { GL } from "../../gl";
import doorWideLit from "./pictures/door_pc_lit.webp";
import doorWideAux from "./pictures/door_pc_aux.webp";
import doorWideShade from "./pictures/door_pc_shade.webp";
import doorWideWings from "./pictures/door_pc_angel.webp";
import doorTallLit from "./pictures/door_ph_lit.webp";
import doorTallAux from "./pictures/door_ph_aux.webp";
import doorTallShade from "./pictures/door_ph_shade.webp";
import cloudDeck from "./pictures/cloud_deck.webp";
import hellWideLit from "./pictures/hell_pc_lit.webp";
import hellWideAux from "./pictures/hell_pc_aux.webp";
import hellWideShade from "./pictures/hell_pc_shade.webp";
import hellTallLit from "./pictures/hell_ph_lit.webp";
import hellTallAux from "./pictures/hell_ph_aux.webp";
import hellTallShade from "./pictures/hell_ph_shade.webp";

/** The baked pictures of the courts, by the name of the sampler that reads them. Only those of the tray's shape are fetched. */
export type Pictures = { uLit: string; uAux: string; uShade: string; uWings?: string; uClouds?: string };
export const PICTURES = {
  heaven: { wide: { uLit: doorWideLit, uAux: doorWideAux, uShade: doorWideShade, uWings: doorWideWings, uClouds: cloudDeck }, tall: { uLit: doorTallLit, uAux: doorTallAux, uShade: doorTallShade, uClouds: cloudDeck } },
  hell: { wide: { uLit: hellWideLit, uAux: hellWideAux, uShade: hellWideShade }, tall: { uLit: hellTallLit, uAux: hellTallAux, uShade: hellTallShade } },
} satisfies Record<string, Record<string, Pictures>>;

/** The clouds are the one tile that repeats. */
const TILES = "uClouds";
export type PictureSet = { tex: Map<string, WebGLTexture>; bytes: number; free(): void };

async function fetchImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  await img.decode();
  return img;
}
/** Loads one shape's pictures and hands them to the GPU. Rejects when any of them does not arrive; `alive` says whether anybody still waits. */
export async function loadPictures(gl: GL, p: Pictures, alive: () => boolean): Promise<PictureSet | null> {
  const entries = Object.entries(p) as [string, string][], images = await Promise.all(entries.map(([, url]) => fetchImage(url)));
  if (!alive() || gl.isContextLost()) return null;
  const set: PictureSet = { tex: new Map(), bytes: 0, free() { for (const t of set.tex.values()) gl.deleteTexture(t); set.tex.clear(); } };
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  entries.forEach(([name], i) => {
    const t = gl.createTexture()!, img = images[i], tile = name === TILES;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    if (tile) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, tile ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = tile ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    set.tex.set(name, t);
    set.bytes += img.naturalWidth * img.naturalHeight * 4 * (tile ? 4 / 3 : 1);
  });
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
  return set;
}
