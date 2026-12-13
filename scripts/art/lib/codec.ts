import { decodePng, encodePng } from "./png";
import { resize as pureResize } from "./pixels";
import type { Rgba } from "./types";

/**
 * ART-PIPELINE-1: the image codec the pipeline runs on. `pngCodec` needs nothing installed (tests, small runs). The sharp-based codec lives in
 * codec-sharp.ts, kept apart so that nothing the game's type check or tests import refers to the tool-only sharp package.
 */
export type Codec = {
  name: string;
  decode(buf: Uint8Array): Promise<Rgba>;
  /** Encodes a colour/alpha picture. `kind` picks quality: art (lossy ok), mask (lossless). */
  encode(img: Rgba, kind: "art" | "mask"): Promise<{ bytes: Uint8Array; ext: "png" | "webp" }>;
  resize(img: Rgba, w: number, h: number): Promise<Rgba>;
  /** PNG for the judge / contact sheets / references. */
  png(img: Rgba): Promise<Uint8Array>;
};

export const pngCodec: Codec = {
  name: "png",
  async decode(buf) { return decodePng(buf); },
  async encode(img) { return { bytes: encodePng(img), ext: "png" }; },
  async resize(img, w, h) { return pureResize(img, w, h); },
  async png(img) { return encodePng(img); },
};
