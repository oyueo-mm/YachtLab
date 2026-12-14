/**
 * ART-PIPELINE-1: shared types. Pixel buffers are plain RGBA8 (not premultiplied) so every pure step can be tested without an image library;
 * `io.ts` is the only module that imports sharp.
 */
export type Rgba = { w: number; h: number; data: Uint8Array };
export type Gray = { w: number; h: number; data: Uint8Array };

export type Kind = "base" | "sprite" | "actor" | "particle" | "overlay";

export type Direction = {
  id: string;
  name: string;
  /** One line the OWNER reads when comparing candidates. */
  summary: string;
  /** Style sentence put in front of every prompt of this direction (the "style lock"). */
  style: string;
  /** 4~6 hex colours the direction should stay inside (also used by the evaluator). */
  palette: string[];
  lighting: string;
  avoid: string;
};

export type ActorFrames = {
  /** Frames in the finished sheet. */
  count: number;
  cols: number;
  fps: number;
  /** One pose phrase per generated pose (2~4). The loop is poses, then back through them (ping-pong), so the first and last frame join. */
  poses: string[];
  /** Dissolved in-between frames so a few poses make a smooth loop (default true). false = hard ping-pong between the poses. */
  tween?: boolean;
};

export type AssetSpec = {
  id: string;
  kind: Kind;
  /** What is drawn (no style words: the direction adds those). */
  subject: string;
  /** Final size in px. base: exact (cover-cropped); sprite/actor/particle: the box the trimmed picture is fitted into; overlay: exact. */
  size: [number, number];
  /** Flat key colour behind the subject for sprites/actors/particles (hex). Default #FF00FF. Pick a colour the subject does not use. */
  key?: string;
  tile?: boolean;
  frames?: ActorFrames;
  /** Fragment copied into the manifest entry (position, motion, blend ...). `image`, `id` and `sheet` are filled in by the pipeline. */
  use?: Record<string, unknown>;
  /** Also asks the evaluator for a glow mask (emissive) for this sprite. */
  glow?: boolean;
  /** Generated once per run and reused by every candidate (overlays and particles that are neutral light or air: caustics, light shafts, bubbles). Default true for overlay/particle. */
  share?: boolean;
};

export type MapRule = {
  /** "all": the whole board reacts (water), "none", or "bright": only where the picture is brighter than `threshold`. */
  interact: "all" | "none" | "bright";
  interactThreshold?: number;
  /** Local-contrast threshold (0..255) for the glow mask; saturated bright spots become emissive. */
  emissiveThreshold: number;
  roughness: number;
};

export type ThemeFile = {
  format: "yachtlab-art-pipeline-theme/1";
  theme: string;
  name: string;
  /** Lab board id the pack is shown on. */
  board: string;
  brief: string;
  directions: Direction[];
  baseSize: [number, number];
  maps: MapRule;
  assets: AssetSpec[];
  /** Manifest parts that are not per-asset: lighting, reactions, fog, flow, moments ... */
  manifest: Record<string, unknown>;
};

export type ProviderCaps = {
  id: string;
  label: string;
  /** Free within a quota, paid per image, or "import" (no generation: files made elsewhere). */
  billing: "free-quota" | "paid" | "none";
  paid: boolean;
  /** Max reference images the model takes (0 = none: the pipeline falls back to the palette transfer). */
  references: number;
  /** Provider decides the aspect ratio when false (the pipeline crops). */
  aspectControl: boolean;
  nativeSide: number;
  license: string;
  /** Environment variable names the provider needs. Values never go in files. */
  env: string[];
};

export type GenRequest = {
  prompt: string;
  width: number;
  height: number;
  seed: number;
  steps?: number;
  references?: Uint8Array[];
  /** Asset id (and pose number) this picture is for: the import provider reads files by it. */
  tag?: string;
};

export type GenResult = {
  image: Uint8Array;
  /** Estimated cost of this call. */
  usd: number;
  neurons: number;
};

export interface Provider {
  caps: ProviderCaps;
  generate(req: GenRequest): Promise<GenResult>;
}

export type Check = { id: string; pass: boolean; value: number | string; note: string; hard?: boolean; score: number };
export type Evaluation = { score: number; checks: Check[]; hardFail: boolean };

/** Result of the automatic in-game render check (scripts/art/verify-render.mjs). Technical facts only. */
export type RenderRecord = {
  at: string;
  ok: boolean;
  /** The browser drew in software: timings say nothing about a phone's GPU. */
  software: boolean;
  errors: number;
  textureMB: number | null;
  drawCalls: number | null;
  viewports: { name: string; ok: boolean; overflow: boolean; errors: number }[];
};

export type CandidateRecord = {
  /** Directory name under art-packs/<theme>/. */
  pack: string;
  direction: string;
  concept: { seed: number; score: number };
  seed: number;
  score: number;
  consistency: number;
  judge?: { score: number; notes: string } | null;
  checks: { id: string; pass: boolean; value: number | string; score: number }[];
  textureMB: number;
  bytes: number;
  images: number;
  usd: number;
  status: "candidate" | "adopted" | "pruned";
  /** Assets the provider could not make for this candidate (the pack is incomplete: it is not published). */
  missing?: string[];
  render?: RenderRecord;
};

export type RunRecord = {
  id: string;
  at: string;
  theme: string;
  provider: { concept: string; assets: string; fallbackUsed: boolean };
  stage: "concepts" | "candidates";
  directions: { id: string; name: string; summary: string; palette: string[] }[];
  counts: { generated: number; retries: number; failed: number; judgeCalls: number };
  neurons: number;
  usd: number;
  candidates: CandidateRecord[];
  note?: string;
  /** When the provider refused with "free allocation used up" (ISO time). The pipeline's own ledger is not the quota clock: probe before the next run. */
  quotaHitAt?: string;
  /** Every provider call of the run (compact), for the usage report by model, size and asset. Estimates; the dashboard total is the truth. */
  calls?: CallLog[];
  /** What the measured checks failed on, per asset kind: {attempts, checks: {checkId: times failed}}. The next run learns prompt hints from this. */
  failures?: Record<string, { attempts: number; checks: Record<string, number> }>;
};

/** [model id, width, height, references, tag (asset), estimated neurons, outcome: ok | retry | error] */
export type CallLog = [string, number, number, number, string, number, "ok" | "retry" | "error"];

export type RunsFile = { format: "yachtlab-art-runs/1"; theme: string; runs: RunRecord[]; adopted?: { pack: string; at: string } | null };
