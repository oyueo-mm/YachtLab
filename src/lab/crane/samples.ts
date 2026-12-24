/**
 * The draw's recorded sounds: two MP3 sprites built by scripts/crane/build-samples.py from CC0 recordings (Kenney; VSCO 2 CE by Versilian Studios).
 * They are fetched and decoded once per page. For the first few seconds of the wait nothing plays; if they take longer or cannot be had, `CraneAudio` plays the synthesised sounds.
 */
import { assetBlob } from "../../dice3d/next/load-map";
import machineUrl from "./sounds/machine.mp3?url";
import arrivalUrl from "./sounds/arrival.mp3?url";
import map from "./sounds/sprite-map.json";

export type Clip = { buffer: AudioBuffer; /** Seconds into the clip where its main accent falls (0: at the start). */ hit: number };
type Row = [at: number, length: number, hit?: number];
export const TABLES = map as unknown as Record<"machine" | "arrival", Record<string, Row>>;
/** Name of the recording for a sound key: hits have six takes for capsules and three for the rest, and one pour of coins serves every refund. */
export const clipName = (key: string) => key.replace(/^coins\d+$/, "coins").replace(/^(hit-(?!capsule).+-)(\d)$/, (_, a: string, n: string) => a + (Number(n) % 3));

/** The sprite opens with a short click; decoders put a different amount of silence before it, so every clip is counted from there. */
export function markerAt(data: Float32Array, rate: number): number {
  const end = Math.min(data.length, Math.round(rate * 0.25)); let peak = 0;
  for (let i = 0; i < end; i++) if (Math.abs(data[i]) > Math.abs(data[peak])) peak = i;
  if (!(Math.abs(data[peak]) > 0.2)) throw new Error("sound sprite: marker not found");
  return peak;
}
function cut(src: AudioBuffer, table: Record<string, Row>, into: Map<string, Clip>) {
  const rate = src.sampleRate; const zero = markerAt(src.getChannelData(0), rate);
  for (const [name, [at, length, hit]] of Object.entries(table)) {
    const from = zero + Math.round(at * rate), n = Math.round(length * rate);
    if (from + n > src.length) throw new Error(`sound sprite: ${name} is cut off`);
    const buffer = new AudioBuffer({ length: n, numberOfChannels: src.numberOfChannels, sampleRate: rate });
    for (let c = 0; c < src.numberOfChannels; c++) buffer.copyToChannel(src.getChannelData(c).subarray(from, from + n), c);
    into.set(name, { buffer, hit: hit ?? 0 });
  }
}

export type SampleState = "idle" | "loading" | "ready" | "failed";
let state: SampleState = "idle"; let clips = new Map<string, Clip>(); let job: Promise<void> | null = null;
export const sampleState = () => state;
/** How long the machine stays silent for its recordings. A slow or hanging download must not leave the draw without sound: after this the synthesised ones play until they arrive. */
export const SAMPLE_WAIT_MS = 3000;
let since = 0;
export const samplesPending = (now = performance.now()) => state === "loading" && now - since < SAMPLE_WAIT_MS;
export const sampleClip = (key: string): Clip | undefined => clips.get(clipName(key));
/** Decoding needs no running audio context (so it can be done before the first tap); a failed load may be tried again on the next visit. */
export function loadSamples(): Promise<void> {
  if (job) return job;
  if (typeof OfflineAudioContext === "undefined" || typeof fetch === "undefined") { state = "failed"; return Promise.resolve(); }
  state = "loading"; since = performance.now();
  job = (async () => {
    const next = new Map<string, Clip>(); const ctx = new OfflineAudioContext(2, 1, 44100);
    await Promise.all(([["machine", machineUrl], ["arrival", arrivalUrl]] as const).map(async ([name, url]) => cut(await ctx.decodeAudioData(await (await assetBlob(url)).arrayBuffer()), TABLES[name], next)));
    clips = next; state = "ready";
  })().catch((e) => { console.warn("[crane-audio] recorded sounds not available, using the synthesised ones", e); state = "failed"; job = null; });
  return job;
}
