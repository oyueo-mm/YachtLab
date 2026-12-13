import type { Codec } from "./codec";
import type { Rgba } from "./types";

/**
 * ART-PIPELINE-1: reads every format a provider may answer with (FLUX on Workers AI answers JPEG), resizes with Lanczos and writes WebP to keep the
 * committed candidates small. sharp is installed only for this tool (scripts/art/package.json), so the game's own `npm ci` is unchanged.
 */
export async function sharpCodec(): Promise<Codec> {
  const sharp = (await import("sharp")).default;
  const raw = (img: Rgba) => sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength), { raw: { width: img.w, height: img.h, channels: 4 } });
  const read = async (s: ReturnType<typeof sharp>): Promise<Rgba> => { const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { w: info.width, h: info.height, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) }; };
  return {
    name: "sharp",
    decode: (buf) => read(sharp(Buffer.from(buf))),
    async encode(img, kind) {
      const bytes = await raw(img).webp(kind === "mask" ? { lossless: true } : { quality: 86, alphaQuality: 92, effort: 5 }).toBuffer();
      return { bytes: new Uint8Array(bytes), ext: "webp" };
    },
    resize: (img, w, h) => read(raw(img).resize(w, h, { kernel: "lanczos3", fit: "fill" })),
    async png(img) { return new Uint8Array(await raw(img).png().toBuffer()); },
  };
}
