import { QuotaExhaustedError } from "./limits";
import type { GenRequest, GenResult, Provider, ProviderCaps } from "./types";

/**
 * ART-PIPELINE-1: image providers behind one interface. Keys come from the environment only (a repository secret in CI, an environment secret in
 * a Claude session); they are never written to files, logs or the browser. Costs are estimates from the price pages (see docs/art/ART-PIPELINE-1.md).
 */
const need = (name: string): string => {
  const v = process.env[name];
  if (!v) throw new Error(`Environment variable ${name} is not set.`);
  return v;
};

const tiles = (w: number, h: number) => Math.ceil(w / 512) * Math.ceil(h / 512);
const b64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));
export type Fetch = typeof fetch;

/**
 * Calibration against the Cloudflare dashboard after the first real run (12-13, 4-tile 1024x1024 pictures): the price page's per-tile/per-step figures
 * gave 8,967 neurons for the run, the dashboard showed 10,060 (klein 8,580, schnell 1,480). Schnell was the larger miss (its picture counts as more than one
 * 512 tile at 4 steps). These factors move the estimate to what was billed against the quota; refine when more runs are on record.
 */
const CAL_SCHNELL = 1.9, CAL_KLEIN = 1.1;
/** Workers AI neurons for FLUX.1 schnell: per 512x512 tile 4.8 plus per step 9.6 (price page, 2026-12). */
export const neuronsSchnell = (w: number, h: number, steps: number) => (tiles(w, h) * 4.8 + steps * 9.6) * CAL_SCHNELL;
/** FLUX.2 klein 4B: output tile 26.05, input tile 5.37 per reference. */
export const neuronsKlein4b = (w: number, h: number, refs: number) => (tiles(w, h) * 26.05 + refs * 5.37) * CAL_KLEIN;
const NEURON_USD = 0.011 / 1000;

async function cfRun(f: Fetch, model: string, body: BodyInit, headers: Record<string, string>): Promise<Uint8Array> {
  // The token is either in CLOUDFLARE_API_TOKEN (a CI secret, a local shell) or, in a Claude cloud session, a Network secret for api.cloudflare.com that the
  // session's proxy adds as the Authorization header: then the process never sees the value and sends no header of its own.
  const account = need("CLOUDFLARE_ACCOUNT_ID"), token = process.env.CLOUDFLARE_API_TOKEN;
  const res = await f(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, { method: "POST", headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body });
  const text = await res.text();
  if (res.status === 429 && /daily free allocation|used up/i.test(text)) throw new QuotaExhaustedError("Workers AI: the free daily allocation (10,000 neurons) is used up.");
  if (!res.ok) throw new Error(`Workers AI ${res.status}: ${(token ? text.replace(token, "***") : text).slice(0, 200)}`);
  let j: { result?: { image?: string }; success?: boolean };
  try { j = JSON.parse(text); } catch { throw new Error("Workers AI answered with something that is not JSON."); }
  const img = j.result?.image;
  if (!img) throw new Error("Workers AI answer has no image.");
  return b64(img);
}

export function cfFlux1Schnell(f: Fetch = fetch): Provider {
  const caps: ProviderCaps = {
    id: "cf-flux1-schnell", label: "Cloudflare Workers AI · FLUX.1 schnell", billing: "free-quota", paid: false, references: 0, aspectControl: false, nativeSide: 1024,
    license: "FLUX.1 schnell: Apache-2.0 model licence (Black Forest Labs), served by Cloudflare Workers AI", env: ["CLOUDFLARE_ACCOUNT_ID"],
  };
  return {
    caps,
    async generate(req: GenRequest): Promise<GenResult> {
      const steps = Math.min(8, req.steps ?? 4);
      const image = await cfRun(f, "@cf/black-forest-labs/flux-1-schnell", JSON.stringify({ prompt: req.prompt, steps }), { "Content-Type": "application/json" });
      const neurons = neuronsSchnell(1024, 1024, steps);
      return { image, neurons, usd: neurons * NEURON_USD };
    },
  };
}

/**
 * FLUX.2 klein 4B (Apache-2.0) takes up to 4 reference pictures through multipart form fields (field names as in Cloudflare's FLUX.2 announcement:
 * prompt, input_image_N, width, height, steps). The klein-specific schema was not readable from the model page; this adapter is therefore marked
 * unverified until the first real call (docs/art/ART-PIPELINE-1.md §3).
 */
export function cfFlux2Klein4b(f: Fetch = fetch): Provider {
  const caps: ProviderCaps = {
    id: "cf-flux2-klein-4b", label: "Cloudflare Workers AI · FLUX.2 klein 4B (reference pictures)", billing: "free-quota", paid: false, references: 4, aspectControl: true, nativeSide: 1024,
    license: "FLUX.2 klein 4B: Apache-2.0 model licence (Black Forest Labs), served by Cloudflare Workers AI", env: ["CLOUDFLARE_ACCOUNT_ID"],
  };
  return {
    caps,
    async generate(req: GenRequest): Promise<GenResult> {
      const w = Math.max(256, Math.min(2048, Math.round(req.width / 16) * 16)), h = Math.max(256, Math.min(2048, Math.round(req.height / 16) * 16));
      const form = new FormData();
      form.append("prompt", req.prompt);
      form.append("width", String(w));
      form.append("height", String(h));
      if (req.steps) form.append("steps", String(req.steps));
      form.append("seed", String(req.seed));
      (req.references ?? []).slice(0, 4).forEach((r, i) => form.append(`input_image_${i}`, new Blob([r as BlobPart], { type: "image/png" }), `ref${i}.png`));
      const image = await cfRun(f, "@cf/black-forest-labs/flux-2-klein-4b", form, {});
      const neurons = neuronsKlein4b(w, h, (req.references ?? []).length);
      return { image, neurons, usd: neurons * NEURON_USD };
    },
  };
}

/**
 * OpenAI image API: PAID. Present so a later OWNER approval needs no new code; refused by the Meter until the limits file and the approval flag allow it.
 * The model name is read from ART_OPENAI_MODEL (names change; no default is trusted).
 */
export function openaiImage(f: Fetch = fetch): Provider {
  const caps: ProviderCaps = {
    id: "openai-image", label: "OpenAI image API (paid)", billing: "paid", paid: true, references: 0, aspectControl: true, nativeSide: 1536,
    license: "OpenAI terms: output usable commercially by the account holder (confirm current terms before use)", env: ["OPENAI_API_KEY", "ART_OPENAI_MODEL", "ART_OPENAI_USD_PER_IMAGE"],
  };
  return {
    caps,
    async generate(req: GenRequest): Promise<GenResult> {
      const key = need("OPENAI_API_KEY"), model = need("ART_OPENAI_MODEL");
      const usd = Number(need("ART_OPENAI_USD_PER_IMAGE"));
      const size = req.width >= req.height * 1.3 ? "1536x1024" : req.height >= req.width * 1.3 ? "1024x1536" : "1024x1024";
      const res = await f("https://api.openai.com/v1/images/generations", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model, prompt: req.prompt, size, n: 1 }) });
      const text = await res.text();
      if (!res.ok) throw new Error(`OpenAI ${res.status}: ${text.slice(0, 200).replace(key, "***")}`);
      const j = JSON.parse(text) as { data?: { b64_json?: string }[] };
      const img = j.data?.[0]?.b64_json;
      if (!img) throw new Error("OpenAI answer has no image.");
      return { image: b64(img), neurons: 0, usd };
    },
  };
}

export const PROVIDERS: Record<string, (f?: Fetch) => Provider> = {
  "cf-flux1-schnell": cfFlux1Schnell,
  "cf-flux2-klein-4b": cfFlux2Klein4b,
  "openai-image": openaiImage,
};

export function providerById(id: string, f?: Fetch): Provider {
  const make = PROVIDERS[id];
  if (!make) throw new Error(`Unknown provider "${id}". Known: ${Object.keys(PROVIDERS).join(", ")}.`);
  return make(f);
}

/** Cost estimate before the call (what the Meter charges; settled with the real figure after). */
export function estimate(p: Provider, req: GenRequest): { neurons: number; usd: number } {
  if (p.caps.id === "cf-flux1-schnell") { const n = neuronsSchnell(1024, 1024, Math.min(8, req.steps ?? 4)); return { neurons: n, usd: n * NEURON_USD }; }
  if (p.caps.id === "cf-flux2-klein-4b") { const n = neuronsKlein4b(req.width, req.height, (req.references ?? []).length); return { neurons: n, usd: n * NEURON_USD }; }
  return { neurons: 0, usd: Number(process.env.ART_OPENAI_USD_PER_IMAGE ?? 0) || 0 };
}

/** Test-only provider: deterministic flat test charts (NOT art). Only returned when ART_PIPELINE_FIXTURE=1. */
export type FixtureMaker = (req: GenRequest) => Uint8Array | Promise<Uint8Array>;
export function fixtureProvider(make: FixtureMaker): Provider {
  return {
    caps: { id: "fixture", label: "test chart generator (not art)", billing: "none", paid: false, references: 4, aspectControl: true, nativeSide: 1024, license: "test chart generated by code, not for use", env: [] },
    async generate(req) { return { image: await make(req), neurons: 0, usd: 0 }; },
  };
}

/**
 * "Import" provider: no generation. Pictures the OWNER (or another tool, e.g. ChatGPT) made are read from a folder by asset id, so they go through
 * exactly the same cut-out, fitting, sheet packing, maps, manifest, checks and lab registration as generated ones.
 * Files: <asset-id>.(png|webp|jpg|jpeg), and for creature poses <asset-id>-<n>.(png...) with n starting at 1 (or just <asset-id> for one pose).
 */
export function folderProvider(dir: string, readFile: (path: string) => Uint8Array | null): Provider {
  return {
    caps: { id: "import", label: "files made elsewhere (import folder)", billing: "none", paid: false, references: 0, aspectControl: false, nativeSide: 4096, license: "OWNER-provided files; origin and terms are the OWNER's to confirm", env: [] },
    async generate(req) {
      const tag = req.tag ?? "";
      for (const ext of ["png", "webp", "jpg", "jpeg"]) { const b = readFile(`${dir}/${tag}.${ext}`); if (b) return { image: b, neurons: 0, usd: 0 }; }
      throw new Error(`Import folder has no file for "${tag}" (expected ${tag}.png/.webp/.jpg).`);
    },
  };
}
